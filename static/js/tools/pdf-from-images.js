(() => {
  'use strict';
  const { PDFDocument } = PDFLib;
  const zone = U.$('#dz');
  const work = U.$('#work');
  const list = U.$('#list');
  const runBtn = U.$('#run');
  const status = U.$('#status');
  const PAGE = { a4: [595.28, 841.89], letter: [612, 792] }; // pt
  /** @type {{id:number, file:File, url:string, w:number, h:number}[]} */
  const items = [];
  let seq = 0;

  const dz = U.dropzone(zone, addFiles, { paste: true });
  U.$('#add-more').addEventListener('click', () => dz.open());
  U.$('#clear').addEventListener('click', () => { items.forEach((it) => URL.revokeObjectURL(it.url)); items.length = 0; render(); });
  U.$('#size').addEventListener('change', syncOptions);

  async function addFiles(files) {
    for (const file of files) {
      try {
        const img = await U.loadImage(file);
        items.push({ id: ++seq, file, url: URL.createObjectURL(file), w: img.naturalWidth, h: img.naturalHeight });
      } catch {
        U.toast(`${file.name}: 이미지를 열 수 없습니다`, 'error');
      }
    }
    render();
  }

  function render() {
    work.hidden = !items.length;
    zone.classList.toggle('compact', items.length > 0);
    U.$('#count').textContent = items.length;
    list.innerHTML = items.map((it, i) => `
      <div class="file-item" draggable="true" data-idx="${i}">
        <span class="handle" data-icon="grip" title="드래그해서 순서 변경"></span>
        <img class="thumb-sm" src="${it.url}" alt="" draggable="false">
        <span class="name" title="${U.escapeHtml(it.file.name)}">${U.escapeHtml(it.file.name)}</span>
        <span class="meta">${it.w}×${it.h} · ${U.fmtBytes(it.file.size)}</span>
        <button type="button" class="btn btn-ghost btn-icon" data-act="up" title="위로" ${i === 0 ? 'disabled' : ''}><span data-icon="arrow-up"></span></button>
        <button type="button" class="btn btn-ghost btn-icon" data-act="down" title="아래로" ${i === items.length - 1 ? 'disabled' : ''}><span data-icon="arrow-down"></span></button>
        <button type="button" class="btn btn-ghost btn-icon" data-act="remove" title="제거"><span data-icon="x"></span></button>
      </div>`).join('');
    U.hydrateIcons(list);
    runBtn.disabled = !items.length;
    status.textContent = items.length ? `${items.length}쪽 PDF가 만들어집니다` : '';
  }

  function syncOptions() {
    U.$('#orient').disabled = U.$('#size').value === 'fit';
  }

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const i = Number(btn.closest('[data-idx]').dataset.idx);
    if (btn.dataset.act === 'up' && i > 0) U.moveItem(items, i, i - 1);
    if (btn.dataset.act === 'down' && i < items.length - 1) U.moveItem(items, i, i + 1);
    if (btn.dataset.act === 'remove') { URL.revokeObjectURL(items[i].url); items.splice(i, 1); }
    render();
  });
  U.sortable(list, (from, to) => { U.moveItem(items, from, to); render(); });

  /** JPEG EXIF 방향값 (1 = 정방향). 회전된 사진은 캔버스로 바로잡아 넣기 위해 사용 */
  function jpegOrientation(buf) {
    try {
      const v = new DataView(buf);
      if (v.getUint16(0) !== 0xffd8) return 1;
      let off = 2;
      while (off + 4 < v.byteLength) {
        const marker = v.getUint16(off);
        off += 2;
        if (marker === 0xffe1 && v.getUint32(off + 2) === 0x45786966) { // "Exif"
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

  /** 이미지 파일 → PDF 에 임베드 (JPG/PNG 는 원본 그대로, 그 외는 JPEG 로 변환) */
  async function embed(out, it) {
    const buf = await it.file.arrayBuffer();
    const type = it.file.type;
    try {
      if (type === 'image/png') return await out.embedPng(buf);
      if (type === 'image/jpeg' && jpegOrientation(buf) <= 1) return await out.embedJpg(buf);
    } catch { /* 특이한 인코딩이면 아래 캔버스 변환으로 처리 */ }
    const img = await U.loadImage(it.file);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; // 투명 영역은 흰 배경으로
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    const blob = await U.canvasToBlob(c, 'image/jpeg', 0.92);
    c.width = c.height = 0;
    return out.embedJpg(await blob.arrayBuffer());
  }

  runBtn.addEventListener('click', () => U.busy(runBtn, async () => {
    const size = U.$('#size').value;
    const orient = U.$('#orient').value;
    const m = Number(U.$('#margin').value);
    const out = await PDFDocument.create();
    try {
      for (let i = 0; i < items.length; i++) {
        status.textContent = `변환 중… ${i + 1} / ${items.length}`;
        const image = await embed(out, items[i]);
        let W, H;
        if (size === 'fit') {
          // 96dpi 기준 (1px = 0.75pt)
          W = image.width * 0.75 + m * 2;
          H = image.height * 0.75 + m * 2;
        } else {
          [W, H] = PAGE[size];
          const landscape = orient === 'landscape' || (orient === 'auto' && image.width > image.height);
          if (landscape) [W, H] = [H, W];
        }
        const s = Math.min((W - m * 2) / image.width, (H - m * 2) / image.height);
        const w = image.width * s, h = image.height * s;
        const page = out.addPage([W, H]);
        page.drawImage(image, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
      }
      const data = await out.save();
      U.download(data, 'images.pdf', 'application/pdf');
      U.toast(`PDF 생성 완료 · ${items.length}쪽 · ${U.fmtBytes(data.length)}`, 'ok');
    } finally {
      render();
    }
  }));

  syncOptions();
  render();
})();
