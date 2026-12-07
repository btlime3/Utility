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

  U.tabs('#text-tabs');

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

  seg('#b64-mode', 'mode', (v) => {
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
  U.dropzone('#f-drop', async ([file]) => {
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
  }, { paste: true });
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

  // 페이지를 열 때마다 새 값 생성. 뒤로/앞으로 가기로 캐시된 페이지가 복원될 때도 새로 만듦.
  const freshValues = () => { rdGenerate(); osGenerate(); };
  freshValues();
  window.addEventListener('pageshow', (e) => { if (e.persisted) freshValues(); });
})();
