(() => {
  'use strict';
  const { PDFDocument } = PDFLib;
  const zone = U.$('#dz');
  const work = U.$('#work');
  const list = U.$('#list');
  const runBtn = U.$('#run');
  /** @type {{id:number, file:File, doc:any, pages:number}[]} */
  const items = [];
  let seq = 0;

  const dz = U.dropzone(zone, addFiles);
  U.$('#add-more').addEventListener('click', () => dz.open());
  U.$('#clear').addEventListener('click', () => { items.length = 0; render(); });

  // 파일을 읽어 페이지 수 확인 (암호화/손상 파일은 건너뜀)
  async function addFiles(files) {
    for (const file of files) {
      try {
        const doc = await U.pdfLibOpen(await file.arrayBuffer());
        items.push({ id: ++seq, file, doc, pages: doc.getPageCount() });
      } catch (e) {
        U.toast(`${file.name}: ${e.userMessage || '열 수 없는 파일입니다'}`, 'error', 4000);
      }
    }
    render();
  }

  function render() {
    work.hidden = !items.length;
    zone.classList.toggle('compact', items.length > 0);
    U.$('#count').textContent = items.length;
    const total = items.reduce((s, it) => s + it.pages, 0);
    U.$('#summary').textContent = items.length < 2
      ? '2개 이상의 파일을 추가하세요'
      : `총 ${items.length}개 파일 · ${total}쪽`;
    list.innerHTML = items.map((it, i) => `
      <div class="file-item" draggable="true" data-idx="${i}">
        <span class="handle" data-icon="grip" title="드래그해서 순서 변경"></span>
        <span class="badge">${i + 1}</span>
        <span class="name" title="${U.escapeHtml(it.file.name)}">${U.escapeHtml(it.file.name)}</span>
        <span class="meta">${it.pages}쪽 · ${U.fmtBytes(it.file.size)}</span>
        <button type="button" class="btn btn-ghost btn-icon" data-act="up" title="위로" ${i === 0 ? 'disabled' : ''}><span data-icon="arrow-up"></span></button>
        <button type="button" class="btn btn-ghost btn-icon" data-act="down" title="아래로" ${i === items.length - 1 ? 'disabled' : ''}><span data-icon="arrow-down"></span></button>
        <button type="button" class="btn btn-ghost btn-icon" data-act="remove" title="제거"><span data-icon="x"></span></button>
      </div>`).join('');
    U.hydrateIcons(list);
    runBtn.disabled = items.length < 2;
  }

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const i = Number(btn.closest('[data-idx]').dataset.idx);
    if (btn.dataset.act === 'up' && i > 0) U.moveItem(items, i, i - 1);
    if (btn.dataset.act === 'down' && i < items.length - 1) U.moveItem(items, i, i + 1);
    if (btn.dataset.act === 'remove') items.splice(i, 1);
    render();
  });
  U.sortable(list, (from, to) => { U.moveItem(items, from, to); render(); });

  runBtn.addEventListener('click', () => U.busy(runBtn, async () => {
    const out = await PDFDocument.create();
    for (const it of items) {
      const pages = await out.copyPages(it.doc, it.doc.getPageIndices());
      pages.forEach((p) => out.addPage(p));
    }
    const bytes = await out.save();
    U.download(bytes, 'merged.pdf', 'application/pdf');
    U.toast(`병합 완료 · ${out.getPageCount()}쪽 · ${U.fmtBytes(bytes.length)}`, 'ok');
  }));

  render();
})();
