/* ==========================================================
   Utility — 공통 헬퍼 (window.U)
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
    'cat-fun': '<rect width="18" height="18" x="3" y="3" rx="3"/><circle cx="8.5" cy="8.5" r="1.3"/><circle cx="15.5" cy="8.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="8.5" cy="15.5" r="1.3"/><circle cx="15.5" cy="15.5" r="1.3"/>',
    'cat-test': '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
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
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    scissors: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
    'file-out': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="m12 12 3 3-3 3"/>',
    'file-plus': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 15h6"/><path d="M12 18v-6"/>',
    'file-image': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><circle cx="10" cy="12" r="2"/><path d="m20 17-1.296-1.296a2.41 2.41 0 0 0-3.408 0L9 22"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    images: '<path d="M18 22H4a2 2 0 0 1-2-2V6"/><path d="m22 13-1.296-1.296a2.41 2.41 0 0 0-3.408 0L11 18"/><circle cx="12" cy="8" r="2"/><rect width="16" height="16" x="6" y="2" rx="2"/>',
    crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
    save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
    'zoom-in': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/>',
    'zoom-out': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M8 11h6"/>',
    maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
    'flip-h': '<path d="M8 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h3"/><path d="M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3"/><path d="M12 20v2"/><path d="M12 14v2"/><path d="M12 8v2"/><path d="M12 2v2"/>',
    'flip-v': '<path d="M21 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v3"/><path d="M21 16v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3"/><path d="M4 12H2"/><path d="M10 12H8"/><path d="M16 12h-2"/><path d="M22 12h-2"/>',
    hash: '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21"/><path d="M16 3l-2 18"/>',
    binary: '<rect x="14" y="14" width="4" height="6" rx="2"/><rect x="6" y="4" width="4" height="6" rx="2"/><path d="M6 20h4"/><path d="M14 10h4"/><path d="M6 14h2v6"/><path d="M14 4h2v6"/>',
    dice: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M16 8h.01"/><path d="M8 8h.01"/><path d="M8 16h.01"/><path d="M16 16h.01"/><path d="M12 12h.01"/>',
    terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
    key: '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5"/>',
    percent: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5"/>',
    sliders: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
    columns: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 3v18"/>',
    rows: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 12h18"/>',
    grid: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 12h18"/><path d="M12 3v18"/>',
    'square-dashed': '<path d="M5 3a2 2 0 0 0-2 2"/><path d="M19 3a2 2 0 0 1 2 2"/><path d="M21 19a2 2 0 0 1-2 2"/><path d="M5 21a2 2 0 0 1-2-2"/><path d="M9 3h1"/><path d="M9 21h1"/><path d="M14 3h1"/><path d="M14 21h1"/><path d="M3 9v1"/><path d="M21 9v1"/><path d="M3 14v1"/><path d="M21 14v1"/>',
    'check-square': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/>',
    move: '<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>',
    highlighter: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    sort: '<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  };
  /** 페이지 전용 아이콘 추가: U.registerIcons({ name: '<path .../>' }) */
  U.registerIcons = (map) => { Object.assign(P, map); U.hydrateIcons(); };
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

  /* ---------- 진행 표시 (화면을 막지 않는 오른쪽 아래 카드) ---------- */
  let progressHost;
  /**
   * const p = U.progress('PDF 병합');  p.set(0.4, '3/8쪽');  p.done('완료');  /  p.fail('실패');
   * fraction 을 null 로 주면 '진행 중'(길이 모름) 애니메이션.
   */
  U.progress = (title, { label = '', fraction = null } = {}) => {
    if (!progressHost) {
      progressHost = document.createElement('div');
      progressHost.className = 'progress-host';
      progressHost.setAttribute('aria-live', 'polite');
      document.body.appendChild(progressHost);
    }
    const card = document.createElement('div');
    card.className = 'progress-card';
    card.setAttribute('role', 'progressbar');
    card.setAttribute('aria-valuemin', '0');
    card.setAttribute('aria-valuemax', '100');
    card.innerHTML = `<div class="progress-top"><span class="progress-spin" aria-hidden="true"></span><span class="progress-title"></span><span class="progress-pct"></span></div>
      <div class="progress-label"></div><div class="progress-track"><div class="progress-fill"></div></div>`;
    U.$('.progress-title', card).textContent = title;
    card.setAttribute('aria-label', title);
    progressHost.appendChild(card);
    const fill = U.$('.progress-fill', card);
    const pct = U.$('.progress-pct', card);
    const lab = U.$('.progress-label', card);
    let closed = false;
    const api = {
      el: card,
      set(f, text) {
        if (closed) return api;
        if (text != null) lab.textContent = text;
        if (f == null || !Number.isFinite(f)) {
          card.classList.add('indeterminate');
          pct.textContent = '';
          card.removeAttribute('aria-valuenow');
        } else {
          const v = Math.max(0, Math.min(1, f));
          card.classList.remove('indeterminate');
          fill.style.width = `${(v * 100).toFixed(1)}%`;
          pct.textContent = `${Math.round(v * 100)}%`;
          card.setAttribute('aria-valuenow', String(Math.round(v * 100)));
        }
        return api;
      },
      label(text) { lab.textContent = text; return api; },
      done(text = '완료') { return finish('done', text, 1400); },
      fail(text = '실패했습니다') { return finish('fail', text, 3200); },
      close() { return finish('', null, 0); },
    };
    function finish(kind, text, ms) {
      if (closed) return api;
      closed = true;
      if (kind) {
        card.classList.remove('indeterminate');
        card.classList.add(kind);
        if (kind === 'done') { fill.style.width = '100%'; pct.textContent = '100%'; }
        if (text != null) lab.textContent = text;
      }
      setTimeout(() => {
        card.classList.add('leaving');
        setTimeout(() => card.remove(), 320);
      }, ms);
      return api;
    }
    api.set(fraction, label);
    return api;
  };
  /**
   * 진행 카드와 함께 작업 실행: await U.withProgress('ZIP 만들기', async (p) => { ... p.set(i / n) ... })
   * 오류가 나면 카드에 실패를 표시하고 오류를 다시 던집니다 (U.busy 와 함께 쓰면 토스트도 뜸).
   */
  U.withProgress = async (title, fn, { doneText = '완료' } = {}) => {
    const p = U.progress(title);
    try {
      const r = await fn(p);
      p.done(typeof doneText === 'function' ? doneText(r) : doneText);
      return r;
    } catch (e) {
      p.fail(e?.userMessage || '실패했습니다');
      throw e;
    }
  };
  /**
   * 긴 반복 작업 중간에 화면이 그려질 틈을 줍니다.
   * setTimeout 은 숨겨진 탭에서 1초 가까이 늦춰지므로 MessageChannel 로 양보합니다.
   */
  const tickQueue = [];
  const tickChannel = new MessageChannel();
  tickChannel.port1.onmessage = () => tickQueue.shift()?.();
  U.tick = () => new Promise((r) => { tickQueue.push(r); tickChannel.port2.postMessage(0); });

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

  /* ---------- 탭 (상단 모드 전환) ---------- */
  /**
   * tablist 안의 [data-tab] 버튼과 문서의 [data-panel] 요소를 연결합니다.
   * URL 해시(#id)와 동기화되어 /text#openssl 처럼 바로 열 수 있습니다.
   * onChange(id) 는 처음 한 번과 탭이 바뀔 때마다 호출됩니다.
   */
  U.tabs = (tablist, { onChange, hash = true } = {}) => {
    const list = typeof tablist === 'string' ? U.$(tablist) : tablist;
    const btns = U.$$('[data-tab]', list);
    const ids = btns.map((b) => b.dataset.tab);
    let current = null;
    const set = (id, { silent = false } = {}) => {
      if (!ids.includes(id)) id = ids[0];
      current = id;
      btns.forEach((b) => {
        const on = b.dataset.tab === id;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
      U.$$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== id; });
      if (hash && location.hash.slice(1) !== id) history.replaceState(null, '', `#${id}`);
      if (!silent) onChange?.(id);
    };
    list.setAttribute('role', 'tablist');
    btns.forEach((b) => {
      b.setAttribute('role', 'tab');
      b.type = 'button';
      b.addEventListener('click', () => set(b.dataset.tab));
    });
    if (hash) window.addEventListener('hashchange', () => { const id = location.hash.slice(1); if (ids.includes(id) && id !== current) set(id); });
    set(hash ? location.hash.slice(1) : ids[0]);
    return { set, get current() { return current; } };
  };

  /* ---------- 모달 ---------- */
  /**
   * U.modal({ title, body: Element|string, width: 720, onClose }) → { close, el, body }
   * Esc, 바깥 클릭, 닫기 버튼으로 닫힙니다.
   */
  U.modal = ({ title = '', body, width, onClose } = {}) => {
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true"${width ? ` style="--modal-w:${width}px"` : ''}>
      <div class="modal-head"><h2></h2><button type="button" class="ibtn" data-close aria-label="닫기"><span data-icon="x"></span></button></div>
      <div class="modal-body"></div></div>`;
    U.$('h2', back).textContent = title;
    const bodyEl = U.$('.modal-body', back);
    if (body instanceof Node) bodyEl.appendChild(body); else if (body != null) bodyEl.innerHTML = body;
    const prevFocus = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const close = () => {
      if (!back.isConnected) return;
      back.remove();
      document.removeEventListener('keydown', onKey, true);
      document.documentElement.style.overflow = '';
      prevFocus?.focus?.();
      onClose?.();
    };
    back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
    U.$('[data-close]', back).addEventListener('click', close);
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(back);
    document.documentElement.style.overflow = 'hidden';
    U.hydrateIcons(back);
    U.$('[data-close]', back).focus();
    return { close, el: U.$('.modal', back), body: bodyEl };
  };

  /* ---------- PDF (pdf.js) ---------- */
  /** pdf.js(ES 모듈, js/pdfjs-loader.mjs 가 불러옴)가 준비되면 pdfjsLib 을 돌려줍니다. */
  U.pdfjsLib = () => new Promise((resolve, reject) => {
    const done = () => (window.pdfjsLib ? resolve(window.pdfjsLib)
      : reject(Object.assign(new Error('pdf.js load failed'), { userMessage: 'PDF 도구를 불러오지 못했습니다. 새로고침해 보세요' })));
    if (window.pdfjsLib || window.pdfjsLoadError) done();
    else window.addEventListener('pdfjs-ready', done, { once: true });
  });
  /** ArrayBuffer/Uint8Array → pdf.js 문서. 원본 버퍼는 복사해서 넘기므로 계속 사용 가능. */
  U.pdfjsOpen = async (bytes, password) => {
    const lib = await U.pdfjsLib();
    const dir = window.PDFJS_DIR;
    const data = new Uint8Array(bytes).slice();
    try {
      return await lib.getDocument({
        data,
        password,
        // 글꼴이 임베드되지 않은 한글(CJK) PDF 도 글자가 보이도록
        cMapUrl: `${dir}cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${dir}standard_fonts/`,
        wasmUrl: `${dir}wasm/`,
        iccUrl: `${dir}iccs/`,
        enableScripting: false,
      }).promise;
    } catch (e) {
      if (e?.name === 'PasswordException') throw passwordError(e.code === 2 || password != null);
      U.fail('PDF를 열 수 없습니다. 손상되었거나 PDF가 아닌 파일일 수 있습니다');
    }
  };
  /** pdf.js 문서 정리 (pdf.js 6 은 문서가 아니라 loadingTask 를 destroy 해야 함) */
  U.pdfjsClose = (doc) => { try { doc?.loadingTask?.destroy(); } catch { /* 무시 */ } };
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
  /**
   * pdf-lib(@cantoo/pdf-lib) 로 열기. 암호가 걸린 PDF 는 password 를 주면 복호화해서 엽니다.
   * 암호가 필요하거나 틀리면 err.passwordNeeded / err.passwordWrong 이 붙은 오류를 던집니다.
   * 주의: 복호화한 문서를 그대로 save() 하지 말고, 새 문서에 copyPages 해서 저장하세요
   *       (원본의 옛 암호 정보가 남아 다시 '암호화됨'으로 인식될 수 있음).
   */
  U.pdfLibOpen = async (bytes, password) => {
    const { PDFDocument } = window.PDFLib;
    try {
      return await PDFDocument.load(bytes, password != null ? { password } : {});
    } catch (e) {
      if (/encrypt/i.test(e?.message || '') && password == null) throw passwordError(false);
      if (password != null && /password|decrypt|encrypt/i.test(e?.message || '')) throw passwordError(true);
      U.fail('PDF를 열 수 없습니다. 손상되었거나 PDF가 아닌 파일일 수 있습니다');
    }
  };
  /** PDF 암호 관련 오류 객체 */
  function passwordError(wrong) {
    const msg = wrong ? '암호가 맞지 않습니다' : '암호가 걸린 PDF입니다. 암호를 입력하세요';
    return Object.assign(new Error(msg), { userMessage: msg, passwordNeeded: !wrong, passwordWrong: wrong });
  }

  /* ---------- 초기화 ---------- */
  document.addEventListener('DOMContentLoaded', () => U.hydrateIcons());
  // 스크립트가 body 끝에서 로드되므로 이미 DOM 이 준비된 경우 즉시 실행
  if (document.readyState !== 'loading') U.hydrateIcons();
})();
