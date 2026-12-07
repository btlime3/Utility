(() => {
  'use strict';
  const { PDFDocument } = PDFLib;
  const zone = U.$('#dz');
  const work = U.$('#work');
  const grid = U.$('#grid');
  const rangeInput = U.$('#range');
  const runBtn = U.$('#run');
  const info = U.$('#sel-info');
  let file = null, bytes = null, pdf = null, srcDoc = null, total = 0, gen = 0;
  let selected = new Set(), last = null;

  const dz = U.dropzone(zone, ([f]) => load(f));
  U.$('#change').addEventListener('click', () => dz.open());

  /* ---- 썸네일 지연 렌더링: 화면 근처에 온 페이지만 순서대로 ---- */
  let queue = [], running = false;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) { io.unobserve(en.target); queue.push(Number(en.target.dataset.idx)); }
    });
    pump();
  }, { rootMargin: '400px' });
  async function pump() {
    if (running) return;
    running = true;
    const g = gen;
    while (queue.length && g === gen) {
      const i = queue.shift();
      try {
        const c = await U.pdfRenderPage(pdf, i + 1, { width: 120 });
        if (g === gen) grid.children[i]?.querySelector('.page-box').appendChild(c);
      } catch { /* 문서가 바뀌어 취소된 경우 등 */ }
    }
    running = false;
    if (queue.length) pump();
  }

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
    pdf = doc; bytes = buf; file = f; srcDoc = null;
    total = pdf.numPages;
    selected = new Set(); last = null;
    zone.hidden = true;
    work.hidden = false;
    U.$('#fname').textContent = f.name;
    U.$('#fmeta').textContent = `${total}쪽 · ${U.fmtBytes(f.size)}`;
    grid.innerHTML = Array.from({ length: total }, (_, i) => `
      <div class="thumb" data-idx="${i}" title="${i + 1}쪽">
        <span class="check-badge" data-icon="check"></span>
        <div class="page-box"></div>
        <span class="label">${i + 1}</span>
      </div>`).join('');
    U.hydrateIcons(grid);
    U.$$('.thumb', grid).forEach((t) => io.observe(t));
    sync();
  }

  /** 선택 상태 → 썸네일/입력칸/안내 반영 */
  function sync(fromInput = false) {
    U.$$('.thumb', grid).forEach((t) => t.classList.toggle('selected', selected.has(Number(t.dataset.idx))));
    if (!fromInput) { rangeInput.value = U.formatPageList([...selected]); rangeInput.classList.remove('err'); }
    info.textContent = selected.size
      ? `${selected.size}쪽 선택됨 · 전체 ${total}쪽`
      : '추출할 페이지를 클릭해서 고르세요 (Shift+클릭: 범위 선택)';
    runBtn.disabled = !selected.size;
  }

  grid.addEventListener('click', (e) => {
    const t = e.target.closest('.thumb');
    if (!t) return;
    const i = Number(t.dataset.idx);
    if (e.shiftKey && last !== null) {
      const [a, b] = last < i ? [last, i] : [i, last];
      for (let k = a; k <= b; k++) selected.add(k);
    } else if (selected.has(i)) selected.delete(i);
    else selected.add(i);
    last = i;
    sync();
  });

  // 입력칸 ↔ 선택 동기화 (입력 중에는 조용히, 확정 시 오류 안내)
  const fromText = (strict) => {
    const v = rangeInput.value.trim();
    try {
      selected = v ? new Set(U.parsePageList(v, total)) : new Set();
      rangeInput.classList.remove('err');
      sync(!strict);
    } catch (e) {
      rangeInput.classList.add('err');
      if (strict) U.toast(e.userMessage || e.message, 'error');
    }
  };
  rangeInput.addEventListener('input', () => fromText(false));
  rangeInput.addEventListener('change', () => fromText(true));

  U.$('#all').addEventListener('click', () => { selected = new Set(Array.from({ length: total }, (_, i) => i)); sync(); });
  U.$('#none').addEventListener('click', () => { selected = new Set(); last = null; sync(); });

  runBtn.addEventListener('click', () => U.busy(runBtn, async () => {
    const idx = [...selected].sort((a, b) => a - b);
    srcDoc ??= await U.pdfLibOpen(bytes);
    const out = await PDFDocument.create();
    (await out.copyPages(srcDoc, idx)).forEach((p) => out.addPage(p));
    const data = await out.save();
    U.download(data, `${U.baseName(file.name)}_extract.pdf`, 'application/pdf');
    U.toast(`${idx.length}쪽 추출 완료 · ${U.fmtBytes(data.length)}`, 'ok');
  }));
})();
