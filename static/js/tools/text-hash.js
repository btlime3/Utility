(() => {
  'use strict';
  const $ = U.$;
  const enc = new TextEncoder();

  /* ==========================================================
     MD5 (Web Crypto 가 MD5 를 지원하지 않아 직접 구현)
     ========================================================== */
  const MD5_K = new Uint32Array(64).map((_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32));
  const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const md5 = (bytes) => {
    const len = bytes.length;
    const padLen = (((len + 8) >>> 6) + 1) << 6;
    const buf = new Uint8Array(padLen);
    buf.set(bytes);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, (len * 8) >>> 0, true);
    dv.setUint32(padLen - 4, Math.floor(len / 0x20000000), true);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const M = new Uint32Array(16);
    for (let off = 0; off < padLen; off += 64) {
      for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) & 15; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) & 15; }
        else { F = C ^ (B | ~D); g = (7 * i) & 15; }
        F = (F + A + MD5_K[i] + M[g]) >>> 0;
        A = D; D = C; C = B;
        const s = MD5_S[(i >> 4) * 4 + (i & 3)];
        B = (B + ((F << s) | (F >>> (32 - s)))) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const out = new Uint8Array(16);
    const odv = new DataView(out.buffer);
    [a0, b0, c0, d0].forEach((v, i) => odv.setUint32(i * 4, v, true));
    return out;
  };
  const concat = (a, b) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
  const hmacMd5 = (key, msg) => {
    let k = key.length > 64 ? md5(key) : key;
    const kp = new Uint8Array(64); kp.set(k);
    const ipad = kp.map((x) => x ^ 0x36);
    const opad = kp.map((x) => x ^ 0x5c);
    return md5(concat(opad, md5(concat(ipad, msg))));
  };

  /* ==========================================================
     해시 계산
     ========================================================== */
  const ALGOS = ['MD5', 'SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];
  const subtle = window.crypto?.subtle;

  const digest = async (algo, data, keyBytes) => {
    if (algo === 'MD5') return keyBytes ? hmacMd5(keyBytes, data) : md5(data);
    if (!subtle) return null; // HTTPS 가 아니면 Web Crypto 사용 불가
    if (keyBytes) {
      const k = await subtle.importKey('raw', keyBytes.length ? keyBytes : new Uint8Array(1), { name: 'HMAC', hash: algo }, false, ['sign']);
      return new Uint8Array(await subtle.sign('HMAC', k, data));
    }
    return new Uint8Array(await subtle.digest(algo, data));
  };

  const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const toB64 = (b) => { let s = ''; b.forEach((x) => (s += String.fromCharCode(x))); return btoa(s); };
  const toB64Url = (b) => toB64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  /* ---------- 상태 ---------- */
  let mode = 'text';
  let fileBytes = null;
  let results = []; // [{ algo, bytes }]
  let token = 0;

  const outBox = $('#hs-out');
  const lenInput = $('#hs-len');
  const encSel = $('#hs-enc');
  const caseSel = $('#hs-case');

  const currentBytes = () => (mode === 'file' ? fileBytes : enc.encode($('#hs-text').value));

  const compute = async () => {
    const my = ++token;
    const data = currentBytes();
    if (!data) { results = []; return render(); }
    const keyStr = $('#hs-key').value;
    const keyBytes = keyStr ? enc.encode(keyStr) : null;
    const res = [];
    for (const algo of ALGOS) res.push({ algo, bytes: await digest(algo, data, keyBytes) });
    if (my !== token) return; // 더 최신 계산이 있으면 버림
    results = res;
    render();
  };

  const format = (bytes) => {
    const e = encSel.value;
    let s = e === 'b64' ? toB64(bytes) : e === 'b64url' ? toB64Url(bytes) : toHex(bytes);
    if (e === 'hex' && caseSel.value === 'upper') s = s.toUpperCase();
    return s;
  };

  const render = () => {
    caseSel.disabled = encSel.value !== 'hex';
    const max = Number(lenInput.max);
    const len = Number(lenInput.value);
    $('#hs-len-label').textContent = len >= max ? '전체' : `${len}자`;
    outBox.innerHTML = '';
    if (!results.length) {
      outBox.innerHTML = `<div class="empty">${mode === 'file' ? '파일을 선택하면 해시가 표시됩니다' : '텍스트를 입력하면 해시가 표시됩니다'}</div>`;
      return compare();
    }
    const hmac = !!$('#hs-key').value;
    results.forEach(({ algo, bytes }) => {
      const row = document.createElement('div');
      row.className = 'output-line';
      if (!bytes) {
        row.innerHTML = `<span class="k">${algo}</span><span class="v faint">HTTPS 환경에서만 계산할 수 있습니다</span>`;
        outBox.appendChild(row);
        return;
      }
      const full = format(bytes);
      const shown = len >= max ? full : full.slice(0, len);
      row.dataset.full = full;
      row.dataset.hex = toHex(bytes);
      row.dataset.shown = shown;
      row.innerHTML = `<span class="k">${hmac ? 'HMAC-' : ''}${algo}</span><span class="v"></span>
        <span class="len">${shown.length}자</span>
        <button type="button" class="btn btn-sm btn-ghost btn-icon" aria-label="복사" data-icon="copy"></button>`;
      $('.v', row).textContent = shown;
      $('button', row).addEventListener('click', () => U.copy(shown));
      outBox.appendChild(row);
    });
    U.hydrateIcons(outBox);
    compare();
  };

  /* ---------- 비교 ---------- */
  const compare = () => {
    const want = $('#hs-compare').value.replace(/\s+/g, '');
    const label = $('#hs-compare-result');
    let hit = null;
    U.$$('.output-line', outBox).forEach((row) => {
      const cands = [row.dataset.shown, row.dataset.full, row.dataset.hex].filter(Boolean);
      const ok = !!want && cands.some((c) => c === want || (/^[0-9a-f]+$/i.test(want) && c.toLowerCase() === want.toLowerCase()));
      row.classList.toggle('match', ok);
      if (ok && !hit) hit = row.querySelector('.k').textContent;
    });
    label.innerHTML = !want ? '' : hit
      ? `<span class="badge ok">일치 · ${U.escapeHtml(hit)}</span>`
      : '<span class="badge bad">일치하는 해시 없음</span>';
  };

  /* ---------- 이벤트 ---------- */
  let timer;
  const debounced = () => { clearTimeout(timer); timer = setTimeout(compute, 120); };
  $('#hs-text').addEventListener('input', debounced);
  $('#hs-key').addEventListener('input', debounced);
  [encSel, caseSel, lenInput].forEach((el) => el.addEventListener('input', render));
  $('#hs-len-full').addEventListener('click', () => { lenInput.value = lenInput.max; render(); });
  $('#hs-compare').addEventListener('input', compare);

  U.dropzone('#hs-drop', async ([file]) => {
    const info = $('#hs-file-info');
    info.hidden = false;
    info.innerHTML = `<span data-icon="cat-pdf"></span><strong></strong><span class="faint"></span><span class="spacer"></span><span class="faint small">계산 중…</span>`;
    $('strong', info).textContent = file.name;
    $('.faint', info).textContent = U.fmtBytes(file.size);
    U.hydrateIcons(info);
    try {
      fileBytes = new Uint8Array(await file.arrayBuffer());
      await compute();
      info.lastElementChild.textContent = '완료';
    } catch (e) {
      console.error(e);
      info.lastElementChild.textContent = '';
      U.toast('파일을 읽지 못했습니다. 너무 큰 파일일 수 있습니다', 'error');
    }
  });

  /* ==========================================================
     랜덤 문자열
     ========================================================== */
  const CHARSETS = {
    hex: '0123456789abcdef',
    alnum: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
    alnumsym: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()-_=+[]{};:,.<>?/~',
    b64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
    num: '0123456789',
  };
  /** 편향 없는(rejection sampling) 랜덤 문자열 */
  const randomString = (chars, len) => {
    const n = chars.length;
    const limit = Math.floor(0x100000000 / n) * n;
    let out = '';
    const buf = new Uint32Array(Math.max(16, len));
    while (out.length < len) {
      crypto.getRandomValues(buf);
      for (const v of buf) {
        if (v < limit) out += chars[v % n];
        if (out.length === len) break;
      }
    }
    return out;
  };
  const uuid = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = toHex(b);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };

  const rdOut = $('#rd-out');
  let lastRandom = [];
  const generate = () => {
    const cs = $('#rd-charset').value;
    const len = Number($('#rd-len').value);
    const count = Math.min(50, Math.max(1, Number($('#rd-count').value) || 1));
    lastRandom = Array.from({ length: count }, () => (cs === 'uuid' ? uuid() : randomString(CHARSETS[cs], len)));
    rdOut.innerHTML = '';
    lastRandom.forEach((s) => {
      const row = document.createElement('div');
      row.className = 'output-line';
      row.innerHTML = `<span class="v"></span><button type="button" class="btn btn-sm btn-ghost btn-icon" aria-label="복사" data-icon="copy"></button>`;
      $('.v', row).textContent = s;
      $('button', row).addEventListener('click', () => U.copy(s));
      rdOut.appendChild(row);
    });
    U.hydrateIcons(rdOut);
  };
  $('#rd-len').addEventListener('input', () => { $('#rd-len-label').textContent = $('#rd-len').value; generate(); });
  $('#rd-charset').addEventListener('input', () => { $('#rd-len-field').hidden = $('#rd-charset').value === 'uuid'; generate(); });
  $('#rd-count').addEventListener('change', generate);
  $('#rd-gen').addEventListener('click', generate);
  $('#rd-copy-all').addEventListener('click', () => lastRandom.length && U.copy(lastRandom.join('\n')));

  /* ---------- 모드 전환 ---------- */
  U.$$('#hs-mode button').forEach((btn) =>
    btn.addEventListener('click', () => {
      mode = btn.dataset.mode;
      U.$$('#hs-mode button').forEach((b) => b.classList.toggle('active', b === btn));
      $('#hs-input-text').hidden = mode !== 'text';
      $('#hs-input-file').hidden = mode !== 'file';
      $('#hs-hash-pane').hidden = mode === 'random';
      $('#hs-random-pane').hidden = mode !== 'random';
      if (mode === 'random') { if (!lastRandom.length) generate(); }
      else compute();
    }));

  // 테스트용으로 노출 (콘솔에서 U._md5 확인 가능)
  U._md5 = (s) => toHex(md5(enc.encode(s)));
  compute();
})();
