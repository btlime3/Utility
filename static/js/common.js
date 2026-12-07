/* ==========================================================
   Utility — 공통 헬퍼 (window.U)
   모든 처리는 브라우저 안에서만 이뤄집니다. 서버 전송 코드 없음.
   ========================================================== */
(() => {
  'use strict';
  const U = (window.U = {});

  U.$ = (sel, root = document) => root.querySelector(sel);
  U.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ---------- 아이콘 (lucide 스타일, 24x24 stroke) ---------- */
  const P = {
    'cat-pdf': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
    'cat-image': '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    'cat-calc': '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M8 6h8"/><path d="M16 14v4"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
    'cat-text': '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'arrow-up': '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    'arrow-down': '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    'rotate-cw': '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    grip: '<circle cx="9" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="18" r="1"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    pen: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
    eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    type: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    square: '<rect width="18" height="18" x="3" y="3" rx="2"/>',
    circle: '<circle cx="12" cy="12" r="10"/>',
    minus: '<path d="M5 12h14"/>',
    'move-up-right': '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
    pointer: '<path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  };
  U.icon = (name) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
  /** root 아래의 [data-icon] 요소에 SVG 를 채웁니다. 동적으로 만든 요소에도 호출하세요. */
  U.hydrateIcons = (root = document) => {
    U.$$('[data-icon]', root).forEach((el) => {
      if (!el.firstElementChild) el.innerHTML = U.icon(el.dataset.icon);
    });
    if (root instanceof Element && root.dataset.icon && !root.firstElementChild) root.innerHTML = U.icon(root.dataset.icon);
  };

  /* ---------- 포맷 ---------- */
  U.fmtBytes = (n) => {
    if (!Number.isFinite(n)) return '-';
    const u = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return `${i === 0 ? n : n.toFixed(n < 10 ? 2 : 1)} ${u[i]}`;
  };
  U.fmtNum = (n, maxFrac = 2) =>
    Number.isFinite(n) ? n.toLocaleString('ko-KR', { maximumFractionDigits: maxFrac }) : '-';
  U.baseName = (name) => (name || 'file').replace(/\.[^./\\]+$/, '');
  U.escapeHtml = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** "12,345.6" 처럼 콤마가 섞인 입력도 숫자로 */
  U.num = (v) => {
    if (typeof v === 'number') return v;
    const s = String(v ?? '').replace(/[,\s]/g, '');
    if (s === '' || s === '-' || s === '.') return NaN;
    return Number(s);
  };

  /* ---------- 다운로드 / 클립보드 ---------- */
  /** data: Blob | Uint8Array | ArrayBuffer | string */
  U.download = (data, filename, mime = 'application/octet-stream') => {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  U.copy = async (text, msg = '복사했습니다') => {
    try {
      await navigator.clipboard.writeText(text);
      U.toast(msg, 'ok');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); U.toast(msg, 'ok'); } catch { U.toast('복사하지 못했습니다', 'error'); }
      ta.remove();
    }
  };

  /* ---------- 토스트 ---------- */
  let toastHost;
  U.toast = (msg, type = 'info', ms = 2600) => {
    if (!toastHost) {
      toastHost = document.createElement('div');
      toastHost.className = 'toast-host';
      toastHost.setAttribute('role', 'status');
      document.body.appendChild(toastHost);
    }
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = msg;
    toastHost.appendChild(t);
    setTimeout(() => t.remove(), ms);
  };

  /** 버튼을 잠그고 스피너를 보여주며 비동기 작업 실행. 오류는 토스트로 표시. */
  U.busy = async (btn, fn) => {
    if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
    try {
      return await fn();
    } catch (err) {
      console.error(err);
      U.toast(err?.userMessage || err?.message || '처리 중 오류가 발생했습니다', 'error', 4000);
    } finally {
      if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); }
    }
  };
  /** 사용자에게 그대로 보여줄 오류 */
  U.fail = (msg) => { const e = new Error(msg); e.userMessage = msg; throw e; };

  /* ---------- 파일 입력 ---------- */
  const matchAccept = (file, accept) => {
    if (!accept) return true;
    return accept.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).some((a) => {
      if (a.startsWith('.')) return file.name.toLowerCase().endsWith(a);
      if (a.endsWith('/*')) return file.type.startsWith(a.slice(0, -1));
      return file.type === a;
    });
  };
  /**
   * 드롭존 연결. target: 선택자 또는 .dropzone 요소(안에 input[type=file]).
   * onFiles(File[]) 호출. opts.paste=true 면 Ctrl+V 이미지 붙여넣기도 받음.
   */
  U.dropzone = (target, onFiles, opts = {}) => {
    const zone = typeof target === 'string' ? U.$(target) : target;
    const input = zone.querySelector('input[type=file]');
    const accept = opts.accept ?? input?.getAttribute('accept') ?? '';
    const deliver = (list) => {
      const files = Array.from(list || []);
      const ok = files.filter((f) => matchAccept(f, accept));
      if (files.length && !ok.length) return U.toast('지원하지 않는 파일 형식입니다', 'error');
      if (ok.length < files.length) U.toast(`${files.length - ok.length}개 파일은 형식이 맞지 않아 제외했습니다`);
      if (ok.length) onFiles(input?.multiple ? ok : ok.slice(0, 1));
    };
    input?.addEventListener('change', () => { deliver(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, () => zone.classList.remove('is-over')));
    zone.addEventListener('drop', (e) => { e.preventDefault(); deliver(e.dataTransfer?.files); });
    if (opts.paste) {
      document.addEventListener('paste', (e) => {
        const files = Array.from(e.clipboardData?.files || []);
        if (files.length) { e.preventDefault(); deliver(files); }
      });
    }
    return { open: () => input?.click() };
  };
  // 드롭존 밖에 파일을 떨어뜨려 페이지가 이동하는 것 방지
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  /* ---------- 이미지 ---------- */
  /** File/Blob → HTMLImageElement (디코딩 완료 후 반환) */
  U.loadImage = (blob) =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(Object.assign(new Error('이미지를 열 수 없습니다'), { userMessage: '이미지를 열 수 없습니다' })); };
      img.src = url;
    });
  U.canvasToBlob = (canvas, type = 'image/png', quality) =>
    new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('이미지 변환 실패'))), type, quality));
  U.extFor = (mime) => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif' }[mime] || 'bin');

  /* ---------- 페이지 범위 ---------- */
  /**
   * "1-3, 5, 8-" 형식 → 0 기반 인덱스 배열(입력 순서 유지, 중복 제거).
   * max: 전체 페이지 수. 잘못된 입력이면 사용자용 오류를 던짐.
   */
  U.parsePageList = (str, max) => {
    const groups = U.parseRangeGroups(str, max);
    const seen = new Set();
    const out = [];
    groups.flat().forEach((i) => { if (!seen.has(i)) { seen.add(i); out.push(i); } });
    return out;
  };
  /** "1-3, 4-6, 7" → [[0,1,2],[3,4,5],[6]] */
  U.parseRangeGroups = (str, max) => {
    const parts = String(str || '').split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) U.fail('페이지 범위를 입력하세요 (예: 1-3, 5)');
    return parts.map((p) => {
      const m = p.match(/^(\d*)\s*[-~]\s*(\d*)$/) || p.match(/^(\d+)$/);
      if (!m) U.fail(`잘못된 범위: "${p}"`);
      let a, b;
      if (m.length === 2) { a = b = Number(m[1]); }
      else { a = m[1] === '' ? 1 : Number(m[1]); b = m[2] === '' ? max : Number(m[2]); }
      if (a < 1 || b < 1 || a > max || b > max) U.fail(`범위를 벗어났습니다: "${p}" (전체 ${max}쪽)`);
      const step = a <= b ? 1 : -1;
      const g = [];
      for (let i = a; step > 0 ? i <= b : i >= b; i += step) g.push(i - 1);
      return g;
    });
  };
  /** [0,1,2,4] → "1-3, 5" */
  U.formatPageList = (indices) => {
    const s = [...new Set(indices)].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < s.length; i++) {
      let j = i;
      while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
      out.push(i === j ? `${s[i] + 1}` : `${s[i] + 1}-${s[j] + 1}`);
      i = j;
    }
    return out.join(', ');
  };

  /* ---------- 드래그로 순서 바꾸기 ---------- */
  /**
   * container 의 자식(draggable=true, data-idx)들을 드래그로 재정렬.
   * onMove(fromIdx, toIdx) 를 호출하므로, 데이터 배열을 바꾸고 다시 렌더하세요.
   */
  U.sortable = (container, onMove, itemSel = '[data-idx]') => {
    let from = null;
    container.addEventListener('dragstart', (e) => {
      const it = e.target.closest(itemSel);
      if (!it || !container.contains(it)) return;
      from = Number(it.dataset.idx);
      it.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(from));
    });
    container.addEventListener('dragover', (e) => {
      if (from === null) return;
      e.preventDefault();
      const it = e.target.closest(itemSel);
      U.$$('.drop-target', container).forEach((x) => x !== it && x.classList.remove('drop-target'));
      if (it && Number(it.dataset.idx) !== from) it.classList.add('drop-target');
    });
    container.addEventListener('drop', (e) => {
      if (from === null) return;
      e.preventDefault();
      e.stopPropagation();
      const it = e.target.closest(itemSel);
      const to = it ? Number(it.dataset.idx) : null;
      const f = from;
      from = null;
      U.$$('.drop-target, .dragging', container).forEach((x) => x.classList.remove('drop-target', 'dragging'));
      if (to !== null && to !== f) onMove(f, to);
    });
    container.addEventListener('dragend', () => {
      from = null;
      U.$$('.drop-target, .dragging', container).forEach((x) => x.classList.remove('drop-target', 'dragging'));
    });
  };
  U.moveItem = (arr, from, to) => { const [x] = arr.splice(from, 1); arr.splice(to, 0, x); return arr; };

  /* ---------- PDF (pdf.js) ---------- */
  /** pdf.js 를 쓰는 페이지에서만 사용. 워커 경로 설정 후 pdfjsLib 반환. */
  U.pdfjs = () => {
    const lib = window.pdfjsLib;
    if (!lib) throw new Error('pdf.js 가 로드되지 않았습니다');
    if (!lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = '/static/vendor/pdf.worker.min.js';
    return lib;
  };
  /** ArrayBuffer/Uint8Array → pdf.js 문서. 원본 버퍼는 복사해서 넘기므로 계속 사용 가능. */
  U.pdfjsOpen = async (bytes, password) => {
    const lib = U.pdfjs();
    const data = new Uint8Array(bytes).slice();
    try {
      return await lib.getDocument({
        data,
        password,
        isEvalSupported: false,
        // 글꼴이 임베드되지 않은 한글(CJK) PDF 도 글자가 보이도록
        cMapUrl: '/static/vendor/cmaps/',
        cMapPacked: true,
        standardFontDataUrl: '/static/vendor/standard_fonts/',
      }).promise;
    } catch (e) {
      if (e?.name === 'PasswordException') U.fail('암호가 걸린 PDF는 지원하지 않습니다');
      U.fail('PDF를 열 수 없습니다. 손상되었거나 PDF가 아닌 파일일 수 있습니다');
    }
  };
  /** pdf.js 페이지를 캔버스로 렌더. width 기준 px(디바이스 픽셀 비율 반영). */
  U.pdfRenderPage = async (pdf, pageNo, { width = 160, scale, rotation = 0 } = {}) => {
    const page = await pdf.getPage(pageNo);
    const base = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
    const s = scale ?? (width * (window.devicePixelRatio || 1)) / base.width;
    const vp = page.getViewport({ scale: s, rotation: (page.rotate + rotation) % 360 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    page.cleanup();
    return canvas;
  };
  /** pdf-lib 로 열기 (암호화 PDF 는 안내) */
  U.pdfLibOpen = async (bytes) => {
    const { PDFDocument } = window.PDFLib;
    try {
      return await PDFDocument.load(bytes, { ignoreEncryption: false });
    } catch (e) {
      if (/encrypt/i.test(e?.message || '')) U.fail('암호가 걸린 PDF는 지원하지 않습니다');
      U.fail('PDF를 열 수 없습니다. 손상되었거나 PDF가 아닌 파일일 수 있습니다');
    }
  };

  /* ---------- 초기화 ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    U.hydrateIcons();
    const btn = U.$('#theme-toggle');
    btn?.addEventListener('click', () => {
      const root = document.documentElement;
      const cur = root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const next = cur === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch {}
    });
  });
  // 스크립트가 body 끝에서 로드되므로 이미 DOM 이 준비된 경우 즉시 실행
  if (document.readyState !== 'loading') U.hydrateIcons();
})();
