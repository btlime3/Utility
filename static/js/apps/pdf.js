/* ==========================================================
   PDF 편집 — 한 화면 작업 공간
   왼쪽: 파일 목록 + 크게 보기 / 오른쪽: 페이지 격자
   여러 PDF/이미지를 올려 페이지 단위로 선택·회전·삭제·순서 변경 후
   병합 / 분할 / 페이지 추출 / 이미지로 저장 / 암호 걸기 를 합니다.
   암호가 걸린 PDF 는 암호를 입력해 열면, 저장 결과가 암호 없는 PDF 가 됩니다.
   ========================================================== */
(() => {
  'use strict';
  const { PDFDocument, degrees } = PDFLib;
  const { $, $$ } = U;

  // 파일 구분 배지 색 (흰 글자가 잘 보이는 진한 색 · 선택 표시용 파란색과 겹치지 않게)
  const COLORS = ['#d9343a', '#0f8a7e', '#b45f06', '#7b3fbf', '#c02f7e', '#2f8a3c', '#6b5a43', '#0e7490'];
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

  /**
   * 원본 파일
   * @type {{id:number, seq:number, kind:'pdf'|'image', name:string, base:string, color:string, file:File,
   *         pdf?:any, lib?:any, w?:number, h?:number, count:number, include:boolean, removed:boolean,
   *         locked?:boolean, bytes?:ArrayBuffer, unlocking?:boolean, error?:string, decrypted?:boolean}[]}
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
    for (const f of ok) {
      loadingName = f.name;
      render();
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
    if (locked) {
      U.toast(locked > 1 ? `암호가 걸린 PDF가 ${locked}개 있습니다. 파일 목록에서 암호를 입력하세요` : '암호가 걸린 PDF입니다. 파일 목록에서 암호를 입력하세요', 'info', 4000);
      if (matchMedia('(hover: hover)').matches) focusUnlock(); // 휴대폰에서는 키보드가 갑자기 뜨지 않게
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
    return {
      id: seq + 1, seq, kind, file: f, name: f.name, base: U.baseName(f.name),
      color: COLORS[seq % COLORS.length], include: true, removed: false, count: 0,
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
    return Object.assign(newSource(f, 'pdf'), { lib, pdf, count, decrypted: encrypted });
  }

  async function openImage(f) {
    const img = await U.loadImage(f);
    const src = Object.assign(newSource(f, 'image'), { w: img.naturalWidth, h: img.naturalHeight, count: 1 });
    await storeThumb(`${src.id}:0`, scaledCanvas(img, img.naturalWidth, img.naturalHeight, THUMB_W));
    return src;
  }

  /** 잠긴 PDF 를 암호로 열기 */
  async function unlock(s, password) {
    if (s.unlocking) return;
    if (!password) { s.error = '암호를 입력하세요'; renderFiles(); focusUnlock(s.id); return; }
    s.unlocking = true;
    s.error = '';
    renderFiles();
    try {
      const pdf = await U.pdfjsOpen(s.bytes, password);
      const lib = await U.pdfLibOpen(s.bytes, password);
      const count = Math.min(lib.getPageCount(), pdf.numPages);
      if (!count) U.fail('페이지가 없는 PDF입니다');
      commit();
      Object.assign(s, { pdf, lib, count, locked: false, bytes: null, decrypted: true });
      addSource(s);
      U.toast(`${s.name} 암호를 풀었습니다 · 저장하면 암호 없이 저장됩니다`, 'ok', 3500);
    } catch (e) {
      if (!e.passwordWrong && !e.passwordNeeded) console.error(e);
      s.error = e.passwordWrong || e.passwordNeeded ? '암호가 맞지 않습니다' : e.userMessage || 'PDF를 열 수 없습니다';
    } finally {
      s.unlocking = false;
      render();
      if (s.locked) focusUnlock(s.id, true);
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
      el.style.setProperty('--fc', s.color);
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
        return `<div class="pw-file is-locked" style="--fc:${s.color}" data-src="${s.id}">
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
      return `<div class="pw-file${s.include ? '' : ' is-off'}" style="--fc:${s.color}" data-src="${s.id}">
        <input type="checkbox" class="pw-file-check"${s.include ? ' checked' : ''} title="${s.include ? '체크를 풀면 이 파일은 결과에서 빠집니다' : '체크하면 결과에 다시 포함됩니다'}" aria-label="${name} 포함">
        <button type="button" class="pw-file-body" title="${name} — 첫 페이지 보기">
          <span class="pw-file-name"><span class="pw-dot"></span>${name}</span>
          <span class="pw-file-meta">${meta}${s.decrypted ? ' · <span class="pw-file-ok">암호 해제됨 · 저장하면 암호 없이 저장됩니다</span>' : ''}</span>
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
      ['#pw-pv-prev', '#pw-pv-next', '#pw-pv-rot-l', '#pw-pv-rot-r'].forEach((s) => { $(s).disabled = true; });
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

    $('#pw-pv-title').innerHTML = `<span class="pw-badge" style="--fc:${s.color}"><span class="nm"></span><span class="pg"></span></span>`;
    $('#pw-pv-title .nm').textContent = s.name;
    $('#pw-pv-title .pg').textContent = s.kind === 'pdf' ? `p.${p.index + 1}` : '';
    $('#pw-pv-pos').textContent = m >= 0 ? `전체 ${ls.length}쪽 중 ${m + 1}번째` : '결과에서 빠진 파일의 페이지';
    $('#pw-pv-prev').disabled = idx === 0;
    $('#pw-pv-next').disabled = idx === pages.length - 1;
    $('#pw-pv-rot-l').disabled = $('#pw-pv-rot-r').disabled = false;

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
    else msg = `${n}쪽 · AES-256`;
    pst.textContent = msg;
    pst.classList.toggle('err', bad);
    $('#pw-prot-run').disabled = !n || !pw1 || pw1 !== pw2;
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
    if (!pages.length || document.querySelector('.modal-backdrop')) return;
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
  async function buildDoc(list) {
    const out = await PDFDocument.create();
    const sizeMode = $('#pw-imgsize').value;
    const need = new Map();
    list.forEach((p) => {
      const s = srcOf(p);
      if (s.kind !== 'pdf') return;
      if (!need.has(s.id)) need.set(s.id, []);
      need.get(s.id).push(p.index);
    });
    const copied = new Map();
    for (const [sid, idxs] of need) copied.set(sid, await out.copyPages(srcById.get(sid).lib, idxs));
    const used = new Map();
    const embeds = new Map();
    for (const p of list) {
      const s = srcOf(p);
      if (s.kind === 'pdf') {
        const k = used.get(s.id) || 0;
        used.set(s.id, k + 1);
        const pg = copied.get(s.id)[k];
        pg.setRotation(degrees(norm(pg.getRotation().angle + p.rot)));
        out.addPage(pg);
      } else {
        if (!embeds.has(s.id)) embeds.set(s.id, await embedImage(out, s));
        addImagePage(out, embeds.get(s.id), sizeMode, p.rot);
      }
    }
    out.setProducer('Utility');
    out.setCreator('Utility');
    return out;
  }
  const buildPdf = async (list) => (await buildDoc(list)).save();

  const pdfName = (name) => (/\.pdf$/i.test(name) ? name : `${name}.pdf`);
  async function zipAndDownload(files, zipName) {
    const zip = new JSZip();
    files.forEach((f) => zip.file(f.name, f.data));
    U.download(await zip.generateAsync({ type: 'blob' }), zipName, 'application/zip');
  }

  // 병합 / 저장
  const mergeBtn = $('#pw-merge-run');
  mergeBtn.addEventListener('click', () => U.busy(mergeBtn, async () => {
    const ls = live();
    if (!ls.length) U.fail('저장할 페이지가 없습니다');
    const name = pdfName(safeName($('#pw-merge-name').value) || $('#pw-merge-name').placeholder);
    const data = await buildPdf(ls);
    U.download(data, name, 'application/pdf');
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
    const st = $('#pw-split-status');
    const files = [];
    for (let g = 0; g < groups.length; g++) {
      st.textContent = `만드는 중… ${g + 1} / ${groups.length}`;
      const grp = groups[g];
      const a = pos.get(grp[0].uid), b = pos.get(grp[grp.length - 1].uid);
      files.push({ name: `${base}_${a === b ? a : `${a}-${b}`}.pdf`, data: await buildPdf(grp) });
    }
    // 이름이 겹치면 번호 붙이기 (직접 입력한 범위가 겹칠 때)
    const seen = new Map();
    files.forEach((f) => {
      const n = seen.get(f.name) || 0;
      seen.set(f.name, n + 1);
      if (n) f.name = f.name.replace(/\.pdf$/, `_${n + 1}.pdf`);
    });
    if ($('#pw-split-separate').checked) {
      for (const f of files) { U.download(f.data, f.name, 'application/pdf'); await new Promise((r) => setTimeout(r, 250)); }
    } else {
      await zipAndDownload(files, `${base}_split.zip`);
    }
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
    if ($('#pw-ext-separate').checked && sel.length > 1) {
      const pad = String(ls.length).length;
      const files = [];
      for (const p of sel) {
        const n = String(ls.indexOf(p) + 1).padStart(pad, '0');
        files.push({ name: `${base}_${n}.pdf`, data: await buildPdf([p]) });
      }
      await zipAndDownload(files, `${base}_pages.zip`);
    } else {
      const data = await buildPdf(sel);
      U.download(data, `${base}_extract.pdf`, 'application/pdf');
    }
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
    const out = await buildDoc(ls);
    out.encrypt({ userPassword, ownerPassword, permissions });
    const data = await out.save();
    U.download(data, name, 'application/pdf');
    U.toast(`${name} 저장 · 암호 설정됨 · ${ls.length}쪽`, 'ok');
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
    const st = $('#pw-img-status');
    const files = [];
    for (let k = 0; k < targets.length; k++) {
      st.textContent = `변환 중… ${k + 1} / ${targets.length}`;
      const p = targets[k];
      const s = srcOf(p);
      let c;
      if (s.kind === 'pdf') c = await renderForExport(s.pdf, p.index + 1, dpi / 72, p.rot);
      else c = rotatedCanvas(await U.loadImage(s.file), s.w, s.h, p.rot, fmt === 'image/jpeg');
      const blob = await U.canvasToBlob(c, fmt, q);
      c.width = c.height = 0;
      files.push({ name: `${base}_${String(ls.indexOf(p) + 1).padStart(pad, '0')}.${ext}`, data: blob });
    }
    if (files.length === 1) U.download(files[0].data, files[0].name);
    else await zipAndDownload(files, `${base}_images.zip`);
    renderStatus();
    U.toast(`${files.length}장으로 저장했습니다`, 'ok');
  }));

  /* ======================= 시작 ======================= */
  U.tabs('#pw-tabs', { onChange: (id) => { mode = id; render(); } });
})();
