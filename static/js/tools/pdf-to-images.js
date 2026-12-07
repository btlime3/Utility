(() => {
  'use strict';
  const zone = U.$('#dz');
  const work = U.$('#work');
  const runBtn = U.$('#run');
  const zipBtn = U.$('#zip');
  const status = U.$('#status');
  const resultsPanel = U.$('#results-panel');
  const resultsGrid = U.$('#results');
  const quality = U.$('#quality');
  let file = null, pdf = null, total = 0, gen = 0, fmt = 'image/png';
  /** @type {{name:string, blob:Blob, url:string}[]} */
  let results = [];

  const dz = U.dropzone(zone, ([f]) => load(f));
  U.$('#change').addEventListener('click', () => dz.open());

  U.$('#fmt').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-fmt]');
    if (!b) return;
    fmt = b.dataset.fmt;
    U.$$('#fmt button').forEach((x) => x.classList.toggle('active', x === b));
    U.$('#quality-field').hidden = fmt !== 'image/jpeg';
  });
  quality.addEventListener('input', () => { U.$('#qv').textContent = quality.value; });

  async function load(f) {
    let doc;
    try {
      doc = await U.pdfjsOpen(await f.arrayBuffer());
    } catch (e) {
      return U.toast(e.userMessage || 'PDF를 열 수 없습니다', 'error', 4000);
    }
    gen++;
    pdf?.destroy();
    pdf = doc; file = f; total = pdf.numPages;
    clearResults();
    zone.hidden = true;
    work.hidden = false;
    U.$('#fname').textContent = f.name;
    U.$('#fmeta').textContent = `${total}쪽 · ${U.fmtBytes(f.size)}`;
    status.textContent = '';
  }

  // 이전 결과의 메모리(Object URL) 해제
  function clearResults() {
    results.forEach((r) => URL.revokeObjectURL(r.url));
    results = [];
    resultsGrid.innerHTML = '';
    resultsPanel.hidden = true;
  }

  runBtn.addEventListener('click', () => U.busy(runBtn, async () => {
    const v = U.$('#range').value.trim();
    const idx = v ? U.parsePageList(v, total) : Array.from({ length: total }, (_, i) => i);
    const scale = Number(U.$('#scale').value);
    const q = fmt === 'image/jpeg' ? Number(quality.value) / 100 : undefined;
    const ext = U.extFor(fmt);
    const base = U.baseName(file.name);
    const pad = String(total).length;
    const g = gen;
    clearResults();
    resultsPanel.hidden = false;
    for (let k = 0; k < idx.length; k++) {
      if (g !== gen) return; // 다른 파일로 바뀜
      status.textContent = `변환 중… ${k + 1} / ${idx.length}`;
      const page = idx[k] + 1;
      const c = await U.pdfRenderPage(pdf, page, { scale });
      const blob = await U.canvasToBlob(c, fmt, q);
      c.width = c.height = 0; // 캔버스 메모리 해제
      if (g !== gen) return;
      const r = { name: `${base}_${String(page).padStart(pad, '0')}.${ext}`, blob, url: URL.createObjectURL(blob) };
      results.push(r);
      const a = document.createElement('a');
      a.className = 'thumb';
      a.href = r.url;
      a.download = r.name;
      a.title = `${r.name} 다운로드`;
      a.innerHTML = `<div class="page-box"><img src="${r.url}" alt="${page}쪽"></div>
        <span class="label">${page}쪽 · ${U.fmtBytes(blob.size)}</span>
        <span class="dl"><span data-icon="download"></span>받기</span>`;
      U.hydrateIcons(a);
      resultsGrid.appendChild(a);
      U.$('#rcount').textContent = results.length;
    }
    const sum = results.reduce((s, r) => s + r.blob.size, 0);
    status.textContent = `완료 · ${results.length}장 · 총 ${U.fmtBytes(sum)}`;
    U.$('#zip-label').textContent = results.length === 1 ? '다운로드' : '모두 ZIP으로 받기';
  }));

  zipBtn.addEventListener('click', () => U.busy(zipBtn, async () => {
    if (!results.length) return;
    if (results.length === 1) return U.download(results[0].blob, results[0].name);
    const zip = new JSZip();
    results.forEach((r) => zip.file(r.name, r.blob));
    U.download(await zip.generateAsync({ type: 'blob' }), `${U.baseName(file.name)}_images.zip`, 'application/zip');
  }));
})();
