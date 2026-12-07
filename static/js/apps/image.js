/* ==========================================================
   이미지 편집 — 한 화면에서 자르기 · 합치기 · 텍스트 · 펜 · 도형,
   저장할 때 용량 줄이기와 형식 변환(PNG · JPG · WebP · ICO · BMP)
   ========================================================== */
(() => {
  'use strict';
  const { $, $$ } = U;
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

  U.registerIcons({
    shapes: '<path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z"/><rect x="3" y="14" width="7" height="7" rx="1"/><circle cx="17.5" cy="17.5" r="3.5"/>',
    line: '<path d="M5 19 19 5"/>',
    'align-left': '<path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/>',
    'align-center': '<path d="M17 12H7"/><path d="M19 18H5"/><path d="M21 6H3"/>',
    'align-right': '<path d="M21 12H9"/><path d="M21 18H7"/><path d="M21 6H3"/>',
    'image-plus': '<path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><circle cx="9" cy="9" r="2"/>',
    mosaic: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/><path d="M3.5 3.5h5.5v5.5H3.5z" fill="currentColor"/><path d="M9 9h6v6H9z" fill="currentColor"/><path d="M15 3.5h5.5V9H15z" fill="currentColor"/><path d="M3.5 15H9v5.5H3.5z" fill="currentColor"/><path d="M15 15h5.5v5.5H15z" fill="currentColor"/>',
  });

  /* ---------- 상수 ---------- */
  const FONTS = {
    sans: '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif',
    serif: '"Nanum Myeongjo", "AppleMyungjo", "Batang", "Noto Serif KR", serif',
    mono: 'ui-monospace, "D2Coding", Consolas, "Courier New", monospace',
  };
  const TEXT_BG = { none: null, white: '#ffffff', black: '#111111', dim: 'rgba(0, 0, 0, .55)' };
  const LH = 1.25;                 // 글자 줄 높이 배수
  const SEL = '#2f6bff';
  const MAX_SIDE = 16384;          // 캔버스 한 변 최대
  const MAX_PIXELS = 120e6;        // 캔버스 최대 픽셀 수
  const MAX_CSS = 24000;           // 확대 시 화면 표시 최대 크기(px)
  const M = 14;                    // 레이어 여백(px): 가장자리 손잡이도 잡을 수 있게 이미지보다 조금 넓게
  const TOOLS = ['select', 'crop', 'text', 'pen', 'shape', 'mosaic', 'merge'];
  const KEYS = { v: 'select', c: 'crop', t: 'text', p: 'pen', u: 'shape', b: 'mosaic', m: 'merge' };
  const SHAPES = ['rect', 'ellipse', 'arrow', 'line'];

  /* ---------- 요소 ---------- */
  const startEl = $('#img-start'), editorEl = $('#img-editor');
  const wrap = $('#img-wrap'), stage = $('#img-stage'), layer = $('#img-layer');
  const lctx = layer.getContext('2d');
  const ta = $('#img-text');
  const mergeBox = $('#merge-box'), mergeCv = $('#merge-preview'), mergeEmpty = $('#merge-empty');
  const trayEl = $('#img-tray'), infoEl = $('#img-info');
  const ui = {
    font: $('#st-font'), size: $('#st-size'), color: $('#st-color'), width: $('#st-width'), widthVal: $('#st-width-val'),
    hl: $('#st-hl'), bold: $('#st-bold'), bg: $('#st-bg'), fill: $('#st-fill'),
  };
  const mctx = document.createElement('canvas').getContext('2d'); // 글자 폭 측정용

  /* ---------- 상태 ---------- */
  let docs = [];             // 불러온 이미지(문서) 목록
  let cur = null;            // 현재 문서
  let uid = 0, oid = 1;
  let tool = 'select';
  let shapeKind = 'rect';
  let selectedId = null;
  let action = null;         // 진행 중인 포인터 동작
  let editing = null;        // 입력 중인 글자
  let styleBefore = null;    // 스타일 조작 시작 전 상태(되돌리기용)
  let crop = null;           // 자르기 영역(이미지 px)
  let zoom = { fit: true, k: 1 };
  let k = 1;                 // 화면 px / 이미지 px
  let lr = 1;                // 레이어 캔버스 해상도 배수
  let pendingSave = false;
  let stTouched = false;
  const st = { color: '#e5484d', width: 6, hl: false, font: 'sans', size: 48, bold: true, bg: 'none', align: 'left', fill: false };
  const merge = { dir: 'h', cols: 2, size: 'max', align: 0.5, gap: 0, pad: 0, bg: '#ffffff' };
  // 모자이크(가리기) 마지막 설정 — 다음 영역에 그대로 사용
  const mz = { mode: 'pixel', shape: 'rect', strength: 35, opacity: 100, tint: '#18181b' };

  const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const imgW = () => cur.base.width;
  const imgH = () => cur.base.height;
  const selected = () => (cur && cur.objects.find((o) => o.id === selectedId)) || null;
  const clone = (v) => JSON.parse(JSON.stringify(v));

  // 캔버스 filter(blur) 지원 여부 — 없으면 축소·확대 방식으로 흐림
  const canFilter = (() => {
    try {
      const a = makeCanvas(5, 1), ga = a.getContext('2d');
      ga.fillStyle = '#000';
      ga.fillRect(2, 0, 1, 1);
      const b = makeCanvas(5, 1), gb = b.getContext('2d');
      if (typeof gb.filter !== 'string') return false;
      gb.filter = 'blur(1px)';
      gb.drawImage(a, 0, 0);
      return gb.getImageData(1, 0, 1, 1).data[3] > 0;
    } catch { return false; }
  })();

  function newDoc(base, { name = 'image.png', type = 'image/png', size = null } = {}) {
    const d = { id: ++uid, name, base, objects: [], undo: [], redo: [], origType: type, origSize: size, include: true, version: 0 };
    d.thumb = makeCanvas(1, 1);
    updateThumb(d);
    return d;
  }

  /* =========================================================
     이미지 불러오기
     ========================================================= */
  const dz = U.dropzone('#img-drop', addFiles, { paste: true });

  async function addFiles(files) {
    const added = [];
    const totalBytes = files.reduce((a, f) => a + (f.size || 0), 0);
    // 여러 장이거나 큰 파일이면 진행 표시 (화면은 계속 쓸 수 있음)
    const prog = files.length > 1 || totalBytes > 8 * 1024 * 1024 ? U.progress('이미지 불러오기', { fraction: 0, label: `0/${files.length}장` }) : null;
    let i = 0;
    for (const f of files) {
      prog?.set(i / files.length, `${i + 1}/${files.length}장 · ${f.name || '이미지'}`);
      i++;
      await U.tick();
      try {
        const img = await U.loadImage(f);
        let w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
        const s = Math.min(1, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_PIXELS / (w * h)));
        if (s < 1) { w = Math.round(w * s); h = Math.round(h * s); U.toast(`${f.name}: 너무 커서 ${w}×${h}로 줄여서 열었습니다`); }
        const c = makeCanvas(w, h);
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        added.push(newDoc(c, { name: f.name || 'image.png', type: f.type, size: f.size }));
      } catch {
        U.toast(`${f.name || '이미지'}: 열 수 없는 이미지입니다`, 'error');
      }
    }
    if (prog) { if (added.length) prog.done(`${added.length}장 열었습니다`); else prog.fail('열 수 있는 이미지가 없습니다'); }
    if (added.length) openDocs(added);
  }

  function openDocs(added) {
    if (editing) commitText();
    docs.push(...added);
    if (!stTouched) defaultsFor(added[0]);
    const first = editorEl.hidden;
    if (first) { startEl.hidden = true; editorEl.hidden = false; }
    if (tool === 'merge' && !first) { renderTray(); renderMerge(); }
    else switchDoc(added[0]);
    if (first) setTool(tool, { force: true });
    if (pendingSave) { pendingSave = false; openSave(); }
  }

  $('#blank-make').addEventListener('click', () => {
    const w = clamp(Math.round(U.num($('#blank-w').value)) || 1200, 16, 8000);
    const h = clamp(Math.round(U.num($('#blank-h').value)) || 800, 16, 8000);
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    openDocs([newDoc(c, { name: 'canvas.png' })]);
  });

  $('#img-add').addEventListener('click', () => dz.open());

  // 편집 중에도 캔버스 영역에 파일을 끌어다 놓으면 추가
  ['dragenter', 'dragover'].forEach((ev) => wrap.addEventListener(ev, (e) => {
    if (Array.from(e.dataTransfer?.types || []).includes('Files')) { e.preventDefault(); wrap.classList.add('is-drop'); }
  }));
  ['dragleave', 'drop'].forEach((ev) => wrap.addEventListener(ev, () => wrap.classList.remove('is-drop')));
  wrap.addEventListener('drop', (e) => {
    const files = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  });

  // 처음 연 이미지 크기에 맞춰 굵기 · 글자 크기 기본값
  function defaultsFor(d) {
    const m = Math.min(d.base.width, d.base.height);
    st.width = clamp(Math.round(m / 150), 2, 60);
    st.size = clamp(Math.round(m / 12), 14, 400);
    syncUiFromSt();
  }

  /* =========================================================
     문서 전환 · 화면 배치
     ========================================================= */
  function switchDoc(d) {
    if (editing) commitText();
    finishAction();
    cur = d;
    selectedId = null;
    mountBase();
    resetCrop();
    zoom = { fit: true, k: 1 };
    layout();
    renderTray();
    updateInfo();
    syncButtons();
    refreshOpts();
  }

  function mountBase() {
    const old = stage.querySelector('canvas.img-base');
    if (old === cur.base) return;
    old?.remove();
    cur.base.classList.add('img-base');
    stage.insertBefore(cur.base, layer);
  }

  function layout() {
    if (!cur || tool === 'merge') return;
    const w = imgW(), h = imgH();
    if (zoom.fit) {
      const aw = Math.max(80, wrap.clientWidth - 34), ah = Math.max(120, wrap.clientHeight - 34);
      k = Math.min(1, aw / w, ah / h);
    } else k = zoom.k;
    k = Math.min(k, MAX_CSS / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    k = cw / w;
    stage.style.width = cw + 'px';
    stage.style.height = ch + 'px';
    cur.base.style.width = cw + 'px';
    cur.base.style.height = ch + 'px';
    cur.base.style.imageRendering = k >= 2 ? 'pixelated' : '';
    lr = Math.min(window.devicePixelRatio || 1, 8192 / (cw + M * 2), 8192 / (ch + M * 2));
    layer.width = Math.max(1, Math.round((cw + M * 2) * lr));
    layer.height = Math.max(1, Math.round((ch + M * 2) * lr));
    layer.style.width = cw + M * 2 + 'px';
    layer.style.height = ch + M * 2 + 'px';
    layer.style.left = layer.style.top = -M + 'px';
    $('#zoom-label').textContent = `${Math.round(k * 100)}%`;
    placeEditor();
    render();
  }
  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => { if (tool === 'merge') renderMerge(); else if (zoom.fit) layout(); });
  });

  // 확대 · 축소 (화면 가운데 기준 유지)
  function setZoom(nk) {
    if (!cur || tool === 'merge') return;
    const cx = (wrap.scrollLeft + wrap.clientWidth / 2) / k, cy = (wrap.scrollTop + wrap.clientHeight / 2) / k;
    zoom = { fit: false, k: clamp(nk, 0.02, 16) };
    layout();
    wrap.scrollLeft = cx * k - wrap.clientWidth / 2;
    wrap.scrollTop = cy * k - wrap.clientHeight / 2;
  }
  const STEPS = [0.05, 0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
  $('#zoom-in').addEventListener('click', () => setZoom(STEPS.find((s) => s > k + 1e-3) ?? k * 1.25));
  $('#zoom-out').addEventListener('click', () => setZoom([...STEPS].reverse().find((s) => s < k - 1e-3) ?? k / 1.25));
  $('#zoom-label').addEventListener('click', () => setZoom(1));
  $('#zoom-fit').addEventListener('click', () => { zoom = { fit: true, k: 1 }; layout(); });
  wrap.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !cur || tool === 'merge') return;
    e.preventDefault();
    setZoom(k * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }, { passive: false });

  const toImg = (e) => {
    const r = layer.getBoundingClientRect();
    return { x: (e.clientX - r.left - M) / k, y: (e.clientY - r.top - M) / k };
  };

  function updateInfo() {
    if (!cur) { infoEl.textContent = ''; return; }
    const t = (cur.origType || '').replace('image/', '').replace('jpeg', 'jpg').replace('x-icon', 'ico').replace('vnd.microsoft.icon', 'ico').toUpperCase();
    const parts = [cur.name, `${imgW()} × ${imgH()}px`];
    if (cur.origSize) parts.push(`${t} ${U.fmtBytes(cur.origSize)}`);
    if (cur.undo.length) parts.push('편집됨');
    infoEl.textContent = parts.join(' · ');
  }

  /* =========================================================
     개체 그리기
     ========================================================= */
  const fontOf = (o) => `${o.bold ? 700 : 400} ${o.size}px ${FONTS[o.font] || FONTS.sans}`;
  const normRect = (o) => ({ x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) });

  function textBox(o) {
    mctx.font = fontOf(o);
    const lines = o.text.split('\n');
    const widths = lines.map((l) => mctx.measureText(l).width);
    const pad = o.size * 0.25;
    const tw = Math.max(...widths, o.size * 0.3);
    return { lines, widths, pad, tw, w: tw + pad * 2, h: lines.length * o.size * LH + pad * 2 };
  }

  function drawObj(g, o, d, idx, q = 1) {
    if (o.type === 'mosaic') { drawMosaic(g, o, d, idx, q); return; }
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    switch (o.type) {
      case 'pen': {
        g.strokeStyle = g.fillStyle = o.color;
        g.lineWidth = o.width;
        if (o.hl) g.globalAlpha = 0.4;
        const pts = o.points;
        g.beginPath();
        if (pts.length === 1) {
          g.arc(pts[0].x, pts[0].y, o.width / 2, 0, Math.PI * 2);
          g.fill();
        } else {
          g.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length - 1; i++) {   // 중간점 곡선으로 부드럽게
            g.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
          }
          const last = pts[pts.length - 1];
          g.lineTo(last.x, last.y);
          g.stroke();
        }
        break;
      }
      case 'line':
      case 'arrow': {
        g.strokeStyle = g.fillStyle = o.color;
        g.lineWidth = o.width;
        let { x1, y1, x2, y2 } = o;
        if (o.type === 'arrow') {
          const ang = Math.atan2(y2 - y1, x2 - x1);
          const head = Math.min(Math.hypot(x2 - x1, y2 - y1), Math.max(14, o.width * 3.5));
          const sp = Math.PI / 7;
          g.beginPath();
          g.moveTo(x2, y2);
          g.lineTo(x2 - head * Math.cos(ang - sp), y2 - head * Math.sin(ang - sp));
          g.lineTo(x2 - head * Math.cos(ang + sp), y2 - head * Math.sin(ang + sp));
          g.closePath();
          g.fill();
          x2 -= Math.cos(ang) * head * 0.7;   // 선은 화살촉 안쪽까지만
          y2 -= Math.sin(ang) * head * 0.7;
        }
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
        break;
      }
      case 'rect':
      case 'ellipse': {
        const b = normRect(o);
        g.beginPath();
        if (o.type === 'rect') g.rect(b.x, b.y, b.w, b.h);
        else g.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
        if (o.fill) { g.fillStyle = o.color; g.fill(); }
        else {
          g.strokeStyle = o.color;
          g.lineWidth = o.width;
          if (o.type === 'rect') g.lineJoin = 'miter';
          g.stroke();
        }
        break;
      }
      case 'text': {
        const m = textBox(o), lh = o.size * LH;
        const bg = TEXT_BG[o.bg];
        if (bg) {
          g.fillStyle = bg;
          g.beginPath();
          if (g.roundRect) g.roundRect(o.x, o.y, m.w, m.h, o.size * 0.18); else g.rect(o.x, o.y, m.w, m.h);
          g.fill();
        }
        g.font = fontOf(o);
        g.textBaseline = 'middle';
        g.fillStyle = o.color;
        const ax = o.align === 'center' ? o.x + m.pad + m.tw / 2 : o.align === 'right' ? o.x + m.pad + m.tw : o.x + m.pad;
        g.textAlign = o.align === 'center' || o.align === 'right' ? o.align : 'left';
        m.lines.forEach((l, i) => g.fillText(l, ax, o.y + m.pad + i * lh + lh / 2));
        break;
      }
    }
    g.restore();
  }
  /** 문서의 개체를 순서대로 그리기. q: 화면 px / 이미지 px (모자이크 계산 해상도) */
  function drawObjects(g, d, { skipId = null, q = 1 } = {}) {
    d.objects.forEach((o, i) => { if (o.id !== skipId) drawObj(g, o, d, i, q); });
  }

  /* ---------- 모자이크 · 흐림 · 채우기 (가리기 영역) ----------
     아래에 깔린 원본 + 그보다 아래 개체를 영역만큼 잘라 효과를 줍니다.
     화면에서는 화면 해상도(q)로, 저장할 때는 원본 해상도(q=1)로 계산하며
     모자이크 칸 격자는 이미지 px 기준이라 어떤 배율에서도 같은 모양입니다. */
  const mzBlock = (o) => Math.max(2, Math.round((o.strength / 100) * (o.ref || 1000) / 8));   // 모자이크 칸 크기(이미지 px)
  const mzBlur = (o) => Math.max(0.5, (o.strength / 100) * (o.ref || 1000) / 7);            // 흐림 반경(이미지 px)
  const baseIds = new WeakMap();
  let baseSeq = 0;
  const baseId = (c) => { if (!baseIds.has(c)) baseIds.set(c, ++baseSeq); return baseIds.get(c); };
  const mzCache = new WeakMap();   // 개체 → Map(q → { key, img })

  /** 이미지 영역(x,y,w,h — 이미지 안쪽)의 원본 + idx 아래 개체를 q 배율로 */
  function composite(d, idx, x, y, w, h, q) {
    const cw = Math.max(1, Math.round(w * q)), ch = Math.max(1, Math.round(h * q));
    const c = makeCanvas(cw, ch), g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(d.base, x, y, w, h, 0, 0, cw, ch);
    if (idx > 0) {
      g.setTransform(cw / w, 0, 0, ch / h, (-x * cw) / w, (-y * ch) / h);
      for (let i = 0; i < idx; i++) drawObj(g, d.objects[i], d, i, q);
    }
    return c;
  }

  /** 가장자리 늘이기로 여백(pad)을 붙인 영역 이미지 (흐림 경계가 어두워지지 않게) */
  function paddedSource(d, idx, x0, y0, w, h, pad, q) {
    const W = d.base.width, H = d.base.height;
    const px0 = x0 - pad, py0 = y0 - pad, pw = w + pad * 2, ph = h + pad * 2;
    const ix0 = Math.max(0, px0), iy0 = Math.max(0, py0), ix1 = Math.min(W, px0 + pw), iy1 = Math.min(H, py0 + ph);
    const comp = composite(d, idx, ix0, iy0, ix1 - ix0, iy1 - iy0, q);
    const P = makeCanvas(Math.max(1, Math.round(pw * q)), Math.max(1, Math.round(ph * q)));
    const g = P.getContext('2d');
    const L = (ix0 - px0) * q, T = (iy0 - py0) * q, cw = comp.width, ch = comp.height;
    const R = P.width - L - cw, B = P.height - T - ch;
    g.drawImage(comp, L, T);
    // 위 · 아래 · 왼쪽 · 오른쪽 · 모서리 늘이기
    if (L > 0) g.drawImage(comp, 0, 0, 1, ch, 0, T, L, ch);
    if (R > 0) g.drawImage(comp, cw - 1, 0, 1, ch, L + cw, T, R, ch);
    if (T > 0) g.drawImage(comp, 0, 0, cw, 1, L, 0, cw, T);
    if (B > 0) g.drawImage(comp, 0, ch - 1, cw, 1, L, T + ch, cw, B);
    if (L > 0 && T > 0) g.drawImage(comp, 0, 0, 1, 1, 0, 0, L, T);
    if (R > 0 && T > 0) g.drawImage(comp, cw - 1, 0, 1, 1, L + cw, 0, R, T);
    if (L > 0 && B > 0) g.drawImage(comp, 0, ch - 1, 1, 1, 0, T + ch, L, B);
    if (R > 0 && B > 0) g.drawImage(comp, cw - 1, ch - 1, 1, 1, L + cw, T + ch, R, B);
    return P;
  }

  function mosaicImage(d, idx, o, x0, y0, w, h, q) {
    const below = idx > 0 ? JSON.stringify(d.objects.slice(0, idx)) : '';
    const key = [x0, y0, w, h, o.mode, o.mode === 'pixel' ? mzBlock(o) : mzBlur(o), baseId(d.base), below].join('|');
    const qk = q.toFixed(4);
    let per = mzCache.get(o);
    if (!per) { per = new Map(); mzCache.set(o, per); }
    const hit = per.get(qk);
    if (hit && hit.key === key) return hit.img;
    let img;
    if (o.mode === 'pixel') {
      const b = mzBlock(o);
      const nx = Math.max(1, Math.ceil(w / b)), ny = Math.max(1, Math.ceil(h / b));
      const src = composite(d, idx, x0, y0, w, h, Math.max(q, Math.min(1, (nx * 2) / w)));
      img = makeCanvas(nx, ny);
      const g = img.getContext('2d');
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, nx, ny);
    } else {
      const r = mzBlur(o), pad = Math.ceil(r * 3);
      const P = paddedSource(d, idx, x0, y0, w, h, pad, q);
      img = makeCanvas(Math.max(1, Math.round(w * q)), Math.max(1, Math.round(h * q)));
      const g = img.getContext('2d');
      const off = -pad * q;
      if (canFilter) {
        g.filter = `blur(${r * q}px)`;
        g.drawImage(P, off, off);
      } else {   // 축소했다 다시 키우는 방식
        const f = Math.max(1, r * q * 0.7);
        const sm = makeCanvas(Math.max(1, Math.round(P.width / f)), Math.max(1, Math.round(P.height / f)));
        const gs = sm.getContext('2d');
        gs.imageSmoothingQuality = 'high';
        gs.drawImage(P, 0, 0, sm.width, sm.height);
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(sm, off, off, P.width, P.height);
      }
    }
    per.set(qk, { key, img });
    if (per.size > 4) per.delete(per.keys().next().value);
    return img;
  }

  function drawMosaic(g, o, d, idx, q) {
    const R = normRect(o);
    if (R.w < 0.5 || R.h < 0.5) return;
    g.save();
    g.globalAlpha = clamp(o.opacity, 0, 100) / 100;
    g.beginPath();
    if (o.shape === 'ellipse') g.ellipse(R.x + R.w / 2, R.y + R.h / 2, R.w / 2, R.h / 2, 0, 0, Math.PI * 2);
    else g.rect(R.x, R.y, R.w, R.h);
    if (o.mode === 'fill') {
      g.fillStyle = o.tint || '#000';
      g.fill();
    } else if (d) {
      g.clip();
      const W = d.base.width, H = d.base.height;
      const x0 = clamp(Math.floor(R.x), 0, W), y0 = clamp(Math.floor(R.y), 0, H);
      const x1 = clamp(Math.ceil(R.x + R.w), 0, W), y1 = clamp(Math.ceil(R.y + R.h), 0, H);
      if (x1 - x0 >= 1 && y1 - y0 >= 1) {
        const img = mosaicImage(d, idx, o, x0, y0, x1 - x0, y1 - y0, clamp(q, 0.02, 1));
        g.imageSmoothingEnabled = o.mode !== 'pixel';
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, x0, y0, x1 - x0, y1 - y0);
      }
    }
    g.restore();
  }

  function bbox(o) {
    if (o.type === 'pen') {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of o.points) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
      const r = o.width / 2;
      return { x: x0 - r, y: y0 - r, w: x1 - x0 + o.width, h: y1 - y0 + o.width };
    }
    if (o.type === 'text') { const m = textBox(o); return { x: o.x, y: o.y, w: m.w, h: m.h }; }
    if (o.type === 'mosaic') return normRect(o);
    const b = normRect(o);
    const r = o.fill && (o.type === 'rect' || o.type === 'ellipse') ? 0 : o.width / 2;
    return { x: b.x - r, y: b.y - r, w: b.w + r * 2, h: b.h + r * 2 };
  }

  // 문서를 임의의 위치 · 크기로 그리기 (미리보기 · 합치기 · 썸네일 · 저장 공용)
  function drawDocRect(g, d, x, y, w, h) {
    g.save();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.translate(x, y);
    g.scale(w / d.base.width, h / d.base.height);
    g.drawImage(d.base, 0, 0);
    drawObjects(g, d, { q: w / d.base.width });
    g.restore();
  }
  // 개체까지 합친 원본 크기 캔버스
  function flatten(d) {
    if (!d.objects.length) return d.base;
    const c = makeCanvas(d.base.width, d.base.height);
    const g = c.getContext('2d');
    g.drawImage(d.base, 0, 0);
    drawObjects(g, d);
    return c;
  }

  /* ---------- 레이어 렌더 ---------- */
  let raf = 0;
  const requestRender = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };

  function render() {
    if (!cur || tool === 'merge') return;
    const s = k * lr;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, layer.width, layer.height);
    lctx.setTransform(s, 0, 0, s, M * lr, M * lr);
    lctx.save();
    lctx.beginPath();
    lctx.rect(0, 0, imgW(), imgH());
    lctx.clip();
    drawObjects(lctx, cur, { skipId: editing?.id, q: s });
    lctx.restore();
    if (tool === 'crop') drawCrop();
    else drawSelection();
  }

  function handlesOf(o) {
    if (o.type === 'line' || o.type === 'arrow') return [{ id: 'p1', x: o.x1, y: o.y1 }, { id: 'p2', x: o.x2, y: o.y2 }];
    if (o.type === 'pen') return [];
    const b = o.type === 'text' ? bbox(o) : normRect(o);
    return [
      { id: 'tl', x: b.x, y: b.y }, { id: 'tr', x: b.x + b.w, y: b.y },
      { id: 'br', x: b.x + b.w, y: b.y + b.h }, { id: 'bl', x: b.x, y: b.y + b.h },
    ];
  }

  function drawSelection() {
    const o = selected();
    if (!o || (editing && editing.id === o.id)) return;
    const px = 1 / k, b = bbox(o), pad = 4 * px;
    const g = lctx;
    g.save();
    g.setLineDash([5 * px, 4 * px]);
    g.lineWidth = 1.5 * px;
    g.strokeStyle = SEL;
    if (o.type !== 'line' && o.type !== 'arrow') g.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
    g.setLineDash([]);
    for (const h of handlesOf(o)) {
      const r = 5 * px;
      g.beginPath();
      if (h.id.startsWith('p')) g.arc(h.x, h.y, r, 0, Math.PI * 2);
      else g.rect(h.x - r, h.y - r, r * 2, r * 2);
      g.fillStyle = '#fff';
      g.fill();
      g.lineWidth = 1.5 * px;
      g.strokeStyle = SEL;
      g.stroke();
    }
    g.restore();
  }

  /* =========================================================
     되돌리기 (문서별)
     ========================================================= */
  const snap = () => ({ base: cur.base, objects: clone(cur.objects) });
  function commit(before) {           // 변경 "전" 상태를 기록
    cur.undo.push(before);
    if (cur.undo.length > 60) cur.undo.shift();
    cur.redo = [];
    changed();
  }
  let changeTimer = 0;
  function changed() {
    cur.version++;
    syncButtons();
    clearTimeout(changeTimer);
    const d = cur;
    changeTimer = setTimeout(() => { updateThumb(d); updateInfo(); }, 150);
  }
  function restore(s) {
    const sizeChanged = s.base.width !== cur.base.width || s.base.height !== cur.base.height;
    cur.base = s.base;
    cur.objects = s.objects;
    if (!selected()) selectedId = null;
    mountBase();
    if (sizeChanged || tool === 'crop') resetCrop();
    layout();
    refreshOpts();
    changed();
  }
  function undo() {
    if (editing) cancelEdit();
    finishAction();
    if (!cur?.undo.length) return;
    cur.redo.push(snap());
    restore(cur.undo.pop());
  }
  function redo() {
    if (editing) cancelEdit();
    finishAction();
    if (!cur?.redo.length) return;
    cur.undo.push(snap());
    restore(cur.redo.pop());
  }
  function syncButtons() {
    $('#img-undo').disabled = !cur?.undo.length;
    $('#img-redo').disabled = !cur?.redo.length;
  }
  $('#img-undo').addEventListener('click', undo);
  $('#img-redo').addEventListener('click', redo);

  /* =========================================================
     선택 · 이동 · 크기 조절
     ========================================================= */
  function distSeg(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
    const t = len2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }
  function hitObj(o, p, tol) {
    if (o.type === 'pen') {
      const r = tol + o.width / 2;
      return o.points.some((q, j) => (j === 0 ? Math.hypot(p.x - q.x, p.y - q.y) : distSeg(p, o.points[j - 1], q)) <= r);
    }
    if (o.type === 'line' || o.type === 'arrow') return distSeg(p, { x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 }) <= tol + o.width / 2;
    const b = bbox(o);
    return p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol;
  }
  function hitTest(p, filter = () => true) {
    const tol = 8 / k;
    for (let i = cur.objects.length - 1; i >= 0; i--) {
      const o = cur.objects[i];
      if (filter(o) && hitObj(o, p, tol)) return o;
    }
    return null;
  }
  function hitHandle(p) {
    const o = selected();
    if (!o) return null;
    const tol = 9 / k;
    return handlesOf(o).find((h) => Math.abs(h.x - p.x) <= tol && Math.abs(h.y - p.y) <= tol) || null;
  }
  function translate(o, dx, dy) {
    if (o.points) o.points.forEach((q) => { q.x += dx; q.y += dy; });
    else if (o.type === 'text') { o.x += dx; o.y += dy; }
    else { o.x1 += dx; o.y1 += dy; o.x2 += dx; o.y2 += dy; }
  }
  const isShape = (o) => o && ['rect', 'ellipse', 'arrow', 'line'].includes(o.type);
  // 현재 도구에서 손잡이로 크기를 바꿀 수 있는 개체인지
  const canResize = (o) => o && (tool === 'select' || (tool === 'text' && o.type === 'text') || (tool === 'shape' && isShape(o)) || (tool === 'mosaic' && o.type === 'mosaic'));

  function resizeTo(a, p, shift) {
    const o = a.obj, s0 = a.start;
    if (o.type === 'text') {
      const dist = Math.hypot(p.x - a.anchor.x, p.y - a.anchor.y);
      o.size = clamp(Math.round(s0.size * (dist / a.d0)), 4, 4000);
      const m = textBox(o);
      o.x = a.handle.includes('l') ? a.anchor.x - m.w : a.anchor.x;
      o.y = a.handle.includes('t') ? a.anchor.y - m.h : a.anchor.y;
    } else if (o.type === 'line' || o.type === 'arrow') {
      if (a.handle === 'p1') { o.x1 = p.x; o.y1 = p.y; } else { o.x2 = p.x; o.y2 = p.y; }
    } else {
      let { x, y } = p;
      if (shift) {   // 정사각형 · 정원
        const dx = x - a.anchor.x, dy = y - a.anchor.y, d = Math.max(Math.abs(dx), Math.abs(dy));
        x = a.anchor.x + Math.sign(dx || 1) * d;
        y = a.anchor.y + Math.sign(dy || 1) * d;
      }
      o.x1 = a.anchor.x; o.y1 = a.anchor.y; o.x2 = x; o.y2 = y;
    }
  }

  /* =========================================================
     포인터
     ========================================================= */
  layer.addEventListener('pointerdown', (e) => {
    if (!cur || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    if (editing) { commitText(); return; }   // 입력 중 바깥 클릭 → 확정
    const p = toImg(e);
    if (tool === 'crop') { cropDown(e, p); return; }

    // 선택한 개체의 손잡이
    const sel = selected();
    const h = canResize(sel) ? hitHandle(p) : null;
    if (h) {
      layer.setPointerCapture(e.pointerId);
      const a = { kind: 'resize', obj: sel, handle: h.id, before: snap(), committed: false, start: clone(sel) };
      if (sel.type === 'text') {
        const b = bbox(sel);
        a.anchor = { x: h.id.includes('l') ? b.x + b.w : b.x, y: h.id.includes('t') ? b.y + b.h : b.y };
        a.d0 = Math.max(1, Math.hypot(h.x - a.anchor.x, h.y - a.anchor.y));
      } else if (sel.type !== 'line' && sel.type !== 'arrow') {
        const b = normRect(sel);
        a.anchor = { x: h.id.includes('l') ? b.x + b.w : b.x, y: h.id.includes('t') ? b.y + b.h : b.y };
      }
      action = a;
      return;
    }

    if (tool === 'select' || tool === 'text' || tool === 'mosaic') {
      const only = tool === 'text' ? 'text' : tool === 'mosaic' ? 'mosaic' : null;
      const o = hitTest(p, only ? (x) => x.type === only : undefined);
      if (o) {
        selectedId = o.id;
        layer.setPointerCapture(e.pointerId);
        action = { kind: 'move', obj: o, last: p, before: snap(), committed: false };
        syncUiFrom(o);
        refreshOpts();
        render();
        return;
      }
      if (tool === 'text') { startEdit(null, p); return; }
      if (tool === 'select') {
        selectedId = null;
        refreshOpts();
        render();
        return;
      }
    }

    layer.setPointerCapture(e.pointerId);
    const before = snap();
    if (tool === 'pen') {
      selectedId = null;
      const o = { id: oid++, type: 'pen', color: st.color, width: st.width, hl: st.hl, points: [p] };
      cur.objects.push(o);
      action = { kind: 'draw', obj: o, before };
    } else if (tool === 'shape') {
      const o = { id: oid++, type: shapeKind, color: st.color, width: st.width, fill: st.fill, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      cur.objects.push(o);
      action = { kind: 'shape', obj: o, before, committed: false };
    } else if (tool === 'mosaic') {
      selectedId = null;
      const o = {
        id: oid++, type: 'mosaic', mode: mz.mode, shape: mz.shape, strength: mz.strength, opacity: mz.opacity, tint: mz.tint,
        ref: Math.min(imgW(), imgH()), x1: p.x, y1: p.y, x2: p.x, y2: p.y,
      };
      cur.objects.push(o);
      action = { kind: 'shape', obj: o, before, committed: false };
    }
    refreshOpts();
    render();
  });

  layer.addEventListener('pointermove', (e) => {
    if (!cur) return;
    if (!action) { updateCursor(toImg(e)); return; }
    if (action.kind.startsWith('crop')) { cropMove(toImg(e)); return; }
    const o = action.obj;
    if (action.kind === 'draw') {
      const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      (evs.length ? evs : [e]).forEach((ev) => o.points.push(toImg(ev)));
    } else if (action.kind === 'move') {
      const p = toImg(e);
      const dx = p.x - action.last.x, dy = p.y - action.last.y;
      if (!dx && !dy) return;
      if (!action.committed) { commit(action.before); action.committed = true; }
      translate(o, dx, dy);
      action.last = p;
    } else if (action.kind === 'resize') {
      if (!action.committed) { commit(action.before); action.committed = true; }
      resizeTo(action, toImg(e), e.shiftKey);
    } else if (action.kind === 'shape') {
      let { x, y } = toImg(e);
      if (e.shiftKey) {
        const dx = x - o.x1, dy = y - o.y1;
        if (o.type === 'line' || o.type === 'arrow') {       // 45° 단위로 고정
          const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy);
          x = o.x1 + len * Math.cos(ang); y = o.y1 + len * Math.sin(ang);
        } else {
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          x = o.x1 + Math.sign(dx || 1) * d; y = o.y1 + Math.sign(dy || 1) * d;
        }
      }
      o.x2 = x; o.y2 = y;
      if (!action.committed && Math.hypot(o.x2 - o.x1, o.y2 - o.y1) > 3 / k) { commit(action.before); action.committed = true; }
    }
    requestRender();
  });

  function finishAction() {
    if (!action) return;
    const a = action;
    action = null;
    if (a.kind === 'shape') {
      if (!a.committed) cur.objects = cur.objects.filter((x) => x !== a.obj);   // 단순 클릭은 버림
      else { selectedId = a.obj.id; refreshOpts(); }
    } else if (a.kind === 'draw') {
      commit(a.before);
    } else if (a.kind === 'resize' && a.obj.type === 'text') {
      st.size = a.obj.size;
      syncUiFrom(a.obj);
    }
    render();
  }
  layer.addEventListener('pointerup', finishAction);
  layer.addEventListener('pointercancel', finishAction);

  layer.addEventListener('dblclick', (e) => {
    if (!cur || (tool !== 'select' && tool !== 'text')) return;
    const o = hitTest(toImg(e), (x) => x.type === 'text');
    if (o) startEdit(o);
  });

  const RESIZE_CURSOR = { tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize', p1: 'crosshair', p2: 'crosshair' };
  const CROP_CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
  function updateCursor(p) {
    let c = 'crosshair';
    if (tool === 'crop') {
      const h = cropHandleAt(p);
      c = h ? CROP_CURSOR[h] : inCrop(p) ? 'move' : 'crosshair';
    } else {
      const h = canResize(selected()) ? hitHandle(p) : null;
      if (h) c = RESIZE_CURSOR[h.id];
      else if (tool === 'select') c = hitTest(p) ? 'move' : 'default';
      else if (tool === 'text') c = hitTest(p, (x) => x.type === 'text') ? 'move' : 'text';
      else if (tool === 'mosaic' && hitTest(p, (x) => x.type === 'mosaic')) c = 'move';
    }
    layer.style.cursor = c;
  }

  /* =========================================================
     글자 입력
     ========================================================= */
  function startEdit(obj, p) {
    if (obj) {
      editing = { id: obj.id, x: obj.x, y: obj.y, color: obj.color, size: obj.size, bold: obj.bold, font: obj.font, bg: obj.bg, align: obj.align };
      selectedId = obj.id;
      syncUiFrom(obj);
      ta.value = obj.text;
    } else {
      // 클릭한 곳이 첫 줄의 세로 가운데가 되도록
      const pad = st.size * 0.25;
      editing = { id: null, x: p.x - pad, y: p.y - pad - (st.size * LH) / 2, color: st.color, size: st.size, bold: st.bold, font: st.font, bg: st.bg, align: st.align };
      selectedId = null;
      ta.value = '';
    }
    ta.hidden = false;
    placeEditor();
    refreshOpts();
    render();
    const focusEnd = () => { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); };
    focusEnd();
    // 포인터 기본 동작이 포커스를 가져갔다면 다시 입력창으로
    setTimeout(() => { if (editing && document.activeElement !== ta) focusEnd(); }, 0);
  }

  function placeEditor() {
    if (!editing) return;
    const ed = editing;
    const pad = ed.size * 0.25 * k;
    ta.style.left = ed.x * k + 'px';
    ta.style.top = ed.y * k + 'px';
    ta.style.font = `${ed.bold ? 700 : 400} ${ed.size * k}px/${LH} ${FONTS[ed.font] || FONTS.sans}`;
    ta.style.padding = pad + 'px';
    ta.style.color = ed.color;
    ta.style.background = TEXT_BG[ed.bg] || 'rgba(255, 255, 255, .25)';
    ta.style.borderRadius = ed.size * 0.18 * k + 'px';
    ta.style.textAlign = ed.align;
    autosize();
  }
  function autosize() {
    const fs = parseFloat(ta.style.fontSize) || 16;
    ta.style.width = '0px';
    ta.style.height = '0px';
    ta.style.width = Math.max(ta.scrollWidth + fs * 0.5, fs) + 'px';
    ta.style.height = ta.scrollHeight + 2 + 'px';
  }
  ta.addEventListener('input', autosize);
  ta.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing || e.keyCode === 229) return;   // 한글 조합 중
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitText(); }
    else if (e.key === 'Escape') { e.preventDefault(); commitText(); }
  });
  // 입력 중 캔버스 · 도구 막대 밖을 누르면 확정 (blur 로는 확정하지 않음: 색 고르기 등과 충돌)
  document.addEventListener('pointerdown', (e) => {
    if (!editing) return;
    const t = e.target;
    if (t === ta || t === layer || t.closest?.('.toolbar') || t.closest?.('.modal-backdrop')) return;
    commitText();
  }, true);

  function commitText() {
    if (!editing) return;
    const ed = editing;
    editing = null;
    const text = ta.value.replace(/\s+$/, '');
    ta.hidden = true;
    const props = { color: ed.color, size: ed.size, bold: ed.bold, font: ed.font, bg: ed.bg, align: ed.align };
    if (ed.id) {
      const o = cur.objects.find((x) => x.id === ed.id);
      if (o) {
        const changedAny = text !== o.text || Object.keys(props).some((key) => o[key] !== props[key]);
        if (!text.trim()) { commit(snap()); cur.objects = cur.objects.filter((x) => x !== o); selectedId = null; }
        else if (changedAny) { commit(snap()); Object.assign(o, props, { text }); }
      }
    } else if (text.trim()) {
      commit(snap());
      const o = { id: oid++, type: 'text', x: ed.x, y: ed.y, text, ...props };
      cur.objects.push(o);
      selectedId = o.id;
    }
    refreshOpts();
    render();
  }
  function cancelEdit() {
    if (!editing) return;
    editing = null;
    ta.hidden = true;
    render();
  }

  /* =========================================================
     개체 동작 · 스타일 옵션
     ========================================================= */
  function deleteSelected() {
    if (!selected()) return;
    commit(snap());
    cur.objects = cur.objects.filter((o) => o.id !== selectedId);
    selectedId = null;
    refreshOpts();
    render();
  }
  $('#obj-del').addEventListener('click', deleteSelected);
  $('#obj-dup').addEventListener('click', () => {
    const o = selected();
    if (!o) return;
    commit(snap());
    const c = { ...clone(o), id: oid++ };
    translate(c, 24 / k, 24 / k);
    cur.objects.push(c);
    selectedId = c.id;
    render();
  });
  $('#obj-front').addEventListener('click', () => {
    const o = selected();
    if (!o || cur.objects[cur.objects.length - 1] === o) return;
    commit(snap());
    cur.objects = cur.objects.filter((x) => x !== o).concat(o);
    render();
  });

  // 도구 · 선택 개체별로 보여줄 옵션
  const PROPS = {
    text: ['font', 'size', 'color', 'bold', 'bg', 'align'],
    pen: ['color', 'width', 'hl'],
    rect: ['color', 'width', 'fill'], ellipse: ['color', 'width', 'fill'],
    arrow: ['color', 'width'], line: ['color', 'width'],
  };
  // 가리기 옵션: 채우기면 색, 아니면 강도
  const mzKeys = (o) => ['mzmode', 'mzshape', o.mode === 'fill' ? 'mzcolor' : 'mzstrength', 'mzopacity'];
  const propsOf = (o) => (o.type === 'mosaic' ? mzKeys(o) : PROPS[o.type]);
  function refreshOpts() {
    $('#opt-style').hidden = tool === 'crop' || tool === 'merge';
    $('#opt-crop').hidden = tool !== 'crop';
    $('#opt-merge').hidden = tool !== 'merge';
    const sel = selected();
    let keys = [];
    if (editing) keys = PROPS.text.slice();
    else if (tool === 'pen') keys = PROPS.pen.slice();
    else if (tool === 'text') keys = sel ? [...PROPS.text, 'actions'] : PROPS.text.slice();
    else if (tool === 'shape') {
      keys = ['shape', 'color', 'width', 'fill'];
      if (sel) keys = ['shape', ...PROPS[sel.type], 'actions'];
    } else if (tool === 'mosaic') keys = sel?.type === 'mosaic' ? [...mzKeys(sel), 'actions'] : mzKeys(mz);
    else if (tool === 'select') keys = sel ? [...propsOf(sel), 'actions'] : ['hint'];
    $$('#opt-style [data-opt]').forEach((el) => { el.hidden = !keys.includes(el.dataset.opt); });
  }

  function syncUiFromSt() {
    ui.font.value = st.font;
    ui.size.value = st.size;
    ui.color.value = st.color;
    ui.width.value = st.width;
    ui.widthVal.textContent = st.width;
    ui.hl.checked = st.hl;
    ui.bold.setAttribute('aria-pressed', String(st.bold));
    ui.bg.value = st.bg;
    ui.fill.checked = st.fill;
    $$('#st-align button').forEach((b) => b.classList.toggle('active', b.dataset.v === st.align));
    $$('#st-swatches button').forEach((b) => b.classList.toggle('active', b.dataset.c.toLowerCase() === st.color.toLowerCase()));
    $$('#shape-kind button').forEach((b) => b.classList.toggle('active', b.dataset.v === shapeKind));
  }
  // 선택한 개체의 속성을 옵션 막대에 반영
  function syncUiFrom(o) {
    if (o.type === 'mosaic') { ['mode', 'shape', 'strength', 'opacity', 'tint'].forEach((key) => { mz[key] = o[key]; }); syncMzUi(); return; }
    ['color', 'font', 'size', 'bold', 'bg', 'align', 'fill', 'hl'].forEach((key) => { if (key in o) st[key] = o[key]; });
    if ('width' in o) st.width = o.width;
    syncUiFromSt();
  }

  const APPLIES = {
    color: () => true,
    width: (o) => o.type !== 'text',
    fill: (o) => o.type === 'rect' || o.type === 'ellipse',
    hl: (o) => o.type === 'pen',
    size: (o) => o.type === 'text', bold: (o) => o.type === 'text', font: (o) => o.type === 'text',
    bg: (o) => o.type === 'text', align: (o) => o.type === 'text',
  };
  // 옵션 변경 → 입력 중인 글자 / 선택한 개체에 바로 적용. final=true 면 되돌리기 기록 확정
  function setStyle(key, v, final = true) {
    st[key] = v;
    stTouched = true;
    syncUiFromSt();
    if (editing) {
      if (key in editing) { editing[key] = v; placeEditor(); }
      return;
    }
    const o = selected();
    if (o && APPLIES[key](o) && o[key] !== v) {
      if (!styleBefore) styleBefore = snap();
      o[key] = v;
      requestRender();
    }
    if (final && styleBefore) { commit(styleBefore); styleBefore = null; }
  }
  ui.font.addEventListener('change', () => setStyle('font', ui.font.value));
  ui.size.addEventListener('input', () => { const n = U.num(ui.size.value); if (n >= 4) setStyle('size', clamp(n, 4, 4000), false); });
  ui.size.addEventListener('change', () => { const n = U.num(ui.size.value); setStyle('size', clamp(n >= 4 ? n : st.size, 4, 4000)); });
  ui.color.addEventListener('input', () => setStyle('color', ui.color.value, false));
  ui.color.addEventListener('change', () => setStyle('color', ui.color.value));
  ui.width.addEventListener('input', () => setStyle('width', Number(ui.width.value), false));
  ui.width.addEventListener('change', () => setStyle('width', Number(ui.width.value)));
  ui.hl.addEventListener('change', () => setStyle('hl', ui.hl.checked));
  ui.fill.addEventListener('change', () => setStyle('fill', ui.fill.checked));
  ui.bg.addEventListener('change', () => setStyle('bg', ui.bg.value));
  ui.bold.addEventListener('click', () => setStyle('bold', !st.bold));
  $('#st-align').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) setStyle('align', b.dataset.v); });
  $('#st-swatches').addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b) setStyle('color', b.dataset.c); });
  $$('#st-swatches button').forEach((b) => b.style.setProperty('--sw', b.dataset.c));
  /* ---------- 가리기(모자이크) 옵션 ---------- */
  const mzUi = { strength: $('#mz-strength'), strengthVal: $('#mz-strength-val'), opacity: $('#mz-opacity'), opacityVal: $('#mz-opacity-val'), color: $('#mz-color') };
  function syncMzUi() {
    $$('#mz-mode button').forEach((b) => b.classList.toggle('active', b.dataset.v === mz.mode));
    $$('#mz-shape button').forEach((b) => b.classList.toggle('active', b.dataset.v === mz.shape));
    mzUi.strength.value = mz.strength;
    mzUi.strengthVal.textContent = mz.strength;
    mzUi.opacity.value = mz.opacity;
    mzUi.opacityVal.textContent = `${mz.opacity}%`;
    mzUi.color.value = mz.tint;
    $$('#mz-swatches button').forEach((b) => b.classList.toggle('active', b.dataset.c.toLowerCase() === mz.tint.toLowerCase()));
  }
  // 옵션 변경 → 선택한 가리기 영역에 바로 적용. final=true 면 되돌리기 기록 확정
  function setMz(key, v, final = true) {
    mz[key] = v;
    syncMzUi();
    const o = selected();
    if (o && o.type === 'mosaic' && o[key] !== v) {
      if (!styleBefore) styleBefore = snap();
      o[key] = v;
      requestRender();
    }
    if (final && styleBefore) { commit(styleBefore); styleBefore = null; }
    if (key === 'mode') refreshOpts();
  }
  $('#mz-mode').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) setMz('mode', b.dataset.v); });
  $('#mz-shape').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) setMz('shape', b.dataset.v); });
  mzUi.strength.addEventListener('input', () => setMz('strength', Number(mzUi.strength.value), false));
  mzUi.strength.addEventListener('change', () => setMz('strength', Number(mzUi.strength.value)));
  mzUi.opacity.addEventListener('input', () => setMz('opacity', Number(mzUi.opacity.value), false));
  mzUi.opacity.addEventListener('change', () => setMz('opacity', Number(mzUi.opacity.value)));
  mzUi.color.addEventListener('input', () => setMz('tint', mzUi.color.value, false));
  mzUi.color.addEventListener('change', () => setMz('tint', mzUi.color.value));
  $('#mz-swatches').addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b) setMz('tint', b.dataset.c); });
  $$('#mz-swatches button').forEach((b) => b.style.setProperty('--sw', b.dataset.c));

  $('#shape-kind').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    shapeKind = b.dataset.v;
    syncUiFromSt();
  });

  /* =========================================================
     도구 전환
     ========================================================= */
  function setTool(t, { force = false } = {}) {
    if (!TOOLS.includes(t)) return;
    if (t === tool && !force) return;
    if (editing) commitText();
    finishAction();
    if (styleBefore && cur) { commit(styleBefore); styleBefore = null; }
    tool = t;
    $$('#img-tools [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    const sel = selected();
    if (t === 'pen' || t === 'crop' || t === 'merge') selectedId = null;
    else if (t === 'text' && sel?.type !== 'text') selectedId = null;
    else if (t === 'shape' && !isShape(sel)) selectedId = null;
    else if (t === 'mosaic' && sel?.type !== 'mosaic') selectedId = null;
    editorEl.classList.toggle('is-merge', t === 'merge');
    stage.hidden = t === 'merge';
    mergeBox.hidden = t !== 'merge';
    $('#zoom-in').disabled = $('#zoom-out').disabled = $('#zoom-fit').disabled = t === 'merge';
    if (cur) {
      if (t === 'crop') resetCrop();
      refreshOpts();
      if (t === 'merge') renderMerge(); else layout();
      renderTray();
    }
    layer.style.cursor = t === 'select' ? 'default' : t === 'text' ? 'text' : 'crosshair';
    if (location.hash.slice(1) !== t) history.replaceState(null, '', `#${t}`);
  }
  $('#img-tools').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tool]');
    if (b) setTool(b.dataset.tool);
  });

  /* =========================================================
     자르기 · 회전 · 반전
     ========================================================= */
  const MIN_CROP = 2;
  const cropInputs = { x: $('#crop-x'), y: $('#crop-y'), w: $('#crop-w'), h: $('#crop-h') };
  function ratioValue() {
    const v = $('#crop-ratio').value;
    if (v === '0') return 0;
    if (v === 'orig') return cur ? imgW() / imgH() : 0;
    const [a, b = 1] = v.split('/').map(Number);
    return a / b;
  }
  function resetCrop() {
    if (!cur) return;
    const W = imgW(), H = imgH(), r = ratioValue();
    if (!r) crop = { x: 0, y: 0, w: W, h: H };
    else {
      let w = W, h = W / r;
      if (h > H) { h = H; w = H * r; }
      crop = { x: (W - w) / 2, y: (H - h) / 2, w, h };
    }
    syncCropInputs();
  }
  function syncCropInputs() {
    if (!crop) return;
    for (const key of ['x', 'y', 'w', 'h']) {
      if (document.activeElement !== cropInputs[key]) cropInputs[key].value = Math.round(crop[key]);
    }
  }
  const inCrop = (p) => crop && p.x >= crop.x && p.x <= crop.x + crop.w && p.y >= crop.y && p.y <= crop.y + crop.h;
  function cropHandles() {
    const { x, y, w, h } = crop;
    return [
      ['nw', x, y], ['n', x + w / 2, y], ['ne', x + w, y], ['e', x + w, y + h / 2],
      ['se', x + w, y + h], ['s', x + w / 2, y + h], ['sw', x, y + h], ['w', x, y + h / 2],
    ];
  }
  function cropHandleAt(p) {
    if (!crop) return null;
    const tol = 10 / k;
    const h = cropHandles().find(([, hx, hy]) => Math.abs(hx - p.x) <= tol && Math.abs(hy - p.y) <= tol);
    return h ? h[0] : null;
  }
  // 고정점(ax, ay)에서 포인터까지의 사각형 (방향 sx, sy). 비율 r 유지, 이미지 밖으로 나가지 않게.
  function cornerRect(ax, ay, p, r, sx, sy) {
    const W = imgW(), H = imgH();
    let w = Math.max(MIN_CROP, sx > 0 ? p.x - ax : ax - p.x);
    let h = Math.max(MIN_CROP, sy > 0 ? p.y - ay : ay - p.y);
    const maxW = sx > 0 ? W - ax : ax, maxH = sy > 0 ? H - ay : ay;
    if (r) {
      if (w / h > r) h = w / r; else w = h * r;
      const s = Math.min(1, maxW / w, maxH / h);
      w *= s; h *= s;
    } else { w = Math.min(w, maxW); h = Math.min(h, maxH); }
    return { x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, w, h };
  }
  function edgeRect(s, handle, p, r) {
    const W = imgW(), H = imgH();
    const out = { ...s };
    if (handle === 'e' || handle === 'w') {
      const sx = handle === 'e' ? 1 : -1, ax = sx > 0 ? s.x : s.x + s.w;
      let w = clamp(sx > 0 ? p.x - ax : ax - p.x, MIN_CROP, sx > 0 ? W - ax : ax);
      if (r) {
        const cy = s.y + s.h / 2, maxH = 2 * Math.min(cy, H - cy);
        let h = w / r;
        if (h > maxH) { h = maxH; w = h * r; }
        out.y = cy - h / 2; out.h = h;
      }
      out.w = w; out.x = sx > 0 ? ax : ax - w;
    } else {
      const sy = handle === 's' ? 1 : -1, ay = sy > 0 ? s.y : s.y + s.h;
      let h = clamp(sy > 0 ? p.y - ay : ay - p.y, MIN_CROP, sy > 0 ? H - ay : ay);
      if (r) {
        const cx = s.x + s.w / 2, maxW = 2 * Math.min(cx, W - cx);
        let w = h * r;
        if (w > maxW) { w = maxW; h = w / r; }
        out.x = cx - w / 2; out.w = w;
      }
      out.h = h; out.y = sy > 0 ? ay : ay - h;
    }
    return out;
  }
  function cropDown(e, p) {
    layer.setPointerCapture(e.pointerId);
    const h = cropHandleAt(p);
    if (h) action = { kind: 'crop-resize', handle: h, start: { ...crop } };
    else if (inCrop(p)) action = { kind: 'crop-move', start: { ...crop }, p0: p };
    else action = { kind: 'crop-new', p0: { x: clamp(p.x, 0, imgW()), y: clamp(p.y, 0, imgH()) } };
  }
  function cropMove(p) {
    const a = action, r = ratioValue(), W = imgW(), H = imgH();
    if (a.kind === 'crop-move') {
      crop.x = clamp(a.start.x + p.x - a.p0.x, 0, W - crop.w);
      crop.y = clamp(a.start.y + p.y - a.p0.y, 0, H - crop.h);
    } else if (a.kind === 'crop-resize') {
      const s = a.start, hd = a.handle;
      if (hd.length === 2) {
        const sx = hd.includes('e') ? 1 : -1, sy = hd.includes('s') ? 1 : -1;
        crop = cornerRect(sx > 0 ? s.x : s.x + s.w, sy > 0 ? s.y : s.y + s.h, p, r, sx, sy);
      } else crop = edgeRect(s, hd, p, r);
    } else {
      const sx = p.x >= a.p0.x ? 1 : -1, sy = p.y >= a.p0.y ? 1 : -1;
      crop = cornerRect(a.p0.x, a.p0.y, p, r, sx, sy);
    }
    syncCropInputs();
    requestRender();
  }
  function drawCrop() {
    if (!crop) return;
    const g = lctx, px = 1 / k, W = imgW(), H = imgH(), c = crop;
    g.save();
    g.fillStyle = 'rgba(15, 15, 20, .5)';
    g.beginPath();
    g.rect(0, 0, W, H);
    g.rect(c.x, c.y, c.w, c.h);
    g.fill('evenodd');
    g.strokeStyle = 'rgba(255, 255, 255, .55)';
    g.lineWidth = px;
    g.beginPath();
    for (let i = 1; i < 3; i++) {
      g.moveTo(c.x + (c.w * i) / 3, c.y); g.lineTo(c.x + (c.w * i) / 3, c.y + c.h);
      g.moveTo(c.x, c.y + (c.h * i) / 3); g.lineTo(c.x + c.w, c.y + (c.h * i) / 3);
    }
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5 * px;
    g.strokeRect(c.x, c.y, c.w, c.h);
    const r = 5 * px;
    for (const [, hx, hy] of cropHandles()) {
      g.fillStyle = '#fff';
      g.fillRect(hx - r, hy - r, r * 2, r * 2);
      g.strokeStyle = 'rgba(0, 0, 0, .35)';
      g.lineWidth = px;
      g.strokeRect(hx - r, hy - r, r * 2, r * 2);
    }
    g.restore();
  }
  $('#crop-ratio').addEventListener('change', () => { resetCrop(); render(); });
  Object.entries(cropInputs).forEach(([key, el]) => el.addEventListener('change', () => {
    if (!cur || !crop) return;
    const W = imgW(), H = imgH(), r = ratioValue();
    const v = Math.round(U.num(el.value));
    if (!Number.isFinite(v)) { syncCropInputs(); return; }
    const c = { ...crop };
    c[key] = v;
    if (r && key === 'w') c.h = c.w / r;
    if (r && key === 'h') c.w = c.h * r;
    c.w = clamp(c.w, MIN_CROP, W); c.h = clamp(c.h, MIN_CROP, H);
    if (r) { const s = Math.min(1, W / c.w, H / c.h); c.w *= s; c.h *= s; }
    c.x = clamp(c.x, 0, W - c.w); c.y = clamp(c.y, 0, H - c.h);
    crop = c;
    el.blur();
    syncCropInputs();
    render();
  }));
  $('#crop-reset').addEventListener('click', () => { resetCrop(); render(); });

  // 원본 이미지 바꾸기 (자르기 · 회전 · 반전). map: 옛 좌표 → 새 좌표
  function rasterOp(newBase, map) {
    if (editing) commitText();
    const before = snap();
    for (const o of cur.objects) {
      if (o.points) o.points = o.points.map(map);
      else if (o.type === 'text') {
        const b = bbox(o), c = map({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
        o.x = c.x - b.w / 2; o.y = c.y - b.h / 2;
      } else {
        const a = map({ x: o.x1, y: o.y1 }), b = map({ x: o.x2, y: o.y2 });
        o.x1 = a.x; o.y1 = a.y; o.x2 = b.x; o.y2 = b.y;
      }
    }
    cur.base = newBase;
    commit(before);
    mountBase();
    resetCrop();
    zoom = { fit: true, k: 1 };
    layout();
  }
  function applyCrop() {
    if (!cur || !crop) return;
    const x = Math.round(crop.x), y = Math.round(crop.y);
    const w = Math.max(1, Math.min(Math.round(crop.w), imgW() - x)), h = Math.max(1, Math.min(Math.round(crop.h), imgH() - y));
    if (x === 0 && y === 0 && w === imgW() && h === imgH()) { U.toast('캔버스에서 드래그해 자를 영역을 지정하세요'); return; }
    const c = makeCanvas(w, h);
    c.getContext('2d').drawImage(cur.base, -x, -y);
    rasterOp(c, (p) => ({ x: p.x - x, y: p.y - y }));
    U.toast(`${w} × ${h}px로 잘랐습니다`, 'ok');
  }
  function rotate(dir) {   // dir: 1 = 시계 방향
    if (!cur) return;
    const W = imgW(), H = imgH();
    const c = makeCanvas(H, W), g = c.getContext('2d');
    if (dir > 0) { g.translate(H, 0); g.rotate(Math.PI / 2); } else { g.translate(0, W); g.rotate(-Math.PI / 2); }
    g.drawImage(cur.base, 0, 0);
    rasterOp(c, dir > 0 ? (p) => ({ x: H - p.y, y: p.x }) : (p) => ({ x: p.y, y: W - p.x }));
  }
  function flip(horizontal) {
    if (!cur) return;
    const W = imgW(), H = imgH();
    const c = makeCanvas(W, H), g = c.getContext('2d');
    if (horizontal) { g.translate(W, 0); g.scale(-1, 1); } else { g.translate(0, H); g.scale(1, -1); }
    g.drawImage(cur.base, 0, 0);
    rasterOp(c, horizontal ? (p) => ({ x: W - p.x, y: p.y }) : (p) => ({ x: p.x, y: H - p.y }));
  }
  $('#crop-apply').addEventListener('click', applyCrop);
  $('#rot-left').addEventListener('click', () => rotate(-1));
  $('#rot-right').addEventListener('click', () => rotate(1));
  $('#flip-h').addEventListener('click', () => flip(true));
  $('#flip-v').addEventListener('click', () => flip(false));

  /* =========================================================
     이미지 목록 (트레이)
     ========================================================= */
  function updateThumb(d) {
    const dpr = window.devicePixelRatio || 1;
    const th = Math.round(58 * dpr);
    const tw = Math.max(1, Math.min(Math.round(120 * dpr), Math.round((d.base.width / d.base.height) * th)));
    const thh = Math.max(1, Math.min(th, Math.round(tw * d.base.height / d.base.width)));
    d.thumb.width = tw;
    d.thumb.height = thh;
    d.thumb.style.width = `${tw / dpr}px`;
    d.thumb.style.height = `${thh / dpr}px`;
    drawDocRect(d.thumb.getContext('2d'), d, 0, 0, tw, thh);
  }

  function renderTray() {
    trayEl.textContent = '';
    let n = 0;
    docs.forEach((d, i) => {
      const it = document.createElement('div');
      it.className = 'tray-item';
      it.classList.toggle('active', d === cur);
      it.classList.toggle('included', d.include);
      it.draggable = true;
      it.dataset.idx = String(i);
      it.title = `${d.name} · ${d.base.width}×${d.base.height}`;
      it.appendChild(d.thumb);
      it.insertAdjacentHTML('beforeend', `<span class="tray-check" data-icon="check"></span><span class="tray-num">${d.include ? ++n : ''}</span>
        <button type="button" class="tray-x" data-act="remove" aria-label="목록에서 빼기" title="목록에서 빼기"><span data-icon="x"></span></button>`);
      trayEl.appendChild(it);
    });
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'tray-add';
    add.title = '이미지 추가';
    add.setAttribute('aria-label', '이미지 추가');
    add.innerHTML = '<span data-icon="plus"></span>';
    add.addEventListener('click', () => dz.open());
    trayEl.appendChild(add);
    U.hydrateIcons(trayEl);
  }
  trayEl.addEventListener('click', (e) => {
    const it = e.target.closest('.tray-item');
    if (!it) return;
    const d = docs[Number(it.dataset.idx)];
    if (!d) return;
    if (e.target.closest('[data-act="remove"]')) { removeDoc(d); return; }
    if (tool === 'merge') { d.include = !d.include; renderTray(); renderMerge(); return; }
    if (d !== cur) switchDoc(d);
  });
  U.sortable(trayEl, (from, to) => {
    U.moveItem(docs, from, to);
    renderTray();
    if (tool === 'merge') renderMerge();
  });

  function removeDoc(d) {
    if (d.undo.length && !window.confirm(`"${d.name}"의 편집 내용이 사라집니다. 목록에서 뺄까요?`)) return;
    const i = docs.indexOf(d);
    docs.splice(i, 1);
    if (!docs.length) {
      if (editing) cancelEdit();
      cur = null;
      stage.querySelector('canvas.img-base')?.remove();
      editorEl.hidden = true;
      startEl.hidden = false;
      return;
    }
    if (d === cur) switchDoc(docs[Math.min(i, docs.length - 1)]);
    else renderTray();
    if (tool === 'merge') renderMerge();
  }

  /* =========================================================
     합치기
     ========================================================= */
  const mergeItems = () => docs.filter((d) => d.include);
  const intOf = (el, def = 0) => { const n = Math.round(U.num(el.value)); return Number.isFinite(n) ? n : def; };

  function readMerge() {
    merge.cols = clamp(intOf($('#merge-cols'), 2), 1, 20);
    merge.size = $('#merge-size').value;
    merge.align = Number($('#merge-align').value);
    merge.gap = clamp(intOf($('#merge-gap')), 0, 2000);
    merge.pad = clamp(intOf($('#merge-pad')), 0, 2000);
    const bg = $('#merge-bg').value;
    $('#merge-color').hidden = bg !== 'custom';
    merge.bg = bg === 'custom' ? $('#merge-color').value : bg;
  }

  function mergeLayout(items) {
    const n = items.length, { dir, size, gap, pad, align } = merge;
    const cols = dir === 'h' ? n : dir === 'v' ? 1 : Math.min(merge.cols, n);
    const rows = Math.ceil(n / cols);
    const src = items.map((d) => ({ w: d.base.width, h: d.base.height }));
    const pick = (arr) => (size === 'min' ? Math.min(...arr) : Math.max(...arr));
    let dims;
    if (size === 'orig') dims = src;
    else if (dir === 'h') { const H = pick(src.map((s) => s.h)); dims = src.map((s) => ({ w: (s.w * H) / s.h, h: H })); }
    else { const W = pick(src.map((s) => s.w)); dims = src.map((s) => ({ w: W, h: (s.h * W) / s.w })); }
    dims = dims.map((d) => ({ w: Math.max(1, Math.round(d.w)), h: Math.max(1, Math.round(d.h)) }));
    const colW = Array(cols).fill(0), rowH = Array(rows).fill(0);
    dims.forEach((d, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      colW[c] = Math.max(colW[c], d.w);
      rowH[r] = Math.max(rowH[r], d.h);
    });
    const colX = [], rowY = [];
    colW.reduce((x, w, i) => { colX[i] = x; return x + w + gap; }, pad);
    rowH.reduce((y, h, i) => { rowY[i] = y; return y + h + gap; }, pad);
    const W = colW.reduce((a, b) => a + b, 0) + gap * (cols - 1) + pad * 2;
    const H = rowH.reduce((a, b) => a + b, 0) + gap * (rows - 1) + pad * 2;
    const rects = items.map((d, i) => {
      const c = i % cols, r = Math.floor(i / cols), dm = dims[i];
      return { doc: d, w: dm.w, h: dm.h, x: colX[c] + (colW[c] - dm.w) * align, y: rowY[r] + (rowH[r] - dm.h) * align };
    });
    return { W, H, rects };
  }

  function paintMerge(g, L, s) {
    if (merge.bg !== 'transparent') { g.fillStyle = merge.bg; g.fillRect(0, 0, g.canvas.width, g.canvas.height); }
    for (const r of L.rects) drawDocRect(g, r.doc, r.x * s, r.y * s, r.w * s, r.h * s);
  }

  function renderMerge() {
    if (tool !== 'merge') return;
    readMerge();
    const items = mergeItems();
    const enough = items.length >= 2;
    mergeEmpty.hidden = enough;
    mergeCv.hidden = !enough;
    $('#merge-apply').disabled = !enough;
    if (!enough) { $('#merge-meta').textContent = ''; return; }
    const L = mergeLayout(items);
    const availW = Math.max(100, wrap.clientWidth - 34), availH = Math.max(100, wrap.clientHeight - 34);
    const dpr = window.devicePixelRatio || 1;
    const s = Math.min(1, (availW * dpr) / L.W, (availH * dpr) / L.H, 2400 / Math.max(L.W, L.H));
    mergeCv.width = Math.max(1, Math.round(L.W * s));
    mergeCv.height = Math.max(1, Math.round(L.H * s));
    mergeCv.style.width = `${mergeCv.width / dpr}px`;
    mergeCv.style.height = `${mergeCv.height / dpr}px`;
    paintMerge(mergeCv.getContext('2d'), L, s);
    const fs = fitScale(L.W, L.H);
    $('#merge-meta').textContent = `${items.length}장 · ${Math.round(L.W * fs)} × ${Math.round(L.H * fs)}px`;
  }
  const fitScale = (w, h) => Math.min(1, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_PIXELS / (w * h)));

  $('#merge-dir').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    merge.dir = b.dataset.v;
    $$('#merge-dir button').forEach((x) => x.classList.toggle('active', x === b));
    $('#merge-cols-wrap').hidden = merge.dir !== 'grid';
    const labels = merge.dir === 'h' ? ['위', '가운데', '아래'] : merge.dir === 'v' ? ['왼쪽', '가운데', '오른쪽'] : ['시작', '가운데', '끝'];
    $$('#merge-align option').forEach((o, i) => { o.textContent = labels[i]; });
    renderMerge();
  });
  ['merge-cols', 'merge-size', 'merge-align', 'merge-gap', 'merge-pad', 'merge-bg', 'merge-color'].forEach((id) => {
    $(`#${id}`).addEventListener('input', renderMerge);
    $(`#${id}`).addEventListener('change', renderMerge);
  });

  $('#merge-apply').addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
    readMerge();
    const items = mergeItems();
    if (items.length < 2) U.fail('합칠 이미지를 2장 이상 고르세요');
    const L = mergeLayout(items);
    const s = fitScale(L.W, L.H);
    if (s < 1) U.toast('결과가 너무 커서 비율을 유지한 채 줄였습니다');
    const prog = U.progress('이미지 합치기', { label: `${items.length}장 · ${Math.round(L.W * s)}×${Math.round(L.H * s)}px` });
    await U.tick();
    const c = makeCanvas(Math.max(1, Math.round(L.W * s)), Math.max(1, Math.round(L.H * s)));
    paintMerge(c.getContext('2d'), L, s);
    prog.done('새 이미지로 추가했습니다');
    const d = newDoc(c, { name: 'merged.png', type: 'image/png' });
    docs.push(d);
    setTool('select');
    switchDoc(d);
    U.toast(`${items.length}장을 합쳐 새 이미지로 만들었습니다`, 'ok');
  }));

  /* =========================================================
     저장 — 형식 변환 · 용량 줄이기
     ========================================================= */
  const FORMATS = [
    { id: 'png', label: 'PNG', mime: 'image/png', ext: 'png', lossy: false, alpha: true },
    { id: 'jpg', label: 'JPG', mime: 'image/jpeg', ext: 'jpg', lossy: true, alpha: false },
    { id: 'webp', label: 'WebP', mime: 'image/webp', ext: 'webp', lossy: true, alpha: true },
    { id: 'avif', label: 'AVIF', mime: 'image/avif', ext: 'avif', lossy: true, alpha: true },
    { id: 'ico', label: 'ICO', mime: 'image/x-icon', ext: 'ico', lossy: false, alpha: true },
    { id: 'bmp', label: 'BMP', mime: 'image/bmp', ext: 'bmp', lossy: false, alpha: false },
  ];
  const FMT = Object.fromEntries(FORMATS.map((f) => [f.id, f]));
  const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
  const supported = { png: true, jpg: true, ico: true, bmp: true, webp: false, avif: false };
  // 브라우저가 실제로 인코딩할 수 있는 형식만 (1×1 캔버스로 확인)
  const detectFormats = (async () => {
    const c = makeCanvas(1, 1);
    for (const id of ['webp', 'avif']) {
      try {
        const b = await new Promise((res) => c.toBlob(res, FMT[id].mime, 0.8));
        supported[id] = !!b && b.type === FMT[id].mime;
      } catch { supported[id] = false; }
    }
  })();
  const MIME_TO_FMT = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif',
    'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'image/bmp': 'bmp',
  };
  const save = { fmt: null, userFmt: false, q: 85, sizeMode: 'orig', width: 0, pct: 50, target: '', bg: '#ffffff', ico: [16, 32, 48, 256] };

  function defaultFmt(d) {
    if (save.userFmt && save.fmt && supported[save.fmt]) return save.fmt;
    const f = MIME_TO_FMT[d.origType];
    return f && supported[f] ? f : 'png';
  }

  /** 출력 크기 계산 */
  function outSize(w, h, o) {
    if (o.sizeMode === 'width' && o.width > 0) { const nw = clamp(Math.round(o.width), 1, MAX_SIDE); return { w: nw, h: Math.max(1, Math.round((h * nw) / w)) }; }
    if (o.sizeMode === 'pct' && o.pct > 0) { const s = clamp(o.pct, 1, 400) / 100; return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) }; }
    return { w, h };
  }
  /** 고품질 크기 조절 (큰 폭으로 줄일 땐 반씩 단계적으로). bg 가 있으면 투명 부분을 채움 */
  function resized(src, w, h, bg) {
    if (w === src.width && h === src.height && !bg) return src;
    let s = src;
    while (s.width / 2 >= w && s.height / 2 >= h && s.width > 2) {
      const c = makeCanvas(Math.round(s.width / 2), Math.round(s.height / 2));
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(s, 0, 0, c.width, c.height);
      s = c;
    }
    const out = makeCanvas(w, h), g = out.getContext('2d');
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(s, 0, 0, w, h);
    return out;
  }

  function encodeBmp(c) {   // 24비트 BMP (아래에서 위로)
    const w = c.width, h = c.height;
    const px = c.getContext('2d').getImageData(0, 0, w, h).data;
    const stride = Math.ceil((w * 3) / 4) * 4, size = 54 + stride * h;
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8[0] = 0x42; u8[1] = 0x4d;
    dv.setUint32(2, size, true); dv.setUint32(10, 54, true);
    dv.setUint32(14, 40, true); dv.setInt32(18, w, true); dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true); dv.setUint16(28, 24, true); dv.setUint32(30, 0, true);
    dv.setUint32(34, stride * h, true); dv.setInt32(38, 2835, true); dv.setInt32(42, 2835, true);
    for (let y = 0; y < h; y++) {
      const row = h - 1 - y, off = 54 + y * stride;
      for (let x = 0; x < w; x++) {
        const i = (row * w + x) * 4, j = off + x * 3;
        u8[j] = px[i + 2]; u8[j + 1] = px[i + 1]; u8[j + 2] = px[i];
      }
    }
    return new Blob([buf], { type: 'image/bmp' });
  }

  async function encodeIco(src, sizes) {   // PNG 를 담은 다중 크기 ICO
    const list = [...new Set(sizes)].sort((a, b) => a - b);
    if (!list.length) U.fail('아이콘 크기를 하나 이상 고르세요');
    const imgs = [];
    for (const s of list) {
      const c = makeCanvas(s, s), g = c.getContext('2d');
      const sc = Math.min(s / src.width, s / src.height);
      const dw = Math.max(1, Math.round(src.width * sc)), dh = Math.max(1, Math.round(src.height * sc));
      g.drawImage(resized(src, dw, dh), Math.floor((s - dw) / 2), Math.floor((s - dh) / 2));
      imgs.push({ s, data: new Uint8Array(await (await U.canvasToBlob(c, 'image/png')).arrayBuffer()) });
    }
    const head = 6 + 16 * imgs.length;
    const total = head + imgs.reduce((a, b) => a + b.data.length, 0);
    const buf = new ArrayBuffer(total), dv = new DataView(buf), u8 = new Uint8Array(buf);
    dv.setUint16(0, 0, true); dv.setUint16(2, 1, true); dv.setUint16(4, imgs.length, true);
    let off = head;
    imgs.forEach((im, i) => {
      const e = 6 + i * 16;
      u8[e] = im.s >= 256 ? 0 : im.s;
      u8[e + 1] = im.s >= 256 ? 0 : im.s;
      u8[e + 2] = 0; u8[e + 3] = 0;
      dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true);
      dv.setUint32(e + 8, im.data.length, true); dv.setUint32(e + 12, off, true);
      u8.set(im.data, off);
      off += im.data.length;
    });
    return new Blob([buf], { type: 'image/x-icon' });
  }

  const blobOf = (c, f, q) => (f.id === 'bmp' ? Promise.resolve(encodeBmp(c)) : U.canvasToBlob(c, f.mime, f.lossy ? q : undefined));

  /**
   * 개체까지 합친 캔버스(src)를 설정대로 인코딩. → { blob, w, h, q, missed }
   * target(KB) 이 있으면 품질을 이분 탐색하고, 그래도 크면 크기를 줄입니다.
   */
  async function encode(src, o) {
    const f = FMT[o.fmt];
    if (f.id === 'ico') {
      const blob = await encodeIco(src, o.ico);
      const m = Math.max(...o.ico);
      return { blob, w: m, h: m };
    }
    let { w, h } = outSize(src.width, src.height, o);
    const bg = f.alpha ? null : o.bg;
    const q0 = clamp(o.q, 5, 100) / 100;
    const target = o.target > 0 && f.id !== 'bmp' ? o.target * 1024 : 0;
    if (!target) {
      const c = resized(src, w, h, bg);
      return { blob: await blobOf(c, f, q0), w, h, q: f.lossy ? q0 : null };
    }
    let last = null;
    for (let round = 0; round < 8; round++) {
      const c = resized(src, w, h, bg);
      let factor;
      if (f.lossy) {
        const top = await blobOf(c, f, q0);
        if (top.size <= target) return { blob: top, w, h, q: q0 };
        const lowQ = 0.05, low = await blobOf(c, f, lowQ);
        if (low.size <= target) {
          let lo = lowQ, hi = q0, best = low, bestQ = lowQ;
          for (let i = 0; i < 7; i++) {
            const mid = (lo + hi) / 2, b = await blobOf(c, f, mid);
            if (b.size <= target) { best = b; bestQ = mid; lo = mid; } else hi = mid;
          }
          return { blob: best, w, h, q: bestQ };
        }
        last = { blob: low, w, h, q: lowQ };
        // 가장 낮은 품질로도 크면 크기를 줄임 — 중간 품질(0.6)이 목표에 맞을 만큼
        const mid = q0 > 0.6 ? await blobOf(c, f, 0.6) : top;
        factor = Math.sqrt(target / mid.size) * 0.95;
      } else {
        const b = await blobOf(c, f);
        if (b.size <= target) return { blob: b, w, h };
        last = { blob: b, w, h };
        factor = Math.sqrt(target / b.size) * 0.92;
      }
      const nw = Math.max(1, Math.floor(w * factor)), nh = Math.max(1, Math.floor(h * factor));
      if (nw < 8 || nh < 8 || (nw === w && nh === h)) break;
      w = nw; h = nh;
    }
    return { ...last, missed: true };
  }

  function uniqueName(name, used) {
    let n = name, i = 2;
    const dot = name.lastIndexOf('.');
    while (used.has(n.toLowerCase())) { n = `${name.slice(0, dot)} (${i++})${name.slice(dot)}`; }
    used.add(n.toLowerCase());
    return n;
  }

  /* =========================================================
     클립보드 복사 (PNG)
     ========================================================= */
  const canCopyImage = () => !!(window.isSecureContext && navigator.clipboard?.write && typeof window.ClipboardItem === 'function');
  /** makeCanvasFn() 결과를 PNG 로 클립보드에. ClipboardItem 에 Promise 를 넘겨 사용자 동작으로 인정되게 함 */
  async function copyPng(makeCanvasFn, okMsg = '이미지를 복사했습니다') {
    if (!canCopyImage()) {
      U.toast('이 브라우저(또는 연결)에서는 이미지 복사를 지원하지 않습니다. 저장을 이용하세요', 'error', 4200);
      return false;
    }
    const blob = (async () => U.canvasToBlob(makeCanvasFn(), 'image/png'))();
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      U.toast(okMsg, 'ok');
      return true;
    } catch (err) {
      console.warn(err);
      U.toast('복사하지 못했습니다. 브라우저의 클립보드 권한을 확인하거나 저장을 이용하세요', 'error', 4200);
      return false;
    }
  }
  /** 지금 보이는 상태 그대로 복사: 합치기 화면이면 합친 결과, 아니면 현재 이미지(개체 포함, 원본 크기) */
  function copyCurrent() {
    if (!cur) return;
    if (editing) commitText();
    finishAction();
    if (tool === 'merge') {
      readMerge();
      const items = mergeItems();
      if (items.length < 2) { U.toast('합칠 이미지를 2장 이상 고르세요'); return; }
      copyPng(() => {
        const L = mergeLayout(items), s = fitScale(L.W, L.H);
        const c = makeCanvas(Math.max(1, Math.round(L.W * s)), Math.max(1, Math.round(L.H * s)));
        paintMerge(c.getContext('2d'), L, s);
        return c;
      }, '합친 이미지를 복사했습니다');
      return;
    }
    const d = cur;
    copyPng(() => flatten(d));
  }
  $('#img-copy').addEventListener('click', copyCurrent);

  async function openSave() {
    if (!cur) return;
    if (editing) commitText();
    finishAction();
    await detectFormats;
    const d = cur;
    const src = flatten(d);
    save.fmt = defaultFmt(d);

    const body = document.createElement('div');
    body.className = 'sv-form';
    body.innerHTML = `
      <div class="field"><span class="field-label">형식</span>
        <div class="seg" id="sv-fmt">${FORMATS.filter((f) => supported[f.id]).map((f) => `<button type="button" data-v="${f.id}">${f.label}</button>`).join('')}</div>
      </div>
      <div class="field" data-sv="q"><label for="sv-q">품질 <strong id="sv-q-val"></strong></label>
        <input type="range" id="sv-q" min="5" max="100" step="1"></div>
      <div class="grid-2" data-sv="size-row">
        <div class="field"><label for="sv-size">크기</label>
          <div class="field-row">
            <select class="select" id="sv-size"><option value="orig">원본 크기</option><option value="width">너비 지정 (px)</option><option value="pct">비율 (%)</option></select>
            <input class="input" type="number" id="sv-size-val" min="1" style="max-width:110px" hidden>
          </div></div>
        <div class="field" data-sv="target"><label for="sv-target">목표 용량 <span class="faint">(선택)</span></label>
          <div class="input-affix"><input class="input" type="number" id="sv-target" min="1" placeholder="예: 200"><span class="affix">KB</span></div></div>
      </div>
      <div class="field" data-sv="ico"><span class="field-label">아이콘 크기 (px)</span>
        <div class="sv-ico" id="sv-ico">${ICO_SIZES.map((s) => `<label class="check"><input type="checkbox" value="${s}"> ${s}</label>`).join('')}</div></div>
      <div class="field" data-sv="bg"><label for="sv-bg">투명한 부분 채울 색</label>
        <div class="field-row"><input class="input" type="color" id="sv-bg"><span class="hint">이 형식은 투명 배경을 지원하지 않습니다.</span></div></div>
      <div class="field sv-name"><label for="sv-name">파일 이름</label>
        <div class="input-affix"><input class="input" id="sv-name" autocomplete="off" spellcheck="false"><span class="affix" id="sv-ext"></span></div></div>
      <div class="sv-est" id="sv-est" aria-live="polite"></div>
      <p class="hint">다시 저장한 이미지에는 사진의 EXIF 정보(촬영 기기 · 위치 등)가 들어가지 않습니다.</p>
      <div class="sv-actions">
        <span class="hint sv-copy-hint" id="sv-copy-hint" hidden>복사는 PNG로 됩니다</span>
        <button type="button" class="btn" id="sv-copy" title="지정한 크기로 클립보드에 복사"><span data-icon="copy"></span>복사</button>
        ${docs.length > 1 ? `<button type="button" class="btn" id="sv-zip"><span data-icon="images"></span>모든 이미지 저장 (ZIP · ${docs.length}장)</button>` : ''}
        <button type="button" class="btn btn-primary" id="sv-go"><span data-icon="download"></span>저장</button>
      </div>`;
    const m = U.modal({ title: `저장 · ${d.name}`, body, width: 560 });
    const q = (sel) => body.querySelector(sel);
    const el = {
      fmt: q('#sv-fmt'), q: q('#sv-q'), qVal: q('#sv-q-val'), size: q('#sv-size'), sizeVal: q('#sv-size-val'),
      target: q('#sv-target'), ico: q('#sv-ico'), bg: q('#sv-bg'), name: q('#sv-name'), ext: q('#sv-ext'), est: q('#sv-est'),
    };
    el.q.value = save.q;
    el.size.value = save.sizeMode;
    el.target.value = save.target;
    el.bg.value = save.bg;
    el.name.value = U.baseName(d.name);
    $$('input', el.ico).forEach((cb) => { cb.checked = save.ico.includes(Number(cb.value)); });

    const opts = () => ({
      fmt: save.fmt, q: Number(el.q.value), sizeMode: el.size.value,
      width: U.num(el.sizeVal.value), pct: U.num(el.sizeVal.value), target: U.num(el.target.value) || 0,
      bg: el.bg.value, ico: $$('input:checked', el.ico).map((cb) => Number(cb.value)),
    });
    function syncForm() {
      const f = FMT[save.fmt];
      $$('button', el.fmt).forEach((b) => b.classList.toggle('active', b.dataset.v === save.fmt));
      el.qVal.textContent = el.q.value;
      const show = (key, on) => { q(`[data-sv="${key}"]`).hidden = !on; };
      show('q', f.lossy);
      show('size-row', f.id !== 'ico');
      show('target', f.id !== 'bmp');
      show('ico', f.id === 'ico');
      show('bg', !f.alpha);
      el.sizeVal.hidden = el.size.value === 'orig';
      el.ext.textContent = `.${f.ext}`;
      q('#sv-copy-hint').hidden = f.id === 'png';
    }
    el.size.addEventListener('change', () => {
      el.sizeVal.value = el.size.value === 'width' ? (save.width || Math.round(src.width / 2)) : save.pct;
      syncForm();
      schedule();
    });

    let token = 0, timer = 0, last = null;   // last: 마지막 미리 계산 결과 (같은 설정이면 저장 시 재사용)
    const encodeCached = async () => {
      const o = opts(), key = JSON.stringify(o);
      if (last && last.key === key) return last.r;
      const r = await encode(src, o);
      last = { key, r };
      return r;
    };
    function schedule() { clearTimeout(timer); timer = setTimeout(estimate, 260); }
    async function estimate() {
      const my = ++token;
      el.est.classList.add('is-busy');
      el.est.innerHTML = '<span>예상 용량 계산 중…</span>';
      try {
        const r = await encodeCached();
        if (my !== token) return;
        const parts = [`<strong>${U.fmtBytes(r.blob.size)}</strong>`];
        if (d.origSize) {
          const diff = (r.blob.size - d.origSize) / d.origSize;
          parts.push(`<span>원본 ${U.fmtBytes(d.origSize)} 대비 <span class="${diff <= 0 ? 'down' : 'up'}">${diff <= 0 ? '−' : '+'}${Math.abs(diff * 100).toFixed(diff > -0.1 && diff < 0.1 ? 1 : 0)}%</span></span>`);
        }
        parts.push(`<span class="faint">${save.fmt === 'ico' ? `${opts().ico.length}가지 크기` : `${r.w} × ${r.h}px`}${r.q != null && FMT[save.fmt].lossy ? ` · 품질 ${Math.round(r.q * 100)}` : ''}</span>`);
        if (r.missed) parts.push('<span class="warn">목표 용량까지 줄이지 못했습니다</span>');
        el.est.innerHTML = parts.join('');
      } catch (e) {
        if (my !== token) return;
        el.est.innerHTML = `<span class="warn">${U.escapeHtml(e?.userMessage || '미리 계산하지 못했습니다')}</span>`;
      } finally {
        if (my === token) el.est.classList.remove('is-busy');
      }
    }
    function remember() {
      const o = opts();
      save.q = o.q; save.sizeMode = o.sizeMode; save.target = el.target.value; save.bg = o.bg; save.ico = o.ico;
      if (o.sizeMode === 'width' && o.width > 0) save.width = o.width;
      if (o.sizeMode === 'pct' && o.pct > 0) save.pct = o.pct;
    }

    el.fmt.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      save.fmt = b.dataset.v;
      save.userFmt = true;
      syncForm();
      schedule();
    });
    [el.q, el.sizeVal, el.target, el.bg].forEach((x) => x.addEventListener('input', () => { syncForm(); schedule(); }));
    el.ico.addEventListener('change', schedule);

    q('#sv-go').addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
      const slow = opts().target > 0 || src.width * src.height > 12e6;
      const prog = slow ? U.progress('이미지 저장', { label: opts().target > 0 ? '목표 용량에 맞추는 중' : '인코딩 중' }) : null;
      let r;
      try { r = await encodeCached(); } catch (err) { prog?.fail(); throw err; }
      prog?.done(U.fmtBytes(r.blob.size));
      remember();
      const name = (el.name.value.trim() || U.baseName(d.name)).replace(/[\\/:*?"<>|]+/g, '_');
      U.download(r.blob, `${name}.${FMT[save.fmt].ext}`);
      m.close();
      U.toast(r.missed ? `저장했습니다 (${U.fmtBytes(r.blob.size)} · 목표 용량보다 큽니다)` : `저장했습니다 · ${U.fmtBytes(r.blob.size)}`, r.missed ? 'info' : 'ok');
    }));
    q('#sv-copy').addEventListener('click', () => {
      const o = opts();
      const { w, h } = FMT[save.fmt].id === 'ico' ? { w: src.width, h: src.height } : outSize(src.width, src.height, o);
      copyPng(() => resized(src, w, h), `${w} × ${h}px PNG로 복사했습니다`);
    });
    q('#sv-zip')?.addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
      if (!window.JSZip) U.fail('ZIP 라이브러리를 불러오지 못했습니다');
      const o = opts();
      remember();
      const zip = new window.JSZip();
      const used = new Set();
      m.close(); // 창을 닫고 진행 상황은 오른쪽 아래 카드로 보여 줌 (그동안 편집기는 계속 쓸 수 있음)
      const blob = await U.withProgress(`이미지 ${docs.length}장 ZIP으로 저장`, async (p) => {
        const list = docs.slice();
        for (let i = 0; i < list.length; i++) {
          const doc = list[i];
          p.set(i / (list.length + 1), `${i + 1}/${list.length}장 · ${doc.name}`);
          await U.tick();
          const r = await encode(doc === d ? src : flatten(doc), o);
          zip.file(uniqueName(`${U.baseName(doc.name).replace(/[\\/:*?"<>|]+/g, '_')}.${FMT[o.fmt].ext}`, used), r.blob);
        }
        return zip.generateAsync({ type: 'blob' }, (meta) => p.set((list.length + meta.percent / 100) / (list.length + 1), 'ZIP 묶는 중'));
      }, { doneText: (zb) => `저장했습니다 · ${U.fmtBytes(zb.size)}` });
      U.download(blob, 'images.zip', 'application/zip');
    }));

    if (el.size.value !== 'orig') el.sizeVal.value = el.size.value === 'width' ? (save.width || Math.round(src.width / 2)) : save.pct;
    syncForm();
    estimate();
  }
  $('#img-save').addEventListener('click', openSave);

  /* =========================================================
     키보드 · 해시
     ========================================================= */
  document.addEventListener('keydown', (e) => {
    if (!cur || editorEl.hidden || editing) return;
    if (document.querySelector('.modal-backdrop')) return;
    const el = document.activeElement;
    const typing = el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ||
      (el.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'button', 'radio'].includes(el.type)));
    if (typing) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'c' && (e.shiftKey || !String(window.getSelection?.() || ''))) { e.preventDefault(); copyCurrent(); }
    else if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && key === 'y') { e.preventDefault(); redo(); }
    else if (mod && key === 's') { e.preventDefault(); openSave(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selected()) { e.preventDefault(); deleteSelected(); }
    else if (e.key === 'Escape') {
      if (tool === 'crop') resetCrop();
      selectedId = null;
      refreshOpts();
      render();
    } else if (e.key === 'Enter' && tool === 'crop') { e.preventDefault(); applyCrop(); }
    else if (!mod && !e.altKey && KEYS[key]) {
      if (key === 'u' && tool === 'shape') {   // 도형 도구에서 U → 다음 도형
        shapeKind = SHAPES[(SHAPES.indexOf(shapeKind) + 1) % SHAPES.length];
        syncUiFromSt();
      } else setTool(KEYS[key]);
    }
  });

  function applyHash() {
    const h = location.hash.slice(1);
    if (h === 'save') {
      if (cur) { history.replaceState(null, '', `#${tool}`); openSave(); } else pendingSave = true;
    } else if (TOOLS.includes(h)) {
      if (cur) setTool(h); else tool = h;
    }
  }
  window.addEventListener('hashchange', applyHash);

  /* ---------- 초기화 ---------- */
  applyHash();
  $$('#img-tools [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  syncUiFromSt();
  syncMzUi();
  refreshOpts();
})();
