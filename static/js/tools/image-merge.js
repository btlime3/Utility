/* 이미지 합치기 — 가로/세로/격자로 이어 붙여 한 장으로 저장 */
(() => {
  'use strict';
  const $ = U.$;
  const drop = $('#merge-drop');
  const editor = $('#merge-editor');
  const list = $('#merge-list');
  const count = $('#merge-count');
  const cv = $('#merge-canvas');
  const info = $('#merge-info');
  const colsField = $('#merge-cols-field'), colsIn = $('#merge-cols');
  const sizeSel = $('#merge-size'), alignSel = $('#merge-align');
  const gapIn = $('#merge-gap'), padIn = $('#merge-pad');
  const bgIn = $('#merge-bg'), transIn = $('#merge-trans');
  const fmtSel = $('#merge-format'), qIn = $('#merge-q'), qVal = $('#merge-q-val'), qField = $('#merge-q-field');

  const MAX_SIDE = 16384;      // 캔버스 한 변 최대
  const MAX_PIXELS = 120e6;    // 캔버스 최대 픽셀 수
  const PREVIEW_MAX = 1400;    // 미리보기 최대 변 길이

  let items = [];  // { id, name, img, url, w, h }
  let dir = 'h';
  let uid = 0;

  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const intOf = (el, def = 0) => { const n = Math.round(Number(el.value)); return Number.isFinite(n) ? n : def; };

  /* ---------- 파일 추가 ---------- */
  U.dropzone(drop, add, { paste: true });
  $('#merge-add').classList.add('compact');
  U.dropzone('#merge-add', add);

  async function add(files) {
    for (const f of files) {
      try {
        const img = await U.loadImage(f);
        items.push({ id: ++uid, name: f.name, img, url: URL.createObjectURL(f), w: img.naturalWidth, h: img.naturalHeight });
      } catch {
        U.toast(`${f.name}: 열 수 없는 이미지입니다`, 'error');
      }
    }
    refresh();
  }

  function removeAt(i) {
    const [it] = items.splice(i, 1);
    if (it) URL.revokeObjectURL(it.url);
    refresh();
  }

  function refresh() {
    drop.hidden = items.length > 0;
    editor.hidden = items.length === 0;
    renderList();
    schedule();
  }

  /* ---------- 목록 ---------- */
  function renderList() {
    count.textContent = items.length ? `${items.length}장` : '';
    list.innerHTML = items.map((it, i) => `
      <div class="file-item" draggable="true" data-idx="${i}">
        <span class="handle" data-icon="grip" title="드래그해서 순서 변경"></span>
        <img class="thumb-sm" src="${it.url}" alt="" draggable="false">
        <span class="name" title="${U.escapeHtml(it.name)}">${U.escapeHtml(it.name)}</span>
        <span class="meta">${it.w}×${it.h}</span>
        <button type="button" class="btn btn-ghost btn-icon" data-act="up" title="위로"${i === 0 ? ' disabled' : ''}><span data-icon="arrow-up"></span></button>
        <button type="button" class="btn btn-ghost btn-icon" data-act="down" title="아래로"${i === items.length - 1 ? ' disabled' : ''}><span data-icon="arrow-down"></span></button>
        <button type="button" class="btn btn-ghost btn-icon" data-act="remove" title="빼기"><span data-icon="x"></span></button>
      </div>`).join('');
    U.hydrateIcons(list);
  }

  list.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const i = Number(b.closest('[data-idx]').dataset.idx);
    if (b.dataset.act === 'remove') return removeAt(i);
    const j = b.dataset.act === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= items.length) return;
    U.moveItem(items, i, j);
    renderList();
    schedule();
  });
  U.sortable(list, (from, to) => { U.moveItem(items, from, to); renderList(); schedule(); });

  $('#merge-clear').addEventListener('click', () => {
    items.forEach((it) => URL.revokeObjectURL(it.url));
    items = [];
    refresh();
  });

  /* ---------- 배치 계산 ---------- */
  function computeLayout() {
    const n = items.length;
    const gap = clamp(intOf(gapIn), 0, 2000);
    const pad = clamp(intOf(padIn), 0, 2000);
    const size = sizeSel.value;      // max | min | orig
    const align = alignSel.value;    // start | center | end
    const cols = dir === 'h' ? n : dir === 'v' ? 1 : clamp(intOf(colsIn, 2), 1, n);
    const rows = Math.ceil(n / cols);

    // 각 이미지가 그려질 크기
    const pick = (arr) => (size === 'min' ? Math.min(...arr) : Math.max(...arr));
    let dims;
    if (size === 'orig') dims = items.map((it) => ({ w: it.w, h: it.h }));
    else if (dir === 'h') {
      const H = pick(items.map((it) => it.h));
      dims = items.map((it) => ({ w: (it.w * H) / it.h, h: H }));
    } else {
      const W = pick(items.map((it) => it.w));
      dims = items.map((it) => ({ w: W, h: (it.h * W) / it.w }));
    }
    dims = dims.map((d) => ({ w: Math.max(1, Math.round(d.w)), h: Math.max(1, Math.round(d.h)) }));

    // 열 너비 / 행 높이
    const colW = Array(cols).fill(0), rowH = Array(rows).fill(0);
    dims.forEach((d, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      colW[c] = Math.max(colW[c], d.w);
      rowH[r] = Math.max(rowH[r], d.h);
    });
    const colX = [], rowY = [];
    let x = pad, y = pad;
    colW.forEach((w, c) => { colX[c] = x; x += w + gap; });
    rowH.forEach((h, r) => { rowY[r] = y; y += h + gap; });
    const W = x - gap + pad, H = y - gap + pad;

    const off = (space, s) => (align === 'start' ? 0 : align === 'end' ? space - s : (space - s) / 2);
    const placed = dims.map((d, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      return { img: items[i].img, x: colX[c] + off(colW[c], d.w), y: rowY[r] + off(rowH[r], d.h), w: d.w, h: d.h };
    });
    return { W, H, placed };
  }

  // 결과 크기 제한을 넘으면 축소 비율 반환
  const limitScale = (W, H) => Math.min(1, MAX_SIDE / W, MAX_SIDE / H, Math.sqrt(MAX_PIXELS / (W * H)));

  function paint(canvas, L, s, jpeg) {
    canvas.width = Math.max(1, Math.round(L.W * s));
    canvas.height = Math.max(1, Math.round(L.H * s));
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (!transIn.checked || jpeg) {
      g.fillStyle = transIn.checked ? '#ffffff' : bgIn.value;  // JPG 는 투명 불가 → 흰색
      g.fillRect(0, 0, canvas.width, canvas.height);
    }
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    for (const p of L.placed) g.drawImage(p.img, p.x * s, p.y * s, p.w * s, p.h * s);
  }

  /* ---------- 미리보기 (디바운스) ---------- */
  let timer = 0;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(preview, 120);
  }
  function preview() {
    if (!items.length) return;
    const L = computeLayout();
    const s = Math.min(1, PREVIEW_MAX / Math.max(L.W, L.H));
    paint(cv, L, s, false);
    const ls = limitScale(L.W, L.H);
    info.innerHTML = `결과 크기 ${L.W.toLocaleString()} × ${L.H.toLocaleString()}px` +
      (ls < 1 ? ` · <span class="warn">너무 커서 저장 시 ${Math.round(L.W * ls)} × ${Math.round(L.H * ls)}px로 줄어듭니다</span>` : '');
  }

  /* ---------- 옵션 ---------- */
  $('#merge-dir').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    U.$$('#merge-dir button').forEach((x) => x.classList.toggle('active', x === b));
    dir = b.dataset.v;
    colsField.hidden = dir !== 'grid';
    schedule();
  });
  [colsIn, sizeSel, alignSel, gapIn, padIn, bgIn, transIn].forEach((el) => el.addEventListener('input', schedule));

  function syncQuality() {
    qField.hidden = fmtSel.value === 'image/png';
    qVal.textContent = qIn.value;
  }
  fmtSel.addEventListener('change', syncQuality);
  qIn.addEventListener('input', syncQuality);

  /* ---------- 저장 ---------- */
  $('#merge-save').addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
    if (!items.length) U.fail('이미지를 추가하세요');
    const L = computeLayout();
    const s = limitScale(L.W, L.H);
    if (s < 1) U.toast(`결과가 너무 커서 ${Math.round(s * 100)}% 크기로 줄여 저장합니다`);
    const type = fmtSel.value;
    const out = document.createElement('canvas');
    paint(out, L, s, type === 'image/jpeg');
    const blob = await U.canvasToBlob(out, type, type === 'image/png' ? undefined : Number(qIn.value) / 100);
    out.width = out.height = 0;
    U.download(blob, `merged.${U.extFor(blob.type)}`);
  }));
})();
