/* 텍스트: 해시 · Base64 · 난수 · OpenSSL rand
   난수와 OpenSSL 값은 페이지를 열 때마다 브라우저의 암호학적 난수(crypto.getRandomValues)로
   새로 만듭니다. 서버가 값을 만들거나 내려주지 않으므로 접속할 때마다, 사람마다 다른 값이 나옵니다. */
(() => {
  'use strict';
  const $ = U.$;
  const enc = new TextEncoder();

  /* ---------- 공통 변환 ---------- */
  const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const toB64 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const urlSafe = (b64) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  /** seg 버튼 묶음: 클릭하면 active 전환 후 cb(값) */
  const seg = (sel, attr, cb) => {
    const btns = U.$$(`${sel} button`);
    btns.forEach((b) => b.addEventListener('click', () => {
      btns.forEach((x) => x.classList.toggle('active', x === b));
      cb(b.dataset[attr]);
    }));
    return () => btns.find((b) => b.classList.contains('active'))?.dataset[attr];
  };
  /** 결과 한 줄 (값 + 복사 버튼) */
  const outLine = (value, { key, extra } = {}) => {
    const row = document.createElement('div');
    row.className = 'output-line';
    row.innerHTML = `${key ? '<span class="k"></span>' : ''}<span class="v"></span>${extra ? '<span class="len"></span>' : ''}
      <button type="button" class="btn btn-sm btn-ghost btn-icon" aria-label="복사" data-icon="copy"></button>`;
    if (key) $('.k', row).textContent = key;
    if (extra) $('.len', row).textContent = extra;
    $('.v', row).textContent = value;
    $('button', row).addEventListener('click', () => U.copy(value));
    U.hydrateIcons(row);
    return row;
  };

  U.registerIcons({
    braces: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
    asterisk: '<path d="M12 6v12"/><path d="M17.196 9 6.804 15"/><path d="m6.804 9 10.392 6"/>',
    qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
  });
  // 탭을 처음 열 때 필요한 준비 (아래에서 채움)
  const tabInit = {};
  function onTab(id) { const f = tabInit[id]; if (f) { delete tabInit[id]; f(); } }
  const tabs = U.tabs('#text-tabs', { onChange: (id) => onTab(id) });

  /* ==========================================================
     해시
     ========================================================== */
  // MD5 (Web Crypto 가 MD5 를 지원하지 않아 직접 구현)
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
    const kp = new Uint8Array(64);
    kp.set(key.length > 64 ? md5(key) : key);
    return md5(concat(kp.map((x) => x ^ 0x5c), md5(concat(kp.map((x) => x ^ 0x36), msg))));
  };

  const ALGOS = ['MD5', 'SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];
  const subtle = window.crypto?.subtle;
  const digest = async (algo, data, keyBytes) => {
    if (algo === 'MD5') return keyBytes ? hmacMd5(keyBytes, data) : md5(data);
    if (!subtle) return null; // HTTPS(보안 연결)가 아니면 Web Crypto 를 쓸 수 없음
    if (keyBytes) {
      const k = await subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: algo }, false, ['sign']);
      return new Uint8Array(await subtle.sign('HMAC', k, data));
    }
    return new Uint8Array(await subtle.digest(algo, data));
  };

  let hsSrc = 'text';
  let fileBytes = null;
  let results = []; // [{ algo, bytes }]
  let token = 0;
  const hsOut = $('#hs-out');
  const hsLen = $('#hs-len');
  const hsEnc = $('#hs-enc');

  const hsCompute = async () => {
    const my = ++token;
    const text = $('#hs-text').value;
    const data = hsSrc === 'file' ? fileBytes : text ? enc.encode(text) : null;
    if (!data) { results = []; hsRender(); return; }
    const key = $('#hs-key').value;
    const keyBytes = key ? enc.encode(key) : null;
    const res = [];
    for (const algo of ALGOS) res.push({ algo, bytes: await digest(algo, data, keyBytes) });
    if (my !== token) return; // 더 최신 계산이 있으면 버림
    results = res;
    hsRender();
  };
  const hsFormat = (bytes) => {
    switch (hsEnc.value) {
      case 'HEX': return toHex(bytes).toUpperCase();
      case 'b64': return toB64(bytes);
      case 'b64url': return urlSafe(toB64(bytes));
      default: return toHex(bytes);
    }
  };
  const hsRender = () => {
    const max = Number(hsLen.max);
    const len = Number(hsLen.value);
    $('#hs-len-label').textContent = len >= max ? '전체' : `${len}자`;
    hsOut.innerHTML = '';
    if (!results.length) {
      hsOut.innerHTML = `<div class="empty">${hsSrc === 'file' ? '파일을 선택하면 해시가 표시됩니다' : '텍스트를 입력하면 해시가 표시됩니다'}</div>`;
      hsCompare();
      return;
    }
    const hmac = !!$('#hs-key').value;
    results.forEach(({ algo, bytes }) => {
      const name = `${hmac ? 'HMAC-' : ''}${algo}`;
      if (!bytes) {
        const row = document.createElement('div');
        row.className = 'output-line';
        row.innerHTML = '<span class="k"></span><span class="v faint">HTTPS 연결에서만 계산할 수 있습니다</span>';
        $('.k', row).textContent = name;
        hsOut.appendChild(row);
        return;
      }
      const full = hsFormat(bytes);
      const shown = len >= max ? full : full.slice(0, len);
      const row = outLine(shown, { key: name, extra: `${shown.length}자` });
      row.dataset.cands = [shown, full, toHex(bytes)].join('\n');
      hsOut.appendChild(row);
    });
    hsCompare();
  };
  const hsCompare = () => {
    const want = $('#hs-compare').value.replace(/\s+/g, '');
    const label = $('#hs-compare-result');
    let hit = null;
    U.$$('.output-line', hsOut).forEach((row) => {
      const cands = (row.dataset.cands || '').split('\n').filter(Boolean);
      const ok = !!want && cands.some((c) => c === want || (/^[0-9a-f]+$/i.test(want) && c.toLowerCase() === want.toLowerCase()));
      row.classList.toggle('match', ok);
      if (ok && !hit) hit = $('.k', row).textContent;
    });
    label.innerHTML = !want ? '' : hit
      ? `<span class="badge ok">일치 · ${U.escapeHtml(hit)}</span>`
      : '<span class="badge bad">일치하는 해시 없음</span>';
  };

  let hsTimer;
  const hsLater = () => { clearTimeout(hsTimer); hsTimer = setTimeout(hsCompute, 120); };
  $('#hs-text').addEventListener('input', hsLater);
  $('#hs-key').addEventListener('input', hsLater);
  [hsEnc, hsLen].forEach((el) => el.addEventListener('input', hsRender));
  $('#hs-compare').addEventListener('input', hsCompare);
  seg('#hs-src', 'src', (v) => {
    hsSrc = v;
    $('#hs-text-wrap').hidden = v !== 'text';
    $('#hs-file-wrap').hidden = v !== 'file';
    hsCompute();
  });
  U.dropzone('#hs-drop', async ([file]) => {
    const info = $('#hs-file-info');
    info.hidden = false;
    info.innerHTML = '<strong></strong><span class="faint"></span><span class="faint">계산 중…</span>';
    $('strong', info).textContent = file.name;
    $('.faint', info).textContent = U.fmtBytes(file.size);
    try {
      fileBytes = new Uint8Array(await file.arrayBuffer());
      await hsCompute();
      info.lastElementChild.textContent = '';
    } catch (e) {
      console.error(e);
      info.lastElementChild.textContent = '';
      U.toast('파일을 읽지 못했습니다. 너무 큰 파일일 수 있습니다', 'error');
    }
  });
  U._md5 = (s) => toHex(md5(enc.encode(s))); // 콘솔 확인용
  hsCompute();

  /* ==========================================================
     Base64
     ========================================================== */
  const decUtf8 = new TextDecoder('utf-8', { fatal: true });
  /** Data URL 접두어·공백 제거, URL-safe 허용, 패딩 보정 → { bytes, mime }. 잘못된 입력이면 throw */
  const parseB64 = (input) => {
    let s = String(input).trim();
    let mime = null;
    const m = s.match(/^data:([^;,]*)(;[^,]*)?,/i);
    if (m) {
      if (!/;base64/i.test(m[2] || '')) throw new Error('Base64 형식의 Data URL이 아닙니다');
      mime = m[1] || null;
      s = s.slice(m[0].length);
    }
    s = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (/[^A-Za-z0-9+/=]/.test(s)) throw new Error('Base64에 쓸 수 없는 문자가 있습니다');
    s = s.replace(/=+$/, '');
    if (s.length % 4 === 1) throw new Error('Base64 길이가 올바르지 않습니다');
    s += '='.repeat((4 - (s.length % 4)) % 4);
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return { bytes: out, mime };
  };
  const wrap76 = (s) => s.replace(/(.{76})(?=.)/g, '$1\n');
  /** 파일 시그니처로 형식 추측 */
  const sniff = (b) => {
    const h = (n) => toHex(b.subarray(0, n));
    const str = (a, n) => String.fromCharCode(...b.subarray(a, a + n));
    if (h(8) === '89504e470d0a1a0a') return ['image/png', 'png'];
    if (h(3) === 'ffd8ff') return ['image/jpeg', 'jpg'];
    if (str(0, 4) === 'GIF8') return ['image/gif', 'gif'];
    if (str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP') return ['image/webp', 'webp'];
    if (str(0, 4) === '%PDF') return ['application/pdf', 'pdf'];
    if (h(4) === '504b0304') return ['application/zip', 'zip'];
    if (str(0, 5) === '<?xml' || str(0, 4) === '<svg') return ['image/svg+xml', 'svg'];
    return [null, null];
  };
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'application/zip': 'zip', 'text/plain': 'txt', 'application/json': 'json' };

  const b64Mode = seg('#b64-mode', 'mode', (v) => {
    $('#b64-text').hidden = v !== 'text';
    $('#b64-file').hidden = v !== 'file';
    U.$$('[data-b64-text]').forEach((el) => (el.hidden = v !== 'text'));
  });
  U.$$('[data-copy]').forEach((b) => b.addEventListener('click', () => { const v = $(b.dataset.copy).value; if (v) U.copy(v); }));

  // 텍스트 ↔ Base64 (양방향 실시간)
  const plain = $('#t-plain');
  const b64 = $('#t-b64');
  const plainStatus = $('#t-plain-status');
  const b64Status = $('#t-b64-status');
  const encodeText = () => {
    const bytes = enc.encode(plain.value);
    let out = toB64(bytes);
    if ($('#t-urlsafe').checked) out = urlSafe(out);
    if ($('#t-wrap').checked) out = wrap76(out);
    b64.value = out;
    b64Status.className = 'b64-status';
    b64Status.textContent = '';
    plainStatus.textContent = plain.value ? `${U.fmtNum(plain.value.length)}자 · ${U.fmtBytes(bytes.length)} → Base64 ${U.fmtNum(out.length)}자` : '';
  };
  const decodeText = () => {
    plainStatus.textContent = '';
    if (!b64.value.trim()) { plain.value = ''; b64Status.textContent = ''; return; }
    try {
      const { bytes } = parseB64(b64.value);
      try {
        plain.value = decUtf8.decode(bytes);
        b64Status.className = 'b64-status faint';
        b64Status.textContent = `디코딩 완료 · ${U.fmtBytes(bytes.length)}`;
      } catch {
        plain.value = '';
        b64Status.className = 'b64-status err';
        b64Status.textContent = `텍스트(UTF-8)가 아닌 바이너리 데이터입니다 (${U.fmtBytes(bytes.length)}). "파일 · 이미지"에서 파일로 저장하세요.`;
      }
    } catch (e) {
      b64Status.className = 'b64-status err';
      b64Status.textContent = e.message;
    }
  };
  plain.addEventListener('input', encodeText);
  b64.addEventListener('input', decodeText);
  ['#t-urlsafe', '#t-wrap'].forEach((s) => $(s).addEventListener('change', () => plain.value && encodeText()));
  $('#t-clear').addEventListener('click', () => {
    plain.value = ''; b64.value = ''; plainStatus.textContent = ''; b64Status.textContent = ''; plain.focus();
  });

  // 파일 → Base64
  const MAX_TEXTAREA = 4 * 1024 * 1024; // 이보다 길면 텍스트 상자 표시는 생략
  let encFile = null;
  let encB64 = '';
  let previewUrl = null;
  const fileOutput = () => {
    if (!encFile) return '';
    return $('#f-dataurl').checked ? `data:${encFile.type || 'application/octet-stream'};base64,${encB64}` : encB64;
  };
  const renderEnc = () => {
    const out = fileOutput();
    const ta = $('#f-out');
    if (out.length > MAX_TEXTAREA) {
      ta.value = '';
      ta.placeholder = '결과가 너무 길어 표시를 생략했습니다. 복사 또는 저장 버튼을 사용하세요.';
    } else ta.value = out;
    $('#f-len').textContent = `${U.fmtNum(out.length)}자`;
  };
  const encodeFileB64 = async (file) => {
    encFile = file;
    encB64 = toB64(new Uint8Array(await file.arrayBuffer()));
    $('#f-enc-result').hidden = false;
    $('#f-name').textContent = file.name || '붙여넣은 이미지';
    $('#f-meta').textContent = `${U.fmtBytes(file.size)} · ${file.type || '형식 알 수 없음'}`;
    const img = $('#f-preview');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    if (file.type.startsWith('image/')) {
      previewUrl = URL.createObjectURL(file);
      img.src = previewUrl;
      img.hidden = false;
    } else img.hidden = true;
    renderEnc();
  };
  U.dropzone('#f-drop', ([file]) => encodeFileB64(file));
  $('#f-dataurl').addEventListener('change', renderEnc);
  $('#f-copy').addEventListener('click', () => encFile && U.copy(fileOutput()));
  $('#f-save').addEventListener('click', () =>
    encFile && U.download(fileOutput(), `${U.baseName(encFile.name || 'image')}.b64.txt`, 'text/plain'));

  // Base64 → 파일
  let decoded = null;
  let decUrl = null;
  const dIn = $('#d-in');
  const dStatus = $('#d-status');
  const dPrev = $('#d-preview');
  const decodeFile = () => {
    if (decUrl) { URL.revokeObjectURL(decUrl); decUrl = null; }
    dPrev.hidden = true;
    decoded = null;
    $('#d-save').disabled = true;
    if (!dIn.value.trim()) { dStatus.textContent = ''; return; }
    try {
      const { bytes, mime } = parseB64(dIn.value);
      const [sMime, sExt] = sniff(bytes);
      const type = mime || sMime || 'application/octet-stream';
      decoded = { bytes, mime: type };
      const nameInput = $('#d-name');
      if (!nameInput.dataset.touched) nameInput.value = `decoded.${EXT[type] || sExt || 'bin'}`;
      dStatus.className = 'b64-status faint';
      dStatus.textContent = `${U.fmtBytes(bytes.length)} · ${type}`;
      if (type.startsWith('image/')) {
        decUrl = URL.createObjectURL(new Blob([bytes], { type }));
        dPrev.src = decUrl;
        dPrev.hidden = false;
      }
      $('#d-save').disabled = false;
    } catch (e) {
      dStatus.className = 'b64-status err';
      dStatus.textContent = e.message;
    }
  };
  dIn.addEventListener('input', decodeFile);
  $('#d-name').addEventListener('input', (e) => (e.target.dataset.touched = '1'));
  $('#d-save').addEventListener('click', () =>
    decoded && U.download(new Blob([decoded.bytes], { type: decoded.mime }), $('#d-name').value.trim() || 'decoded.bin'));

  /* ==========================================================
     난수 (crypto.getRandomValues, 편향 없는 균등 추출)
     ========================================================== */
  const randBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
  /** [0, n) 정수, n ≤ 2^53 */
  const randBelow = (n) => {
    if (n <= 0x100000000) {
      const limit = 0x100000000 - (0x100000000 % n);
      const buf = new Uint32Array(1);
      for (;;) { crypto.getRandomValues(buf); if (buf[0] < limit) return buf[0] % n; }
    }
    const limit = 2 ** 53 - (2 ** 53 % n);
    const buf = new Uint32Array(2);
    for (;;) {
      crypto.getRandomValues(buf);
      const v = (buf[0] & 0x1fffff) * 0x100000000 + buf[1];
      if (v < limit) return v % n;
    }
  };
  const uuid = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = randBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = toHex(b);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  const clampInt = (el, lo, hi, def) => {
    let v = Math.trunc(U.num(el.value));
    if (!Number.isFinite(v)) v = def;
    v = Math.min(hi, Math.max(lo, v));
    if (String(v) !== el.value) el.value = v;
    return v;
  };

  const CLASSES = {
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    lower: 'abcdefghijklmnopqrstuvwxyz',
    digit: '0123456789',
    symbol: '!@#$%^&*()-_=+[]{};:,.<>?/~',
  };
  const AMBIGUOUS = /[0O1lI]/g;

  const rdOut = $('#rd-out');
  const rdInfo = $('#rd-info');
  let rdKind = 'number';
  let rdValues = [];

  const genNumbers = () => {
    const min = Math.trunc(U.num($('#rn-min').value));
    const max = Math.trunc(U.num($('#rn-max').value));
    const count = clampInt($('#rn-count'), 1, 1000, 1);
    if (!Number.isFinite(min) || !Number.isFinite(max)) U.fail('최소·최대 값을 입력하세요');
    if (min > max) U.fail('최소 값이 최대 값보다 큽니다');
    const range = max - min + 1;
    if (!Number.isSafeInteger(range) || !Number.isSafeInteger(min) || !Number.isSafeInteger(max)) U.fail('범위가 너무 큽니다');
    const unique = $('#rn-unique').checked;
    let out;
    if (unique) {
      if (count > range) U.fail(`중복 없이 뽑으려면 개수가 범위(${U.fmtNum(range)}개) 이하여야 합니다`);
      if (range <= 200000 && count > range / 4) {
        // 부분 피셔-예이츠 셔플
        const arr = Array.from({ length: range }, (_, i) => min + i);
        for (let i = 0; i < count; i++) {
          const j = i + randBelow(range - i);
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        out = arr.slice(0, count);
      } else {
        const seen = new Set();
        while (seen.size < count) seen.add(min + randBelow(range));
        out = [...seen];
      }
    } else {
      out = Array.from({ length: count }, () => min + randBelow(range));
    }
    if ($('#rn-sort').checked) out.sort((a, b) => a - b);
    return out.map(String);
  };

  const genStrings = () => {
    const len = clampInt($('#rs-len'), 1, 256, 16);
    const count = clampInt($('#rs-count'), 1, 100, 5);
    const noAmb = $('#rs-noamb').checked;
    const sets = Object.keys(CLASSES)
      .filter((k) => $(`#rs-${k}`).checked)
      .map((k) => (noAmb ? CLASSES[k].replace(AMBIGUOUS, '') : CLASSES[k]));
    if (!sets.length) U.fail('문자 종류를 하나 이상 고르세요');
    const chars = sets.join('');
    const needEach = $('#rs-each').checked && len >= sets.length;
    const one = () => {
      for (;;) {
        let s = '';
        for (let i = 0; i < len; i++) s += chars[randBelow(chars.length)];
        if (!needEach || sets.every((set) => [...s].some((c) => set.includes(c)))) return s;
      }
    };
    const bits = Math.floor(len * Math.log2(chars.length));
    rdInfo.textContent = `문자 ${chars.length}종 · 하나당 약 ${bits}비트`;
    return Array.from({ length: count }, one);
  };

  const genUuids = () => {
    const count = clampInt($('#ru-count'), 1, 100, 5);
    const upper = $('#ru-upper').checked;
    const noHyphen = $('#ru-nohyphen').checked;
    return Array.from({ length: count }, () => {
      let u = uuid();
      if (noHyphen) u = u.replace(/-/g, '');
      return upper ? u.toUpperCase() : u;
    });
  };

  const rdGenerate = () => {
    rdInfo.textContent = '';
    rdOut.innerHTML = '';
    try {
      rdValues = rdKind === 'number' ? genNumbers() : rdKind === 'string' ? genStrings() : genUuids();
    } catch (e) {
      rdValues = [];
      rdOut.innerHTML = `<div class="empty">${U.escapeHtml(e.userMessage || e.message)}</div>`;
      return;
    }
    if (rdKind === 'number') {
      const box = document.createElement('div');
      box.className = `rd-nums${rdValues.length === 1 ? ' single' : ''}`;
      rdValues.forEach((v, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.setProperty('--i', Math.min(i, 40));
        b.textContent = v;
        b.title = '클릭하여 복사';
        b.addEventListener('click', () => U.copy(v));
        box.appendChild(b);
      });
      rdOut.appendChild(box);
      if (rdValues.length > 1) rdInfo.textContent = `${rdValues.length}개 · 숫자를 클릭하면 복사됩니다`;
    } else {
      const list = document.createElement('div');
      list.className = 'out-list';
      rdValues.forEach((v) => list.appendChild(outLine(v)));
      rdOut.appendChild(list);
    }
  };

  seg('#rd-kind', 'kind', (v) => {
    rdKind = v;
    U.$$('[data-kind-pane]').forEach((p) => (p.hidden = p.dataset.kindPane !== v));
    rdGenerate();
  });
  $('#rd-gen').addEventListener('click', rdGenerate);
  U.$$('[data-kind-pane] input').forEach((el) => el.addEventListener('change', rdGenerate));
  $('#rd-copy-all').addEventListener('click', () => rdValues.length && U.copy(rdValues.join(rdKind === 'number' ? ', ' : '\n')));

  /* ==========================================================
     OpenSSL rand  (openssl rand -hex N / -base64 N 과 같은 결과 형식)
     ========================================================== */
  let osFmt = 'hex';
  let osValues = [];
  const osGenerate = () => {
    const n = clampInt($('#os-bytes'), 1, 1024, 32);
    const count = clampInt($('#os-count'), 1, 50, 1);
    const cmd = `openssl rand -${osFmt} ${n}`;
    $('#os-cmd').textContent = cmd;
    U.$$('[data-bytes]').forEach((b) => b.classList.toggle('active', Number(b.dataset.bytes) === n));
    osValues = Array.from({ length: count }, () => {
      const b = randBytes(n);
      return osFmt === 'hex' ? toHex(b) : toB64(b);
    });
    const out = $('#os-out');
    out.innerHTML = '';
    osValues.forEach((v) => out.appendChild(outLine(v, { extra: `${v.length}자` })));
    $('#os-copy-all').hidden = count < 2;
    $('#os-info').textContent = `${n}바이트 = ${n * 8}비트 · ${osFmt === 'hex' ? '16진수' : 'Base64'} ${osValues[0].length}자`;
  };
  seg('#os-fmt', 'fmt', (v) => { osFmt = v; osGenerate(); });
  U.$$('[data-bytes]').forEach((b) => b.addEventListener('click', () => { $('#os-bytes').value = b.dataset.bytes; osGenerate(); }));
  ['#os-bytes', '#os-count'].forEach((s) => $(s).addEventListener('change', osGenerate));
  $('#os-gen').addEventListener('click', osGenerate);
  $('#os-copy-cmd').addEventListener('click', () => U.copy($('#os-cmd').textContent));
  $('#os-copy-all').addEventListener('click', () => osValues.length && U.copy(osValues.join('\n')));

  /* ==========================================================
     글자 수
     ========================================================== */
  const graphemer = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
  /** 보이는 글자 단위로 세기 (이모지·결합 문자 1자) */
  const countChars = (str) => {
    if (!graphemer) return [...str].length;
    let n = 0;
    for (const _ of graphemer.segment(str)) n++; // eslint-disable-line no-unused-vars
    return n;
  };
  const cntText = $('#cnt-text');
  const cntUpdate = () => {
    const t = cntText.value.replace(/\r\n?/g, '\n');
    $('#cnt-all').textContent = U.fmtNum(countChars(t), 0);
    $('#cnt-nospace').textContent = U.fmtNum(countChars(t.replace(/\s+/g, '')), 0);
    $('#cnt-words').textContent = U.fmtNum((t.match(/\S+/g) || []).length, 0);
    $('#cnt-lines').textContent = U.fmtNum(t ? t.split('\n').length : 0, 0);
    $('#cnt-bytes').textContent = U.fmtNum(enc.encode(t).length, 0);
  };
  let cntTimer;
  cntText.addEventListener('input', () => { clearTimeout(cntTimer); cntTimer = setTimeout(cntUpdate, cntText.value.length > 200000 ? 150 : 0); });
  $('#cnt-clear').addEventListener('click', () => { cntText.value = ''; cntUpdate(); cntText.focus(); });
  cntUpdate();

  /* ==========================================================
     특수문자 (문서·계획서에서 자주 쓰는 기호)
     ========================================================== */
  const SYM_GROUPS = [
    { id: 'often', short: '자주 쓰는', title: '자주 쓰는 기호', chars: '※ □ ■ ○ ● ◎ ◇ ◆ △ ▲ ▶ ▷ ☆ ★ · ㆍ ‧ ✓ ✔ ☑ ☐ ☒ ✗ ⊗ ① ② ③ → ⇒ ~ ∼' },
    { id: 'list', short: '개조식', title: '개조식 · 목록 기호', hint: '계획서에서는 보통 □ → ○ → - → · 순서로 단계를 나눕니다',
      chars: '□ ■ ○ ● ◎ ◦ • ‣ ∙ ▪ ▫ ◼ ◻ ◇ ◆ ◈ △ ▲ ▽ ▼ ▷ ▶ ◁ ◀ ▹ ▸ ► ➢ ➤ ❍ ❏ ❑ ❖ ☆ ★ ✱ ✲ ※ - – ―' },
    { id: 'dot', short: '가운데점', title: '가운데 점 · 구분 기호', hint: "쉼표 대신 쓰는 가운데 점은 '·'(가운데점) 또는 'ㆍ'(아래아)를 많이 씁니다",
      chars: '· ㆍ ‧ ∙ ・ • ⋅ ‥ … ／ ｜ ¦ ― — – ~ ～ ∼ 〃 ¨ ˚' },
    { id: 'check', short: '체크', title: '체크 · 표시', chars: '✓ ✔ ☑ ☐ ☒ ✗ ✘ ✕ ✖ × ⊠ ⊗ ⊕ ⊙ ⊖ ⓧ ⓥ ○ ◎ △ ● ※ ⍻ ◯' },
    { id: 'mark', short: '참고', title: '참고 · 강조', chars: '※ § ¶ † ‡ ‼ ⁂ ☞ ☜ ☛ ✎ ✐ ✍ ☎ ☏ ✉ ♨ ◐ ◑ ▣ ▤ ▥ ▦ ▧ ▨ ▩ ♠ ♣ ♥ ♦ ♤ ♧ ♡ ♢ ♪ ♬' },
    { id: 'bracket', short: '괄호', title: '괄호 · 따옴표', chars: '「 」 『 』 〈 〉 《 》 【 】 〔 〕 ［ ］ ｛ ｝ （ ） ‘ ’ “ ” ‹ › « »' },
    { id: 'number', short: '번호', title: '번호', chars: '① ② ③ ④ ⑤ ⑥ ⑦ ⑧ ⑨ ⑩ ⑪ ⑫ ⑬ ⑭ ⑮ ⑯ ⑰ ⑱ ⑲ ⑳ ⑴ ⑵ ⑶ ⑷ ⑸ ⑹ ⑺ ⑻ ⑼ ⑽ ❶ ❷ ❸ ❹ ❺ ❻ ❼ ❽ ❾ ❿ ㉠ ㉡ ㉢ ㉣ ㉤ ㉥ ㉦ ㉧ ㉨ ㉩ ㉪ ㉫ ㉬ ㉭ ㉮ ㉯ ㉰ ㉱ ㉲ ㉳ ㉴ ㉵ ㉶ ㉷ ㉸ ㉹ ㉺ ㉻ ㈀ ㈁ ㈂ ㈃ ㈄ ㈎ ㈏ ㈐ ㈑ ㈒ ⓐ ⓑ ⓒ ⓓ ⓔ ⓕ ⒜ ⒝ ⒞ ⒟ ⒠ ⒡ Ⓐ Ⓑ Ⓒ Ⓓ Ⓔ Ⓕ' },
    { id: 'roman', short: '로마 숫자', title: '로마 숫자', chars: 'Ⅰ Ⅱ Ⅲ Ⅳ Ⅴ Ⅵ Ⅶ Ⅷ Ⅸ Ⅹ Ⅺ Ⅻ ⅰ ⅱ ⅲ ⅳ ⅴ ⅵ ⅶ ⅷ ⅸ ⅹ' },
    { id: 'arrow', short: '화살표', title: '화살표', chars: '→ ← ↑ ↓ ↔ ↕ ⇒ ⇐ ⇔ ⇑ ⇓ ⟶ ⟹ ➔ ➜ ➝ ➞ ↗ ↘ ↙ ↖ ⤴ ⤵ ↺ ↻ ▸ ◂ ▴ ▾' },
    { id: 'math', short: '수학', title: '수학 · 비교', chars: '± × ÷ ≠ ≒ ≈ ≡ ≤ ≥ ≦ ≧ ≪ ≫ ∞ ∴ ∵ √ ∑ ∏ ∫ ∂ ∇ ∈ ∋ ⊂ ⊃ ⊆ ⊇ ∪ ∩ ∧ ∨ ¬ ∀ ∃ ∅ ∝ ° ′ ″ ‰ ％' },
    { id: 'unit', short: '단위', title: '단위', chars: '℃ ℉ Å ㎜ ㎝ ㎞ ㎡ ㎢ ㎥ ㎖ ㎗ ℓ ㎘ ㎎ ㎏ ㎾ ㎿ ㎐ ㎑ ㎒ ㎓ ㏄ ㏊ ㎈ ㎉ ㎳ ㎰ ㏈' },
    { id: 'money', short: '통화', title: '통화 · 기타', chars: '₩ $ € ¥ £ ¢ ₿ № ㈜ ㈔ ㉿ ℡ ™ © ® ℗ ㏂ ㏘ ♂ ♀ ☀ ☁ ☂ ☃ ✈' },
    { id: 'sup', short: '첨자·분수', title: '위 · 아래 첨자 · 분수', chars: '⁰ ¹ ² ³ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ⁺ ⁻ ⁼ ⁽ ⁾ ⁿ ₀ ₁ ₂ ₃ ₄ ₅ ₆ ₇ ₈ ₉ ₊ ₋ ½ ⅓ ⅔ ¼ ¾ ⅛ ⅜ ⅝ ⅞' },
    { id: 'line', short: '선·표', title: '선 · 표 그리기', chars: '─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼ ━ ┃ ┏ ┓ ┗ ┛ ┣ ┫ ┳ ┻ ╋ ═ ║ ╔ ╗ ╚ ╝ ╠ ╣ ╦ ╩ ╬ ░ ▒ ▓ █' },
  ];
  // 헷갈리기 쉬운 기호 이름 (마우스를 올리면 표시)
  const SYM_NAMES = {
    '※': '참고표 (당구장 표시)', '·': '가운데점', 'ㆍ': '아래아 (가운데점처럼 사용)', '‧': '하이픈 점', '∙': '불릿 연산자', '・': '가타카나 가운데점',
    '•': '글머리 점', '◦': '흰 글머리 점', '□': '흰 사각형', '■': '검은 사각형', '○': '흰 원', '●': '검은 원', '◎': '겹원 (이중 원)',
    '◇': '흰 마름모', '◆': '검은 마름모', '☑': '체크된 상자', '☐': '빈 상자', '☒': 'X 표시 상자', '✓': '체크', '✔': '굵은 체크',
    '✗': 'X 표시', '⊗': '원 안의 곱하기', '⊠': '상자 안의 곱하기', '×': '곱하기', '―': '가로 막대', '—': '엠 대시', '–': '엔 대시',
    '∼': '물결 (틸데 연산자)', '~': '물결', '～': '전각 물결', '…': '말줄임표', '‥': '두 점 줄임표', '〃': '같음 표시', '§': '절 표시', '¶': '단락 표시',
    '≒': '거의 같음', '∴': '그러므로', '∵': '왜냐하면', '℃': '섭씨', '㈜': '주식회사', '№': '번호',
  };
  const symGroupsEl = $('#sym-groups');
  const symBag = $('#sym-bag');
  SYM_GROUPS.forEach((g) => {
    const sec = document.createElement('section');
    sec.className = 'sym-group';
    sec.id = `sym-${g.id}`;
    const h = document.createElement('h3');
    h.textContent = g.title;
    if (g.hint) h.append(Object.assign(document.createElement('span'), { className: 'hint', textContent: g.hint }));
    const grid = document.createElement('div');
    grid.className = 'sym-grid';
    g.chars.split(' ').filter(Boolean).forEach((ch) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sym';
      b.textContent = ch;
      const code = [...ch].map((c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
      b.title = `${SYM_NAMES[ch] ? `${SYM_NAMES[ch]} · ` : ''}${code}`;
      b.setAttribute('aria-label', `${ch} ${SYM_NAMES[ch] || ''} 복사`);
      grid.appendChild(b);
    });
    sec.append(h, grid);
    symGroupsEl.appendChild(sec);
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.textContent = g.short || g.title;
    jump.addEventListener('click', () => sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
    $('#sym-jump').appendChild(jump);
  });
  symGroupsEl.addEventListener('click', async (e) => {
    const b = e.target.closest('.sym');
    if (!b) return;
    const ch = b.textContent;
    try { await navigator.clipboard.writeText(ch); } catch { U.copy(ch, `${ch} 복사했습니다`); }
    symBag.value += ch;
    b.classList.remove('copied');
    void b.offsetWidth; // 애니메이션 다시 시작
    b.classList.add('copied');
    clearTimeout(b._t);
    b._t = setTimeout(() => b.classList.remove('copied'), 900);
  });
  $('#sym-bag-copy').addEventListener('click', () => (symBag.value ? U.copy(symBag.value) : U.toast('모은 기호가 없습니다')));
  $('#sym-bag-clear').addEventListener('click', () => { symBag.value = ''; });

  /* ==========================================================
     JSON 보기
     ========================================================== */
  const jsonIn = $('#json-in');
  const jsonView = $('#json-view');
  const jsonStatus = $('#json-status');
  const TREE_LIMIT = 20000; // 이보다 노드가 많으면 접기 없는 텍스트로 표시
  let jsonValue;
  let jsonOk = false;
  const jsonMode = seg('#json-mode', 'mode', () => jsonRender());

  const sortKeys = (v) => {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') {
      const o = {};
      Object.keys(v).sort((a, b) => a.localeCompare(b)).forEach((k) => { o[k] = sortKeys(v[k]); });
      return o;
    }
    return v;
  };
  const indentStr = () => ($('#json-indent').value === 'tab' ? '\t' : Number($('#json-indent').value));
  const jsonText = () => {
    const v = $('#json-sort').checked ? sortKeys(jsonValue) : jsonValue;
    return jsonMode() === 'minify' ? JSON.stringify(v) : JSON.stringify(v, null, indentStr());
  };
  const countNodes = (v, max) => {
    let n = 0;
    const stack = [v];
    while (stack.length && n <= max) {
      const x = stack.pop();
      n++;
      if (x && typeof x === 'object') for (const k in x) stack.push(x[k]);
    }
    return n;
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  /** 접고 펼 수 있는 트리 */
  const buildTree = (v, key, last) => {
    const line = el('div', 'jn');
    const prefix = () => { if (key != null) { line.append(el('span', 'jk', JSON.stringify(key)), el('span', 'jp', ': ')); } };
    if (v && typeof v === 'object') {
      const isArr = Array.isArray(v);
      const keys = Object.keys(v);
      const tog = el('button', 'jt', '▾');
      tog.type = 'button';
      tog.setAttribute('aria-label', '접기/펼치기');
      line.append(tog);
      prefix();
      line.append(el('span', 'jp', isArr ? '[' : '{'));
      if (!keys.length) { line.append(el('span', 'jp', (isArr ? ']' : '}') + (last ? '' : ','))); tog.style.visibility = 'hidden'; return line; }
      line.append(el('span', 'jsum', ` ${isArr ? `${keys.length}개 항목` : `${keys.length}개 키`} … ${isArr ? ']' : '}'}${last ? '' : ','}`));
      const body = el('div', 'jc');
      keys.forEach((k, i) => body.append(buildTree(v[k], isArr ? null : k, i === keys.length - 1)));
      line.append(body, el('span', 'jp jclose', (isArr ? ']' : '}') + (last ? '' : ',')));
      return line;
    }
    line.append(el('span', 'jt-space', ''));
    prefix();
    const cls = typeof v === 'string' ? 'js' : typeof v === 'number' ? 'jnum' : 'jb';
    line.append(el('span', cls, JSON.stringify(v)), el('span', 'jp', last ? '' : ','));
    return line;
  };
  /** JSON 문법을 따라가며 처음 틀린 위치(문자 인덱스)를 찾음. 브라우저 오류 메시지에 위치가 없을 때 사용 */
  const findJsonError = (src) => {
    let i = 0;
    const fail = () => { throw i; };
    const ws = () => { while (i < src.length && ' \t\n\r'.includes(src[i])) i++; };
    const str = () => {
      i++;
      while (i < src.length) {
        const c = src[i];
        if (c === '"') { i++; return; }
        if (c === '\\') {
          const n = src[i + 1];
          if (n && '"\\/bfnrt'.includes(n)) i += 2;
          else if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(src.substr(i + 2, 4))) i += 6;
          else { i++; fail(); }
          continue;
        }
        if (c < ' ') fail();
        i++;
      }
      fail();
    };
    const value = () => {
      ws();
      const c = src[i];
      if (c === '{' || c === '[') {
        const close = c === '{' ? '}' : ']';
        i++; ws();
        if (src[i] === close) { i++; return; }
        for (;;) {
          ws();
          if (c === '{') { if (src[i] !== '"') fail(); str(); ws(); if (src[i] !== ':') fail(); i++; }
          value(); ws();
          if (src[i] === ',') { i++; continue; }
          if (src[i] === close) { i++; return; }
          fail();
        }
      }
      if (c === '"') { str(); return; }
      const num = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(src.slice(i, i + 400));
      if (num && num[0] !== '-') { i += num[0].length; return; }
      for (const lit of ['true', 'false', 'null']) if (src.startsWith(lit, i)) { i += lit.length; return; }
      fail();
    };
    try { value(); ws(); if (i < src.length) fail(); return null; } catch (pos) { return typeof pos === 'number' ? pos : null; }
  };
  /** JSON.parse 오류 위치 → 줄·칸 */
  const jsonErrorAt = (msg, src) => {
    const m = /line (\d+) column (\d+)/i.exec(msg);
    if (m) return { line: +m[1], col: +m[2] };
    const p = /position (\d+)/i.exec(msg);
    const pos = p ? +p[1] : findJsonError(src);
    if (pos == null) return null;
    const before = src.slice(0, pos).split('\n');
    return { line: before.length, col: before[before.length - 1].length + 1 };
  };
  const jsonRender = () => {
    const src = jsonIn.value.replace(/^\uFEFF/, '');
    jsonView.innerHTML = '';
    $('#json-info').textContent = '';
    if (!src.trim()) {
      jsonOk = false;
      jsonStatus.textContent = '';
      jsonView.innerHTML = '<div class="empty">JSON을 입력하면 보기 좋게 정리됩니다</div>';
      return;
    }
    try {
      jsonValue = JSON.parse(src);
      jsonOk = true;
    } catch (e) {
      jsonOk = false;
      const at = jsonErrorAt(e.message, src);
      jsonStatus.className = 'b64-status err';
      jsonStatus.textContent = `JSON 형식이 올바르지 않습니다${at ? ` · ${at.line}번째 줄 ${at.col}번째 글자` : ''}`;
      jsonStatus.title = e.message;
      jsonView.innerHTML = '<div class="empty">오류를 고치면 결과가 표시됩니다</div>';
      return;
    }
    const text = jsonText();
    jsonStatus.title = '';
    jsonStatus.className = 'b64-status json-ok';
    jsonStatus.textContent = '올바른 JSON입니다';
    $('#json-info').textContent = `${U.fmtNum(text.length, 0)}자 · ${U.fmtBytes(enc.encode(text).length)}`;
    const v = $('#json-sort').checked ? sortKeys(jsonValue) : jsonValue;
    if (jsonMode() === 'minify' || countNodes(v, TREE_LIMIT) > TREE_LIMIT) {
      jsonView.textContent = text;
    } else {
      jsonView.append(buildTree(v, null, true));
    }
  };
  let jsonTimer;
  jsonIn.addEventListener('input', () => { clearTimeout(jsonTimer); jsonTimer = setTimeout(jsonRender, jsonIn.value.length > 300000 ? 300 : 80); });
  ['#json-indent', '#json-sort'].forEach((s2) => $(s2).addEventListener('change', jsonRender));
  jsonView.addEventListener('click', (e) => {
    const t = e.target.closest('.jt');
    if (t) t.parentElement.classList.toggle('collapsed');
  });
  $('#json-expand').addEventListener('click', () => U.$$('.jn.collapsed', jsonView).forEach((n) => n.classList.remove('collapsed')));
  $('#json-collapse').addEventListener('click', () => {
    // 맨 바깥은 펼친 채로 두고 그 아래 단계부터 접기
    U.$$('.jn', jsonView).forEach((n) => { if (n.querySelector(':scope > .jc') && n.parentElement !== jsonView) n.classList.add('collapsed'); });
  });
  $('#json-copy').addEventListener('click', () => (jsonOk ? U.copy(jsonText()) : U.toast('올바른 JSON을 먼저 입력하세요', 'error')));
  $('#json-clear').addEventListener('click', () => { jsonIn.value = ''; jsonRender(); jsonIn.focus(); });

  /* ==========================================================
     bcrypt (웹 워커에서 계산)
     ========================================================== */
  let bcWorker = null;
  let bcSeq = 0;
  const bcPending = new Map();
  const bcCall = (msg) => {
    if (!bcWorker) {
      bcWorker = new Worker($('[data-panel="bcrypt"][data-worker]').dataset.worker);
      bcWorker.onmessage = (e) => { const p = bcPending.get(e.data.id); if (p) { bcPending.delete(e.data.id); p(e.data); } };
      bcWorker.onerror = () => { bcPending.forEach((p) => p({ ok: false, error: 'worker' })); bcPending.clear(); bcWorker = null; };
    }
    const id = ++bcSeq;
    return new Promise((resolve) => { bcPending.set(id, resolve); bcWorker.postMessage({ id, ...msg }); });
  };
  U.$$('[data-reveal]').forEach((b) => b.addEventListener('click', () => {
    const inp = $(b.dataset.reveal);
    inp.type = inp.type === 'password' ? 'text' : 'password';
  }));
  const bcPw = $('#bc-pw');
  bcPw.addEventListener('input', () => {
    const n = enc.encode(bcPw.value).length;
    $('#bc-pw-hint').textContent = n > 72 ? `bcrypt는 앞의 72바이트까지만 씁니다 (지금 ${n}바이트). 그 뒤는 무시됩니다.` : '';
  });
  const bcGenerate = (btn) => U.busy(btn, async () => {
    const pw = bcPw.value;
    if (!pw) U.fail('비밀번호를 입력하세요');
    const cost = Number($('#bc-cost').value);
    // 비용이 높으면 몇 초 걸리므로 진행 표시 (계산은 웹 워커에서 하므로 화면은 그대로 쓸 수 있음)
    const prog = cost >= 12 ? U.progress('bcrypt 해시 만드는 중', { label: `비용 ${cost} · 2^${cost}번 반복` }) : null;
    const r = await bcCall({ op: 'hash', password: pw, cost, prefix: $('#bc-prefix').value });
    if (!r.ok) { prog?.fail(); U.fail('해시를 만들지 못했습니다'); }
    prog?.done(`${(r.ms / 1000).toFixed(1)}초 걸렸습니다`);
    const out = $('#bc-out');
    out.innerHTML = '';
    out.appendChild(outLine(r.hash, { key: '해시' }));
    const user = $('#bc-user').value.trim();
    if (user) {
      if (/[:\s]/.test(user)) U.toast('사용자 이름에는 콜론(:)이나 공백을 쓸 수 없습니다', 'error');
      else out.appendChild(outLine(`${user}:${r.hash}`, { key: '.htpasswd' }));
    }
    $('#bc-info').textContent = `비용 ${cost} · 계산 ${(r.ms / 1000).toFixed(2)}초. 같은 비밀번호라도 만들 때마다 솔트가 달라 결과가 바뀝니다.`;
  });
  $('#bc-gen').addEventListener('click', (e) => bcGenerate(e.currentTarget));
  [bcPw, $('#bc-user')].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') bcGenerate($('#bc-gen')); }));
  const bcVerify = (btn) => U.busy(btn, async () => {
    const pw = $('#bc-vpw').value;
    let hash = $('#bc-vhash').value.trim();
    if (hash.includes(':')) hash = hash.slice(hash.lastIndexOf(':') + 1).trim(); // user:hash 형태
    const box = $('#bc-vresult');
    box.innerHTML = '';
    if (!pw || !hash) U.fail('비밀번호와 해시를 모두 입력하세요');
    if (!/^\$2[abxy]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) {
      box.innerHTML = '<span class="badge bad">bcrypt 해시 형식이 아닙니다</span>';
      return;
    }
    const r = await bcCall({ op: 'compare', password: pw, hash });
    if (!r.ok) U.fail('확인하지 못했습니다');
    box.innerHTML = r.match
      ? '<div class="bc-verdict"><span class="badge ok">일치합니다</span></div>'
      : '<div class="bc-verdict"><span class="badge bad">일치하지 않습니다</span></div>';
  });
  $('#bc-verify').addEventListener('click', (e) => bcVerify(e.currentTarget));
  [$('#bc-vpw'), $('#bc-vhash')].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') bcVerify($('#bc-verify')); }));

  /* ==========================================================
     QR 코드 (만들기: qrcode-generator / 읽기: BarcodeDetector 또는 jsQR)
     QR 라이브러리는 이 탭을 처음 열 때 불러옵니다.
     ========================================================== */
  const qrRoot = $('#qr');
  const scriptCache = {};
  const loadScript = (src) => (scriptCache[src] ||= new Promise((resolve, reject) => {
    const s2 = document.createElement('script');
    s2.src = src;
    s2.onload = resolve;
    s2.onerror = () => { delete scriptCache[src]; reject(Object.assign(new Error('라이브러리를 불러오지 못했습니다'), { userMessage: '라이브러리를 불러오지 못했습니다. 새로고침해 보세요' })); };
    document.head.appendChild(s2);
  }));
  const qrLib = () => loadScript(qrRoot.dataset.qrcodeSrc).then(() => {
    window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8']; // 한글 등 UTF-8
    return window.qrcode;
  });

  let qrModeNow = 'make';
  const qrMode = seg('#qr-mode', 'mode', (v) => {
    qrModeNow = v;
    $('#qr-make').hidden = v !== 'make';
    $('#qr-read').hidden = v !== 'read';
    U.$$('[data-qr-make]').forEach((x) => (x.hidden = v !== 'make'));
  });
  const setQrMode = (v) => { if (qrMode() !== v) $(`#qr-mode [data-mode="${v}"]`).click(); };

  let qrMatrix = null; // { n, dark(r,c) }
  const qrCanvas = $('#qr-canvas');
  const qrDesign = { dot: 'square', eye: 'square', logo: null }; // logo: { img, url }
  const segVal = (sel, key) => {
    U.$$(`${sel} button`).forEach((b) => b.addEventListener('click', () => {
      U.$$(`${sel} button`).forEach((x) => x.classList.toggle('active', x === b));
      qrDesign[key] = b.dataset.v;
      qrMake();
    }));
  };
  segVal('#qr-dot', 'dot');
  segVal('#qr-eye', 'eye');

  /** 모양별 경로(SVG path 문법, 모듈 1칸 = 1 단위). 캔버스는 Path2D 로 같은 경로를 그립니다. */
  const f2 = (v) => +v.toFixed(3);
  const rrect = (x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    return `M${f2(x + r)} ${f2(y)}h${f2(w - 2 * r)}a${f2(r)} ${f2(r)} 0 0 1 ${f2(r)} ${f2(r)}v${f2(h - 2 * r)}a${f2(r)} ${f2(r)} 0 0 1 ${f2(-r)} ${f2(r)}h${f2(-(w - 2 * r))}a${f2(r)} ${f2(r)} 0 0 1 ${f2(-r)} ${f2(-r)}v${f2(-(h - 2 * r))}a${f2(r)} ${f2(r)} 0 0 1 ${f2(r)} ${f2(-r)}z`;
  };
  const circ = (cx, cy, r) => `M${f2(cx - r)} ${f2(cy)}a${f2(r)} ${f2(r)} 0 1 0 ${f2(2 * r)} 0a${f2(r)} ${f2(r)} 0 1 0 ${f2(-2 * r)} 0z`;
  const modulePath = (x, y, style) => {
    switch (style) {
      case 'rounded': return rrect(x + 0.04, y + 0.04, 0.92, 0.92, 0.32);
      case 'dot': return circ(x + 0.5, y + 0.5, 0.45);
      case 'diamond': return `M${x + 0.5} ${f2(y + 0.02)}L${f2(x + 0.98)} ${y + 0.5}L${x + 0.5} ${f2(y + 0.98)}L${f2(x + 0.02)} ${y + 0.5}z`;
      default: return `M${x} ${y}h1v1h-1z`;
    }
  };
  const eyePaths = (x, y, style) => {
    if (style === 'circle') return { outer: circ(x + 3.5, y + 3.5, 3.5) + circ(x + 3.5, y + 3.5, 2.5), inner: circ(x + 3.5, y + 3.5, 1.5) };
    if (style === 'rounded') return { outer: rrect(x, y, 7, 7, 2) + rrect(x + 1, y + 1, 5, 5, 1.3), inner: rrect(x + 2, y + 2, 3, 3, 0.9) };
    return { outer: `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5z`, inner: `M${x + 2} ${y + 2}h3v3h-3z` };
  };
  /** 지금 설정으로 그릴 모양 계산 */
  const qrGeometry = () => {
    const { n, dark } = qrMatrix;
    const quiet = Number($('#qr-margin').value);
    const inEye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    // 로고 자리: 가운데를 비움 (모듈 중심이 상자 안이면 그리지 않음)
    let logo = null;
    if (qrDesign.logo) {
      const side = Math.max(5, Math.round(n * Number($('#qr-logo-size').value) / 100));
      const s = side + ((n - side) % 2); // 가운데 정렬되도록 홀짝 맞춤
      logo = { x: (n - s) / 2, y: (n - s) / 2, s };
    }
    const inLogo = (r, c) => logo && c + 0.5 > logo.x - 0.3 && c + 0.5 < logo.x + logo.s + 0.3 && r + 0.5 > logo.y - 0.3 && r + 0.5 < logo.y + logo.s + 0.3;
    // 정렬 패턴(작은 네모 표식): 판독기가 위치를 잡는 데 쓰므로 점 모양과 상관없이 꽉 찬 모양으로 그림
    const ver = (n - 17) / 4;
    const alignPos = [];
    if (ver >= 2) {
      const num = Math.floor(ver / 7) + 2;
      const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (num * 2 - 2)) * 2;
      alignPos.push(6);
      for (let pos = n - 7; alignPos.length < num; pos -= step) alignPos.splice(1, 0, pos);
    }
    const aligns = [];
    alignPos.forEach((ay) => alignPos.forEach((ax) => {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6)) return;
      aligns.push([ax, ay]);
    }));
    const inAlign = (r, c) => aligns.some(([ax, ay]) => Math.abs(c - ax) <= 2 && Math.abs(r - ay) <= 2);
    let alignPath = '';
    if (qrDesign.dot !== 'square') {
      aligns.forEach(([ax, ay]) => {
        alignPath += qrDesign.dot === 'dot' || qrDesign.eye === 'circle'
          ? circ(ax + 0.5, ay + 0.5, 2.5) + circ(ax + 0.5, ay + 0.5, 1.5) + circ(ax + 0.5, ay + 0.5, 0.6)
          : rrect(ax - 2, ay - 2, 5, 5, 1.2) + rrect(ax - 1, ay - 1, 3, 3, 0.6) + rrect(ax, ay, 1, 1, 0.3);
      });
    }
    let mods = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!dark(r, c) || inEye(r, c) || inLogo(r, c)) continue;
        if (alignPath && inAlign(r, c)) continue;
        if (qrDesign.dot === 'square') { // 가로로 이어진 칸은 하나로 합쳐 파일 크기를 줄임
          let w = 1;
          while (c + w < n && dark(r, c + w) && !inEye(r, c + w) && !inLogo(r, c + w)) w++;
          mods += `M${c} ${r}h${w}v1h-${w}z`;
          c += w - 1;
        } else mods += modulePath(c, r, qrDesign.dot);
      }
    }
    const eyes = [[0, 0], [0, n - 7], [n - 7, 0]].map(([r, c]) => eyePaths(c, r, qrDesign.eye));
    return { n, quiet, total: n + quiet * 2, mods, alignPath, eyeOuter: eyes.map((e) => e.outer).join(''), eyeInner: eyes.map((e) => e.inner).join(''), logo };
  };
  const qrColors = () => ({
    fg: $('#qr-fg').value,
    fg2: $('#qr-grad').checked ? $('#qr-fg2').value : null,
    eye: $('#qr-eye-color').value,
    bg: $('#qr-transparent').checked ? null : $('#qr-bg').value,
  });

  const drawQr = (geo, colors) => {
    const want = Number($('#qr-size').value);
    const cell = qrDesign.dot === 'square' && qrDesign.eye === 'square' ? Math.max(1, Math.floor(want / geo.total)) : want / geo.total;
    const size = Math.round(cell * geo.total);
    qrCanvas.width = size; qrCanvas.height = size;
    const g = qrCanvas.getContext('2d');
    g.clearRect(0, 0, size, size);
    if (colors.bg) { g.fillStyle = colors.bg; g.fillRect(0, 0, size, size); }
    g.setTransform(cell, 0, 0, cell, geo.quiet * cell, geo.quiet * cell);
    let fill = colors.fg;
    if (colors.fg2) { fill = g.createLinearGradient(0, 0, geo.n, geo.n); fill.addColorStop(0, colors.fg); fill.addColorStop(1, colors.fg2); }
    g.fillStyle = fill;
    g.fill(new Path2D(geo.mods));
    if (geo.alignPath) g.fill(new Path2D(geo.alignPath), 'evenodd');
    g.fillStyle = colors.eye;
    g.fill(new Path2D(geo.eyeOuter), 'evenodd');
    g.fill(new Path2D(geo.eyeInner));
    if (geo.logo && qrDesign.logo) {
      const { x, y, s } = geo.logo;
      g.fillStyle = colors.bg || '#ffffff';
      g.fill(new Path2D(rrect(x - 0.2, y - 0.2, s + 0.4, s + 0.4, 1)));
      const img = qrDesign.logo.img;
      const pad = s * 0.08;
      const k = Math.min((s - pad * 2) / img.naturalWidth, (s - pad * 2) / img.naturalHeight);
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      g.drawImage(img, x + (s - w) / 2, y + (s - h) / 2, w, h);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    return size;
  };
  const qrSvg = () => {
    const geo = qrGeometry();
    const c = qrColors();
    const t = geo.total;
    const fill = c.fg2 ? 'url(#qrg)' : c.fg;
    let logo = '';
    if (geo.logo && qrDesign.logo) {
      const { x, y, s } = geo.logo;
      const pad = s * 0.08;
      logo = `<path d="${rrect(x - 0.2, y - 0.2, s + 0.4, s + 0.4, 1)}" fill="${c.bg || '#ffffff'}"/><image href="${qrDesign.logo.url}" x="${f2(x + pad)}" y="${f2(y + pad)}" width="${f2(s - pad * 2)}" height="${f2(s - pad * 2)}" preserveAspectRatio="xMidYMid meet"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}"${qrDesign.dot === 'square' && qrDesign.eye === 'square' ? ' shape-rendering="crispEdges"' : ''}>`
      + (c.fg2 ? `<defs><linearGradient id="qrg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.fg}"/><stop offset="1" stop-color="${c.fg2}"/></linearGradient></defs>` : '')
      + (c.bg ? `<rect width="${t}" height="${t}" fill="${c.bg}"/>` : '')
      + `<g transform="translate(${geo.quiet} ${geo.quiet})"><path d="${geo.mods}" fill="${fill}"/>${geo.alignPath ? `<path d="${geo.alignPath}" fill="${fill}" fill-rule="evenodd"/>` : ''}<path d="${geo.eyeOuter}" fill="${c.eye}" fill-rule="evenodd"/><path d="${geo.eyeInner}" fill="${c.eye}"/>${logo}</g></svg>`;
  };

  /** 꾸민 QR 이 실제로 읽히는지 jsQR 로 확인 (휴대폰 카메라보다 엄격한 편) */
  let scanToken = 0;
  const qrScanCheck = async (text) => {
    const my = ++scanToken;
    const badge = $('#qr-scan');
    badge.className = 'badge'; badge.textContent = '인식 확인 중…';
    try {
      await loadScript(qrRoot.dataset.jsqrSrc);
      if (my !== scanToken) return;
      // 투명 배경이면 흰 바탕에 올려 확인
      const t = document.createElement('canvas');
      t.width = qrCanvas.width; t.height = qrCanvas.height;
      const tg = t.getContext('2d', { willReadFrequently: true });
      tg.fillStyle = '#fff'; tg.fillRect(0, 0, t.width, t.height); tg.drawImage(qrCanvas, 0, 0);
      const d = tg.getImageData(0, 0, t.width, t.height);
      const r = window.jsQR(d.data, t.width, t.height, { inversionAttempts: 'attemptBoth' });
      if (my !== scanToken) return;
      const ok = r && r.data === text;
      badge.className = `badge ${ok ? 'ok' : 'bad'}`;
      badge.textContent = ok ? '인식 확인됨' : '인식이 어려울 수 있어요 · 색 대비를 높이거나 로고를 줄여 보세요';
    } catch { badge.className = 'badge'; badge.textContent = ''; }
  };

  const qrMake = async () => {
    const text = $('#qr-text').value;
    const btns = ['#qr-copy', '#qr-svg', '#qr-png'].map((x) => $(x));
    const info = $('#qr-info');
    qrMatrix = null;
    btns.forEach((b) => (b.disabled = true));
    $('#qr-scan').textContent = ''; $('#qr-scan').className = 'badge';
    if (!text) {
      qrCanvas.hidden = true; $('#qr-empty').hidden = false; info.textContent = '';
      return;
    }
    const qrcode = await qrLib();
    // 로고를 넣으면 가려지는 부분을 복원할 수 있게 오류 복원을 최고(H)로
    const ecl = qrDesign.logo ? 'H' : $('#qr-ecl').value;
    $('#qr-ecl').disabled = !!qrDesign.logo;
    let qr;
    try {
      qr = qrcode(0, ecl);
      qr.addData(text, 'Byte');
      qr.make();
    } catch {
      qrCanvas.hidden = true; $('#qr-empty').hidden = false;
      $('#qr-empty').textContent = '내용이 너무 길어 QR 코드에 담을 수 없습니다. 줄이거나 오류 복원 단계를 낮춰 보세요';
      info.textContent = '';
      return;
    }
    const n = qr.getModuleCount();
    qrMatrix = { n, dark: (r, c) => qr.isDark(r, c) };
    const size = drawQr(qrGeometry(), qrColors());
    qrCanvas.hidden = false; $('#qr-empty').hidden = true;
    $('#qr-empty').textContent = '내용을 입력하면 QR 코드가 나타납니다';
    info.textContent = `${n}×${n} 모듈 · ${size}×${size}px · ${U.fmtBytes(enc.encode(text).length)}${qrDesign.logo ? ' · 로고 때문에 오류 복원 최고(H)' : ''}`;
    btns.forEach((b) => (b.disabled = false));
    clearTimeout(qrMake.scanTimer);
    qrMake.scanTimer = setTimeout(() => qrScanCheck(text), 250);
  };

  // 빠른 스타일
  const QR_PRESETS = {
    basic: { dot: 'square', eye: 'square', fg: '#000000', grad: false, eyeColor: '#000000', bg: '#ffffff' },
    soft: { dot: 'rounded', eye: 'rounded', fg: '#2f6bff', grad: false, eyeColor: '#1f3f99', bg: '#ffffff' },
    dots: { dot: 'dot', eye: 'circle', fg: '#8e4ec6', grad: true, fg2: '#2f6bff', eyeColor: '#5b2a86', bg: '#ffffff' },
    mint: { dot: 'rounded', eye: 'circle', fg: '#0f7b6c', grad: true, fg2: '#12a594', eyeColor: '#0b5a4f', bg: '#f3fbf9' },
    diamond: { dot: 'diamond', eye: 'rounded', fg: '#e5484d', grad: true, fg2: '#e08a00', eyeColor: '#b4232a', bg: '#ffffff' },
  };
  U.$$('#qr-presets [data-preset]').forEach((b) => b.addEventListener('click', () => {
    const p = QR_PRESETS[b.dataset.preset];
    qrDesign.dot = p.dot; qrDesign.eye = p.eye;
    U.$$('#qr-dot button').forEach((x) => x.classList.toggle('active', x.dataset.v === p.dot));
    U.$$('#qr-eye button').forEach((x) => x.classList.toggle('active', x.dataset.v === p.eye));
    $('#qr-fg').value = p.fg; $('#qr-grad').checked = !!p.grad; $('#qr-fg2').value = p.fg2 || '#2f6bff';
    $('#qr-eye-color').value = p.eyeColor; $('#qr-bg').value = p.bg; $('#qr-transparent').checked = false;
    $('#qr-fg2').disabled = !p.grad;
    qrMake();
  }));
  // 앞쪽 색을 바꾸면 눈 색도 같이 (따로 바꾼 적이 없을 때)
  let eyeTouched = false;
  $('#qr-eye-color').addEventListener('input', () => { eyeTouched = true; });
  $('#qr-fg').addEventListener('input', () => { if (!eyeTouched) $('#qr-eye-color').value = $('#qr-fg').value; });
  $('#qr-grad').addEventListener('change', () => { $('#qr-fg2').disabled = !$('#qr-grad').checked; });
  $('#qr-margin').addEventListener('input', () => { $('#qr-margin-val').textContent = $('#qr-margin').value; });
  $('#qr-logo-size').addEventListener('input', () => { $('#qr-logo-size-val').textContent = `${$('#qr-logo-size').value}%`; });

  // 로고
  const logoInput = $('#qr-logo-file');
  $('#qr-logo-pick').addEventListener('click', () => logoInput.click());
  logoInput.addEventListener('change', async () => {
    const file = logoInput.files?.[0];
    logoInput.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { U.toast('이미지 파일을 고르세요', 'error'); return; }
    try {
      const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
      const img = await U.loadImage(file);
      if (!qrDesign.logo) { qrDesign.prevEcl = $('#qr-ecl').value; $('#qr-ecl').value = 'H'; }
      qrDesign.logo = { img, url };
      $('#qr-logo-name').textContent = file.name;
      $('#qr-logo-clear').hidden = false;
      $('#qr-logo-size-row').hidden = false;
      qrMake();
    } catch { U.toast('이미지를 열 수 없습니다', 'error'); }
  });
  $('#qr-logo-clear').addEventListener('click', () => {
    qrDesign.logo = null;
    if (qrDesign.prevEcl) $('#qr-ecl').value = qrDesign.prevEcl;
    $('#qr-logo-name').textContent = '없음';
    $('#qr-logo-clear').hidden = true;
    $('#qr-logo-size-row').hidden = true;
    qrMake();
  });

  let qrTimer;
  $('#qr-text').addEventListener('input', () => { clearTimeout(qrTimer); qrTimer = setTimeout(() => qrMake().catch((e) => U.toast(e.userMessage || '만들지 못했습니다', 'error')), 120); });
  ['#qr-ecl', '#qr-size', '#qr-fg', '#qr-fg2', '#qr-grad', '#qr-eye-color', '#qr-bg', '#qr-transparent', '#qr-margin', '#qr-logo-size']
    .forEach((x) => $(x).addEventListener('input', () => qrMake()));
  $('#qr-png').addEventListener('click', async () => U.download(await U.canvasToBlob(qrCanvas, 'image/png'), 'qrcode.png'));
  $('#qr-svg').addEventListener('click', () => U.download(qrSvg(), 'qrcode.svg', 'image/svg+xml'));
  $('#qr-copy').addEventListener('click', async () => {
    try {
      if (!window.ClipboardItem || !navigator.clipboard?.write) throw new Error('unsupported');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': U.canvasToBlob(qrCanvas, 'image/png') })]);
      U.toast('QR 코드 이미지를 복사했습니다', 'ok');
    } catch {
      U.toast('이 브라우저에서는 이미지를 복사할 수 없습니다. PNG 저장을 이용하세요', 'error');
    }
  });

  /* 읽기 */
  const qrResult = $('#qr-result');
  const showQrResult = (texts) => {
    qrResult.innerHTML = '';
    if (!texts.length) {
      qrResult.innerHTML = '<div class="empty">QR 코드를 찾지 못했습니다. QR 코드 부분만 크게 잘라서 다시 넣어 보세요</div>';
      return;
    }
    texts.forEach((t) => {
      const wrap = document.createElement('div');
      wrap.className = 'stack-sm';
      let url = null;
      try { const u = new URL(t.trim()); if (u.protocol === 'http:' || u.protocol === 'https:') url = u; } catch { /* 주소 아님 */ }
      if (url) {
        // 실제로 이동할 주소(호스트)를 크게 보여 주고, 자동으로 열지는 않음
        const box = document.createElement('div');
        box.className = 'qr-link';
        box.innerHTML = '<span class="small faint">링크</span><span class="host"></span><a target="_blank" rel="noopener noreferrer nofollow"></a>';
        $('.host', box).textContent = url.host;
        const a = $('a', box);
        a.href = url.href;
        a.textContent = url.href;
        wrap.appendChild(box);
      }
      const wifi = /^WIFI:/i.test(t) ? parseWifi(t) : null;
      if (wifi) {
        const dl = document.createElement('dl');
        dl.className = 'kv';
        [['Wi-Fi 이름', wifi.S], ['비밀번호', wifi.P], ['보안', wifi.T]].forEach(([k, v]) => {
          if (!v) return;
          dl.append(Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v }));
        });
        wrap.appendChild(dl);
      }
      const pre = document.createElement('div');
      pre.className = 'qr-text';
      pre.textContent = t;
      const row = document.createElement('div');
      row.className = 'cluster';
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-sm';
      copyBtn.innerHTML = '<span data-icon="copy"></span>내용 복사';
      copyBtn.addEventListener('click', () => U.copy(t));
      row.appendChild(copyBtn);
      wrap.append(pre, row);
      U.hydrateIcons(wrap);
      qrResult.appendChild(wrap);
    });
  };
  function parseWifi(t) {
    const out = {};
    t.replace(/^WIFI:/i, '').replace(/([STPH]):((?:\\.|[^;])*);/g, (_, k, v) => { out[k] = v.replace(/\\(.)/g, '$1'); return ''; });
    return out.S ? out : null;
  }
  const readQr = (file) => U.busy(null, async () => {
    setQrMode('read');
    qrResult.innerHTML = '<div class="empty">읽는 중…</div>';
    const img = await U.loadImage(file);
    const cv = $('#qr-read-canvas');
    const w = img.naturalWidth, h = img.naturalHeight;
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    $('#qr-read-img').hidden = false;
    let found = [];
    // 1) 브라우저 내장 감지기 (지원하는 경우)
    if ('BarcodeDetector' in window) {
      try {
        const fmts = await window.BarcodeDetector.getSupportedFormats();
        if (fmts.includes('qr_code')) {
          const codes = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(cv);
          found = codes.map((c) => ({ text: c.rawValue, pts: c.cornerPoints }));
        }
      } catch { /* 아래 jsQR 로 */ }
    }
    // 2) jsQR (원본 크기 → 안 되면 줄여서 한 번 더)
    if (!found.length) {
      await loadScript(qrRoot.dataset.jsqrSrc);
      const tryAt = (scale) => {
        const sw = Math.max(1, Math.round(w * scale)), sh = Math.max(1, Math.round(h * scale));
        let data;
        if (scale === 1) data = g.getImageData(0, 0, w, h);
        else {
          const t2 = document.createElement('canvas');
          t2.width = sw; t2.height = sh;
          const tg = t2.getContext('2d', { willReadFrequently: true });
          tg.drawImage(cv, 0, 0, sw, sh);
          data = tg.getImageData(0, 0, sw, sh);
        }
        const r = window.jsQR(data.data, sw, sh, { inversionAttempts: 'attemptBoth' });
        if (!r) return null;
        const L = r.location;
        return { text: r.data, pts: [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner].map((p) => ({ x: p.x / scale, y: p.y / scale })) };
      };
      const big = Math.max(w, h);
      const scales = [1, ...[1600, 1000, 600].filter((m) => m < big).map((m) => m / big)];
      for (const sc of scales) { const r = tryAt(sc); if (r) { found = [r]; break; } }
    }
    // 찾은 위치 표시
    g.lineWidth = Math.max(3, Math.round(Math.max(w, h) / 200));
    g.strokeStyle = '#18a058';
    found.forEach(({ pts }) => {
      if (!pts?.length) return;
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.stroke();
    });
    showQrResult(found.map((f) => f.text));
  });
  U.dropzone('#qr-drop', ([file]) => readQr(file));

  /* 이미지 붙여넣기(Ctrl+V): 지금 열린 탭에 맞게 전달 */
  document.addEventListener('paste', (e) => {
    const file = Array.from(e.clipboardData?.files || []).find((f) => f.type.startsWith('image/'));
    if (!file) return;
    if (tabs.current === 'qr') { e.preventDefault(); readQr(file); }
    else if (tabs.current === 'base64') {
      e.preventDefault();
      if (b64Mode() !== 'file') $('#b64-mode [data-mode="file"]').click();
      encodeFileB64(file);
    }
  });
  tabInit.qr = () => { qrLib().catch(() => {}); };
  onTab(tabs.current);

  // 페이지를 열 때마다 새 값 생성. 뒤로/앞으로 가기로 캐시된 페이지가 복원될 때도 새로 만듦.
  const freshValues = () => { rdGenerate(); osGenerate(); };
  freshValues();
  window.addEventListener('pageshow', (e) => { if (e.persisted) freshValues(); });
})();
