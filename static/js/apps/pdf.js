/* ==========================================================
   PDF 편집 — 한 화면 작업 공간
   여러 PDF/이미지를 올려 페이지 단위로 선택·회전·삭제·순서 변경 후
   병합 / 분할 / 페이지 추출 / 이미지로 저장 합니다.
   ========================================================== */
(() => {
  'use strict';
  const { PDFDocument, degrees } = PDFLib;
  const { $, $$ } = U;

  // 파일마다 다른 테두리 색 (선택 표시용 파란색과 겹치지 않게)
  const COLORS = ['#e5484d', '#12a594', '#e08a00', '#8e4ec6', '#d6409f', '#46a758', '#978365', '#00a2c7'];
  const A4 = [595.28, 841.89]; // pt
  const A4_MARGIN = 28; // pt (약 1cm)

  const zone = $('#pw-drop');
  const work = $('#pw-work');
  const grid = $('#pw-grid');
  const stage = $('#pw-stage');
  const chipsEl = $('#pw-chips');
  const overlay = $('#pw-overlay');
  const marquee = $('#pw-marquee');
  const insertBar = $('#pw-insert');
  const toolbar = $('#pw-toolbar');
  const sortSel = $('#pw-sort');
  const splitInput = $('#pw-split-ranges');
  const extInput = $('#pw-ext-range');

  /**
   * 원본 파일
   * @type {{id:number, seq:number, kind:'pdf'|'image', name:string, base:string, color:string,
   *         file:File, pdf?:any, lib?:any, w?:number, h?:number, count:number, include:boolean, removed:boolean}[]}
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

  /* ======================= 파일 불러오기 ======================= */
  const dz = U.dropzone(zone, addFiles, { paste: true });
  $('#pw-add').addEventListener('click', () => dz.open());

  async function addFiles(files) {
    const ok = files.filter((f) => isPdfFile(f) || isImgFile(f));
    if (ok.length < files.length) U.toast(`${files.length - ok.length}개 파일은 PDF나 이미지가 아니라서 제외했습니다`);
    if (!ok.length) return;
    let added = 0;
    for (const f of ok) {
      loadingName = f.name;
      renderFiles();
      try {
        const src = isPdfFile(f) ? await openPdf(f) : await openImage(f);
        commit();
        sources.push(src);
        srcById.set(src.id, src);
        for (let i = 0; i < src.count; i++) pages.push({ uid: ++uidSeq, src: src.id, index: i, rot: 0 });
        if (sortMode === 'name' || sortMode === 'name-desc') applySort(sortMode);
        added++;
      } catch (e) {
        console.error(e);
        U.toast(`${f.name}: ${e?.userMessage || '파일을 열 수 없습니다'}`, 'error', 4500);
      }
      loadingName = '';
      render();
    }
    if (added) U.toast(`${added}개 파일을 추가했습니다`, 'ok');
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
    const lib = await U.pdfLibOpen(bytes); // 암호화·손상 여부를 미리 확인
    const pdf = await U.pdfjsOpen(bytes);
    const count = Math.min(lib.getPageCount(), pdf.numPages);
    if (!count) U.fail('페이지가 없는 PDF입니다');
    return Object.assign(newSource(f, 'pdf'), { lib, pdf, count });
  }

  async function openImage(f) {
    const img = await U.loadImage(f);
    const src = Object.assign(newSource(f, 'image'), { w: img.naturalWidth, h: img.naturalHeight, count: 1 });
    await storeThumb(`${src.id}:0`, scaledCanvas(img, img.naturalWidth, img.naturalHeight, thumbWidth()), thumbWidth());
    return src;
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
  const thumbs = new Map(); // key → { url, w }
  const inflight = new Map();
  const visible = new Set();
  const queue = [];
  const queued = new Set();
  let active = 0;
  const thumbWidth = () => Number($('#pw-size').value) || 150;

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

  async function storeThumb(key, canvas, w) {
    const blob = await U.canvasToBlob(canvas, 'image/jpeg', 0.85);
    canvas.width = canvas.height = 0;
    const old = thumbs.get(key);
    if (old) URL.revokeObjectURL(old.url);
    thumbs.set(key, { url: URL.createObjectURL(blob), w });
  }

  function renderThumb(p) {
    const key = keyOf(p);
    const want = thumbWidth();
    const have = thumbs.get(key);
    if (have && have.w >= want * 0.8) return Promise.resolve();
    if (inflight.has(key)) return inflight.get(key);
    const s = srcOf(p);
    const job = (async () => {
      let canvas;
      if (s.kind === 'pdf') canvas = await U.pdfRenderPage(s.pdf, p.index + 1, { width: want });
      else {
        const img = await U.loadImage(s.file);
        canvas = scaledCanvas(img, s.w, s.h, want);
      }
      await storeThumb(key, canvas, want);
      applyThumb(key);
    })().finally(() => inflight.delete(key));
    inflight.set(key, job);
    return job;
  }

  function applyThumb(key) {
    const t = thumbs.get(key);
    if (!t) return;
    for (const p of pages) {
      if (keyOf(p) !== key) continue;
      const el = cards.get(p.uid);
      if (!el) continue;
      const img = $('.pw-img', el);
      if (img.getAttribute('src') !== t.url) img.src = t.url;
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
      if (en.isIntersecting) { visible.add(uid); enqueue(uid); } else { visible.delete(uid); dequeue(uid); }
    }
  }, { rootMargin: '600px 0px' });

  /* ======================= 실행 취소 ======================= */
  const snapshot = () => ({ pages: pages.map((p) => ({ ...p })), removed: new Map(sources.map((s) => [s.id, s.removed])) });
  /** 페이지 배열을 바꾸기 직전에 호출 */
  function commit() {
    undoStack.push(snapshot());
    if (undoStack.length > 100) undoStack.shift();
    redoStack = [];
  }
  function restore(snap) {
    pages = snap.pages.map((p) => ({ ...p }));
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

  /* ======================= 그리기 ======================= */
  const cards = new Map(); // uid → element

  function makeCard(p) {
    const el = document.createElement('div');
    el.className = 'pw-card';
    el.dataset.uid = p.uid;
    el.innerHTML = `
      <div class="pw-box"><img class="pw-img" alt="" draggable="false"><span class="pw-spin"></span></div>
      <button type="button" class="pw-check" tabindex="-1" aria-label="선택"><span data-icon="check"></span></button>
      <button type="button" class="pw-zoom" tabindex="-1" title="크게 보기" aria-label="크게 보기"><span data-icon="eye"></span></button>
      <span class="pw-group"></span>
      <div class="pw-meta"><b class="pw-pos"></b><span class="pw-src"></span></div>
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
      el.classList.toggle('can-cut', on && p.uid !== lastLive);
      el.classList.toggle('cut', splitView && cuts.has(p.uid) && on && p.uid !== lastLive);
      const g = gi.get(p.uid);
      el.classList.toggle('grp-alt', !!g && g[0] % 2 === 1);
      el.classList.toggle('grp-start', !!g && g[1]);
      if (g && g[1]) $('.pw-group', el).textContent = `${g[0] + 1}번 파일`;
      $('.pw-pos', el).textContent = on ? pos.get(p.uid) : '–';
      const label = s.kind === 'pdf' ? `${s.name} · p.${p.index + 1}` : s.name;
      const srcEl = $('.pw-src', el);
      if (srcEl.textContent !== label) { srcEl.textContent = label; srcEl.title = label; }
      const t = thumbs.get(keyOf(p));
      if (t) {
        const img = $('.pw-img', el);
        if (img.getAttribute('src') !== t.url) img.src = t.url;
        el.classList.add('has-thumb');
      }
    });
    for (const [uid, el] of cards) {
      if (seen.has(uid)) continue;
      io.unobserve(el);
      el.remove();
      cards.delete(uid);
      visible.delete(uid);
      dequeue(uid);
    }
  }

  function renderFiles() {
    const counts = new Map();
    pages.forEach((p) => counts.set(p.src, (counts.get(p.src) || 0) + 1));
    const shown = sources.filter((s) => !s.removed && counts.get(s.id));
    chipsEl.innerHTML = shown.map((s) => `
      <div class="pw-chip${s.include ? '' : ' is-off'}" style="--fc:${s.color}" data-src="${s.id}">
        <label class="pw-chip-main" title="${s.include ? '체크를 풀면 이 파일은 결과에서 빠집니다' : '체크하면 결과에 다시 포함됩니다'}">
          <input type="checkbox"${s.include ? ' checked' : ''}>
          <span class="pw-chip-name">${U.escapeHtml(s.name)}</span>
          <span class="pw-chip-meta">${s.kind === 'image' ? '이미지' : `${counts.get(s.id)}쪽`}</span>
        </label>
        <button type="button" class="pw-chip-x" title="이 파일 빼기" aria-label="${U.escapeHtml(s.name)} 빼기"><span data-icon="x"></span></button>
      </div>`).join('') + (loadingName
      ? `<div class="pw-chip is-loading"><span class="pw-spin"></span><span class="pw-chip-name">${U.escapeHtml(loadingName)}</span><span class="pw-chip-meta">불러오는 중…</span></div>`
      : '');
    U.hydrateIcons(chipsEl);
    sortSel.value = sortMode;
  }

  function render() {
    const any = pages.length > 0 || !!loadingName;
    zone.hidden = any;
    work.hidden = !any;
    renderFiles();
    renderGrid();
    renderStatus();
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
    $('#pw-imgsize-wrap').hidden = !ls.some((p) => srcOf(p).kind === 'image');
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
  }

  /* ======================= 파일 칩 ======================= */
  chipsEl.addEventListener('change', (e) => {
    const chip = e.target.closest('[data-src]');
    if (!chip) return;
    const s = srcById.get(Number(chip.dataset.src));
    s.include = e.target.checked;
    if (!s.include) pages.forEach((p) => { if (p.src === s.id) selected.delete(p.uid); });
    render();
  });
  chipsEl.addEventListener('click', (e) => {
    const x = e.target.closest('.pw-chip-x');
    if (!x) return;
    const s = srcById.get(Number(x.closest('[data-src]').dataset.src));
    commit();
    s.removed = true;
    pages = pages.filter((p) => p.src !== s.id);
    [...selected].forEach((u) => { if (!pageByUid(u)) selected.delete(u); });
    render();
    U.toast(`${s.name}을(를) 뺐습니다 · Ctrl+Z로 되돌리기`);
  });

  function applySort(kind) {
    const cmp = {
      arrival: (a, b) => a.seq - b.seq,
      name: (a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }) || a.seq - b.seq,
      'name-desc': (a, b) => b.name.localeCompare(a.name, 'ko', { numeric: true }) || a.seq - b.seq,
    }[kind];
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

  const sizeInput = $('#pw-size');
  sizeInput.addEventListener('input', () => grid.style.setProperty('--thumb', `${sizeInput.value}px`));
  sizeInput.addEventListener('change', () => visible.forEach((uid) => enqueue(uid))); // 커졌으면 더 선명하게 다시 그림

  document.addEventListener('keydown', (e) => {
    if (!pages.length || document.querySelector('.modal-backdrop')) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) { e.preventDefault(); deleteSelected(); }
    else if (mod && k === 'a') { e.preventDefault(); selectAll(); }
    else if (e.key === 'Escape' && selected.size) clearSelection();
    else if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
  });

  /* ======================= 선택 · 드래그 ======================= */
  function clickSelect(uid, e) {
    const p = pageByUid(uid);
    if (!p || !isLive(p)) return;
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
    if (!p || !isLive(p)) return;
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
    if (e.target.closest('.pw-check, .pw-cut, .pw-zoom')) return;
    const card = e.target.closest('.pw-card');
    const p = card && pageByUid(Number(card.dataset.uid));
    e.preventDefault(); // 글자 선택 방지
    // 입력칸에 포커스가 남아 있으면 선택 결과가 입력칸에 반영되지 않으므로 해제
    if (document.activeElement?.matches?.('input, select, textarea')) document.activeElement.blur();
    if (p && isLive(p)) {
      press = { uid: p.uid, ...docXY(e), e, dragging: false };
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

  window.addEventListener('pointerup', (e) => {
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
    const gapX = 24, gapY = 26;
    let best = null, bestD = Infinity;
    for (const it of drag.rects) {
      const cx = (it.l + it.r) / 2, cy = (it.t + it.b) / 2;
      const inRow = py >= it.t - gapY / 2 && py <= it.b + gapY / 2;
      const d = inRow ? Math.abs(px - cx) : 1e6 + Math.hypot(px - cx, py - cy);
      if (d < bestD) { bestD = d; best = it; }
    }
    if (!best) return null;
    const after = px > (best.l + best.r) / 2;
    return { idx: best.idx + (after ? 1 : 0), x: after ? best.r + gapX / 2 : best.l - gapX / 2, t: best.t, b: best.b };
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
    } else if (e.target.closest('.pw-zoom')) {
      openPreview(uid);
    } else if (e.target.closest('.pw-check') || lastPointer.type === 'touch') {
      toggleSelect(uid);
    }
  });
  stage.addEventListener('dblclick', (e) => {
    const card = e.target.closest('.pw-card');
    if (card && !e.target.closest('button')) openPreview(Number(card.dataset.uid));
  });

  /* ======================= 크게 보기 ======================= */
  function openPreview(uid) {
    let i = pages.findIndex((p) => p.uid === uid);
    if (i < 0) return;
    const body = document.createElement('div');
    body.className = 'pw-preview';
    body.innerHTML = `<div class="pw-pv-stage"><span class="pw-spin"></span></div>
      <div class="pw-pv-nav">
        <button type="button" class="btn btn-sm" data-nav="-1"><span data-icon="chevron-left"></span>이전</button>
        <span class="pw-pv-info small muted"></span>
        <button type="button" class="btn btn-sm" data-nav="1">다음<span data-icon="chevron-right"></span></button>
      </div>`;
    U.hydrateIcons(body);
    let token = 0;
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    };
    const m = U.modal({ title: '', body, width: 940, onClose: () => document.removeEventListener('keydown', onKey) });
    document.addEventListener('keydown', onKey);
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-nav]'); if (b) go(Number(b.dataset.nav)); });
    const go = (d) => { const j = i + d; if (j < 0 || j >= pages.length) return; i = j; show(); };
    const show = async () => {
      const t = ++token;
      const p = pages[i];
      const s = srcOf(p);
      const ls = live();
      const pos = ls.findIndex((x) => x.uid === p.uid);
      $('h2', m.el).textContent = s.kind === 'pdf' ? `${s.name} · p.${p.index + 1}` : s.name;
      $('.pw-pv-info', body).textContent = pos >= 0 ? `${pos + 1} / ${ls.length}` : '제외된 파일의 페이지';
      $('[data-nav="-1"]', body).disabled = i === 0;
      $('[data-nav="1"]', body).disabled = i === pages.length - 1;
      const st = $('.pw-pv-stage', body);
      const maxW = Math.min(880, st.clientWidth - 24 || 880);
      const maxH = Math.max(300, window.innerHeight - 230);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let canvas;
      if (s.kind === 'pdf') {
        const pg = await s.pdf.getPage(p.index + 1);
        const vp = pg.getViewport({ scale: 1, rotation: norm(pg.rotate + p.rot) });
        const scale = Math.min(maxW / vp.width, maxH / vp.height);
        canvas = await U.pdfRenderPage(s.pdf, p.index + 1, { scale: scale * dpr, rotation: p.rot });
      } else {
        const img = await U.loadImage(s.file);
        const swap = p.rot % 180 !== 0;
        const fw = swap ? s.h : s.w, fh = swap ? s.w : s.h;
        const scale = Math.min(1, maxW / fw, maxH / fh) * dpr;
        canvas = rotatedCanvas(img, Math.round(s.w * scale), Math.round(s.h * scale), p.rot, false);
      }
      if (t !== token || !body.isConnected) return;
      canvas.style.width = `${canvas.width / dpr}px`;
      st.replaceChildren(canvas);
    };
    show().catch((e) => { console.error(e); U.toast('미리보기를 그리지 못했습니다', 'error'); });
  }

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

  /** 페이지 목록(화면 순서) → PDF 바이트 */
  async function buildPdf(list) {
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
    return out.save();
  }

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
