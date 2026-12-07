/* 이미지 자르기 — 드래그로 영역 선택, 비율 고정, 회전/반전 후 잘라서 저장 */
(() => {
  'use strict';
  const $ = U.$;
  const drop = $('#crop-drop');
  const editor = $('#crop-editor');
  const wrap = $('#crop-wrap');
  const cv = $('#crop-canvas');
  const ctx = cv.getContext('2d');
  const inX = $('#crop-x'), inY = $('#crop-y'), inW = $('#crop-w'), inH = $('#crop-h');
  const fmtSel = $('#crop-format'), qIn = $('#crop-q'), qVal = $('#crop-q-val'), qField = $('#crop-q-field');
  const info = $('#crop-info');

  const HANDLE = 10; // 모서리 핸들 크기(css px)
  const CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', move: 'move' };

  let src = null;       // 회전/반전이 적용된 원본 캔버스
  let fileName = 'image';
  let sel = null;       // 선택 영역 {x, y, w, h} — 원본 픽셀 좌표
  let aspect = null;    // 가로/세로 비율(null = 자유)
  let drag = null;      // 진행 중인 드래그

  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

  /* ---------- 파일 열기 ---------- */
  const dz = U.dropzone(drop, (files) => open(files[0]), { paste: true });
  $('#crop-open').addEventListener('click', () => dz.open());

  async function open(file) {
    let img;
    try { img = await U.loadImage(file); } catch (e) { return U.toast(e.userMessage || '이미지를 열 수 없습니다', 'error'); }
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    src = c;
    fileName = U.baseName(file.name);
    if (['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) fmtSel.value = file.type;
    syncQuality();
    drop.hidden = true;
    editor.hidden = false;
    layout();
    resetSel();
  }

  /* ---------- 화면 맞춤 & 그리기 ---------- */
  function layout() {
    if (!src) return;
    const availW = Math.max(200, wrap.clientWidth - 34);
    const availH = Math.max(260, window.innerHeight - 220);
    const s = Math.min(1, availW / src.width, availH / src.height);
    const cssW = Math.max(1, Math.round(src.width * s));
    const cssH = Math.max(1, Math.round(src.height * s));
    const dpr = window.devicePixelRatio || 1;
    cv.style.width = cssW + 'px';
    cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
    draw();
  }

  let raf = 0;
  const requestDraw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };

  function draw() {
    if (!src) return;
    const k = cv.width / src.width;                      // 캔버스 px / 원본 px
    const d = cv.width / parseFloat(cv.style.width);     // 캔버스 px / css px
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, cv.width, cv.height);
    if (!sel) return;
    const r = { x: sel.x * k, y: sel.y * k, w: sel.w * k, h: sel.h * k };

    // 선택 영역 바깥 어둡게
    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.beginPath();
    ctx.rect(0, 0, cv.width, cv.height);
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.fill('evenodd');

    // 3분할 안내선
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.lineWidth = d;
    ctx.beginPath();
    for (let i = 1; i < 3; i++) {
      ctx.moveTo(r.x + (r.w * i) / 3, r.y); ctx.lineTo(r.x + (r.w * i) / 3, r.y + r.h);
      ctx.moveTo(r.x, r.y + (r.h * i) / 3); ctx.lineTo(r.x + r.w, r.y + (r.h * i) / 3);
    }
    ctx.stroke();

    // 테두리
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5 * d;
    ctx.strokeRect(r.x, r.y, r.w, r.h);

    // 모서리 핸들
    const hs = HANDLE * d;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,.4)';
    ctx.lineWidth = d;
    [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].forEach(([x, y]) => {
      ctx.fillRect(x - hs / 2, y - hs / 2, hs, hs);
      ctx.strokeRect(x - hs / 2, y - hs / 2, hs, hs);
    });

    info.textContent = `원본 ${src.width} × ${src.height}px · 선택 ${Math.round(sel.w)} × ${Math.round(sel.h)}px`;
    syncInputs();
  }

  /* ---------- 선택 영역 계산 ---------- */
  function normalize() {
    if (!sel) return;
    let w = clamp(Math.round(sel.w), 1, src.width);
    let h = clamp(Math.round(sel.h), 1, src.height);
    sel = {
      x: clamp(Math.round(sel.x), 0, src.width - w),
      y: clamp(Math.round(sel.y), 0, src.height - h),
      w, h,
    };
  }

  function resetSel() {
    if (!src) return;
    const W = src.width, H = src.height;
    let w = W * 0.8, h = H * 0.8;
    if (aspect) { if (w / h > aspect) w = h * aspect; else h = w / aspect; }
    sel = { x: (W - w) / 2, y: (H - h) / 2, w, h };
    normalize();
    draw();
  }

  // 현재 선택 영역 중심을 유지하며 비율 적용
  function applyAspect() {
    if (!sel || !aspect) return;
    const cx = sel.x + sel.w / 2, cy = sel.y + sel.h / 2;
    let w = sel.w, h = w / aspect;
    if (h > src.height) { h = src.height; w = h * aspect; }
    if (w > src.width) { w = src.width; h = w / aspect; }
    sel = { x: clamp(cx - w / 2, 0, src.width - w), y: clamp(cy - h / 2, 0, src.height - h), w, h };
  }

  // anchor(고정 꼭짓점)에서 포인터 p 까지 영역 만들기
  function resizeFrom(anchor, p) {
    const dx = p.x - anchor.x, dy = p.y - anchor.y;
    const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
    const maxW = sx > 0 ? src.width - anchor.x : anchor.x;
    const maxH = sy > 0 ? src.height - anchor.y : anchor.y;
    let w = Math.min(Math.abs(dx), maxW), h = Math.min(Math.abs(dy), maxH);
    if (aspect) {
      if (w / aspect > h) h = w / aspect; else w = h * aspect;
      if (w > maxW) { w = maxW; h = w / aspect; }
      if (h > maxH) { h = maxH; w = h * aspect; }
    }
    sel = { x: sx > 0 ? anchor.x : anchor.x - w, y: sy > 0 ? anchor.y : anchor.y - h, w, h };
  }

  /* ---------- 포인터 ---------- */
  const toSrc = (e) => {
    const r = cv.getBoundingClientRect();
    return {
      x: clamp(((e.clientX - r.left) / r.width) * src.width, 0, src.width),
      y: clamp(((e.clientY - r.top) / r.height) * src.height, 0, src.height),
    };
  };
  const tol = () => HANDLE / (cv.getBoundingClientRect().width / src.width);

  function hit(p) {
    if (!sel) return null;
    const t = tol();
    const corners = {
      nw: [sel.x, sel.y], ne: [sel.x + sel.w, sel.y],
      sw: [sel.x, sel.y + sel.h], se: [sel.x + sel.w, sel.y + sel.h],
    };
    for (const [k, [cx, cy]] of Object.entries(corners)) {
      if (Math.abs(p.x - cx) <= t && Math.abs(p.y - cy) <= t) return k;
    }
    if (p.x > sel.x && p.x < sel.x + sel.w && p.y > sel.y && p.y < sel.y + sel.h) return 'move';
    return null;
  }

  cv.addEventListener('pointerdown', (e) => {
    if (!src || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    const p = toSrc(e);
    const h = hit(p);
    const prev = sel && { ...sel };
    if (h === 'move') drag = { mode: 'move', start: p, orig: { ...sel } };
    else if (h) {
      // 잡은 모서리의 반대쪽 꼭짓점을 고정
      const ax = h[1] === 'w' ? sel.x + sel.w : sel.x;
      const ay = h[0] === 'n' ? sel.y + sel.h : sel.y;
      drag = { mode: 'resize', anchor: { x: ax, y: ay }, prev };
    } else drag = { mode: 'new', anchor: p, prev };
  });

  cv.addEventListener('pointermove', (e) => {
    if (!src) return;
    const p = toSrc(e);
    if (!drag) { cv.style.cursor = CURSOR[hit(p)] || 'crosshair'; return; }
    if (drag.mode === 'move') {
      sel.x = clamp(drag.orig.x + (p.x - drag.start.x), 0, src.width - sel.w);
      sel.y = clamp(drag.orig.y + (p.y - drag.start.y), 0, src.height - sel.h);
    } else {
      resizeFrom(drag.anchor, p);
    }
    requestDraw();
  });

  const endDrag = () => {
    if (!drag) return;
    // 너무 작은 영역(단순 클릭)은 이전 선택 유지
    if (drag.mode !== 'move' && (!sel || sel.w < 2 || sel.h < 2)) sel = drag.prev;
    drag = null;
    normalize();
    draw();
  };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);

  // 방향키로 미세 이동
  document.addEventListener('keydown', (e) => {
    if (!sel || editor.hidden) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const step = e.shiftKey ? 10 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    sel.x = clamp(sel.x + d[0], 0, src.width - sel.w);
    sel.y = clamp(sel.y + d[1], 0, src.height - sel.h);
    draw();
  });

  /* ---------- 숫자 입력 ↔ 선택 영역 ---------- */
  function syncInputs(force = false) {
    if (!sel) return;
    [[inX, sel.x], [inY, sel.y], [inW, sel.w], [inH, sel.h]].forEach(([el, v]) => {
      if (force || document.activeElement !== el) el.value = Math.round(v);
    });
  }

  function fromInputs(changed, final) {
    if (!sel) return;
    let [x, y, w, h] = [inX, inY, inW, inH].map((el) => Math.round(Number(el.value)));
    if (![x, y, w, h].every(Number.isFinite)) return;
    w = clamp(w, 1, src.width);
    h = clamp(h, 1, src.height);
    if (aspect) {
      if (changed === inH) w = h * aspect; else h = w / aspect;
      if (w > src.width) { w = src.width; h = w / aspect; }
      if (h > src.height) { h = src.height; w = h * aspect; }
    }
    sel = { x: clamp(x, 0, src.width - w), y: clamp(y, 0, src.height - h), w, h };
    if (final) { normalize(); syncInputs(true); }
    draw();
  }
  [inX, inY, inW, inH].forEach((el) => {
    el.addEventListener('input', () => fromInputs(el, false));
    el.addEventListener('change', () => fromInputs(el, true));
  });

  /* ---------- 비율 ---------- */
  $('#crop-aspect').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    U.$$('#crop-aspect button').forEach((x) => x.classList.toggle('active', x === b));
    if (b.dataset.v === 'free') aspect = null;
    else { const [a, c] = b.dataset.v.split(':').map(Number); aspect = a / c; }
    if (!src) return;
    applyAspect();
    normalize();
    draw();
  });

  $('#crop-reset').addEventListener('click', resetSel);

  /* ---------- 회전 · 반전 (선택 영역도 같이 변환) ---------- */
  function transform(kind) {
    if (!src) return;
    const W = src.width, H = src.height;
    const rot = kind === 'rl' || kind === 'rr';
    const c = document.createElement('canvas');
    c.width = rot ? H : W;
    c.height = rot ? W : H;
    const g = c.getContext('2d');
    if (kind === 'rr') { g.translate(H, 0); g.rotate(Math.PI / 2); }
    else if (kind === 'rl') { g.translate(0, W); g.rotate(-Math.PI / 2); }
    else if (kind === 'fh') { g.translate(W, 0); g.scale(-1, 1); }
    else { g.translate(0, H); g.scale(1, -1); }
    g.drawImage(src, 0, 0);
    const s = sel;
    if (s) {
      if (kind === 'rr') sel = { x: H - s.y - s.h, y: s.x, w: s.h, h: s.w };
      else if (kind === 'rl') sel = { x: s.y, y: W - s.x - s.w, w: s.h, h: s.w };
      else if (kind === 'fh') sel = { ...s, x: W - s.x - s.w };
      else sel = { ...s, y: H - s.y - s.h };
    }
    src.width = src.height = 0; // 이전 캔버스 메모리 해제
    src = c;
    if (rot && aspect) applyAspect();
    normalize();
    layout();
  }
  $('#crop-rl').addEventListener('click', () => transform('rl'));
  $('#crop-rr').addEventListener('click', () => transform('rr'));
  $('#crop-fh').addEventListener('click', () => transform('fh'));
  $('#crop-fv').addEventListener('click', () => transform('fv'));

  /* ---------- 저장 ---------- */
  function syncQuality() {
    qField.hidden = fmtSel.value === 'image/png';
    qVal.textContent = qIn.value;
  }
  fmtSel.addEventListener('change', syncQuality);
  qIn.addEventListener('input', syncQuality);

  $('#crop-save').addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
    if (!src || !sel) U.fail('먼저 이미지를 선택하세요');
    normalize();
    const { x, y, w, h } = sel;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const g = out.getContext('2d');
    const type = fmtSel.value;
    if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
    g.drawImage(src, x, y, w, h, 0, 0, w, h);
    const blob = await U.canvasToBlob(out, type, type === 'image/png' ? undefined : Number(qIn.value) / 100);
    U.download(blob, `${fileName}_crop.${U.extFor(blob.type)}`);
  }));

  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(layout);
  });
})();
