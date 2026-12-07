/* 텍스트 추가 · 그리기 — 이미지(또는 빈 캔버스) 위에 개체(펜·도형·글자)를 올려 편집 */
(() => {
  'use strict';
  const $ = U.$, $$ = U.$$;
  const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
  const LH = 1.25;                   // 글자 줄 높이 배수
  const SEL_COLOR = '#2f6bff';

  const startEl = $('#anno-start'), editor = $('#anno-editor'), wrap = $('#anno-wrap');
  const base = $('#anno-base'), layer = $('#anno-layer'), lctx = layer.getContext('2d');
  const ta = $('#anno-text');
  const ui = {
    color: $('#anno-color'), width: $('#anno-width'), widthVal: $('#anno-width-val'), fill: $('#anno-fill'),
    size: $('#anno-size'), sizeVal: $('#anno-size-val'), bold: $('#anno-bold'), outline: $('#anno-outline'),
    format: $('#anno-format'), q: $('#anno-q'), qVal: $('#anno-q-val'), qField: $('#anno-q-field'),
    undo: $('#anno-undo'), redo: $('#anno-redo'), del: $('#anno-delete'),
  };
  const mctx = document.createElement('canvas').getContext('2d'); // 글자 폭 측정용

  let W = 0, H = 0, fileBase = 'canvas';
  let objects = [];          // 개체 목록(아래 → 위 순서)
  let selectedId = null;
  let tool = 'pen';
  let nextId = 1;
  let undoStack = [], redoStack = [];
  let action = null;         // 진행 중인 포인터 동작
  let editing = null;        // 편집 중인 글자 { id|null, x, y, color, size, bold, outline }
  let styleBefore = null;    // 슬라이더 조작 시작 전 상태(되돌리기용)

  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const selected = () => objects.find((o) => o.id === selectedId) || null;

  /* ---------- 시작: 이미지 열기 / 빈 캔버스 ---------- */
  const confirmDiscard = () =>
    editor.hidden || !objects.length || window.confirm('편집 중인 내용이 사라집니다. 계속할까요?');

  U.dropzone('#anno-drop', async (files) => {
    if (!confirmDiscard()) return;
    let img;
    try { img = await U.loadImage(files[0]); } catch (e) { return U.toast(e.userMessage || '이미지를 열 수 없습니다', 'error'); }
    setup(img.naturalWidth, img.naturalHeight, (g) => g.drawImage(img, 0, 0));
    fileBase = U.baseName(files[0].name);
    if (['image/png', 'image/jpeg', 'image/webp'].includes(files[0].type)) ui.format.value = files[0].type;
    syncQuality();
  }, { paste: true });

  $('#anno-blank').addEventListener('click', () => {
    const w = clamp(Math.round(Number($('#anno-w').value)) || 1200, 16, 8000);
    const h = clamp(Math.round(Number($('#anno-h').value)) || 800, 16, 8000);
    const bg = $('#anno-bg').value, trans = $('#anno-bg-trans').checked;
    setup(w, h, (g) => { if (!trans) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } });
    fileBase = 'canvas';
    ui.format.value = 'image/png';
    syncQuality();
  });

  function setup(w, h, paintBase) {
    cancelEdit();
    W = w; H = h;
    base.width = layer.width = W;
    base.height = layer.height = H;
    const g = base.getContext('2d');
    g.clearRect(0, 0, W, H);
    paintBase(g);
    objects = []; undoStack = []; redoStack = []; selectedId = null; action = null;
    startEl.hidden = true;
    editor.hidden = false;
    fit();
    render();
  }

  $('#anno-new').addEventListener('click', () => {
    if (!confirmDiscard()) return;
    cancelEdit();
    objects = []; undoStack = []; redoStack = []; selectedId = null;
    editor.hidden = true;
    startEl.hidden = false;
  });

  /* ---------- 화면 맞춤 / 좌표 ---------- */
  function fit() {
    if (!W) return;
    const availW = Math.max(200, wrap.clientWidth - 34);
    const availH = Math.max(300, window.innerHeight - 200);
    const s = Math.min(1, availW / W, availH / H);
    const cw = Math.max(1, Math.round(W * s)) + 'px', ch = Math.max(1, Math.round(H * s)) + 'px';
    [base, layer].forEach((c) => { c.style.width = cw; c.style.height = ch; });
    if (editing) placeEditor();
    render();
  }
  window.addEventListener('resize', () => requestAnimationFrame(fit));

  const ratio = () => W / layer.getBoundingClientRect().width;   // 이미지 px / 화면 px
  const toImg = (e) => {
    const r = layer.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
  };

  /* ---------- 개체 그리기 ---------- */
  const fontOf = (o) => `${o.bold ? 700 : 400} ${o.size}px ${FONT}`;
  const normRect = (o) => ({ x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) });
  const contrast = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    return l > 150 ? '#000000' : '#ffffff';
  };

  function drawObj(g, o) {
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    switch (o.type) {
      case 'pen':
      case 'eraser': {
        if (o.type === 'eraser') g.globalCompositeOperation = 'destination-out';
        g.strokeStyle = g.fillStyle = o.type === 'eraser' ? '#000' : o.color;
        g.lineWidth = o.width;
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
        if (editing && editing.id === o.id) break;   // 편집 중인 글자는 입력창이 대신 보여줌
        const lines = o.text.split('\n'), lh = o.size * LH;
        g.font = fontOf(o);
        g.textBaseline = 'middle';
        if (o.outline) {
          g.strokeStyle = contrast(o.color);
          g.lineWidth = Math.max(2, o.size / 7);
          lines.forEach((l, i) => g.strokeText(l, o.x, o.y + i * lh + lh / 2));
        }
        g.fillStyle = o.color;
        lines.forEach((l, i) => g.fillText(l, o.x, o.y + i * lh + lh / 2));
        break;
      }
    }
    g.restore();
  }

  function bbox(o) {
    if (o.type === 'pen' || o.type === 'eraser') {
      const xs = o.points.map((p) => p.x), ys = o.points.map((p) => p.y), r = o.width / 2;
      const x = Math.min(...xs) - r, y = Math.min(...ys) - r;
      return { x, y, w: Math.max(...xs) + r - x, h: Math.max(...ys) + r - y };
    }
    if (o.type === 'text') {
      mctx.font = fontOf(o);
      const lines = o.text.split('\n');
      const w = Math.max(...lines.map((l) => mctx.measureText(l).width), o.size * 0.3);
      return { x: o.x, y: o.y, w, h: lines.length * o.size * LH };
    }
    const b = normRect(o);
    const r = o.fill && (o.type === 'rect' || o.type === 'ellipse') ? 0 : o.width / 2;
    return { x: b.x - r, y: b.y - r, w: b.w + r * 2, h: b.h + r * 2 };
  }

  let raf = 0;
  const requestRender = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };

  function render() {
    if (!W) return;
    lctx.clearRect(0, 0, W, H);
    for (const o of objects) drawObj(lctx, o);
    const s = selected();
    if (s && !(editing && editing.id === s.id)) {
      const b = bbox(s), r = ratio(), pad = 4 * r;
      lctx.save();
      lctx.setLineDash([6 * r, 4 * r]);
      lctx.lineWidth = 1.5 * r;
      lctx.strokeStyle = SEL_COLOR;
      lctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
      lctx.restore();
    }
    ui.undo.disabled = !undoStack.length;
    ui.redo.disabled = !redoStack.length;
    ui.del.disabled = !s;
  }

  /* ---------- 되돌리기 ---------- */
  const snapshot = () => JSON.parse(JSON.stringify(objects));
  function commit(before) {           // 변경 "전" 상태를 기록
    undoStack.push(before);
    if (undoStack.length > 100) undoStack.shift();
    redoStack = [];
  }
  function undo() {
    if (editing) cancelEdit();
    if (!undoStack.length) return;
    redoStack.push(snapshot());
    objects = undoStack.pop();
    if (!selected()) selectedId = null;
    render();
  }
  function redo() {
    if (editing) cancelEdit();
    if (!redoStack.length) return;
    undoStack.push(snapshot());
    objects = redoStack.pop();
    if (!selected()) selectedId = null;
    render();
  }
  function deleteSelected() {
    if (!selected()) return;
    commit(snapshot());
    objects = objects.filter((o) => o.id !== selectedId);
    selectedId = null;
    render();
  }
  ui.undo.addEventListener('click', undo);
  ui.redo.addEventListener('click', redo);
  ui.del.addEventListener('click', deleteSelected);
  $('#anno-clear').addEventListener('click', () => {
    if (editing) cancelEdit();
    if (!objects.length) return;
    commit(snapshot());
    objects = [];
    selectedId = null;
    render();
  });

  /* ---------- 선택(hit test) ---------- */
  function distSeg(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
    const t = len2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }
  function hitTest(p) {
    const tol = 6 * ratio();
    for (let i = objects.length - 1; i >= 0; i--) {
      const o = objects[i];
      if (o.type === 'eraser') continue;
      if (o.type === 'pen') {
        const r = tol + o.width / 2;
        if (o.points.some((q, j) => (j === 0 ? Math.hypot(p.x - q.x, p.y - q.y) : distSeg(p, o.points[j - 1], q)) <= r)) return o;
        continue;
      }
      if (o.type === 'line' || o.type === 'arrow') {
        if (distSeg(p, { x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 }) <= tol + o.width / 2) return o;
        continue;
      }
      const b = bbox(o);
      if (p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol) return o;
    }
    return null;
  }
  function translate(o, dx, dy) {
    if (o.points) o.points.forEach((q) => { q.x += dx; q.y += dy; });
    else if (o.type === 'text') { o.x += dx; o.y += dy; }
    else { o.x1 += dx; o.y1 += dy; o.x2 += dx; o.y2 += dy; }
  }

  /* ---------- 포인터 ---------- */
  const curStyle = () => ({
    color: ui.color.value, width: Number(ui.width.value), fill: ui.fill.checked,
    size: Number(ui.size.value), bold: ui.bold.checked, outline: ui.outline.checked,
  });

  layer.addEventListener('pointerdown', (e) => {
    if (!W || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    if (editing) { commitText(); return; }   // 입력 중 바깥 클릭 → 확정
    const p = toImg(e);
    const st = curStyle();

    if (tool === 'select') {
      const o = hitTest(p);
      selectedId = o ? o.id : null;
      if (o) {
        layer.setPointerCapture(e.pointerId);
        action = { kind: 'move', obj: o, last: p, before: snapshot(), committed: false };
        syncUiFrom(o);
      }
      render();
      return;
    }
    if (tool === 'text') {
      const o = hitTest(p);
      if (o && o.type === 'text') startEdit(o);
      else startEdit(null, p);
      return;
    }

    layer.setPointerCapture(e.pointerId);
    selectedId = null;
    const before = snapshot();
    if (tool === 'pen' || tool === 'eraser') {
      const o = { id: nextId++, type: tool, color: st.color, width: st.width, points: [p] };
      objects.push(o);
      commit(before);
      action = { kind: 'draw', obj: o };
    } else {
      const o = { id: nextId++, type: tool, color: st.color, width: st.width, fill: st.fill, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      objects.push(o);
      action = { kind: 'shape', obj: o, before, committed: false };
    }
    render();
  });

  layer.addEventListener('pointermove', (e) => {
    if (!W) return;
    if (!action) {
      if (tool === 'select') layer.style.cursor = hitTest(toImg(e)) ? 'move' : 'default';
      return;
    }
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
    } else {
      let { x, y } = toImg(e);
      if (e.shiftKey) {
        const dx = x - o.x1, dy = y - o.y1;
        if (o.type === 'line' || o.type === 'arrow') {       // 45° 단위로 고정
          const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy);
          x = o.x1 + len * Math.cos(a); y = o.y1 + len * Math.sin(a);
        } else {                                              // 정사각형 · 정원
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          x = o.x1 + Math.sign(dx || 1) * d; y = o.y1 + Math.sign(dy || 1) * d;
        }
      }
      o.x2 = x; o.y2 = y;
      if (!action.committed && Math.hypot(o.x2 - o.x1, o.y2 - o.y1) > 2 * ratio()) {
        commit(action.before);
        action.committed = true;
      }
    }
    requestRender();
  });

  const endAction = () => {
    if (!action) return;
    // 크기가 거의 없는 도형(단순 클릭)은 버림
    if (action.kind === 'shape' && !action.committed) objects = objects.filter((x) => x !== action.obj);
    action = null;
    render();
  };
  layer.addEventListener('pointerup', endAction);
  layer.addEventListener('pointercancel', endAction);

  layer.addEventListener('dblclick', (e) => {
    if (tool !== 'select') return;
    const o = hitTest(toImg(e));
    if (o && o.type === 'text') startEdit(o);
  });

  /* ---------- 글자 입력 ---------- */
  function startEdit(obj, p) {
    const st = curStyle();
    if (obj) {
      editing = { id: obj.id, x: obj.x, y: obj.y, color: obj.color, size: obj.size, bold: obj.bold, outline: obj.outline };
      selectedId = obj.id;
      syncUiFrom(obj);
      ta.value = obj.text;
    } else {
      // 클릭한 곳이 첫 줄의 세로 가운데가 되도록
      editing = { id: null, x: p.x, y: p.y - (st.size * LH) / 2, color: st.color, size: st.size, bold: st.bold, outline: st.outline };
      selectedId = null;
      ta.value = '';
    }
    ta.hidden = false;
    placeEditor();
    render();
    // 포인터 기본 동작이 포커스를 가져간 뒤에 입력창으로 포커스
    setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
  }

  function placeEditor() {
    if (!editing) return;
    const k = 1 / ratio();   // 화면 px / 이미지 px
    ta.style.left = editing.x * k + 'px';
    ta.style.top = editing.y * k + 'px';
    ta.style.font = `${editing.bold ? 700 : 400} ${editing.size * k}px/${LH} ${FONT}`;
    ta.style.color = editing.color;
    autosize();
  }
  function autosize() {
    const fs = parseFloat(ta.style.fontSize) || 16;
    ta.style.width = '0px';
    ta.style.height = '0px';
    ta.style.width = Math.max(ta.scrollWidth + fs * 0.4, fs) + 'px';
    ta.style.height = ta.scrollHeight + 'px';
  }
  ta.addEventListener('input', autosize);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); commitText(); }
    else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
  });
  ta.addEventListener('blur', () => commitText());

  function commitText() {
    if (!editing) return;
    const ed = editing;
    editing = null;
    const text = ta.value.replace(/\s+$/, '');
    ta.hidden = true;
    const props = { color: ed.color, size: ed.size, bold: ed.bold, outline: ed.outline };
    if (ed.id) {
      const o = objects.find((x) => x.id === ed.id);
      if (o) {
        const changed = text !== o.text || Object.keys(props).some((k) => o[k] !== props[k]);
        if (!text.trim()) { commit(snapshot()); objects = objects.filter((x) => x !== o); selectedId = null; }
        else if (changed) { commit(snapshot()); Object.assign(o, props, { text }); }
      }
    } else if (text.trim()) {
      commit(snapshot());
      const o = { id: nextId++, type: 'text', x: ed.x, y: ed.y, text, ...props };
      objects.push(o);
      selectedId = o.id;
    }
    render();
  }
  function cancelEdit() {
    if (!editing) return;
    editing = null;
    ta.hidden = true;
    render();
  }

  /* ---------- 도구 · 설정 ---------- */
  const SHOW = {
    select: ['color', 'width', 'fill', 'text'], pen: ['color', 'width'], eraser: ['width'], text: ['color', 'text'],
    line: ['color', 'width'], arrow: ['color', 'width'], rect: ['color', 'width', 'fill'], ellipse: ['color', 'width', 'fill'],
  };
  const CURSORS = { select: 'default', text: 'text' };
  const KEYS = { v: 'select', p: 'pen', e: 'eraser', t: 'text', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse' };

  function setTool(t) {
    if (!SHOW[t]) return;
    if (editing) commitText();
    tool = t;
    $$('#anno-tools button').forEach((b) => b.classList.toggle('active', b.dataset.v === t));
    $$('[data-opt]').forEach((el) => { el.hidden = !SHOW[t].includes(el.dataset.opt); });
    layer.style.cursor = CURSORS[t] || 'crosshair';
    if (t !== 'select' && t !== 'text') selectedId = null;
    render();
  }
  $('#anno-tools').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (b) setTool(b.dataset.v);
  });

  function syncLabels() {
    ui.widthVal.textContent = ui.width.value;
    ui.sizeVal.textContent = ui.size.value;
  }
  // 선택한 개체의 속성을 설정 패널에 반영
  function syncUiFrom(o) {
    if (o.color) ui.color.value = o.color;
    if (o.width && o.type !== 'text') ui.width.value = o.width;
    if ('fill' in o) ui.fill.checked = !!o.fill;
    if (o.type === 'text') { ui.size.value = o.size; ui.bold.checked = o.bold; ui.outline.checked = o.outline; }
    syncLabels();
  }

  // 설정 변경 → 입력 중인 글자 / 선택한 개체에 바로 적용
  const APPLIES = {
    color: (o) => o.type !== 'eraser',
    width: (o) => o.type !== 'text',
    fill: (o) => o.type === 'rect' || o.type === 'ellipse',
    size: (o) => o.type === 'text', bold: (o) => o.type === 'text', outline: (o) => o.type === 'text',
  };
  const valueOf = (key) => {
    const el = ui[key];
    return el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
  };
  ['color', 'width', 'fill', 'size', 'bold', 'outline'].forEach((key) => {
    ui[key].addEventListener('input', () => {
      syncLabels();
      const v = valueOf(key);
      if (editing) {
        if (key in editing) { editing[key] = v; placeEditor(); }
        return;
      }
      const o = selected();
      if (!o || !APPLIES[key](o) || o[key] === v) return;
      if (!styleBefore) styleBefore = snapshot();
      o[key] = v;
      requestRender();
    });
    ui[key].addEventListener('change', () => {
      if (styleBefore) { commit(styleBefore); styleBefore = null; render(); }
    });
  });

  /* ---------- 키보드 ---------- */
  document.addEventListener('keydown', (e) => {
    if (editor.hidden || editing) return;
    const el = document.activeElement;
    const typing = el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ||
      (el.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'button'].includes(el.type)));
    if (typing) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && k === 'y') { e.preventDefault(); redo(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selected()) { e.preventDefault(); deleteSelected(); }
    else if (e.key === 'Escape') { selectedId = null; render(); }
    else if (!mod && !e.altKey && KEYS[k]) setTool(KEYS[k]);
  });

  /* ---------- 저장 ---------- */
  function syncQuality() {
    ui.qField.hidden = ui.format.value === 'image/png';
    ui.qVal.textContent = ui.q.value;
  }
  ui.format.addEventListener('change', syncQuality);
  ui.q.addEventListener('input', syncQuality);

  $('#anno-save').addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
    if (!W) U.fail('먼저 이미지를 열거나 빈 캔버스를 만드세요');
    if (editing) commitText();
    const type = ui.format.value;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const g = out.getContext('2d');
    if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); }
    g.drawImage(base, 0, 0);
    // 지우개가 배경을 지우지 않도록 개체는 별도 레이어에 그린 뒤 합성
    const tmp = document.createElement('canvas');
    tmp.width = W;
    tmp.height = H;
    const tg = tmp.getContext('2d');
    objects.forEach((o) => drawObj(tg, o));
    g.drawImage(tmp, 0, 0);
    const blob = await U.canvasToBlob(out, type, type === 'image/png' ? undefined : Number(ui.q.value) / 100);
    out.width = out.height = tmp.width = tmp.height = 0;
    U.download(blob, `${fileBase}_edit.${U.extFor(blob.type)}`);
  }));

  /* ---------- 초기화 ---------- */
  syncLabels();
  syncQuality();
  // ?tool=text 처럼 시작 도구 지정 가능 (기본: 펜)
  const qTool = new URLSearchParams(location.search).get('tool');
  setTool(SHOW[qTool] ? qTool : 'pen');
})();
