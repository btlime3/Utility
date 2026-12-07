/* 이미지 용량 줄이기 — 품질·크기·형식 조절 후 다시 인코딩 */
(() => {
  'use strict';
  const $ = U.$;
  const fmtSel = $('#cmp-format'), qIn = $('#cmp-q'), qVal = $('#cmp-q-val');
  const maxWIn = $('#cmp-maxw'), maxHIn = $('#cmp-maxh'), keepIn = $('#cmp-keep');
  const results = $('#cmp-results'), list = $('#cmp-list'), summary = $('#cmp-summary');
  const rerunBtn = $('#cmp-rerun');

  const ENCODABLE = ['image/jpeg', 'image/png', 'image/webp'];

  // { id, file, url(썸네일), status: pending|working|done|error, blob, kept, ow, oh, w, h, err }
  let items = [];
  let uid = 0;
  let gen = 0;          // 설정 세대 — 다시 압축 시 증가, 이전 결과는 버림
  let working = false;

  /* ---------- 파일 추가 ---------- */
  U.dropzone('#cmp-drop', (files) => {
    files.forEach((file) => items.push({ id: ++uid, file, url: URL.createObjectURL(file), status: 'pending' }));
    render();
    pump();
  }, { paste: true });

  qIn.addEventListener('input', () => { qVal.textContent = qIn.value; });

  const readOpts = () => {
    const pos = (el) => { const n = Math.round(Number(el.value)); return el.value !== '' && n > 0 ? n : 0; };
    return {
      format: fmtSel.value,
      quality: Number(qIn.value) / 100,
      maxW: pos(maxWIn),
      maxH: pos(maxHIn),
      keepIfLarger: keepIn.checked,
    };
  };

  /* ---------- 압축 ---------- */
  async function compress(file, o) {
    const img = await U.loadImage(file);
    const ow = img.naturalWidth, oh = img.naturalHeight;
    const s = Math.min(1, o.maxW ? o.maxW / ow : 1, o.maxH ? o.maxH / oh : 1);
    const w = Math.max(1, Math.round(ow * s)), h = Math.max(1, Math.round(oh * s));

    let type = o.format === 'keep' ? file.type : o.format;
    if (!ENCODABLE.includes(type)) type = 'image/png';   // GIF · BMP 등은 PNG 로

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }  // 투명 → 흰 배경
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, h);
    let blob = await U.canvasToBlob(c, type, type === 'image/png' ? undefined : o.quality);
    c.width = c.height = 0; // 메모리 해제

    let kept = false;
    if (o.keepIfLarger && blob.size >= file.size) { blob = file; kept = true; }
    return { blob, kept, ow, oh, w: kept ? ow : w, h: kept ? oh : h };
  }

  // 대기 중인 항목을 하나씩 순서대로 처리
  async function pump() {
    if (working) return;
    working = true;
    try {
      let it;
      while ((it = items.find((x) => x.status === 'pending'))) {
        const g = gen;
        it.status = 'working';
        render();
        try {
          const r = await compress(it.file, readOpts());
          if (g !== gen || it.status !== 'working') continue;  // 도중에 다시 압축 요청됨 → 다시 처리
          Object.assign(it, r, { status: 'done', err: null });
        } catch (e) {
          if (g !== gen) continue;
          Object.assign(it, { status: 'error', err: e?.userMessage || '처리 실패' });
        }
        render();
      }
    } finally {
      working = false;
      render();
    }
  }

  rerunBtn.addEventListener('click', () => {
    gen++;
    items.forEach((it) => { it.status = 'pending'; it.blob = null; });
    render();
    pump();
  });

  /* ---------- 표시 ---------- */
  const outName = (it) =>
    it.kept ? it.file.name : `${U.baseName(it.file.name)}_compressed.${U.extFor(it.blob.type)}`;

  function rowHtml(it) {
    const name = U.escapeHtml(it.file.name);
    let meta = U.fmtBytes(it.file.size), badge = '', dl = '';
    if (it.status === 'pending' || it.status === 'working') {
      badge = `<span class="badge">${it.status === 'working' ? '처리 중…' : '대기'}</span>`;
    } else if (it.status === 'error') {
      badge = `<span class="badge bad">실패</span>`;
      meta += ` · ${U.escapeHtml(it.err)}`;
    } else {
      const pct = Math.round((1 - it.blob.size / it.file.size) * 100);
      const dims = it.w !== it.ow || it.h !== it.oh ? ` · ${it.ow}×${it.oh} → ${it.w}×${it.h}` : ` · ${it.w}×${it.h}`;
      meta = `${U.fmtBytes(it.file.size)} → ${U.fmtBytes(it.blob.size)}${dims}`;
      badge = it.kept
        ? '<span class="badge" title="압축 결과가 더 커서 원본을 그대로 씁니다">원본 유지</span>'
        : `<span class="badge ${pct > 0 ? 'ok' : 'bad'}">${pct > 0 ? '-' : '+'}${Math.abs(pct)}%</span>`;
      dl = `<button type="button" class="btn btn-ghost btn-icon" data-act="dl" title="다운로드"><span data-icon="download"></span></button>`;
    }
    return `
      <div class="file-item" data-id="${it.id}">
        <img class="thumb-sm" src="${it.url}" alt="" draggable="false">
        <div class="cmp-main">
          <span class="cmp-name" title="${name}">${name}</span>
          <span class="cmp-meta">${meta}</span>
        </div>
        ${badge}${dl}
        <button type="button" class="btn btn-ghost btn-icon" data-act="remove" title="빼기"><span data-icon="x"></span></button>
      </div>`;
  }

  function render() {
    results.hidden = items.length === 0;
    rerunBtn.disabled = items.length === 0;
    list.innerHTML = items.map(rowHtml).join('');
    U.hydrateIcons(list);

    const done = items.filter((it) => it.status === 'done');
    const pending = items.filter((it) => it.status === 'pending' || it.status === 'working').length;
    const before = done.reduce((a, it) => a + it.file.size, 0);
    const after = done.reduce((a, it) => a + it.blob.size, 0);
    let text = '';
    if (done.length) {
      const pct = before ? Math.round((1 - after / before) * 100) : 0;
      text = `${done.length}개 · ${U.fmtBytes(before)} → ${U.fmtBytes(after)} <strong>(${pct > 0 ? pct + '% 절약' : '변화 없음'})</strong>`;
    }
    if (pending) text += `${text ? ' · ' : ''}처리 중 ${items.length - pending}/${items.length}`;
    summary.innerHTML = text;
  }

  list.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const id = Number(b.closest('[data-id]').dataset.id);
    const it = items.find((x) => x.id === id);
    if (!it) return;
    if (b.dataset.act === 'dl' && it.blob) U.download(it.blob, outName(it));
    if (b.dataset.act === 'remove') {
      URL.revokeObjectURL(it.url);
      items = items.filter((x) => x !== it);
      render();
    }
  });

  $('#cmp-all').addEventListener('click', async (e) => {
    const done = items.filter((it) => it.status === 'done' && it.blob);
    if (!done.length) return U.toast('다운로드할 결과가 없습니다');
    const btn = e.currentTarget;
    btn.disabled = true;
    // 브라우저가 연속 다운로드를 막지 않도록 조금씩 간격을 둠
    for (const it of done) {
      U.download(it.blob, outName(it));
      await new Promise((r) => setTimeout(r, 350));
    }
    btn.disabled = false;
    if (done.length > 1) U.toast('여러 파일 다운로드를 허용해 달라는 창이 뜨면 허용을 눌러 주세요');
  });

  $('#cmp-clear').addEventListener('click', () => {
    gen++;
    items.forEach((it) => URL.revokeObjectURL(it.url));
    items = [];
    render();
  });
})();
