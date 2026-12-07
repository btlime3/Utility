(() => {
  'use strict';
  const { PDFDocument } = PDFLib;
  const zone = U.$('#dz');
  const work = U.$('#work');
  const runBtn = U.$('#run');
  const preview = U.$('#preview');
  let file = null, doc = null, total = 0, mode = 'each';

  const dz = U.dropzone(zone, ([f]) => load(f));
  U.$('#change').addEventListener('click', () => dz.open());

  async function load(f) {
    try {
      doc = await U.pdfLibOpen(await f.arrayBuffer());
    } catch (e) {
      return U.toast(e.userMessage || 'PDF를 열 수 없습니다', 'error', 4000);
    }
    file = f;
    total = doc.getPageCount();
    zone.hidden = true;
    work.hidden = false;
    U.$('#fname').textContent = f.name;
    U.$('#fmeta').textContent = `${total}쪽 · ${U.fmtBytes(f.size)}`;
    U.$('#every').max = total;
    updatePreview();
  }

  // 모드 전환
  U.$('#mode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    mode = b.dataset.mode;
    U.$$('#mode button').forEach((x) => x.classList.toggle('active', x === b));
    U.$$('[data-for]').forEach((el) => { el.hidden = el.dataset.for !== mode; });
    if (mode === 'ranges') U.$('#ranges').focus();
    updatePreview();
  });
  U.$('#every').addEventListener('input', updatePreview);
  U.$('#ranges').addEventListener('input', updatePreview);

  /** 현재 설정 → 페이지 그룹 배열 (0 기반) */
  function groups() {
    if (mode === 'each') return Array.from({ length: total }, (_, i) => [i]);
    if (mode === 'every') {
      const n = Math.floor(Number(U.$('#every').value));
      if (!(n >= 1)) U.fail('1 이상의 숫자를 입력하세요');
      const g = [];
      for (let i = 0; i < total; i += n) g.push(Array.from({ length: Math.min(n, total - i) }, (_, k) => i + k));
      return g;
    }
    return U.parseRangeGroups(U.$('#ranges').value, total);
  }
  const label = (g) => (g.length === 1 ? `${g[0] + 1}` : `${g[0] + 1}-${g[g.length - 1] + 1}`);

  function updatePreview() {
    if (!doc) return;
    try {
      const g = groups();
      preview.classList.remove('err');
      preview.textContent = g.length === 1
        ? `PDF 1개 (${g[0].length}쪽)로 저장됩니다`
        : `PDF ${g.length}개로 나뉘어 ZIP으로 저장됩니다`;
      runBtn.disabled = false;
    } catch (e) {
      preview.classList.add('err');
      preview.textContent = mode === 'ranges' && !U.$('#ranges').value.trim()
        ? '범위를 입력하세요 (예: 1-3, 4-6, 7-)'
        : e.userMessage || e.message;
      runBtn.disabled = true;
    }
  }

  runBtn.addEventListener('click', () => U.busy(runBtn, () => split().finally(updatePreview)));

  async function split() {
    const gs = groups();
    const base = U.baseName(file.name);
    const used = new Map();
    const outputs = [];
    for (let i = 0; i < gs.length; i++) {
      preview.textContent = `분할 중… ${i + 1} / ${gs.length}`;
      if (i % 5 === 0) await new Promise((r) => setTimeout(r)); // 진행 표시 갱신
      const out = await PDFDocument.create();
      (await out.copyPages(doc, gs[i])).forEach((p) => out.addPage(p));
      // 같은 범위를 두 번 쓰면 파일명이 겹치지 않도록 번호 추가
      let name = `${base}_${label(gs[i])}`;
      const n = (used.get(name) || 0) + 1;
      used.set(name, n);
      if (n > 1) name += `_${n}`;
      outputs.push({ name: `${name}.pdf`, bytes: await out.save() });
    }
    if (outputs.length === 1) {
      U.download(outputs[0].bytes, outputs[0].name, 'application/pdf');
    } else {
      preview.textContent = 'ZIP 압축 중…';
      const zip = new JSZip();
      outputs.forEach((o) => zip.file(o.name, o.bytes));
      U.download(await zip.generateAsync({ type: 'blob' }), `${base}_split.zip`, 'application/zip');
    }
    U.toast(`분할 완료 · ${outputs.length}개 파일`, 'ok');
  }
})();
