(() => {
  'use strict';
  const $ = U.$;
  const enc = new TextEncoder();
  const decUtf8 = new TextDecoder('utf-8', { fatal: true });

  /* ---------- 변환 함수 ---------- */
  const bytesToB64 = (bytes) => {
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  };
  /** Data URL 접두어·공백 제거, URL-safe 문자 허용, 패딩 보정 → Uint8Array. 잘못된 입력이면 throw */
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
  const urlSafe = (b64) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const wrap76 = (s) => s.replace(/(.{76})(?=.)/g, '$1\n');

  /** 파일 시그니처로 형식 추측 */
  const sniff = (b) => {
    const h = (n) => Array.from(b.subarray(0, n), (x) => x.toString(16).padStart(2, '0')).join('');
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

  /* ---------- 모드 ---------- */
  U.$$('#b64-mode button').forEach((btn) =>
    btn.addEventListener('click', () => {
      U.$$('#b64-mode button').forEach((b) => b.classList.toggle('active', b === btn));
      U.$$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== btn.dataset.mode));
    }));
  U.$$('[data-copy]').forEach((b) => b.addEventListener('click', () => {
    const v = $(b.dataset.copy).value;
    if (v) U.copy(v);
  }));

  /* ==========================================================
     텍스트 모드 (양방향 실시간)
     ========================================================== */
  const plain = $('#t-plain');
  const b64 = $('#t-b64');
  const plainStatus = $('#t-plain-status');
  const b64Status = $('#t-b64-status');

  const encodeText = () => {
    const bytes = enc.encode(plain.value);
    let out = bytesToB64(bytes);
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
        b64Status.textContent = `텍스트(UTF-8)가 아닌 바이너리 데이터입니다 (${U.fmtBytes(bytes.length)}). "파일 · 이미지" 탭에서 파일로 저장하세요.`;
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

  /* ==========================================================
     파일 → Base64
     ========================================================== */
  const MAX_TEXTAREA = 4 * 1024 * 1024; // 이보다 길면 텍스트 상자에는 생략
  let encFile = null;
  let encB64 = '';
  let previewUrl = null;

  const fileOutput = () => {
    if (!encFile) return '';
    const mime = encFile.type || 'application/octet-stream';
    return $('#f-dataurl').checked ? `data:${mime};base64,${encB64}` : encB64;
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
    const bytes = new Uint8Array(await file.arrayBuffer());
    encB64 = bytesToB64(bytes);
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

  /* ==========================================================
     Base64 → 파일
     ========================================================== */
  let decoded = null; // { bytes, mime }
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
      const ext = EXT[type] || sExt || 'bin';
      const nameInput = $('#d-name');
      if (!nameInput.dataset.touched) nameInput.value = `decoded.${ext}`;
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
})();
