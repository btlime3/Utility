/* ==========================================================
   PDF 편집 — 한 화면 작업 공간
   왼쪽: 파일 목록 + 크게 보기 / 오른쪽: 페이지 격자
   여러 PDF/이미지를 올려 페이지 단위로 선택·회전·삭제·순서 변경 후
   병합 / 분할 / 페이지 추출 / 이미지로 저장 / 암호 걸기 · 풀기 / 문서 변환을 합니다.
   암호가 걸린 PDF 는 암호를 입력해 열면, 저장 결과가 암호 없는 PDF 가 됩니다.
   페이지는 왼쪽 미리보기나 화면 가운데(크게 보기)에서 크게 볼 수 있습니다.
   ========================================================== */
(() => {
  'use strict';
  const { PDFDocument, degrees } = PDFLib;
  const { $, $$ } = U;

  // 파일 구분 색: [점·체크 색, 배지 배경(연한 색), 배지 글자(같은 계열의 진한 색)]
  // 눈에 덜 띄는 차분한 색으로, 선택 표시용 파란색과는 겹치지 않게
  const COLORS = [
    ['#12a594', '#dcf4f0', '#0b665c'], // 청록
    ['#8b6ad6', '#ece6fa', '#553a9e'], // 보라
    ['#dd9a0b', '#fbf0d3', '#7c5200'], // 호박
    ['#e0708c', '#fbe6ec', '#9a3550'], // 장미
    ['#43a25f', '#e2f3e6', '#276b3b'], // 초록
    ['#3197c4', '#e0f0f8', '#17607f'], // 하늘
    ['#e68250', '#fceadf', '#9a4822'], // 주황
    ['#8c7b68', '#f0ebe5', '#5b4d3e'], // 갈색
  ];
  /** 파일 색을 CSS 변수로 (--fc 점 색, --fc-bg 배지 배경, --fc-ink 배지 글자) */
  const colorVars = (s) => `--fc:${s.color};--fc-bg:${s.tint};--fc-ink:${s.ink}`;
  const setColorVars = (el, s) => {
    el.style.setProperty('--fc', s.color);
    el.style.setProperty('--fc-bg', s.tint);
    el.style.setProperty('--fc-ink', s.ink);
  };
  const A4 = [595.28, 841.89]; // pt
  const A4_MARGIN = 28; // pt (약 1cm)
  const THUMB_W = 200; // 썸네일 렌더 너비 (CSS px)
  const GAP_X = 18, GAP_Y = 22; // pdf.css 의 .pw-grid 간격과 같게

  const zone = $('#pw-drop');
  const work = $('#pw-work');
  const grid = $('#pw-grid');
  const stage = $('#pw-stage');
  const filesEl = $('#pw-files');
  const overlay = $('#pw-overlay');
  const marquee = $('#pw-marquee');
  const insertBar = $('#pw-insert');
  const toolbar = $('#pw-toolbar');
  const sortSel = $('#pw-sort');
  const splitInput = $('#pw-split-ranges');
  const extInput = $('#pw-ext-range');
  const pvStage = $('#pw-pv-stage');
  const side = $('#pw-side');

  U.registerIcons({
    'lock-open': '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  });

  /**
   * 원본 파일
   * @type {{id:number, seq:number, kind:'pdf'|'image', name:string, base:string, color:string, file:File,
   *         pdf?:any, lib?:any, w?:number, h?:number, count:number, include:boolean, removed:boolean,
   *         locked?:boolean, bytes?:ArrayBuffer, unlocking?:boolean, error?:string, decrypted?:boolean,
   *         raw?:ArrayBuffer, password?:string}[]}
   * decrypted: 암호(또는 권한 제한)가 걸려 있던 PDF. raw 는 '암호 풀기'에서 원본 그대로 다시 열 때 쓰는 원본 바이트.
   */
  const sources = [];
  const srcById = new Map();
  /** 작업 공간의 페이지 (화면 순서) @type {{uid:number, src:number, index:number, rot:number}[]} */
  let pages = [];
  const selected = new Set();
  const cuts = new Set(); // 이 페이지 뒤에서 나눔 (uid)
  let anchor = null;
  let uidSeq = 0;
  let srcSeq = 0;
  let undoStack = [];
  let redoStack = [];
  let sortMode = 'arrival';
  let mode = 'merge';
  let splitCustom = false; // 분할 범위를 직접 입력해 자르기 표시로 나타낼 수 없는 상태
  let loadingName = '';
  let convFmt = 'docx'; // 문서로 변환 형식: docx | hwpx

  /**
   * 긴 작업 중 화면이 그려질 틈 주기. setTimeout(0) 은 다른 탭으로 가면 1초씩 늦어지므로
   * MessageChannel 로 양보합니다 (배경에서도 느려지지 않음).
   */
  const yieldUI = (() => {
    const ch = new MessageChannel();
    const waiting = [];
    ch.port1.onmessage = () => waiting.shift()?.();
    return () => new Promise((r) => { waiting.push(r); ch.port2.postMessage(0); });
  })();

  const srcOf = (p) => srcById.get(p.src);
  const isLive = (p) => srcOf(p).include;
  const live = () => pages.filter(isLive);
  const pageByUid = (uid) => pages.find((p) => p.uid === uid);
  const keyOf = (p) => `${p.src}:${p.index}`;
  const isPdfFile = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  const isImgFile = (f) => f.type.startsWith('image/');
  const norm = (deg) => ((deg % 360) + 360) % 360;
  const safeName = (s) => s.replace(/[\\/:*?"<>|]+/g, '_').trim();
  const typing = (el) => !!el?.closest?.('input, textarea, select, [contenteditable="true"]');

  /* ======================= 파일 불러오기 ======================= */
  const dz = U.dropzone(zone, addFiles, { paste: true });
  $('#pw-add').addEventListener('click', () => dz.open());

  async function addFiles(files) {
    const ok = files.filter((f) => isPdfFile(f) || isImgFile(f));
    if (ok.length < files.length) U.toast(`${files.length - ok.length}개 파일은 PDF나 이미지가 아니라서 제외했습니다`);
    if (!ok.length) return;
    let added = 0;
    let locked = 0;
    // 여러 개이거나 큰 파일이면 진행 카드 표시 (화면은 계속 쓸 수 있음)
    const prog = ok.length > 1 || ok.some((f) => f.size > 4e6) ? U.progress('파일 여는 중', { fraction: 0 }) : null;
    for (let k = 0; k < ok.length; k++) {
      const f = ok[k];
      prog?.set(k / ok.length, `${k + 1}/${ok.length} · ${f.name}`);
      loadingName = f.name;
      render();
      await yieldUI();
      try {
        const src = isPdfFile(f) ? await openPdf(f) : await openImage(f);
        if (src.locked) {
          sources.push(src);
          srcById.set(src.id, src);
          locked++;
        } else {
          commit();
          addSource(src);
          added++;
        }
      } catch (e) {
        console.error(e);
        U.toast(`${f.name}: ${e?.userMessage || '파일을 열 수 없습니다'}`, 'error', 4500);
      }
      loadingName = '';
      render();
    }
    if (prog) {
      if (added || locked) prog.done(`${added + locked}개 파일을 열었습니다`);
      else prog.fail('파일을 열지 못했습니다');
    }
    if (locked) {
      const where = mode === 'unlock' ? '위의 암호 칸에' : '파일 목록에서';
      U.toast(locked > 1 ? `암호가 걸린 PDF가 ${locked}개 있습니다. ${where} 암호를 입력하세요` : `암호가 걸린 PDF입니다. ${where} 암호를 입력하세요`, 'info', 4000);
      if (matchMedia('(hover: hover)').matches) { // 휴대폰에서는 키보드가 갑자기 뜨지 않게
        if (mode === 'unlock') $('#pw-ul-pw').focus({ preventScroll: true }); else focusUnlock();
      }
    } else if (added) U.toast(`${added}개 파일을 추가했습니다`, 'ok');
  }

  /** 열린 원본의 페이지를 작업 공간에 넣기 */
  function addSource(src) {
    if (!srcById.has(src.id)) { sources.push(src); srcById.set(src.id, src); }
    const first = uidSeq + 1;
    for (let i = 0; i < src.count; i++) pages.push({ uid: ++uidSeq, src: src.id, index: i, rot: 0 });
    if (sortMode !== 'custom') applySort(sortMode);
    if (pvUid == null || !pageByUid(pvUid)) pvUid = first;
  }

  function newSource(f, kind) {
    const seq = srcSeq++;
    const [color, tint, ink] = COLORS[seq % COLORS.length];
    return {
      id: seq + 1, seq, kind, file: f, name: f.name, base: U.baseName(f.name),
      color, tint, ink, include: true, removed: false, count: 0,
    };
  }

  async function openPdf(f) {
    const bytes = await f.arrayBuffer();
    let pdf;
    try {
      pdf = await U.pdfjsOpen(bytes);
    } catch (e) {
      // 열기 암호가 있는 PDF → 목록에 '잠김'으로 두고 암호를 받음
      if (e.passwordNeeded || e.passwordWrong) return Object.assign(newSource(f, 'pdf'), { locked: true, bytes });
      throw e;
    }
    // 열기 암호 없이 권한만 제한된(암호화된) PDF 는 빈 암호로 복호화해서 엶
    let encrypted = false;
    try { encrypted = !!(await pdf.getMetadata()).info?.EncryptFilterName; } catch { /* 정보가 없으면 무시 */ }
    const lib = await U.pdfLibOpen(bytes, encrypted ? '' : undefined);
    const count = Math.min(lib.getPageCount(), pdf.numPages);
    if (!count) U.fail('페이지가 없는 PDF입니다');
    // password: 문서 변환 때 글꼴 정보까지 다시 읽으려고 메모리에만 둠 (빈 암호 = 권한만 걸린 PDF)
    return Object.assign(newSource(f, 'pdf'), {
      lib, pdf, count, decrypted: encrypted, password: encrypted ? '' : undefined, raw: encrypted ? bytes : undefined,
    });
  }

  async function openImage(f) {
    const img = await U.loadImage(f);
    const src = Object.assign(newSource(f, 'image'), { w: img.naturalWidth, h: img.naturalHeight, count: 1 });
    await storeThumb(`${src.id}:0`, scaledCanvas(img, img.naturalWidth, img.naturalHeight, THUMB_W));
    return src;
  }

  /** 잠긴 PDF 를 암호로 열기. quiet: 여러 파일을 한 번에 열 때 (알림·포커스 없이) */
  async function unlock(s, password, { quiet = false } = {}) {
    if (s.unlocking) return;
    if (!password) { s.error = '암호를 입력하세요'; renderFiles(); if (!quiet) focusUnlock(s.id); return; }
    s.unlocking = true;
    s.error = '';
    renderFiles();
    try {
      const pdf = await U.pdfjsOpen(s.bytes, password);
      const lib = await U.pdfLibOpen(s.bytes, password);
      const count = Math.min(lib.getPageCount(), pdf.numPages);
      if (!count) U.fail('페이지가 없는 PDF입니다');
      commit();
      Object.assign(s, { pdf, lib, count, locked: false, raw: s.bytes, bytes: null, decrypted: true, password });
      addSource(s);
      if (!quiet) U.toast(`${s.name} 암호를 풀었습니다 · 저장하면 암호 없이 저장됩니다`, 'ok', 3500);
    } catch (e) {
      if (!e.passwordWrong && !e.passwordNeeded) console.error(e);
      s.error = e.passwordWrong || e.passwordNeeded ? '암호가 맞지 않습니다' : e.userMessage || 'PDF를 열 수 없습니다';
    } finally {
      s.unlocking = false;
      render();
      if (s.locked && !quiet) focusUnlock(s.id, true);
    }
  }

  function focusUnlock(id, select = false) {
    const input = id != null ? $(`.pw-file[data-src="${id}"] .pw-unlock input`, filesEl) : $('.pw-unlock input', filesEl);
    if (!input) return;
    input.focus({ preventScroll: true });
    if (select) input.select();
  }

  /* 파일 끌어다 놓기: 작업 공간 어디에 놓아도 추가 */
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  let dragDepth = 0;
  document.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    dragDepth++;
    if (sources.length) overlay.hidden = false;
  });
  document.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) overlay.hidden = true;
  });
  document.addEventListener('drop', (e) => {
    dragDepth = 0;
    overlay.hidden = true;
    if (e.defaultPrevented || !hasFiles(e)) return; // 빈 화면의 드롭존이 이미 처리함
    e.preventDefault();
    addFiles(Array.from(e.dataTransfer.files || []));
  });

  /* ======================= 썸네일 ======================= */
  const thumbs = new Map(); // key → url
  const inflight = new Map();
  const queue = [];
  const queued = new Set();
  let active = 0;

  function scaledCanvas(src, w, h, cssWidth) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const s = Math.min(1, (cssWidth * dpr) / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s));
    c.height = Math.max(1, Math.round(h * s));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  async function storeThumb(key, canvas) {
    const blob = await U.canvasToBlob(canvas, 'image/jpeg', 0.85);
    canvas.width = canvas.height = 0;
    const old = thumbs.get(key);
    if (old) URL.revokeObjectURL(old);
    thumbs.set(key, URL.createObjectURL(blob));
  }

  function renderThumb(p) {
    const key = keyOf(p);
    if (thumbs.has(key)) { applyThumb(key); return Promise.resolve(); }
    if (inflight.has(key)) return inflight.get(key);
    const s = srcOf(p);
    const job = (async () => {
      let canvas;
      if (s.kind === 'pdf') canvas = await U.pdfRenderPage(s.pdf, p.index + 1, { width: THUMB_W });
      else canvas = scaledCanvas(await U.loadImage(s.file), s.w, s.h, THUMB_W);
      await storeThumb(key, canvas);
      applyThumb(key);
    })().finally(() => inflight.delete(key));
    inflight.set(key, job);
    return job;
  }

  function applyThumb(key) {
    const url = thumbs.get(key);
    if (!url) return;
    for (const p of pages) {
      if (keyOf(p) !== key) continue;
      const el = cards.get(p.uid);
      if (!el) continue;
      const img = $('.pw-img', el);
      if (img.getAttribute('src') !== url) img.src = url;
      el.classList.add('has-thumb');
    }
  }

  function enqueue(uid) {
    if (queued.has(uid)) return;
    queued.add(uid);
    queue.push(uid);
    pump();
  }
  function dequeue(uid) {
    if (!queued.delete(uid)) return;
    const i = queue.indexOf(uid);
    if (i >= 0) queue.splice(i, 1);
  }
  function pump() {
    while (active < 2 && queue.length) {
      const uid = queue.shift();
      queued.delete(uid);
      const p = pageByUid(uid);
      if (!p) continue;
      active++;
      renderThumb(p).catch((e) => console.error(e)).finally(() => { active--; pump(); });
    }
  }
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const uid = Number(en.target.dataset.uid);
      if (en.isIntersecting) enqueue(uid); else dequeue(uid);
    }
  }, { rootMargin: '600px 0px' });

  /* ======================= 실행 취소 ======================= */
  const snapshot = () => ({ pages: pages.map((p) => ({ ...p })), removed: new Map(sources.map((s) => [s.id, s.removed])), sortMode });
  /** 페이지 배열을 바꾸기 직전에 호출 */
  function commit() {
    undoStack.push(snapshot());
    if (undoStack.length > 100) undoStack.shift();
    redoStack = [];
  }
  function restore(snap) {
    pages = snap.pages.map((p) => ({ ...p }));
    sortMode = snap.sortMode;
    sources.forEach((s) => { if (snap.removed.has(s.id)) s.removed = snap.removed.get(s.id); });
    const exist = new Set(pages.map((p) => p.uid));
    [...selected].forEach((u) => { if (!exist.has(u)) selected.delete(u); });
    render();
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    restore(undoStack.pop());
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    restore(redoStack.pop());
  }

  /* ======================= 페이지 격자 ======================= */
  const cards = new Map(); // uid → element

  function makeCard(p) {
    const el = document.createElement('div');
    el.className = 'pw-card';
    el.dataset.uid = p.uid;
    el.innerHTML = `
      <div class="pw-box"><img class="pw-img" alt="" draggable="false"><span class="pw-spin"></span></div>
      <button type="button" class="pw-check" tabindex="-1" aria-label="선택"><span data-icon="check"></span></button>
      <span class="pw-group"></span>
      <div class="pw-meta"><b class="pw-pos"></b><span class="pw-badge"><span class="nm"></span><span class="pg"></span></span></div>
      <button type="button" class="pw-cut" tabindex="-1" title="여기서 나누기"><span data-icon="scissors"></span></button>`;
    U.hydrateIcons(el);
    cards.set(p.uid, el);
    io.observe(el);
    return el;
  }

  function cutGroups(ls) {
    const groups = [];
    let cur = [];
    ls.forEach((p, i) => {
      cur.push(p);
      if (cuts.has(p.uid) && i < ls.length - 1) { groups.push(cur); cur = []; }
    });
    if (cur.length) groups.push(cur);
    return groups;
  }

  function renderGrid() {
    const ls = live();
    const pos = new Map(ls.map((p, i) => [p.uid, i + 1]));
    const lastLive = ls[ls.length - 1]?.uid;
    const splitView = mode === 'split' && !splitCustom;
    const gi = new Map(); // uid → [그룹 번호, 그룹 첫 페이지 여부]
    if (splitView) {
      const groups = cutGroups(ls);
      if (groups.length > 1) groups.forEach((g, n) => g.forEach((p, k) => gi.set(p.uid, [n, k === 0])));
    }
    grid.classList.toggle('is-split', mode === 'split');
    grid.classList.toggle('has-sel', selected.size > 0);

    const seen = new Set();
    pages.forEach((p, i) => {
      seen.add(p.uid);
      const s = srcOf(p);
      const el = cards.get(p.uid) || makeCard(p);
      if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null);
      const on = s.include;
      setColorVars(el, s);
      el.style.setProperty('--rot', `${p.rot}deg`);
      el.classList.toggle('is-off', !on);
      el.classList.toggle('is-sel', selected.has(p.uid));
      el.classList.toggle('is-current', p.uid === pvUid);
      el.classList.toggle('can-cut', on && p.uid !== lastLive);
      el.classList.toggle('cut', splitView && cuts.has(p.uid) && on && p.uid !== lastLive);
      const g = gi.get(p.uid);
      el.classList.toggle('grp-alt', !!g && g[0] % 2 === 1);
      el.classList.toggle('grp-start', !!g && g[1]);
      if (g && g[1]) $('.pw-group', el).textContent = `${g[0] + 1}번 파일`;
      $('.pw-pos', el).textContent = on ? pos.get(p.uid) : '–';
      const nm = $('.pw-badge .nm', el);
      if (nm.textContent !== s.base) nm.textContent = s.base;
      $('.pw-badge .pg', el).textContent = s.kind === 'pdf' ? `p.${p.index + 1}` : '';
      $('.pw-badge', el).title = s.kind === 'pdf' ? `${s.name} · ${p.index + 1}쪽` : s.name;
      const url = thumbs.get(keyOf(p));
      if (url) {
        const img = $('.pw-img', el);
        if (img.getAttribute('src') !== url) img.src = url;
        el.classList.add('has-thumb');
      }
    });
    for (const [uid, el] of cards) {
      if (seen.has(uid)) continue;
      io.unobserve(el);
      el.remove();
      cards.delete(uid);
      dequeue(uid);
    }
    const empty = $('#pw-grid-empty');
    empty.hidden = pages.length > 0;
    empty.textContent = sources.some((s) => s.locked && !s.removed) ? '암호를 입력하면 페이지가 여기에 나타납니다' : '표시할 페이지가 없습니다';
  }

  /* ======================= 파일 목록 ======================= */
  function renderFiles() {
    // 입력 중인 암호 보존
    const drafts = new Map();
    $$('.pw-unlock input', filesEl).forEach((i) => drafts.set(i.dataset.src, { v: i.value, f: i === document.activeElement }));

    const counts = new Map();
    const first = new Map();
    pages.forEach((p, i) => {
      counts.set(p.src, (counts.get(p.src) || 0) + 1);
      if (!first.has(p.src)) first.set(p.src, i);
    });
    const shown = sources
      .filter((s) => !s.removed && (s.locked || counts.get(s.id)))
      .sort((a, b) => (first.has(a.id) ? first.get(a.id) : 1e9 + a.seq) - (first.has(b.id) ? first.get(b.id) : 1e9 + b.seq));

    filesEl.innerHTML = shown.map((s) => {
      const name = U.escapeHtml(s.name);
      const x = `<button type="button" class="pw-file-x" title="이 파일 빼기" aria-label="${name} 빼기"><span data-icon="x"></span></button>`;
      if (s.locked) {
        return `<div class="pw-file is-locked" style="${colorVars(s)}" data-src="${s.id}">
          <span class="pw-file-lock" data-icon="lock"></span>
          <div class="pw-file-body"><span class="pw-file-name" title="${name}">${name}</span><span class="pw-file-meta">암호가 걸려 있습니다</span></div>
          ${x}
          <form class="pw-unlock" data-src="${s.id}">
            <input class="input" type="password" data-src="${s.id}" placeholder="PDF 암호" autocomplete="off" spellcheck="false" aria-label="${name} 암호"${s.unlocking ? ' disabled' : ''}>
            <button type="submit" class="btn btn-sm btn-primary"${s.unlocking ? ' disabled' : ''}>${s.unlocking ? '여는 중…' : '열기'}</button>
          </form>
          ${s.error ? `<p class="pw-unlock-err">${U.escapeHtml(s.error)}</p>` : ''}
        </div>`;
      }
      const meta = s.kind === 'image' ? '이미지' : `${counts.get(s.id)}쪽`;
      const freed = s.decrypted ? ` · <span class="pw-file-ok">${s.password === '' ? '권한 제한 해제됨' : '암호 해제됨'}</span>` : '';
      return `<div class="pw-file${s.include ? '' : ' is-off'}" style="${colorVars(s)}" data-src="${s.id}">
        <input type="checkbox" class="pw-file-check"${s.include ? ' checked' : ''} title="${s.include ? '체크를 풀면 이 파일은 결과에서 빠집니다' : '체크하면 결과에 다시 포함됩니다'}" aria-label="${name} 포함">
        <button type="button" class="pw-file-body" title="${name} — 첫 페이지 보기">
          <span class="pw-file-name"><span class="pw-dot"></span>${name}</span>
          <span class="pw-file-meta"${s.decrypted ? ' title="저장하면 암호 없이 저장됩니다"' : ''}>${meta}${freed}</span>
        </button>
        ${x}
      </div>`;
    }).join('') + (loadingName
      ? `<div class="pw-file is-loading"><span class="pw-spin"></span><div class="pw-file-body"><span class="pw-file-name">${U.escapeHtml(loadingName)}</span><span class="pw-file-meta">불러오는 중…</span></div></div>`
      : '');
    U.hydrateIcons(filesEl);
    $('#pw-file-count').textContent = shown.length ? shown.length : '';
    sortSel.value = sortMode;

    drafts.forEach((d, id) => {
      const i = $(`.pw-unlock input[data-src="${id}"]`, filesEl);
      if (!i) return;
      i.value = d.v;
      if (d.f) i.focus({ preventScroll: true });
    });
  }

  filesEl.addEventListener('change', (e) => {
    if (!e.target.matches('.pw-file-check')) return;
    const s = srcById.get(Number(e.target.closest('[data-src]').dataset.src));
    s.include = e.target.checked;
    if (!s.include) pages.forEach((p) => { if (p.src === s.id) selected.delete(p.uid); });
    render();
  });
  filesEl.addEventListener('click', (e) => {
    const row = e.target.closest('.pw-file[data-src]');
    if (!row) return;
    const s = srcById.get(Number(row.dataset.src));
    if (e.target.closest('.pw-file-x')) {
      if (s.locked) { s.removed = true; render(); return; }
      commit();
      s.removed = true;
      pages = pages.filter((p) => p.src !== s.id);
      [...selected].forEach((u) => { if (!pageByUid(u)) selected.delete(u); });
      render();
      U.toast(`${s.name}을(를) 뺐습니다 · Ctrl+Z로 되돌리기`);
    } else if (e.target.closest('button.pw-file-body')) {
      const p = pages.find((x) => x.src === s.id);
      if (p) showPage(p.uid, { scroll: true });
    }
  });
  filesEl.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target.closest('.pw-unlock');
    if (!form) return;
    const s = srcById.get(Number(form.dataset.src));
    unlock(s, $('input', form).value);
  });

  function applySort(kind) {
    const cmp = {
      arrival: (a, b) => a.seq - b.seq,
      name: (a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }) || a.seq - b.seq,
      'name-desc': (a, b) => b.name.localeCompare(a.name, 'ko', { numeric: true }) || a.seq - b.seq,
    }[kind];
    if (!cmp) return;
    const rank = new Map(sources.slice().sort(cmp).map((s, i) => [s.id, i]));
    pages = pages.slice().sort((a, b) => rank.get(a.src) - rank.get(b.src)); // 같은 파일 안의 순서는 유지
  }
  sortSel.addEventListener('change', () => {
    commit();
    sortMode = sortSel.value;
    applySort(sortMode);
    render();
  });
  const markCustom = () => { if (sortMode !== 'custom') sortMode = 'custom'; };

  /* ======================= 크게 보기 (왼쪽) ======================= */
  let pvUid = null;
  let pvKey = '';
  let pvToken = 0;
  let pvLastIdx = 0;

  /** uid 페이지를 왼쪽 미리보기에 표시 */
  function showPage(uid, { scroll = false } = {}) {
    if (!pageByUid(uid)) return;
    pvUid = uid;
    for (const [u, el] of cards) el.classList.toggle('is-current', u === uid);
    renderPreview();
    if (scroll) cards.get(uid)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function stepPreview(d) {
    const i = pages.findIndex((p) => p.uid === pvUid);
    const j = i + d;
    if (i < 0 || j < 0 || j >= pages.length) return;
    showPage(pages[j].uid, { scroll: true });
  }

  function renderPreview() {
    if (!pages.length) {
      pvUid = null;
      pvKey = '';
      pvStage.innerHTML = '<p class="pw-pv-empty">페이지를 클릭하면 여기에 크게 보입니다</p>';
      $('#pw-pv-title').innerHTML = '';
      $('#pw-pv-pos').textContent = '';
      ['#pw-pv-prev', '#pw-pv-next', '#pw-pv-rot-l', '#pw-pv-rot-r', '#pw-pv-zoom'].forEach((s) => { $(s).disabled = true; });
      return;
    }
    let idx = pages.findIndex((p) => p.uid === pvUid);
    if (idx < 0) { // 보던 페이지가 지워졌으면 가까운 페이지로
      idx = Math.min(pvLastIdx, pages.length - 1);
      pvUid = pages[idx].uid;
      for (const [u, el] of cards) el.classList.toggle('is-current', u === pvUid);
    }
    pvLastIdx = idx;
    const p = pages[idx];
    const s = srcOf(p);
    const ls = live();
    const m = ls.findIndex((x) => x.uid === p.uid);

    $('#pw-pv-title').innerHTML = `<span class="pw-badge" style="${colorVars(s)}"><span class="nm"></span><span class="pg"></span></span>`;
    $('#pw-pv-title .nm').textContent = s.name;
    $('#pw-pv-title .pg').textContent = s.kind === 'pdf' ? `p.${p.index + 1}` : '';
    $('#pw-pv-pos').textContent = m >= 0 ? `전체 ${ls.length}쪽 중 ${m + 1}번째` : '결과에서 빠진 파일의 페이지';
    $('#pw-pv-prev').disabled = idx === 0;
    $('#pw-pv-next').disabled = idx === pages.length - 1;
    $('#pw-pv-rot-l').disabled = $('#pw-pv-rot-r').disabled = $('#pw-pv-zoom').disabled = false;

    const W = Math.max(80, pvStage.clientWidth - 24);
    const H = Math.max(120, pvStage.clientHeight - 24);
    const key = `${keyOf(p)}|${p.rot}|${W}x${H}`;
    if (key === pvKey) return;
    pvKey = key;
    const token = ++pvToken;
    if (!pvStage.querySelector('canvas')) pvStage.innerHTML = '<span class="pw-spin"></span>';
    drawPreview(p, s, W, H).then((canvas) => {
      if (token !== pvToken) return;
      pvStage.replaceChildren(canvas);
    }).catch((e) => {
      console.error(e);
      if (token === pvToken) { pvKey = ''; pvStage.innerHTML = '<p class="pw-pv-empty">미리보기를 그리지 못했습니다</p>'; }
    });
  }

  async function drawPreview(p, s, W, H) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let canvas;
    if (s.kind === 'pdf') {
      const pg = await s.pdf.getPage(p.index + 1);
      const vp = pg.getViewport({ scale: 1, rotation: norm(pg.rotate + p.rot) });
      const scale = Math.min(W / vp.width, H / vp.height);
      canvas = await U.pdfRenderPage(s.pdf, p.index + 1, { scale: scale * dpr, rotation: p.rot });
    } else {
      const img = await U.loadImage(s.file);
      const swap = p.rot % 180 !== 0;
      const fw = swap ? s.h : s.w, fh = swap ? s.w : s.h;
      const scale = Math.min(1, W / fw, H / fh) * dpr;
      canvas = rotatedCanvas(img, Math.max(1, Math.round(s.w * scale)), Math.max(1, Math.round(s.h * scale)), p.rot, true);
    }
    canvas.style.width = `${canvas.width / dpr}px`;
    canvas.style.height = `${canvas.height / dpr}px`;
    return canvas;
  }

  let pvResizeTimer = 0;
  new ResizeObserver(() => {
    clearTimeout(pvResizeTimer);
    pvResizeTimer = setTimeout(() => { if (pages.length) renderPreview(); }, 120);
  }).observe(pvStage);

  function rotatePreviewPage(delta) {
    const p = pageByUid(pvUid);
    if (!p) return;
    commit();
    p.rot = norm(p.rot + delta);
    render();
  }
  $('#pw-pv-prev').addEventListener('click', () => stepPreview(-1));
  $('#pw-pv-next').addEventListener('click', () => stepPreview(1));
  $('#pw-pv-rot-l').addEventListener('click', () => rotatePreviewPage(-90));
  $('#pw-pv-rot-r').addEventListener('click', () => rotatePreviewPage(90));
  $('#pw-pv-zoom').addEventListener('click', () => openLightbox(pvUid));
  pvStage.addEventListener('click', (e) => { if (e.target.closest('canvas')) openLightbox(pvUid); });

  /* 왼쪽 패널 너비: 사이의 손잡이를 끌어 조절 (이 브라우저에 기억) */
  const SIDE_KEY = 'utility.pdf.sidebar';
  const resizer = $('#pw-resize');
  // 오른쪽 격자에 최소 2쪽은 남도록
  const sideMax = () => Math.max(320, Math.min(1100, work.clientWidth - 380));
  const setSideWidth = (w, save) => {
    if (w == null) {
      work.style.removeProperty('--pw-side-w'); work.classList.remove('has-side-w');
      if (save) { try { localStorage.removeItem(SIDE_KEY); } catch { /* 무시 */ } }
      return;
    }
    const v = Math.round(Math.max(280, Math.min(sideMax(), w)));
    work.style.setProperty('--pw-side-w', `${v}px`); work.classList.add('has-side-w');
    if (save) { try { localStorage.setItem(SIDE_KEY, String(v)); } catch { /* 저장 못 해도 무시 */ } }
  };
  try { const w = Number(localStorage.getItem(SIDE_KEY)); if (w > 0) setSideWidth(w); } catch { /* 무시 */ }
  resizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    resizer.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const w0 = side.getBoundingClientRect().width;
    resizer.classList.add('is-active');
    document.documentElement.classList.add('pw-resizing');
    const move = (ev) => setSideWidth(w0 + ev.clientX - x0);
    const up = () => {
      resizer.removeEventListener('pointermove', move);
      resizer.classList.remove('is-active');
      document.documentElement.classList.remove('pw-resizing');
      setSideWidth(side.getBoundingClientRect().width, true);
    };
    resizer.addEventListener('pointermove', move);
    resizer.addEventListener('pointerup', up, { once: true });
    resizer.addEventListener('pointercancel', up, { once: true });
  });
  resizer.addEventListener('dblclick', () => setSideWidth(null, true));

  /* ======================= 크게 보기 (화면 가운데) ======================= */
  const lb = $('#pw-lb');
  const lbView = $('#pw-lb-view');
  let lbUid = null;
  let lbWidth = false; // true: 폭에 맞춤(세로 스크롤) / false: 화면에 맞춤
  let lbKey = '';
  let lbToken = 0;
  const lbOpen = () => !lb.hidden;

  function openLightbox(uid) {
    if (uid == null || !pageByUid(uid)) return;
    lbUid = uid;
    lbKey = '';
    if (!lbOpen()) {
      lb.hidden = false;
      document.documentElement.style.overflow = 'hidden';
      lbView.replaceChildren();
      $('#pw-lb-close').focus({ preventScroll: true });
    }
    lbRender();
  }
  function closeLightbox() {
    if (!lbOpen()) return;
    lb.hidden = true;
    lbToken++;
    lbKey = '';
    document.documentElement.style.overflow = '';
    $$('canvas', lbView).forEach((c) => { c.width = c.height = 0; });
    lbView.replaceChildren();
    if (lbUid != null && pageByUid(lbUid)) showPage(lbUid, { scroll: true });
  }
  function lbStep(d) {
    const i = pages.findIndex((p) => p.uid === lbUid);
    const j = i + d;
    if (i < 0 || j < 0 || j >= pages.length) return;
    lbUid = pages[j].uid;
    showPage(lbUid);
    lbView.scrollTop = 0;
    lbRender();
  }
  function lbSetWidth(on) {
    lbWidth = on;
    lb.classList.toggle('is-width', on);
    const b = $('#pw-lb-fit');
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? '화면에 맞추기 (Z)' : '폭에 맞춰 크게 (Z)';
    b.innerHTML = U.icon(on ? 'zoom-out' : 'zoom-in');
    lbRender();
  }

  function lbRender() {
    if (!lbOpen()) return;
    let idx = pages.findIndex((p) => p.uid === lbUid);
    if (idx < 0) { // 보던 페이지가 지워짐
      if (!pages.length) { closeLightbox(); return; }
      idx = Math.min(Math.max(0, pvLastIdx), pages.length - 1);
      lbUid = pages[idx].uid;
    }
    const p = pages[idx];
    const s = srcOf(p);
    const ls = live();
    const m = ls.findIndex((x) => x.uid === p.uid);
    $('#pw-lb-title').innerHTML = `<span class="pw-badge" style="${colorVars(s)}"><span class="nm"></span><span class="pg"></span></span>`;
    $('#pw-lb-title .nm').textContent = s.name;
    $('#pw-lb-title .pg').textContent = s.kind === 'pdf' ? `p.${p.index + 1}` : '';
    $('#pw-lb-title .pw-badge').title = s.name;
    $('#pw-lb-pos').textContent = m >= 0 ? `${m + 1} / ${ls.length}` : '결과에서 빠진 페이지';
    $('#pw-lb-prev').disabled = idx === 0;
    $('#pw-lb-next').disabled = idx === pages.length - 1;

    const cs = getComputedStyle(lbView);
    const W0 = lbView.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const H0 = lbView.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    // 반올림으로 1~2px 넘쳐 스크롤바가 생기지 않도록 약간 여유
    const W = Math.max(120, (lbWidth ? Math.min(W0, 1200) : W0) - 4);
    const H = lbWidth ? 1e6 : Math.max(120, H0 - 4);
    const key = `${keyOf(p)}|${p.rot}|${W}x${H}`;
    if (key === lbKey) return;
    lbKey = key;
    const token = ++lbToken;
    const old = $('canvas', lbView);
    if (!old) lbView.innerHTML = '<span class="pw-spin"></span>';
    drawPreview(p, s, W, H).then((canvas) => {
      if (token !== lbToken || !lbOpen()) { canvas.width = canvas.height = 0; return; }
      canvas.title = lbWidth ? '클릭하면 화면에 맞춥니다' : '클릭하면 폭에 맞춰 크게 봅니다';
      $$('canvas', lbView).forEach((c) => { c.width = c.height = 0; });
      lbView.replaceChildren(canvas);
    }).catch((e) => {
      console.error(e);
      if (token === lbToken) { lbKey = ''; lbView.innerHTML = '<p class="pw-pv-empty">페이지를 그리지 못했습니다</p>'; }
    });
  }

  $('#pw-lb-close').addEventListener('click', closeLightbox);
  $('#pw-lb-prev').addEventListener('click', () => lbStep(-1));
  $('#pw-lb-next').addEventListener('click', () => lbStep(1));
  $('#pw-lb-fit').addEventListener('click', () => lbSetWidth(!lbWidth));
  const lbRotate = (d) => {
    const p = pageByUid(lbUid);
    if (!p) return;
    commit();
    p.rot = norm(p.rot + d);
    render();
  };
  $('#pw-lb-rot-l').addEventListener('click', () => lbRotate(-90));
  $('#pw-lb-rot-r').addEventListener('click', () => lbRotate(90));
  // 페이지를 누르면 폭 맞춤 ↔ 화면 맞춤, 바깥(어두운 곳)을 누르면 닫기
  let lbDown = null;
  lbView.addEventListener('pointerdown', (e) => { lbDown = { x: e.clientX, y: e.clientY, t: e.target }; });
  lbView.addEventListener('pointerup', (e) => {
    const d = lbDown;
    lbDown = null;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    // 터치로 옆으로 밀면 이전/다음 페이지 (폭 맞춤 상태에서는 가로 스크롤과 겹치지 않게 제외)
    if (e.pointerType !== 'mouse' && !lbWidth && Math.abs(dx) > 60 && Math.abs(dy) < 60) { lbStep(dx < 0 ? 1 : -1); return; }
    if (Math.hypot(dx, dy) > 8) return; // 스크롤·드래그였음
    if (d.t.closest('canvas')) lbSetWidth(!lbWidth);
    else if (d.t === lbView) closeLightbox();
  });
  lb.addEventListener('pointerdown', (e) => { if (e.target === lb) closeLightbox(); });
  document.addEventListener('keydown', (e) => {
    if (!lbOpen()) return;
    const k = e.key;
    let handled = true;
    if (k === 'Escape') closeLightbox();
    else if (k === 'ArrowLeft' || k === 'PageUp') lbStep(-1);
    else if (k === 'ArrowRight' || k === 'PageDown') lbStep(1);
    else if (k === 'Home') { lbUid = pages[0]?.uid; lbStep(0); }
    else if (k === 'End') { lbUid = pages[pages.length - 1]?.uid; lbStep(0); }
    else if ((k === 'z' || k === 'Z') && !e.ctrlKey && !e.metaKey) lbSetWidth(!lbWidth);
    else if (k === 'Tab') { // 포커스가 뒤 화면으로 나가지 않게
      const f = $$('button:not(:disabled)', lb);
      const i = f.indexOf(document.activeElement);
      const n = f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length];
      n?.focus();
    } else if (k === 'Delete' || k === 'Backspace' || ((e.ctrlKey || e.metaKey) && /^[azy]$/i.test(k))) {
      // 크게 보는 중에는 페이지 삭제·전체 선택·실행 취소 단축키를 막음
    } else handled = false;
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  let lbResizeTimer = 0;
  window.addEventListener('resize', () => {
    if (!lbOpen()) return;
    clearTimeout(lbResizeTimer);
    lbResizeTimer = setTimeout(lbRender, 150);
  });

  // 왼쪽 패널은 상단 도구 막대 바로 아래에 붙어 있도록 높이를 맞춤
  const setSideTop = () => {
    const cs = getComputedStyle(toolbar);
    const top = cs.position === 'sticky' ? (parseFloat(cs.top) || 0) + toolbar.offsetHeight + 12 : 76;
    work.style.setProperty('--pw-side-top', `${Math.round(top)}px`);
  };
  new ResizeObserver(setSideTop).observe(toolbar);
  window.addEventListener('resize', setSideTop);

  /* ======================= 그리기 ======================= */
  function render() {
    const any = pages.length > 0 || !!loadingName || sources.some((s) => s.locked && !s.removed);
    zone.hidden = any;
    work.hidden = !any;
    renderFiles();
    renderGrid();
    renderStatus();
    renderPreview();
    setSideTop();
    if (lbOpen()) lbRender();
  }

  /** 선택만 바뀌었을 때 (드래그 선택 중 등) 가볍게 갱신 */
  function renderSelection() {
    for (const [uid, el] of cards) el.classList.toggle('is-sel', selected.has(uid));
    grid.classList.toggle('has-sel', selected.size > 0);
    renderStatus();
  }

  function outBase() {
    const ids = [...new Set(live().map((p) => p.src))];
    return ids.length === 1 ? srcById.get(ids[0]).base : 'merged';
  }

  /** force: 입력칸에 포커스가 있어도 범위 입력칸을 다시 채움 (blur 직후) */
  function renderStatus(force = false) {
    const ls = live();
    const n = ls.length;
    const off = pages.length - n;
    const sel = ls.filter((p) => selected.has(p.uid));
    const srcIds = new Set(ls.map((p) => p.src));

    $('#pw-selinfo').innerHTML = `<b>${sel.length}</b>쪽 선택 · 전체 ${n}쪽${off ? ` <span class="faint">(제외 ${off}쪽)</span>` : ''}`;
    $('#pw-sel-none').disabled = !selected.size;
    $('#pw-sel-all').disabled = !n;

    // 페이지 편집 버튼
    $('#pw-rot-l').disabled = $('#pw-rot-r').disabled = !n;
    $('#pw-move-l').disabled = $('#pw-move-r').disabled = $('#pw-del').disabled = !sel.length;
    $('#pw-undo').disabled = !undoStack.length;
    $('#pw-redo').disabled = !redoStack.length;

    // 병합
    const one = srcIds.size === 1 ? srcById.get([...srcIds][0]) : null;
    $('#pw-merge-name').placeholder = one ? `${one.base}${one.kind === 'pdf' ? '_edited' : ''}.pdf` : 'merged.pdf';
    const hasImg = ls.some((p) => srcOf(p).kind === 'image');
    $$('.pw-imgsize-wrap').forEach((el) => { el.hidden = !hasImg; });
    $('#pw-merge-run .lbl').textContent = srcIds.size > 1 ? '병합해서 저장' : 'PDF로 저장';
    $('#pw-merge-run').disabled = !n;
    $('#pw-merge-status').textContent = n ? `파일 ${srcIds.size}개 · ${n}쪽` : '';

    // 분할
    if (!splitCustom && (force || document.activeElement !== splitInput)) {
      const pos = new Map(ls.map((p, i) => [p.uid, i + 1]));
      const groups = cutGroups(ls);
      splitInput.value = groups.length > 1
        ? groups.map((g) => { const a = pos.get(g[0].uid), b = pos.get(g[g.length - 1].uid); return a === b ? `${a}` : `${a}-${b}`; }).join(', ')
        : '';
    }
    const st = $('#pw-split-status');
    try {
      const groups = splitGroups();
      st.textContent = n ? (groups.length > 1 ? `${groups.length}개 파일로 나눔` : '자를 곳을 고르세요') : '';
      st.classList.remove('err');
      $('#pw-split-run').disabled = groups.length < 2;
    } catch (e) {
      st.textContent = e.userMessage || '범위를 확인하세요';
      st.classList.add('err');
      $('#pw-split-run').disabled = true;
    }

    // 추출
    if (force || document.activeElement !== extInput) {
      const idx = [];
      ls.forEach((p, i) => { if (selected.has(p.uid)) idx.push(i); });
      extInput.value = U.formatPageList(idx);
      $('#pw-ext-status').classList.remove('err');
      $('#pw-ext-status').textContent = '';
    }
    $('#pw-ext-run .lbl').textContent = sel.length ? `선택한 ${sel.length}쪽 추출` : '추출할 페이지를 선택하세요';
    $('#pw-ext-run').disabled = !sel.length;

    // 이미지로
    $('#pw-img-status').textContent = n ? (sel.length ? `선택한 ${sel.length}쪽` : `전체 ${n}쪽`) : '';
    $('#pw-img-run').disabled = !n;

    // 암호 걸기
    $('#pw-prot-name').placeholder = `${one ? one.base : 'merged'}_protected.pdf`;
    const pw1 = $('#pw-pw1').value;
    const pw2 = $('#pw-pw2').value;
    const pst = $('#pw-prot-status');
    let msg = '';
    let bad = false;
    if (!n) msg = '';
    else if (!pw1) msg = '열기 암호를 입력하세요';
    else if (!pw2) msg = '확인용으로 한 번 더 입력하세요';
    else if (pw1 !== pw2) { msg = '암호가 서로 다릅니다'; bad = true; }
    else msg = `${n}쪽 · AES-256${[...pw1].length < 8 ? ' · 짧은 암호 · 8자 이상 권장' : ''}`;
    pst.textContent = msg;
    pst.classList.toggle('err', bad);
    $('#pw-prot-run').disabled = !n || !pw1 || pw1 !== pw2;

    // 암호 풀기
    const ulT = unlockTargets();
    const ulLocked = lockedLeft().length;
    const ust = $('#pw-ul-status');
    ust.classList.remove('err');
    if (ulMsg) { ust.textContent = ulMsg.text; ust.classList.toggle('err', !!ulMsg.err); }
    else if (ulLocked) ust.textContent = `암호를 입력하세요 · ${ulLocked}개 잠김`;
    else if (ulT.length) ust.textContent = `${ulT.length}개 파일 · 암호 해제됨`;
    else ust.textContent = sources.some((s) => !s.removed) ? '암호가 걸린 PDF가 없습니다' : '';
    $('#pw-ul-name').placeholder = ulT.length > 1 ? 'unlocked.zip' : ulT.length ? `${ulT[0].base}_unlocked.pdf` : 'unlocked.pdf';
    $('#pw-ul-run .lbl').textContent = ulT.length > 1 ? `${ulT.length}개 암호 풀어 저장` : '암호 풀어 저장';
    $('#pw-ul-run').disabled = !ulT.length;
    $('#pw-ul-open').disabled = !ulLocked;

    // 문서로 변환
    $('#pw-conv-name').placeholder = `${one ? one.base : 'merged'}.${convFmt}`;
    $('#pw-conv-status').textContent = n ? (sel.length ? `선택한 ${sel.length}쪽` : `전체 ${n}쪽`) : '';
    $('#pw-conv-run').disabled = !n;
  }

  /* ======================= 페이지 편집 ======================= */
  const selectedLive = () => live().filter((p) => selected.has(p.uid));

  function rotate(delta) {
    const targets = selected.size ? selectedLive() : live();
    if (!targets.length) return;
    commit();
    targets.forEach((p) => { p.rot = norm(p.rot + delta); });
    render();
  }
  function deleteSelected() {
    const del = new Set(selectedLive().map((p) => p.uid));
    if (!del.size) return;
    commit();
    pages = pages.filter((p) => !del.has(p.uid));
    selected.clear();
    render();
    U.toast(`${del.size}쪽을 삭제했습니다 · Ctrl+Z로 되돌리기`);
  }
  function moveSelected(dir) {
    if (!selected.size) return;
    const arr = pages.slice();
    if (dir < 0) {
      for (let i = 1; i < arr.length; i++) {
        if (selected.has(arr[i].uid) && !selected.has(arr[i - 1].uid)) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
      }
    } else {
      for (let i = arr.length - 2; i >= 0; i--) {
        if (selected.has(arr[i].uid) && !selected.has(arr[i + 1].uid)) [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
      }
    }
    if (arr.every((p, i) => p === pages[i])) return;
    commit();
    pages = arr;
    markCustom();
    render();
    const first = pages.find((p) => selected.has(p.uid));
    cards.get(first?.uid)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function selectAll() { live().forEach((p) => selected.add(p.uid)); renderSelection(); }
  function clearSelection() { selected.clear(); renderSelection(); }

  $('#pw-rot-l').addEventListener('click', () => rotate(-90));
  $('#pw-rot-r').addEventListener('click', () => rotate(90));
  $('#pw-move-l').addEventListener('click', () => moveSelected(-1));
  $('#pw-move-r').addEventListener('click', () => moveSelected(1));
  $('#pw-del').addEventListener('click', deleteSelected);
  $('#pw-undo').addEventListener('click', undo);
  $('#pw-redo').addEventListener('click', redo);
  $('#pw-sel-all').addEventListener('click', selectAll);
  $('#pw-sel-none').addEventListener('click', clearSelection);

  document.addEventListener('keydown', (e) => {
    if (!pages.length || document.querySelector('.modal-backdrop') || lbOpen()) return;
    if (typing(e.target)) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) { e.preventDefault(); deleteSelected(); }
    else if (mod && k === 'a') { e.preventDefault(); selectAll(); }
    else if (e.key === 'Escape' && selected.size) clearSelection();
    else if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (!mod && !e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); stepPreview(-1); }
    else if (!mod && !e.altKey && e.key === 'ArrowRight') { e.preventDefault(); stepPreview(1); }
    else if (!mod && !e.altKey && e.key === 'Enter' && pvUid != null && !e.target.closest?.('button, a, summary')) {
      e.preventDefault();
      openLightbox(pvUid);
    }
  });

  /* ======================= 선택 · 드래그 ======================= */
  function clickSelect(uid, e) {
    const p = pageByUid(uid);
    if (!p) return;
    showPage(uid);
    if (!isLive(p)) return;
    const mod = e.ctrlKey || e.metaKey;
    const ls = live();
    if (e.shiftKey && anchor != null && ls.some((x) => x.uid === anchor)) {
      const a = ls.findIndex((x) => x.uid === anchor);
      const b = ls.findIndex((x) => x.uid === uid);
      if (!mod) selected.clear();
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) selected.add(ls[i].uid);
    } else if (mod) {
      if (selected.has(uid)) selected.delete(uid); else selected.add(uid);
      anchor = uid;
    } else {
      selected.clear();
      selected.add(uid);
      anchor = uid;
    }
    renderSelection();
  }
  function toggleSelect(uid) {
    const p = pageByUid(uid);
    if (!p) return;
    showPage(uid);
    if (!isLive(p)) return;
    if (selected.has(uid)) selected.delete(uid); else selected.add(uid);
    anchor = uid;
    renderSelection();
  }

  let press = null; // { uid, x, y, e, dragging }
  let box = null; // 드래그 선택 { x0, y0, base:Set, rects, moved }
  let drag = null; // { moving:Set, rects, ghost, target }
  let lastPointer = { x: 0, y: 0, type: 'mouse' };
  let scrollRaf = 0;

  const docXY = (e) => ({ x: e.clientX + window.scrollX, y: e.clientY + window.scrollY });
  const cardRects = (filter) => {
    const out = [];
    pages.forEach((p, idx) => {
      if (filter && !filter(p)) return;
      const r = cards.get(p.uid)?.getBoundingClientRect();
      if (!r) return;
      out.push({ uid: p.uid, idx, l: r.left + window.scrollX, t: r.top + window.scrollY, r: r.right + window.scrollX, b: r.bottom + window.scrollY });
    });
    return out;
  };

  stage.addEventListener('pointerdown', (e) => {
    lastPointer.type = e.pointerType;
    if (e.button !== 0 || e.pointerType === 'touch') return; // 터치는 click 에서 처리 (스크롤 유지)
    if (e.target.closest('.pw-check, .pw-cut')) return;
    const card = e.target.closest('.pw-card');
    const p = card && pageByUid(Number(card.dataset.uid));
    e.preventDefault(); // 글자 선택 방지
    // 입력칸에 포커스가 남아 있으면 선택 결과가 입력칸에 반영되지 않으므로 해제
    if (document.activeElement?.matches?.('input, select, textarea')) document.activeElement.blur();
    if (p && isLive(p)) {
      press = { uid: p.uid, ...docXY(e), e, dragging: false };
    } else if (p) {
      showPage(p.uid); // 빠진 파일의 페이지는 보기만
    } else {
      const additive = e.ctrlKey || e.metaKey || e.shiftKey;
      const start = docXY(e);
      box = { x0: start.x, y0: start.y, base: additive ? new Set(selected) : new Set(), rects: cardRects(isLive), moved: false, additive };
    }
    lastPointer = { x: e.clientX, y: e.clientY, type: e.pointerType };
  });

  window.addEventListener('pointermove', (e) => {
    if (!press && !box) return;
    lastPointer = { x: e.clientX, y: e.clientY, type: e.pointerType };
    const cur = docXY(e);
    if (press && !press.dragging && Math.hypot(cur.x - press.x, cur.y - press.y) > 6) startDrag();
    update();
    autoScroll();
  });

  window.addEventListener('pointerup', () => {
    cancelAnimationFrame(scrollRaf);
    scrollRaf = 0;
    if (press) {
      if (press.dragging) endDrag(); else clickSelect(press.uid, press.e);
      press = null;
    }
    if (box) {
      if (!box.moved && !box.additive) clearSelection();
      marquee.hidden = true;
      box = null;
    }
  });
  window.addEventListener('pointercancel', () => {
    if (drag) { cleanupDrag(); render(); }
    press = null;
    if (box) { marquee.hidden = true; box = null; }
  });

  /** 포인터 위치에 맞춰 드래그 선택 / 끌어 옮기기 표시를 갱신 */
  function update() {
    const cur = { x: lastPointer.x + window.scrollX, y: lastPointer.y + window.scrollY };
    if (box) {
      const l = Math.min(box.x0, cur.x), r = Math.max(box.x0, cur.x);
      const t = Math.min(box.y0, cur.y), b = Math.max(box.y0, cur.y);
      if (!box.moved && r - l < 4 && b - t < 4) return;
      box.moved = true;
      const sr = stage.getBoundingClientRect();
      const ox = sr.left + window.scrollX, oy = sr.top + window.scrollY;
      Object.assign(marquee.style, { left: `${l - ox}px`, top: `${t - oy}px`, width: `${r - l}px`, height: `${b - t}px` });
      marquee.hidden = false;
      selected.clear();
      box.base.forEach((u) => selected.add(u));
      box.rects.forEach((c) => { if (c.l < r && c.r > l && c.t < b && c.b > t) selected.add(c.uid); });
      renderSelection();
    }
    if (drag) {
      drag.ghost.style.transform = `translate(${lastPointer.x + 14}px, ${lastPointer.y + 14}px)`;
      const tgt = dropTarget(cur.x, cur.y);
      drag.target = tgt;
      if (!tgt) { insertBar.hidden = true; return; }
      const sr = stage.getBoundingClientRect();
      Object.assign(insertBar.style, {
        left: `${tgt.x - (sr.left + window.scrollX) - 1.5}px`,
        top: `${tgt.t - (sr.top + window.scrollY)}px`,
        height: `${tgt.b - tgt.t}px`,
      });
      insertBar.hidden = false;
    }
  }

  function startDrag() {
    press.dragging = true;
    if (!selected.has(press.uid)) { selected.clear(); selected.add(press.uid); anchor = press.uid; renderSelection(); }
    const moving = new Set(selectedLive().map((p) => p.uid));
    const ghost = document.createElement('div');
    ghost.className = 'pw-ghost';
    ghost.textContent = `${moving.size}쪽 이동`;
    document.body.appendChild(ghost);
    moving.forEach((u) => cards.get(u)?.classList.add('is-dragging'));
    document.documentElement.classList.add('pw-dragging');
    drag = { moving, rects: cardRects(), ghost, target: null };
  }

  function dropTarget(px, py) {
    let best = null, bestD = Infinity;
    for (const it of drag.rects) {
      const cx = (it.l + it.r) / 2, cy = (it.t + it.b) / 2;
      const inRow = py >= it.t - GAP_Y / 2 && py <= it.b + GAP_Y / 2;
      const d = inRow ? Math.abs(px - cx) : 1e6 + Math.hypot(px - cx, py - cy);
      if (d < bestD) { bestD = d; best = it; }
    }
    if (!best) return null;
    const after = px > (best.l + best.r) / 2;
    return { idx: best.idx + (after ? 1 : 0), x: after ? best.r + GAP_X / 2 : best.l - GAP_X / 2, t: best.t, b: best.b };
  }

  function cleanupDrag() {
    drag.ghost.remove();
    drag.moving.forEach((u) => cards.get(u)?.classList.remove('is-dragging'));
    document.documentElement.classList.remove('pw-dragging');
    insertBar.hidden = true;
    drag = null;
  }

  function endDrag() {
    const { moving, target } = drag;
    cleanupDrag();
    if (!target) return;
    const movingPages = pages.filter((p) => moving.has(p.uid));
    const rest = pages.filter((p) => !moving.has(p.uid));
    const at = pages.slice(0, target.idx).filter((p) => !moving.has(p.uid)).length;
    rest.splice(at, 0, ...movingPages);
    if (rest.every((p, i) => p === pages[i])) return;
    commit();
    pages = rest;
    markCustom();
    render();
  }

  /** 드래그 중 화면 위·아래 가장자리에 가면 자동 스크롤 */
  function autoScroll() {
    if (scrollRaf || (!drag && !box)) return;
    const step = () => {
      scrollRaf = 0;
      if (!drag && !(box && box.moved)) return;
      const top = Math.max(60, toolbar.getBoundingClientRect().bottom) + 30;
      const bottom = window.innerHeight - 40;
      let dy = 0;
      if (lastPointer.y < top) dy = -Math.min(24, (top - lastPointer.y) / 2 + 4);
      else if (lastPointer.y > bottom) dy = Math.min(24, (lastPointer.y - bottom) / 2 + 4);
      if (!dy) return;
      window.scrollBy(0, dy);
      update();
      scrollRaf = requestAnimationFrame(step);
    };
    scrollRaf = requestAnimationFrame(step);
  }

  stage.addEventListener('dblclick', (e) => {
    const card = e.target.closest('.pw-card');
    if (!card || e.target.closest('.pw-check, .pw-cut')) return;
    openLightbox(Number(card.dataset.uid));
  });
  stage.addEventListener('click', (e) => {
    const card = e.target.closest('.pw-card');
    if (!card) return;
    const uid = Number(card.dataset.uid);
    if (e.target.closest('.pw-cut')) {
      if (cuts.has(uid)) cuts.delete(uid); else cuts.add(uid);
      splitCustom = false;
      render();
    } else if (e.target.closest('.pw-check') || lastPointer.type === 'touch') {
      toggleSelect(uid);
    }
  });

  /* ======================= 분할 ======================= */
  function splitGroups() {
    const ls = live();
    if (!splitCustom) return cutGroups(ls);
    const text = splitInput.value.trim();
    if (!text) return [ls];
    return U.parseRangeGroups(text, ls.length).map((g) => g.map((i) => ls[i]));
  }
  function setCutsEvery(test) {
    const ls = live();
    ls.forEach((p) => cuts.delete(p.uid));
    ls.forEach((p, i) => { if (i < ls.length - 1 && test(p, i, ls)) cuts.add(p.uid); });
    splitCustom = false;
    render();
  }
  $('#pw-split-n-apply').addEventListener('click', () => {
    const n = Math.max(1, Math.floor(Number($('#pw-split-n').value) || 1));
    setCutsEvery((p, i) => (i + 1) % n === 0);
  });
  $('#pw-split-n').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#pw-split-n-apply').click(); });
  $('#pw-split-each').addEventListener('click', () => setCutsEvery(() => true));
  $('#pw-split-file').addEventListener('click', () => setCutsEvery((p, i, ls) => ls[i + 1].src !== p.src));
  $('#pw-split-reset').addEventListener('click', () => { splitInput.value = ''; setCutsEvery(() => false); });

  // 범위 입력 ↔ 자르기 표시 동기화
  splitInput.addEventListener('input', () => {
    const ls = live();
    const text = splitInput.value.trim();
    ls.forEach((p) => cuts.delete(p.uid));
    splitCustom = false;
    if (text) {
      try {
        const groups = U.parseRangeGroups(text, ls.length);
        const flat = groups.flat();
        const partition = flat.length === ls.length && flat.every((v, i) => v === i);
        if (partition) groups.slice(0, -1).forEach((g) => cuts.add(ls[g[g.length - 1]].uid));
        else splitCustom = true;
      } catch {
        splitCustom = true; // 오류 메시지는 renderStatus 에서 표시
      }
    }
    render();
  });
  splitInput.addEventListener('blur', () => renderStatus(true));

  /* ======================= 추출 범위 입력 ======================= */
  extInput.addEventListener('input', () => {
    const ls = live();
    const text = extInput.value.trim();
    const st = $('#pw-ext-status');
    try {
      const idx = text ? U.parsePageList(text, ls.length) : [];
      selected.clear();
      idx.forEach((i) => selected.add(ls[i].uid));
      st.textContent = '';
      st.classList.remove('err');
    } catch (e) {
      st.textContent = e.userMessage || '범위를 확인하세요';
      st.classList.add('err');
    }
    renderSelection();
  });
  extInput.addEventListener('blur', () => renderStatus(true));

  /* ======================= PDF 만들기 ======================= */
  /** JPEG EXIF 방향값 (1 = 정방향) */
  function jpegOrientation(buf) {
    try {
      const v = new DataView(buf);
      if (v.getUint16(0) !== 0xffd8) return 1;
      let off = 2;
      while (off + 4 < v.byteLength) {
        const marker = v.getUint16(off);
        off += 2;
        if (marker === 0xffe1 && v.getUint32(off + 2) === 0x45786966) {
          const tiff = off + 8;
          const le = v.getUint16(tiff) === 0x4949;
          const ifd = tiff + v.getUint32(tiff + 4, le);
          const n = v.getUint16(ifd, le);
          for (let k = 0; k < n; k++) {
            const e = ifd + 2 + k * 12;
            if (v.getUint16(e, le) === 0x0112) return v.getUint16(e + 8, le);
          }
          return 1;
        }
        if ((marker & 0xff00) !== 0xff00) return 1;
        off += v.getUint16(off);
      }
    } catch { /* 형식이 이상하면 무시 */ }
    return 1;
  }

  /** 이미지 → PDF 에 넣기. JPG/PNG 는 원본 그대로, 그 외(또는 회전 정보가 있는 JPG)는 캔버스로 변환 */
  async function embedImage(out, s) {
    const buf = await s.file.arrayBuffer();
    const type = s.file.type;
    try {
      if (type === 'image/png') return await out.embedPng(buf);
      if (type === 'image/jpeg' && jpegOrientation(buf) <= 1) return await out.embedJpg(buf);
    } catch { /* 특이한 인코딩이면 아래에서 변환 */ }
    const img = await U.loadImage(s.file);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    const isJpeg = type === 'image/jpeg';
    const blob = await U.canvasToBlob(c, isJpeg ? 'image/jpeg' : 'image/png', 0.92);
    c.width = c.height = 0;
    const bytes = await blob.arrayBuffer();
    return isJpeg ? out.embedJpg(bytes) : out.embedPng(bytes);
  }

  function addImagePage(out, image, sizeMode, rot) {
    let W, H, scale;
    if (sizeMode === 'fit') {
      scale = 0.75; // 96dpi 기준 (1px = 0.75pt)
      W = image.width * scale;
      H = image.height * scale;
    } else {
      [W, H] = A4;
      if (sizeMode === 'a4auto' && image.width > image.height) [W, H] = [H, W];
      scale = Math.min((W - A4_MARGIN * 2) / image.width, (H - A4_MARGIN * 2) / image.height);
    }
    const w = image.width * scale, h = image.height * scale;
    const page = out.addPage([W, H]);
    page.drawImage(image, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
    if (rot) page.setRotation(degrees(rot));
  }

  /**
   * 페이지 목록(화면 순서) → 새 PDF 문서.
   * 원본(암호를 푼 PDF 포함)을 그대로 저장하지 않고 항상 새 문서에 페이지를 복사하므로
   * 결과에는 원본의 암호·권한 정보가 남지 않습니다.
   */
  /**
   * 진행률 구간 나누기: 전체 진행 카드(p)의 [a, b] 구간을 0~1 로 쓰는 함수.
   * f 가 null 이면 구간 시작에 머물고 설명만 바꿈.
   */
  const span = (p, a, b) => (f, label) => { if (p) p.set(f == null ? a : a + (b - a) * Math.max(0, Math.min(1, f)), label); };

  async function buildDoc(list, step) {
    const out = await PDFDocument.create();
    const sizeMode = $('#pw-imgsize').value;
    const need = new Map();
    list.forEach((p) => {
      const s = srcOf(p);
      if (s.kind !== 'pdf') return;
      if (!need.has(s.id)) need.set(s.id, []);
      need.get(s.id).push(p.index);
    });
    const total = list.length;
    let done = 0;
    const copied = new Map();
    for (const [sid, idxs] of need) {
      step?.(done / total, `페이지 복사 중 · ${srcById.get(sid).name}`);
      copied.set(sid, await out.copyPages(srcById.get(sid).lib, idxs));
      done += idxs.length * 0.6;
      await yieldUI();
    }
    const used = new Map();
    const embeds = new Map();
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const s = srcOf(p);
      if (s.kind === 'pdf') {
        const k = used.get(s.id) || 0;
        used.set(s.id, k + 1);
        const pg = copied.get(s.id)[k];
        pg.setRotation(degrees(norm(pg.getRotation().angle + p.rot)));
        out.addPage(pg);
        done += 0.4;
      } else {
        step?.(done / total, `이미지 넣는 중 · ${s.name}`);
        if (!embeds.has(s.id)) embeds.set(s.id, await embedImage(out, s));
        addImagePage(out, embeds.get(s.id), sizeMode, p.rot);
        done += 1;
        await yieldUI();
      }
      if (i % 25 === 24) { step?.(done / total, `${i + 1}/${total}쪽 정리 중`); await yieldUI(); }
    }
    out.setProducer('Utility');
    out.setCreator('Utility');
    return out;
  }
  /** 페이지 목록 → PDF 바이트. step: 진행 함수 (만들기 0~85%, 파일 쓰기 85~100%) */
  async function buildPdf(list, step) {
    const doc = await buildDoc(list, step && ((f, l) => step(f * 0.85, l)));
    step?.(0.85, 'PDF 파일 쓰는 중');
    return doc.save({ objectsPerTick: 200 });
  }

  const pdfName = (name) => (/\.pdf$/i.test(name) ? name : `${name}.pdf`);
  async function zipAndDownload(files, zipName, step) {
    const zip = new JSZip();
    files.forEach((f) => zip.file(f.name, f.data));
    const blob = await zip.generateAsync({ type: 'blob' }, (m) => step?.(m.percent / 100, `ZIP 묶는 중 · ${Math.round(m.percent)}%`));
    U.download(blob, zipName, 'application/zip');
  }

  // 병합 / 저장
  const mergeBtn = $('#pw-merge-run');
  mergeBtn.addEventListener('click', () => U.busy(mergeBtn, async () => {
    const ls = live();
    if (!ls.length) U.fail('저장할 페이지가 없습니다');
    const name = pdfName(safeName($('#pw-merge-name').value) || $('#pw-merge-name').placeholder);
    const data = await U.withProgress(new Set(ls.map((p) => p.src)).size > 1 ? 'PDF 병합' : 'PDF 저장', async (p) => {
      const bytes = await buildPdf(ls, span(p, 0, 1));
      U.download(bytes, name, 'application/pdf');
      return bytes;
    }, { doneText: (d) => `${name} · ${ls.length}쪽 · ${U.fmtBytes(d.length)}` });
    U.toast(`${name} 저장 · ${ls.length}쪽 · ${U.fmtBytes(data.length)}`, 'ok');
  }));

  // 분할
  const splitBtn = $('#pw-split-run');
  splitBtn.addEventListener('click', () => U.busy(splitBtn, async () => {
    const groups = splitGroups();
    if (groups.length < 2) U.fail('자를 곳을 하나 이상 고르세요');
    const ls = live();
    const pos = new Map(ls.map((p, i) => [p.uid, i + 1]));
    const base = safeName(outBase());
    const separate = $('#pw-split-separate').checked;
    const files = await U.withProgress('PDF 분할', async (p) => {
      const out = [];
      const end = separate ? 1 : 0.9;
      for (let g = 0; g < groups.length; g++) {
        const grp = groups[g];
        const a = pos.get(grp[0].uid), b = pos.get(grp[grp.length - 1].uid);
        const sub = span(p, (g / groups.length) * end, ((g + 1) / groups.length) * end);
        sub(0, `${g + 1}/${groups.length}번째 파일 만드는 중`);
        out.push({ name: `${base}_${a === b ? a : `${a}-${b}`}.pdf`, data: await buildPdf(grp, (f) => sub(f)) });
        await yieldUI();
      }
      // 이름이 겹치면 번호 붙이기 (직접 입력한 범위가 겹칠 때)
      const seen = new Map();
      out.forEach((f) => {
        const n = seen.get(f.name) || 0;
        seen.set(f.name, n + 1);
        if (n) f.name = f.name.replace(/\.pdf$/, `_${n + 1}.pdf`);
      });
      if (separate) {
        for (const f of out) { U.download(f.data, f.name, 'application/pdf'); await new Promise((r) => setTimeout(r, 250)); }
      } else {
        await zipAndDownload(out, `${base}_split.zip`, span(p, 0.9, 1));
      }
      return out;
    }, { doneText: (out) => `${out.length}개 파일로 나눴습니다` });
    renderStatus();
    U.toast(`${files.length}개 파일로 나눴습니다`, 'ok');
  }));

  // 페이지 추출
  const extBtn = $('#pw-ext-run');
  extBtn.addEventListener('click', () => U.busy(extBtn, async () => {
    const ls = live();
    const sel = ls.filter((p) => selected.has(p.uid));
    if (!sel.length) U.fail('추출할 페이지를 선택하세요');
    const base = safeName(outBase());
    await U.withProgress('페이지 추출', async (p) => {
      if ($('#pw-ext-separate').checked && sel.length > 1) {
        const pad = String(ls.length).length;
        const files = [];
        for (let i = 0; i < sel.length; i++) {
          const pg = sel[i];
          const n = String(ls.indexOf(pg) + 1).padStart(pad, '0');
          span(p, 0, 0.9)(i / sel.length, `${i + 1}/${sel.length}쪽 만드는 중`);
          files.push({ name: `${base}_${n}.pdf`, data: await buildPdf([pg]) });
          if (i % 5 === 4) await yieldUI();
        }
        await zipAndDownload(files, `${base}_pages.zip`, span(p, 0.9, 1));
      } else {
        const data = await buildPdf(sel, span(p, 0, 1));
        U.download(data, `${base}_extract.pdf`, 'application/pdf');
      }
    }, { doneText: `${sel.length}쪽을 추출했습니다` });
    U.toast(`${sel.length}쪽을 추출했습니다`, 'ok');
  }));

  /* ======================= 암호 걸기 ======================= */
  const pw1 = $('#pw-pw1');
  const pw2 = $('#pw-pw2');
  const perm = $('#pw-perm');
  [pw1, pw2].forEach((el) => el.addEventListener('input', () => renderStatus()));
  $('#pw-pw-eye').addEventListener('click', (e) => {
    const show = pw1.type === 'password';
    pw1.type = pw2.type = show ? 'text' : 'password';
    e.currentTarget.setAttribute('aria-pressed', String(show));
    e.currentTarget.classList.toggle('on', show);
  });
  pw2.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('#pw-prot-run').disabled) $('#pw-prot-run').click(); });
  // 권한 설정 팝업: 바깥을 누르면 닫힘
  document.addEventListener('pointerdown', (e) => { if (perm.open && !perm.contains(e.target)) perm.open = false; });
  perm.addEventListener('keydown', (e) => { if (e.key === 'Escape') { perm.open = false; $('summary', perm).focus(); } });

  /** 권한 암호를 비워 두면 쓰는 임의의 강한 암호 (아무에게도 알려지지 않음) */
  const randomPassword = () => {
    const b = crypto.getRandomValues(new Uint8Array(24));
    return btoa(String.fromCharCode(...b)).replace(/[+/=]/g, '');
  };

  const protBtn = $('#pw-prot-run');
  protBtn.addEventListener('click', () => U.busy(protBtn, async () => {
    const ls = live();
    if (!ls.length) U.fail('저장할 페이지가 없습니다');
    const userPassword = pw1.value;
    if (!userPassword) U.fail('열기 암호를 입력하세요');
    if (userPassword !== pw2.value) U.fail('암호가 서로 다릅니다');
    if (!window.crypto?.subtle) U.fail('암호 걸기는 보안 연결(HTTPS)에서만 사용할 수 있습니다');
    const ownerPassword = $('#pw-owner').value || randomPassword();
    const edit = $('#pw-allow-edit').checked;
    const permissions = {
      printing: $('#pw-allow-print').checked ? 'highResolution' : false,
      copying: $('#pw-allow-copy').checked,
      contentAccessibility: true,
      modifying: edit,
      annotating: edit,
      fillingForms: edit,
      documentAssembly: edit,
    };
    const name = pdfName(safeName($('#pw-prot-name').value) || $('#pw-prot-name').placeholder);
    await U.withProgress('암호 걸어 저장', async (p) => {
      const out = await buildDoc(ls, span(p, 0, 0.7));
      p.set(0.7, '암호화하는 중 (AES-256)');
      await yieldUI();
      out.encrypt({ userPassword, ownerPassword, permissions });
      const data = await out.save({ objectsPerTick: 200 });
      U.download(data, name, 'application/pdf');
    }, { doneText: `${name} · 암호 설정됨` });
    U.toast(`${name} 저장 · 암호 설정됨 · ${ls.length}쪽`, 'ok');
  }));

  /* ======================= 암호 풀기 ======================= */
  /*
   * 암호(또는 인쇄·복사 같은 권한 제한)가 걸려 있던 PDF 를 암호 없는 PDF 로 저장합니다.
   * 페이지를 건드리지 않았으면 원본 문서를 그대로 다시 열어 암호 정보만 없애므로
   * 책갈피·링크·양식·문서 정보가 그대로 남습니다. 회전·삭제·순서 변경을 했다면 보이는 그대로 저장합니다.
   */
  const ulPw = $('#pw-ul-pw');
  let ulMsg = null; // 암호 풀기 상태 문구 { text, err } (다음 입력 전까지 표시)
  const lockedLeft = () => sources.filter((s) => !s.removed && s.locked);
  const unlockTargets = () => sources
    .filter((s) => !s.removed && s.decrypted && s.include && pages.some((p) => p.src === s.id))
    .sort((a, b) => pages.findIndex((p) => p.src === a.id) - pages.findIndex((p) => p.src === b.id));

  $('#pw-ul-eye').addEventListener('click', (e) => {
    const show = ulPw.type === 'password';
    ulPw.type = show ? 'text' : 'password';
    e.currentTarget.setAttribute('aria-pressed', String(show));
    e.currentTarget.classList.toggle('on', show);
  });
  ulPw.addEventListener('input', () => { if (ulMsg) { ulMsg = null; renderStatus(); } });
  $('#pw-ul-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const list = lockedLeft();
    const password = ulPw.value;
    if (!list.length) return;
    if (!password) { ulMsg = { text: '암호를 입력하세요', err: true }; renderStatus(); ulPw.focus(); return; }
    const btn = $('#pw-ul-open');
    await U.busy(btn, async () => {
      for (const s of list) await unlock(s, password, { quiet: true });
    });
    const opened = list.filter((s) => !s.locked).length;
    const left = list.length - opened;
    if (!opened) ulMsg = { text: '암호가 맞지 않습니다', err: true };
    else ulMsg = { text: left ? `${opened}개 열림 · ${left}개는 다른 암호가 필요합니다` : `${opened}개 열림 · 저장할 수 있습니다` };
    if (opened) { ulPw.value = ''; U.toast(`${opened}개 파일의 암호를 풀었습니다`, 'ok'); }
    renderStatus();
    if (!opened || left) { ulPw.focus(); ulPw.select(); }
  });

  /**
   * 복호화해 연 문서에서 암호 흔적을 없애고 빠진 정보를 되살림.
   * - 암호 사전(/Filter /Standard …) 객체와 트레일러의 /Encrypt 참조 삭제
   * - 옛 교차 참조 스트림(/Type /XRef)은 저장할 때 새로 만들어지므로 삭제 (암호 참조가 들어 있음)
   * - pdf-lib(cantoo)이 교차 참조 스트림을 쓰는 PDF 를 복호화하면 트레일러의 /Info(제목·작성자 등) 참조를
   *   놓치는 경우가 있어, 원본 바이트의 트레일러에서 찾아 다시 연결
   */
  function stripEncryption(doc, raw) {
    const { PDFDict, PDFName, PDFRef, PDFRawStream, PDFInvalidObject } = PDFLib;
    const ctx = doc.context;
    delete ctx.trailerInfo.Encrypt;
    const FILTER = PDFName.of('Filter'), STANDARD = PDFName.of('Standard'), TYPE = PDFName.of('Type'), XREF = PDFName.of('XRef');
    const ascii = new TextDecoder('latin1');
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      const dict = obj instanceof PDFDict ? obj : obj instanceof PDFRawStream ? obj.dict : null;
      if (dict && dict.get(FILTER) === STANDARD && dict.has(PDFName.of('O')) && dict.has(PDFName.of('U'))) ctx.delete(ref);
      else if (dict && obj instanceof PDFRawStream && dict.get(TYPE) === XREF) ctx.delete(ref);
      else if (PDFInvalidObject && obj instanceof PDFInvalidObject && /\/Type\s*\/XRef/.test(ascii.decode(obj.data.subarray(0, 400)))) ctx.delete(ref);
    }
    if (!(ctx.lookup(ctx.trailerInfo.Info) instanceof PDFDict) && raw) {
      // 파일 끝(최신 트레일러) → 앞부분(선형화 PDF 의 첫 트레일러) 순서로 /Info n g R 을 찾음
      const u8 = new Uint8Array(raw);
      const find = (part) => { let m = null; for (const x of ascii.decode(part).matchAll(/\/Info\s+(\d+)\s+(\d+)\s+R/g)) m = x; return m; };
      const m = find(u8.subarray(Math.max(0, u8.length - 262144))) || find(u8.subarray(0, 65536));
      if (m) {
        const ref = PDFRef.of(Number(m[1]), Number(m[2]));
        if (ctx.lookup(ref) instanceof PDFDict) ctx.trailerInfo.Info = ref;
      }
    }
  }

  /** 암호를 푼 PDF 바이트 (step: 진행 함수) */
  async function unlockedBytes(s, step) {
    const own = pages.filter((p) => p.src === s.id);
    const pristine = own.length === s.count && own.every((p, i) => p.index === i && !p.rot);
    if (pristine && s.raw) {
      // 원본 그대로 (책갈피·링크·양식·문서 정보 유지). 문제가 생기면 아래의 '보이는 그대로' 방식으로
      try {
        step?.(0.05, '암호 푸는 중');
        const doc = await PDFDocument.load(s.raw, { password: s.password ?? '', updateMetadata: false });
        stripEncryption(doc, s.raw);
        await yieldUI();
        step?.(0.6, 'PDF 파일 쓰는 중');
        return await doc.save({ objectsPerTick: 200, updateFieldAppearances: false });
      } catch (e) {
        console.warn('원본 그대로 저장하지 못해 페이지를 복사해 저장합니다', e);
      }
    }
    return buildPdf(own, step);
  }

  const ulBtn = $('#pw-ul-run');
  ulBtn.addEventListener('click', () => U.busy(ulBtn, async () => {
    const targets = unlockTargets();
    if (!targets.length) U.fail(lockedLeft().length ? '먼저 암호를 입력해 PDF를 여세요' : '암호가 걸린 PDF를 올리세요');
    const multi = targets.length > 1;
    const typed = safeName($('#pw-ul-name').value);
    const files = await U.withProgress('암호 풀어 저장', async (p) => {
      const out = [];
      const end = multi ? 0.9 : 1;
      for (let i = 0; i < targets.length; i++) {
        const s = targets[i];
        const sub = span(p, (i / targets.length) * end, ((i + 1) / targets.length) * end);
        sub(0, `${i + 1}/${targets.length} · ${s.name}`);
        out.push({ name: `${safeName(s.base)}_unlocked.pdf`, data: await unlockedBytes(s, sub) });
        await yieldUI();
      }
      const seen = new Map();
      out.forEach((f) => {
        const n = seen.get(f.name) || 0;
        seen.set(f.name, n + 1);
        if (n) f.name = f.name.replace(/\.pdf$/, `_${n + 1}.pdf`);
      });
      if (!multi) U.download(out[0].data, typed ? pdfName(typed) : out[0].name, 'application/pdf');
      else await zipAndDownload(out, typed ? (/\.zip$/i.test(typed) ? typed : `${typed}.zip`) : 'unlocked.zip', span(p, 0.9, 1));
      return out;
    }, { doneText: (out) => (out.length > 1 ? `${out.length}개 파일 · 암호 없이 저장` : `${out[0].name} · 암호 없이 저장`) });
    ulMsg = null;
    renderStatus();
    U.toast(files.length > 1 ? `${files.length}개 파일을 암호 없이 저장했습니다` : '암호 없이 저장했습니다', 'ok');
  }));

  /* ======================= PDF → 이미지 ======================= */
  const fmtSel = $('#pw-img-fmt');
  const qInput = $('#pw-img-q');
  fmtSel.addEventListener('change', () => { $('#pw-img-q-wrap').hidden = fmtSel.value === 'image/png'; });
  qInput.addEventListener('input', () => { $('#pw-img-qv').textContent = qInput.value; });

  function rotatedCanvas(src, w, h, rot, white) {
    const r = norm(rot);
    const swap = r === 90 || r === 270;
    const c = document.createElement('canvas');
    c.width = swap ? h : w;
    c.height = swap ? w : h;
    const ctx = c.getContext('2d');
    if (white) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((r * Math.PI) / 180);
    ctx.drawImage(src, -w / 2, -h / 2, w, h);
    return c;
  }

  /**
   * 내보내기용 렌더링. intent 'print' 는 requestAnimationFrame 을 쓰지 않아
   * 다른 탭으로 옮겨 가도 변환이 멈추지 않습니다.
   */
  async function renderForExport(pdf, pageNo, scale, rotation) {
    const page = await pdf.getPage(pageNo);
    const vp = page.getViewport({ scale, rotation: norm(page.rotate + rotation) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, intent: 'print' }).promise;
    page.cleanup();
    return canvas;
  }

  const imgBtn = $('#pw-img-run');
  imgBtn.addEventListener('click', () => U.busy(imgBtn, async () => {
    const ls = live();
    const sel = ls.filter((p) => selected.has(p.uid));
    const targets = sel.length ? sel : ls;
    if (!targets.length) U.fail('변환할 페이지가 없습니다');
    const fmt = fmtSel.value;
    const q = fmt === 'image/png' ? undefined : Number(qInput.value) / 100;
    const dpi = Number($('#pw-img-dpi').value);
    const ext = U.extFor(fmt);
    const base = safeName(outBase());
    const pad = String(ls.length).length;
    const files = await U.withProgress('이미지로 저장', async (pr) => {
      const out = [];
      const end = targets.length > 1 ? 0.92 : 1;
      for (let k = 0; k < targets.length; k++) {
        span(pr, 0, end)(k / targets.length, `${k + 1}/${targets.length}쪽 그리는 중`);
        const p = targets[k];
        const s = srcOf(p);
        let c;
        if (s.kind === 'pdf') c = await renderForExport(s.pdf, p.index + 1, dpi / 72, p.rot);
        else c = rotatedCanvas(await U.loadImage(s.file), s.w, s.h, p.rot, fmt === 'image/jpeg');
        const blob = await U.canvasToBlob(c, fmt, q);
        c.width = c.height = 0;
        out.push({ name: `${base}_${String(ls.indexOf(p) + 1).padStart(pad, '0')}.${ext}`, data: blob });
        await yieldUI();
      }
      if (out.length === 1) U.download(out[0].data, out[0].name);
      else await zipAndDownload(out, `${base}_images.zip`, span(pr, 0.92, 1));
      return out;
    }, { doneText: (out) => `${out.length}장으로 저장했습니다` });
    renderStatus();
    U.toast(`${files.length}장으로 저장했습니다`, 'ok');
  }));

  /* ======================= 문서로 변환 (DOCX · HWPX) ======================= */
  /*
   * PDF 의 글자·이미지를 뽑아 편집할 수 있는 문서로 만듭니다 (페이지 모양 그대로가 아니라 내용 위주).
   * 흐름: 페이지마다 글자 → 줄 → 문단, 이미지 → 위치 순으로 '블록' 목록을 만들고 DOCX/HWPX 로 씁니다.
   */
  const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const HWPX_MIME = 'application/hwp+zip';

  /* #doc-builders-start — 아래 두 함수는 브라우저 객체를 쓰지 않는 순수 함수입니다.
     doc = { title, page:{w,h}(pt), margin(pt),
             pages:[{ blocks:[ {type:'p', align:'left'|'center', heading, runs:[{text,size,bold}]}
                             | {type:'img', data:Uint8Array, ext:'png'|'jpg', w, h(pt)} ] }] } */
  const xmlEsc = (s) => String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>';
  /** 이미지를 본문 영역 안에 들어가게 줄인 크기(pt) */
  const fitImage = (b, cw, ch) => {
    const k = Math.min(1, cw / b.w, (ch * 0.92) / b.h);
    return { w: Math.max(1, b.w * k), h: Math.max(1, b.h * k) };
  };

  /** Word(DOCX) 문서 → JSZip 객체 */
  function makeDocx(JSZipLib, doc) {
    const zip = new JSZipLib();
    const twip = (pt) => Math.round(pt * 20);
    const emu = (pt) => Math.round(pt * 12700);
    const { w: W, h: H } = doc.page;
    const M = doc.margin;
    const cw = W - 2 * M, ch = H - 2 * M;
    const rels = [];
    let imgNo = 0;
    const body = [];
    doc.pages.forEach((pg, pi) => {
      const blocks = pg.blocks.length ? pg.blocks : [{ type: 'p', runs: [] }];
      blocks.forEach((b, bi) => {
        const pPr = [];
        if (b.type === 'p' && b.heading) pPr.push('<w:keepNext/>');
        if (bi === 0 && pi > 0) pPr.push('<w:pageBreakBefore/>');
        pPr.push(b.type === 'p' && b.heading ? '<w:spacing w:before="120" w:after="120"/>' : '<w:spacing w:after="120"/>');
        if (b.type === 'img' || b.align === 'center') pPr.push('<w:jc w:val="center"/>');
        if (b.type === 'p' && b.heading) pPr.push('<w:outlineLvl w:val="0"/>');
        let inner = '';
        if (b.type === 'img') {
          imgNo++;
          const rid = `rIdImg${imgNo}`;
          const file = `image${imgNo}.${b.ext}`;
          zip.file(`word/media/${file}`, b.data);
          rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${file}"/>`);
          const { w, h } = fitImage(b, cw, ch);
          const cx = emu(w), cy = emu(h);
          inner = `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${imgNo}" name="그림 ${imgNo}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${imgNo}" name="${file}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
        } else {
          inner = (b.runs || []).filter((r) => r.text).map((r) => {
            const hp = Math.max(2, Math.round(r.size * 2));
            return `<w:r><w:rPr>${r.bold ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${hp}"/><w:szCs w:val="${hp}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(r.text)}</w:t></w:r>`;
          }).join('');
        }
        body.push(`<w:p><w:pPr>${pPr.join('')}</w:pPr>${inner}</w:p>`);
      });
    });
    const orient = W > H ? ' w:orient="landscape"' : '';
    const sect = `<w:sectPr><w:pgSz w:w="${twip(W)}" w:h="${twip(H)}"${orient}/><w:pgMar w:top="${twip(M)}" w:right="${twip(M)}" w:bottom="${twip(M)}" w:left="${twip(M)}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`;
    const NSW = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
    zip.file('[Content_Types].xml', `${XML_DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
    zip.file('_rels/.rels', `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
    zip.file('docProps/core.xml', `${XML_DECL}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEsc(doc.title || '')}</dc:title><dc:creator>Utility</dc:creator></cp:coreProperties>`);
    zip.file('word/_rels/document.xml.rels', `${XML_DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${rels.join('')}</Relationships>`);
    zip.file('word/styles.xml', `${XML_DECL}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="맑은 고딕" w:eastAsia="맑은 고딕" w:hAnsi="맑은 고딕" w:cs="맑은 고딕"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="288" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`);
    zip.file('word/document.xml', `${XML_DECL}<w:document ${NSW}><w:body>${body.join('')}${sect}</w:body></w:document>`);
    return zip;
  }

  /** 한글(HWPX, OWPML) 문서 → JSZip 객체. 한컴오피스 한글이 저장하는 구조를 따릅니다. */
  function makeHwpx(JSZipLib, doc) {
    const zip = new JSZipLib();
    const HU = (pt) => Math.round(pt * 100); // 1pt = 100 HWPUNIT
    const { w: W, h: H } = doc.page;
    const M = doc.margin;
    const cw = W - 2 * M, ch = H - 2 * M;
    const NS = 'xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hhs="http://www.hancom.co.kr/hwpml/2011/history" xmlns:hm="http://www.hancom.co.kr/hwpml/2011/master-page" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:ooxmlchart="http://www.hancom.co.kr/hwpml/2016/ooxmlchart" xmlns:hwpunitchar="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar" xmlns:epub="http://www.idpf.org/2007/ops" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"';
    const LANGS = ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'];
    const all7 = (v) => `hangul="${v}" latin="${v}" hanja="${v}" japanese="${v}" other="${v}" symbol="${v}" user="${v}"`;

    // 글자 모양: 크기·굵기 조합마다 하나 (0 = 기본 10pt)
    const chars = [{ height: 1000, bold: false }];
    const charIdx = new Map([['1000|0', 0]]);
    const charId = (size, bold) => {
      const height = Math.max(100, Math.round(size * 2) * 50); // 0.5pt 단위
      const key = `${height}|${bold ? 1 : 0}`;
      if (!charIdx.has(key)) { charIdx.set(key, chars.length); chars.push({ height, bold }); }
      return charIdx.get(key);
    };

    // 본문
    const paras = [];
    const bins = [];
    let picSeq = 0;
    const plain = [];
    doc.pages.forEach((pg, pi) => {
      const blocks = pg.blocks.length ? pg.blocks : [{ type: 'p', runs: [] }];
      blocks.forEach((b, bi) => {
        const pageBreak = bi === 0 && pi > 0 ? 1 : 0;
        let runs = '';
        let paraPr = b.type === 'img' || b.align === 'center' ? 1 : 0;
        if (b.type === 'img') {
          bins.push(b);
          const bin = `image${bins.length}`;
          const { w, h } = fitImage(b, cw, ch);
          const iw = HU(w), ih = HU(h);
          const id = 1000000000 + (++picSeq) * 7919;
          runs = `<hp:run charPrIDRef="0"><hp:pic id="${id}" zOrder="${picSeq - 1}" numberingType="PICTURE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="${id + 1}" reverse="0"><hp:offset x="0" y="0"/><hp:orgSz width="${iw}" height="${ih}"/><hp:curSz width="0" height="0"/><hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="0" centerY="0" rotateimage="1"/><hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo><hc:img binaryItemIDRef="${bin}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${iw}" y="0"/><hc:pt2 x="${iw}" y="${ih}"/><hc:pt3 x="0" y="${ih}"/></hp:imgRect><hp:imgClip left="0" right="0" top="0" bottom="0"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="0" dimheight="0"/><hp:effects/><hp:sz width="${iw}" widthRelTo="ABSOLUTE" height="${ih}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="0"/></hp:pic><hp:t/></hp:run>`;
        } else {
          const rs = (b.runs || []).filter((r) => r.text);
          runs = rs.map((r) => `<hp:run charPrIDRef="${charId(r.size, r.bold)}"><hp:t>${xmlEsc(r.text.replace(/[\t\r\n]+/g, ' '))}</hp:t></hp:run>`).join('');
          if (!runs) runs = '<hp:run charPrIDRef="0"/>';
          plain.push(rs.map((r) => r.text).join(''));
          if (b.heading) paraPr = b.align === 'center' ? 1 : 2;
        }
        paras.push({ paraPr, pageBreak, runs });
      });
    });
    if (!paras.length) paras.push({ paraPr: 0, pageBreak: 0, runs: '<hp:run charPrIDRef="0"/>' });

    const landscape = W > H ? 'NARROWLY' : 'WIDELY';
    const mH = HU(M), mHF = HU(Math.min(M, 28.35));
    const pageBorder = (t) => `<hp:pageBorderFill type="${t}" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>`;
    const secPr = `<hp:run charPrIDRef="0"><hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/><hp:pagePr landscape="${landscape}" width="${HU(W)}" height="${HU(H)}" gutterType="LEFT_ONLY"><hp:margin header="${mHF}" footer="${mHF}" gutter="0" left="${mH}" right="${mH}" top="${mH}" bottom="${mH}"/></hp:pagePr><hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr><hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr>${pageBorder('BOTH')}${pageBorder('EVEN')}${pageBorder('ODD')}</hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl></hp:run>`;
    const section = paras.map((p, i) => `<hp:p id="0" paraPrIDRef="${p.paraPr}" styleIDRef="0" pageBreak="${p.pageBreak}" columnBreak="0" merged="0">${i === 0 ? secPr : ''}${p.runs}</hp:p>`).join('');
    zip.file('mimetype', HWPX_MIME, { compression: 'STORE' }); // 반드시 맨 앞, 압축 없이
    zip.file('version.xml', `${XML_DECL}<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.5" application="Hancom Office Hangul" appVersion="12, 0, 0, 0"/>`);
    zip.file('Contents/section0.xml', `${XML_DECL}<hs:sec ${NS}>${section}</hs:sec>`);

    // 머리말 정보(header.xml): 글꼴 · 테두리/배경 · 글자 모양 · 탭 · 문단 모양 · 스타일
    const font = (lang) => `<hh:fontface lang="${lang}" fontCnt="1"><hh:font id="0" face="함초롬돋움" type="TTF" isEmbedded="0"><hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/></hh:font></hh:fontface>`;
    const border = (id, fill) => `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/><hh:leftBorder type="NONE" width="0.1 mm" color="#000000"/><hh:rightBorder type="NONE" width="0.1 mm" color="#000000"/><hh:topBorder type="NONE" width="0.1 mm" color="#000000"/><hh:bottomBorder type="NONE" width="0.1 mm" color="#000000"/><hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>${fill ? '<hc:fillBrush><hc:winBrush faceColor="none" hatchColor="#999999" alpha="0"/></hc:fillBrush>' : ''}</hh:borderFill>`;
    const charPr = (c, id) => `<hh:charPr id="${id}" height="${c.height}" textColor="#000000" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="2"><hh:fontRef ${all7(0)}/><hh:ratio ${all7(100)}/><hh:spacing ${all7(0)}/><hh:relSz ${all7(100)}/><hh:offset ${all7(0)}/>${c.bold ? '<hh:bold/>' : ''}<hh:underline type="NONE" shape="SOLID" color="#000000"/><hh:strikeout shape="NONE" color="#000000"/><hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/></hh:charPr>`;
    const marg = (next, prev) => `<hh:margin><hc:intent value="0" unit="HWPUNIT"/><hc:left value="0" unit="HWPUNIT"/><hc:right value="0" unit="HWPUNIT"/><hc:prev value="${prev}" unit="HWPUNIT"/><hc:next value="${next}" unit="HWPUNIT"/></hh:margin><hh:lineSpacing type="PERCENT" value="160" unit="HWPUNIT"/>`;
    // 0: 본문(양쪽 정렬) · 1: 가운데 (그림·가운데 줄) · 2: 제목(왼쪽, 위아래 여백)
    const paraPr = (id, align, next, prev, keep) => `<hh:paraPr id="${id}" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0"><hh:align horizontal="${align}" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/><hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="0" keepWithNext="${keep}" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/><hh:autoSpacing eAsianEng="0" eAsianNum="0"/><hp:switch><hp:case hp:required-namespace="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar">${marg(next, prev)}</hp:case><hp:default>${marg(next, prev)}</hp:default></hp:switch><hh:border borderFillIDRef="2" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>`;
    const header = `${XML_DECL}<hh:head ${NS} version="1.5" secCnt="1"><hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList>`
      + `<hh:fontfaces itemCnt="${LANGS.length}">${LANGS.map(font).join('')}</hh:fontfaces>`
      + `<hh:borderFills itemCnt="2">${border(1, false)}${border(2, true)}</hh:borderFills>`
      + `<hh:charProperties itemCnt="${chars.length}">${chars.map(charPr).join('')}</hh:charProperties>`
      + '<hh:tabProperties itemCnt="1"><hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/></hh:tabProperties>'
      + `<hh:paraProperties itemCnt="3">${paraPr(0, 'JUSTIFY', 600, 0, 0)}${paraPr(1, 'CENTER', 600, 0, 0)}${paraPr(2, 'LEFT', 600, 600, 1)}</hh:paraProperties>`
      + '<hh:styles itemCnt="1"><hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/></hh:styles>'
      + '</hh:refList><hh:compatibleDocument targetProgram="HWP201X"><hh:layoutCompatibility/></hh:compatibleDocument><hh:docOption><hh:linkinfo path="" pageInherit="0" footnoteInherit="0"/></hh:docOption><hh:trackchageConfig flags="56"/></hh:head>';
    zip.file('Contents/header.xml', header);

    bins.forEach((b, i) => zip.file(`BinData/image${i + 1}.${b.ext}`, b.data));
    const items = bins.map((b, i) => `<opf:item id="image${i + 1}" href="BinData/image${i + 1}.${b.ext}" media-type="${b.ext === 'png' ? 'image/png' : 'image/jpg'}" isEmbeded="1"/>`).join('');
    zip.file('Contents/content.hpf', `${XML_DECL}<opf:package ${NS} version="" unique-identifier="" id=""><opf:metadata><opf:title>${xmlEsc(doc.title || '')}</opf:title><opf:language>ko</opf:language></opf:metadata><opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>${items}<opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/><opf:item id="settings" href="settings.xml" media-type="application/xml"/></opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>`);
    zip.file('settings.xml', `${XML_DECL}<ha:HWPApplicationSetting xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>`);
    zip.file('Preview/PrvText.txt', plain.join('\r\n').slice(0, 1024));
    zip.file('META-INF/container.xml', `${XML_DECL}<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/><ocf:rootfile full-path="Preview/PrvText.txt" media-type="text/plain"/></ocf:rootfiles></ocf:container>`);
    zip.file('META-INF/manifest.xml', `${XML_DECL}<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>`);
    return zip;
  }
  /* #doc-builders-end */

  /** 변환용 pdf.js 문서: 글꼴 이름(굵게 여부)을 알기 위해 fontExtraProperties 로 따로 엶 */
  async function openTextDoc(s) {
    const lib = await U.pdfjsLib();
    const dir = window.PDFJS_DIR;
    const task = lib.getDocument({
      data: new Uint8Array(await s.file.arrayBuffer()),
      password: s.password,
      cMapUrl: `${dir}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${dir}standard_fonts/`,
      wasmUrl: `${dir}wasm/`,
      iccUrl: `${dir}iccs/`,
      enableScripting: false,
      fontExtraProperties: true,
    });
    const doc = await task.promise;
    return { doc, close: () => task.destroy() }; // pdf.js 6: 정리는 loadingTask.destroy()
  }

  /** pdf.js 원시 이미지 데이터 → 캔버스 (kind 1: 1비트 흑백, 2: RGB, 3: RGBA) */
  function rawImageCanvas(o) {
    const { width: w, height: h, data, kind } = o;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;
    if (kind === 3) d.set(data.subarray(0, d.length));
    else if (kind === 2) {
      for (let i = 0, j = 0; j < d.length; i += 3, j += 4) { d[j] = data[i]; d[j + 1] = data[i + 1]; d[j + 2] = data[i + 2]; d[j + 3] = 255; }
    } else {
      const row = (w + 7) >> 3;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const v = (data[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
          const j = (y * w + x) * 4;
          d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  /** pdf.js 이미지 객체는 getOperatorList 뒤에 조금 늦게 도착할 수 있어 잠시 기다림 */
  const waitObj = (store, id, ms = 4000) => new Promise((resolve) => {
    try {
      if (store.has(id)) { resolve(store.get(id)); return; }
      const t = setTimeout(() => resolve(null), ms);
      store.get(id, (o) => { clearTimeout(t); resolve(o); });
    } catch { resolve(null); }
  });

  // 줄 첫머리 목록 기호: 기호류는 항상 새 문단, '가.'·'1.' 류는 앞 줄이 문장 끝일 때만 (줄바꿈된 '다.' 와 구분)
  const STRONG_BULLET = /^\s*(?:[□■○●◎◇◆▪▫◦•·∙ㆍ※＊►▶▷➢✓✔❍❏]|[\-–—*]\s|\(\d{1,3}\)|\d{1,3}\)|[①-⑳]|[㉠-㉭]|[ⅰ-ⅻⅠ-Ⅻ][.)])/;
  const WEAK_BULLET = /^\s*(?:\d{1,3}|[가-하])[.)]\s/;
  const SENT_END = /(?:[.!?:;)\]」』"'”’]|[다요음함임됨])\s*$/;
  // 줄 끝 띄어쓰기를 PDF 에 남기지 않는 프로그램(한글 등)용: 어절 끝에 흔한 글자로 끝나면 띄어 씀
  const WORD_END = /[은는이가을를에의도고서며해게로과와한할된인면지요다께만씩및등들적]$/;
  const median = (arr) => { if (!arr.length) return 0; const a = [...arr].sort((x, y) => x - y); return a[a.length >> 1]; };
  const roundSize = (s) => Math.min(96, Math.max(6, Math.round(s * 2) / 2));

  /**
   * PDF 한 페이지 → { w, h, blocks, scanned }
   * 글자는 문서 원래 방향(page.rotate)으로 읽고, 글자가 없는(스캔) 페이지는 사용자가 돌린 방향 그대로 그림으로 넣음.
   */
  async function extractPage(tdoc, pageNo, userRot, withImages) {
    const lib = await U.pdfjsLib();
    const { OPS, Util } = lib;
    const page = await tdoc.getPage(pageNo);
    const vp = page.getViewport({ scale: 1, rotation: page.rotate });
    const full = page.getViewport({ scale: 1, rotation: norm(page.rotate + userRot) });
    const W = vp.width, H = vp.height;
    const [tc, ops] = await Promise.all([page.getTextContent(), page.getOperatorList()]);

    // 굵은 글꼴 판별 (글꼴 이름에 Bold/Black/Heavy 등)
    const boldCache = new Map();
    const isBold = (id) => {
      if (boldCache.has(id)) return boldCache.get(id);
      let b = false;
      try {
        if (page.commonObjs.has(id)) {
          const f = page.commonObjs.get(id);
          b = !!(f.bold || f.black || /bold|black|heavy|semib|demib|extrab|ultrab/i.test(f.name || ''));
        }
      } catch { /* 글꼴 정보가 없으면 보통 굵기 */ }
      boldCache.set(id, b);
      return b;
    };

    /* ---- 글자 조각 ---- */
    let items = [];
    for (const it of tc.items) {
      if (!it.str) continue;
      const m = Util.transform(vp.transform, it.transform);
      const size = Math.hypot(m[2], m[3]);
      if (!(size > 1)) continue;
      const ang = Math.atan2(m[1], m[0]);
      items.push({ str: it.str, x: m[4], y: m[5], x1: m[4] + it.width * Math.cos(ang), size, bold: isBold(it.fontName) });
    }
    const chars = items.reduce((n, it) => n + it.str.replace(/\s/g, '').length, 0);

    /* ---- 줄 만들기: 기준선이 가까운 조각끼리 ---- */
    items.sort((a, b) => a.y - b.y || a.x - b.x);
    const lines = [];
    for (const it of items) {
      let line = null;
      for (let k = lines.length - 1; k >= 0 && k >= lines.length - 4; k--) {
        const L = lines[k];
        if (Math.abs(L.y - it.y) <= 0.45 * Math.min(L.size, it.size)) { line = L; break; }
      }
      if (!line) { line = { y: it.y, size: it.size, items: [] }; lines.push(line); }
      line.items.push(it);
    }
    for (const L of lines) {
      L.items.sort((a, b) => a.x - b.x);
      // 같은 글자를 살짝 비켜 두 번 찍은 '가짜 굵게'는 하나로 합치고 굵게 표시
      const arr = [];
      for (const it of L.items) {
        const prev = arr[arr.length - 1];
        if (prev && it.str === prev.str && Math.abs(it.x - prev.x) < 0.3 * it.size) { prev.bold = true; continue; }
        arr.push({ ...it });
      }
      const runs = [];
      let text = '';
      let prev = null;
      let wsum = 0, ssum = 0, bsum = 0;
      for (const it of arr) {
        let s = it.str;
        if (prev) {
          const gap = it.x - prev.x1;
          if (gap > 0.15 * it.size && !/\s$/.test(text) && !/^\s/.test(s)) s = (gap > 2.5 * it.size ? '    ' : ' ') + s;
        } else s = s.replace(/^\s+/, '');
        if (!s) { prev = it; continue; }
        const size = roundSize(it.size);
        const last = runs[runs.length - 1];
        if (last && last.bold === it.bold && Math.abs(last.size - size) < 0.6) last.text += s;
        else runs.push({ text: s, size, bold: it.bold });
        text += s;
        const n = it.str.replace(/\s/g, '').length;
        wsum += n; ssum += n * it.size; bsum += it.bold ? n : 0;
        prev = it;
      }
      L.runs = runs;
      L.text = text;
      L.x0 = arr.length ? arr[0].x : 0;
      L.x1 = arr.reduce((mx, it) => Math.max(mx, it.x1), L.x0);
      L.size = wsum ? ssum / wsum : L.size;
      L.bold = wsum ? bsum / wsum >= 0.6 : false;
    }
    const textLines = lines.filter((L) => L.text.trim());
    const left = textLines.length ? Math.min(...textLines.map((L) => L.x0)) : 0;
    const right = textLines.length ? Math.max(...textLines.map((L) => L.x1)) : W;
    const body = median(textLines.flatMap((L) => Array(Math.min(50, Math.max(1, L.text.length))).fill(L.size))) || 10;

    /* ---- 문단 만들기 ---- */
    // 꽉 찬 줄이 띄어쓰기로 끝나는 경우가 있으면, 그 PDF 는 줄 끝 공백을 그대로 담는 방식(워드 등)
    const explicitSpaces = textLines.some((L) => /\s$/.test(L.text) && L.x1 > right - 2.5 * L.size);
    const paras = [];
    let P = null;
    textLines.forEach((L, i) => {
      const prev = i ? textLines[i - 1] : null;
      let join = false;
      if (P && prev) {
        const pitch = L.y - prev.y;
        const big = Math.max(L.size, prev.size);
        const sameStyle = Math.abs(L.size - prev.size) <= 0.15 * prev.size && L.bold === prev.bold;
        const close = pitch > 0 && pitch < 1.8 * big;
        const prevFull = prev.x1 > right - 2.5 * prev.size;
        const bullet = STRONG_BULLET.test(L.text) || (WEAK_BULLET.test(L.text) && SENT_END.test(prev.text));
        join = sameStyle && close && prevFull && !bullet
          && L.x0 > P.x0 - 1.5 * L.size && L.x0 < P.x0 + 4 * L.size
          && !(P.pitch && pitch > P.pitch * 1.35);
        if (join) {
          P.pitch = P.pitch || pitch;
          // 줄 사이 띄어쓰기: 앞 줄 끝에 여백이 있었거나 영문/숫자끼리 이어지면 한 칸, 한글끼리 꽉 찬 줄이면 붙임
          let sep = '';
          if (!/\s$/.test(P.text) && !/^\s/.test(L.text)) {
            const roomy = prev.x1 < right - 1.1 * prev.size;
            const latin = /[A-Za-z0-9,.;:!?)\]'"]$/.test(P.text) && /^[A-Za-z0-9(\['"]/.test(L.text);
            let guess = false;
            if (!explicitSpaces && /[가-힣]$/.test(P.text) && /^[가-힣A-Za-z0-9]/.test(L.text)) {
              const lastWord = P.text.split(/\s+/).pop();
              guess = lastWord.length >= 2 && WORD_END.test(lastWord);
            }
            if (roomy || latin || guess) sep = ' ';
          }
          const runs = L.runs.map((r) => ({ ...r }));
          if (sep && runs.length) runs[0].text = sep + runs[0].text;
          runs.forEach((r) => {
            const tail = P.runs[P.runs.length - 1];
            if (tail && tail.bold === r.bold && Math.abs(tail.size - r.size) < 0.6) tail.text += r.text;
            else P.runs.push(r);
          });
          P.text += sep + L.text;
          P.lines.push(L);
        }
      }
      if (!join) {
        P = { lines: [L], x0: L.x0, text: L.text, runs: L.runs.map((r) => ({ ...r })), size: L.size, bold: L.bold, top: L.y - L.size, pitch: 0 };
        paras.push(P);
      }
    });
    const blocks = paras.map((p) => {
      const L = p.lines[0];
      const single = p.lines.length === 1;
      const cx = (L.x0 + L.x1) / 2;
      const center = single && Math.abs(cx - (left + right) / 2) < 1.5 * L.size && L.x0 > left + 3 * L.size && (L.x1 - L.x0) < 0.85 * (right - left);
      const heading = p.size >= body * 1.25 || (p.bold && single && p.size >= body * 1.05 && p.text.length < 60);
      const runs = p.runs.map((r) => ({ ...r }));
      if (runs.length) runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/\s+$/, '');
      return { type: 'p', align: center ? 'center' : 'left', heading, runs, top: p.top };
    });

    /* ---- 글자가 없는 페이지(스캔본): 페이지 전체를 그림으로 ---- */
    if (chars < 3) {
      page.cleanup();
      if (ops.fnArray.length < 3) return { w: full.width, h: full.height, blocks: [], scanned: false };
      const c = await renderForExport(tdoc, pageNo, 150 / 72, userRot);
      const blob = await U.canvasToBlob(c, 'image/jpeg', 0.85);
      c.width = c.height = 0;
      return { w: full.width, h: full.height, scanned: true, blocks: [{ type: 'img', data: new Uint8Array(await blob.arrayBuffer()), ext: 'jpg', w: full.width, h: full.height }] };
    }

    /* ---- 이미지: 그리기 명령을 따라가며 위치·크기 계산 ---- */
    if (withImages) {
      let ctm = [1, 0, 0, 1, 0, 0];
      const stack = [];
      const found = [];
      const { fnArray, argsArray } = ops;
      for (let i = 0; i < fnArray.length; i++) {
        const fn = fnArray[i];
        const args = argsArray[i];
        if (fn === OPS.save) stack.push(ctm);
        else if (fn === OPS.restore) ctm = stack.pop() || ctm;
        else if (fn === OPS.transform) ctm = Util.transform(ctm, args);
        else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (args?.[0]?.length === 6) ctm = Util.transform(ctm, args[0]); }
        else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
        else if (fn === OPS.beginGroup) { stack.push(ctm); if (args?.[0]?.matrix?.length === 6) ctm = Util.transform(ctm, args[0].matrix); }
        else if (fn === OPS.endGroup) ctm = stack.pop() || ctm;
        else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
          found.push({ M: Util.transform(vp.transform, ctm), ref: fn === OPS.paintImageXObject ? args[0] : null, inline: fn === OPS.paintInlineImageXObject ? args[0] : null });
        }
      }
      const seen = new Set();
      for (const f of found) {
        const { M } = f;
        const xs = [M[4], M[0] + M[4], M[2] + M[4], M[0] + M[2] + M[4]];
        const ys = [M[5], M[1] + M[5], M[3] + M[5], M[1] + M[3] + M[5]];
        let bx = Math.min(...xs), by = Math.min(...ys);
        let bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by;
        if (bw < 12 || bh < 12) continue; // 아주 작은 점·선 이미지
        if (bx > W || by > H || bx + bw < 0 || by + bh < 0) continue; // 페이지 밖
        if (bw * bh > 0.85 * W * H && chars > 20) continue; // 글자가 있는 페이지의 전체 배경(스캔 + 글자층)
        const key = `${f.ref}|${Math.round(bx)}|${Math.round(by)}|${Math.round(bw)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        let obj = f.inline;
        if (f.ref) obj = await waitObj(String(f.ref).startsWith('g_') ? page.commonObjs : page.objs, f.ref);
        if (!obj || !obj.width || !obj.height) continue;
        const iw = obj.width, ih = obj.height;
        if (iw < 16 || ih < 16) continue;
        const srcEl = obj.bitmap || (obj.data ? rawImageCanvas(obj) : null);
        if (!srcEl) continue;
        // 원본 해상도를 살리되 너무 크지 않게
        let s = Math.max(iw / bw, ih / bh);
        s = Math.min(Math.max(s, 1), 4);
        s = Math.min(s, 2400 / bw, 2400 / bh);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(bw * s));
        c.height = Math.max(1, Math.round(bh * s));
        const ctx = c.getContext('2d');
        const jpeg = c.width * c.height > 700000;
        if (jpeg) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.setTransform(s, 0, 0, s, -bx * s, -by * s);
        ctx.transform(M[0], M[1], M[2], M[3], M[4], M[5]);
        ctx.transform(1 / iw, 0, 0, -1 / ih, 0, 1); // pdf.js 와 같은 방식: 이미지 첫 줄이 위
        ctx.drawImage(srcEl, 0, 0, iw, ih);
        if (srcEl instanceof HTMLCanvasElement) srcEl.width = srcEl.height = 0;
        const blob = await U.canvasToBlob(c, jpeg ? 'image/jpeg' : 'image/png', 0.9);
        c.width = c.height = 0;
        blocks.push({ type: 'img', data: new Uint8Array(await blob.arrayBuffer()), ext: jpeg ? 'jpg' : 'png', w: bw, h: bh, top: by });
      }
    }
    page.cleanup();
    blocks.sort((a, b) => a.top - b.top);
    blocks.forEach((b) => { delete b.top; });
    return { w: full.width, h: full.height, blocks, scanned: false };
  }

  /** 이미지 파일 페이지 → 블록 하나 */
  async function imagePageBlocks(s, rot) {
    const img = await U.loadImage(s.file);
    const c = rotatedCanvas(img, s.w, s.h, rot, false);
    const big = c.width * c.height > 700000;
    let out = c;
    if (big) { // 큰 사진은 JPG 로 (흰 배경)
      out = document.createElement('canvas');
      out.width = c.width; out.height = c.height;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(c, 0, 0);
    }
    const blob = await U.canvasToBlob(out, big ? 'image/jpeg' : 'image/png', 0.9);
    const w = out.width * 0.75, h = out.height * 0.75; // 96dpi 기준
    c.width = c.height = 0;
    out.width = out.height = 0;
    return { w: A4[0], h: A4[1], blocks: [{ type: 'img', data: new Uint8Array(await blob.arrayBuffer()), ext: big ? 'jpg' : 'png', w, h }], scanned: false };
  }

  U.$$('#pw-conv-fmt button').forEach((b) => b.addEventListener('click', () => {
    convFmt = b.dataset.v;
    U.$$('#pw-conv-fmt button').forEach((x) => x.classList.toggle('active', x === b));
    renderStatus();
  }));

  const convBtn = $('#pw-conv-run');
  convBtn.addEventListener('click', () => U.busy(convBtn, async () => {
    const ls = live();
    const sel = ls.filter((p) => selected.has(p.uid));
    const targets = sel.length ? sel : ls;
    if (!targets.length) U.fail('변환할 페이지가 없습니다');
    const fmt = convFmt;
    const withImages = $('#pw-conv-images').checked;
    const raw = $('#pw-conv-name').value.trim() || $('#pw-conv-name').placeholder;
    const base = safeName(raw.replace(/\.(docx|hwpx|pdf)$/i, '')) || 'document';
    const name = `${base}.${fmt}`;
    const label = fmt === 'hwpx' ? '한글(HWPX)' : 'Word(DOCX)';
    const r = await U.withProgress(`${label}로 변환`, async (p) => {
      const docs = new Map();
      const pagesOut = [];
      let scanned = 0;
      try {
        for (let k = 0; k < targets.length; k++) {
          p.set((k / targets.length) * 0.88, `${k + 1}/${targets.length}쪽 글자·이미지 읽는 중`);
          const t = targets[k];
          const s = srcOf(t);
          if (s.kind === 'pdf') {
            if (!docs.has(s.id)) docs.set(s.id, await openTextDoc(s));
            const out = await extractPage(docs.get(s.id).doc, t.index + 1, t.rot, withImages);
            if (out.scanned) scanned++;
            pagesOut.push(out);
          } else {
            pagesOut.push(await imagePageBlocks(s, t.rot));
          }
          await yieldUI();
        }
      } finally {
        for (const d of docs.values()) d.close();
      }
      const firstPdf = targets.findIndex((t) => srcOf(t).kind === 'pdf');
      const pg = firstPdf >= 0 ? pagesOut[firstPdf] : { w: A4[0], h: A4[1] };
      const doc = { title: base, page: { w: pg.w, h: pg.h }, margin: 56.7, pages: pagesOut };
      p.set(0.9, '문서 파일 만드는 중');
      await yieldUI();
      const zip = fmt === 'hwpx' ? makeHwpx(JSZip, doc) : makeDocx(JSZip, doc);
      const blob = await zip.generateAsync(
        { type: 'blob', mimeType: fmt === 'hwpx' ? HWPX_MIME : DOCX_MIME, compression: 'DEFLATE', compressionOptions: { level: 6 } },
        (m) => p.set(0.9 + 0.1 * (m.percent / 100), '문서 파일 만드는 중'),
      );
      U.download(blob, name, fmt === 'hwpx' ? HWPX_MIME : DOCX_MIME);
      return { n: targets.length, scanned, size: blob.size };
    }, { doneText: (res) => `${name} · ${res.n}쪽 · ${U.fmtBytes(res.size)}` });
    U.toast(`${name} 저장 · ${r.n}쪽${r.scanned ? ` · 글자가 없는 ${r.scanned}쪽은 그림으로 넣었습니다` : ''}`, 'ok', 4500);
  }));

  /* ======================= 시작 ======================= */
  U.tabs('#pw-tabs', { onChange: (id) => { mode = id; render(); } });
})();
