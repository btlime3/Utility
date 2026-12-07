(() => {
  'use strict';
  const { PDFDocument, degrees } = PDFLib;
  const zone = U.$('#dz');
  const work = U.$('#work');
  const grid = U.$('#grid');
  const runBtn = U.$('#run');
  let file = null, bytes = null, pdf = null, total = 0, gen = 0;
  /** 현재 페이지 구성: orig = 원본 0 기반 인덱스, rot = 추가 회전(0/90/180/270) */
  let pages = [];
  let canvases = new Map(); // orig → 렌더된 캔버스 (재정렬 시 재사용)
  let requested = new Set();

  const dz = U.dropzone(zone, ([f]) => load(f));
  U.$('#change').addEventListener('click', () => dz.open());

  /* ---- 썸네일 지연 렌더링 ---- */
  let queue = [], running = false;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      const orig = Number(en.target.dataset.orig);
      if (!requested.has(orig)) { requested.add(orig); queue.push(orig); }
    });
    pump();
  }, { rootMargin: '400px' });
  async function pump() {
    if (running) return;
    running = true;
    const g = gen;
    while (queue.length && g === gen) {
      const orig = queue.shift();
      try {
        const c = await U.pdfRenderPage(pdf, orig + 1, { width: 120 });
        if (g !== gen) break;
        canvases.set(orig, c);
        const t = grid.querySelector(`[data-orig="${orig}"]`);
        const p = pages.find((x) => x.orig === orig);
        if (t && p) attach(t, c, p.rot);
      } catch { /* 문서 교체 중 취소 등 */ }
    }
    running = false;
    if (queue.length) pump();
  }

  const transformFor = (rot) => (rot ? `rotate(${rot}deg)${rot % 180 ? ' scale(0.75)' : ''}` : '');
  function attach(thumb, canvas, rot) {
    canvas.style.transform = transformFor(rot);
    thumb.querySelector('.page-box').appendChild(canvas);
  }
  const labelFor = (p) => `${p.orig + 1}쪽${p.rot ? ` · ${p.rot}°` : ''}`;

  async function load(f) {
    let doc, buf;
    try {
      buf = await f.arrayBuffer();
      doc = await U.pdfjsOpen(buf);
    } catch (e) {
      return U.toast(e.userMessage || 'PDF를 열 수 없습니다', 'error', 4000);
    }
    gen++; queue = []; io.disconnect();
    pdf?.destroy();
    pdf = doc; bytes = buf; file = f;
    total = pdf.numPages;
    canvases = new Map();
    requested = new Set();
    zone.hidden = true;
    work.hidden = false;
    U.$('#fname').textContent = f.name;
    U.$('#fmeta').textContent = `${total}쪽 · ${U.fmtBytes(f.size)}`;
    reset();
  }

  function reset() {
    pages = Array.from({ length: total }, (_, i) => ({ orig: i, rot: 0 }));
    render();
  }

  /** 전체 다시 그리기 (순서 변경/삭제 시) */
  function render() {
    io.disconnect();
    grid.innerHTML = pages.map((p, i) => `
      <div class="thumb" draggable="true" data-idx="${i}" data-orig="${p.orig}">
        <div class="thumb-actions">
          <button type="button" data-act="ccw" title="왼쪽으로 회전"><span data-icon="rotate-ccw"></span></button>
          <button type="button" data-act="cw" title="오른쪽으로 회전"><span data-icon="rotate-cw"></span></button>
          <button type="button" data-act="del" title="삭제"><span data-icon="trash"></span></button>
        </div>
        <div class="page-box"></div>
        <span class="label">${labelFor(p)}</span>
      </div>`).join('');
    U.hydrateIcons(grid);
    U.$$('.thumb', grid).forEach((t, i) => {
      const c = canvases.get(pages[i].orig);
      if (c) attach(t, c, pages[i].rot);
      else io.observe(t);
    });
    summarize();
  }

  /** 회전만 바뀐 경우: 해당 썸네일만 갱신 (애니메이션 유지) */
  function refreshRotation(i) {
    const t = grid.children[i];
    const p = pages[i];
    t.querySelector('.label').textContent = labelFor(p);
    const c = t.querySelector('canvas');
    if (c) c.style.transform = transformFor(p.rot);
  }

  function summarize() {
    const deleted = total - pages.length;
    const rotated = pages.filter((p) => p.rot).length;
    const parts = [`${pages.length}쪽`];
    if (deleted) parts.push(`${deleted}쪽 삭제됨`);
    if (rotated) parts.push(`${rotated}쪽 회전됨`);
    U.$('#summary').textContent = `${parts.join(' · ')} — 드래그로 순서 변경, 마우스를 올리면 회전·삭제 버튼이 보입니다`;
    runBtn.disabled = !pages.length;
  }

  const rotate = (p, d) => { p.rot = (((p.rot + d) % 360) + 360) % 360; };

  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const i = Number(btn.closest('[data-idx]').dataset.idx);
    if (btn.dataset.act === 'del') { pages.splice(i, 1); render(); return; }
    rotate(pages[i], btn.dataset.act === 'cw' ? 90 : -90);
    refreshRotation(i);
    summarize();
  });
  U.sortable(grid, (from, to) => { U.moveItem(pages, from, to); render(); });

  const rotateAll = (d) => { pages.forEach((p, i) => { rotate(p, d); refreshRotation(i); }); summarize(); };
  U.$('#rot-all-ccw').addEventListener('click', () => rotateAll(-90));
  U.$('#rot-all-cw').addEventListener('click', () => rotateAll(90));
  U.$('#reset').addEventListener('click', reset);

  runBtn.addEventListener('click', () => U.busy(runBtn, async () => {
    if (!pages.length) U.fail('남은 페이지가 없습니다');
    const src = await U.pdfLibOpen(bytes);
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, pages.map((p) => p.orig));
    copied.forEach((pg, k) => {
      const add = pages[k].rot;
      if (add) {
        const cur = pg.getRotation().angle;
        pg.setRotation(degrees((((cur + add) % 360) + 360) % 360));
      }
      out.addPage(pg);
    });
    const data = await out.save();
    U.download(data, `${U.baseName(file.name)}_edited.pdf`, 'application/pdf');
    U.toast(`저장 완료 · ${pages.length}쪽 · ${U.fmtBytes(data.length)}`, 'ok');
  }));
})();
