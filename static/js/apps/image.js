/* ==========================================================
   이미지 편집 — 한 화면에서 자르기 · 합치기 · 텍스트 · 펜 · 도형 · 모자이크.
   넣은 요소는 레이어 목록으로 보고 고치며, 저장할 때는 하나로 합친 최종 이미지만 만듭니다.
   용량 줄이기(해상도 유지)와 형식 변환(PNG · JPG · WebP · AVIF · GIF · TIFF · BMP · ICO · SVG)
   ========================================================== */
(() => {
  'use strict';
  const { $, $$ } = U;
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

  U.registerIcons({
    shapes: '<path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z"/><rect x="3" y="14" width="7" height="7" rx="1"/><circle cx="17.5" cy="17.5" r="3.5"/>',
    line: '<path d="M5 19 19 5"/>',
    'align-left': '<path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/>',
    'align-center': '<path d="M17 12H7"/><path d="M19 18H5"/><path d="M21 6H3"/>',
    'align-right': '<path d="M21 12H9"/><path d="M21 18H7"/><path d="M21 6H3"/>',
    'image-plus': '<path d="M16 5h6"/><path d="M19 2v6"/><path d="M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/><circle cx="9" cy="9" r="2"/>',
    'eye-off': '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
    shrink: '<path d="m15 15 6 6"/><path d="m15 9 6-6"/><path d="M21 16v5h-5"/><path d="M21 8V3h-5"/><path d="M3 16v5h5"/><path d="m3 21 6-6"/><path d="M3 8V3h5"/><path d="M9 9 3 3"/>',
    mosaic: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/><path d="M3.5 3.5h5.5v5.5H3.5z" fill="currentColor"/><path d="M9 9h6v6H9z" fill="currentColor"/><path d="M15 3.5h5.5V9H15z" fill="currentColor"/><path d="M3.5 15H9v5.5H3.5z" fill="currentColor"/><path d="M15 15h5.5v5.5H15z" fill="currentColor"/>',
  });

  /* ---------- 상수 ---------- */
  const FONTS = {
    sans: '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif',
    serif: '"Nanum Myeongjo", "AppleMyungjo", "Batang", "Noto Serif KR", serif',
    mono: 'ui-monospace, "D2Coding", Consolas, "Courier New", monospace',
  };
  const TEXT_BG = { none: null, white: '#ffffff', black: '#111111', dim: 'rgba(0, 0, 0, .55)' };
  const LH = 1.25;                 // 글자 줄 높이 배수
  const SEL = '#2f6bff';
  const MAX_SIDE = 16384;          // 캔버스 한 변 최대
  const MAX_PIXELS = 120e6;        // 캔버스 최대 픽셀 수
  const MAX_CSS = 24000;           // 확대 시 화면 표시 최대 크기(px)
  const M = 14;                    // 레이어 여백(px): 가장자리 손잡이도 잡을 수 있게 이미지보다 조금 넓게
  const TOOLS = ['select', 'crop', 'text', 'pen', 'shape', 'mosaic', 'merge', 'compress'];
  const KEYS = { v: 'select', c: 'crop', t: 'text', p: 'pen', u: 'shape', b: 'mosaic', m: 'merge', r: 'compress' };
  const SHAPES = ['rect', 'ellipse', 'arrow', 'line'];

  /* ---------- 요소 ---------- */
  const startEl = $('#img-start'), editorEl = $('#img-editor');
  const wrap = $('#img-wrap'), stage = $('#img-stage'), layer = $('#img-layer');
  const lctx = layer.getContext('2d');
  const ta = $('#img-text');
  const mergeBox = $('#merge-box'), mergeCv = $('#merge-preview'), mergeEmpty = $('#merge-empty');
  const trayEl = $('#img-tray'), infoEl = $('#img-info');
  const ui = {
    font: $('#st-font'), size: $('#st-size'), color: $('#st-color'), width: $('#st-width'), widthVal: $('#st-width-val'),
    hl: $('#st-hl'), bold: $('#st-bold'), bg: $('#st-bg'), fill: $('#st-fill'),
    opacity: $('#st-opacity'), opacityVal: $('#st-opacity-val'),
  };
  const mctx = document.createElement('canvas').getContext('2d'); // 글자 폭 측정용

  /* ---------- 상태 ---------- */
  let docs = [];             // 불러온 이미지(문서) 목록
  let cur = null;            // 현재 문서
  let uid = 0, oid = 1;
  let tool = 'select';
  let shapeKind = 'rect';
  let selectedId = null;
  let action = null;         // 진행 중인 포인터 동작
  let editing = null;        // 입력 중인 글자
  let styleBefore = null;    // 스타일 조작 시작 전 상태(되돌리기용)
  let crop = null;           // 자르기 영역(이미지 px)
  let zoom = { fit: true, k: 1 };
  let k = 1;                 // 화면 px / 이미지 px
  let lr = 1;                // 레이어 캔버스 해상도 배수
  let pendingSave = false;
  let stTouched = false;
  const st = { color: '#e5484d', width: 6, hl: false, font: 'sans', size: 48, bold: true, bg: 'none', align: 'left', fill: false, opacity: 100 };
  const merge = { dir: 'h', cols: 2, size: 'max', align: 0.5, gap: 0, pad: 0, bg: '#ffffff' };
  // 모자이크(가리기) 마지막 설정 — 다음 영역에 그대로 사용
  const mz = { mode: 'pixel', shape: 'rect', strength: 20, tint: '#18181b' };

  const makeCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const imgW = () => cur.base.width;
  const imgH = () => cur.base.height;
  const selected = () => (cur && cur.objects.find((o) => o.id === selectedId)) || null;
  // 캔버스를 보여 주는 도구인지 (합치기 · 용량 줄이기는 별도 화면)
  const onCanvas = () => tool !== 'merge' && tool !== 'compress';
  const clone = (v) => JSON.parse(JSON.stringify(v));

  // 캔버스 filter(blur) 지원 여부 — 없으면 축소·확대 방식으로 흐림
  const canFilter = (() => {
    try {
      const a = makeCanvas(5, 1), ga = a.getContext('2d');
      ga.fillStyle = '#000';
      ga.fillRect(2, 0, 1, 1);
      const b = makeCanvas(5, 1), gb = b.getContext('2d');
      if (typeof gb.filter !== 'string') return false;
      gb.filter = 'blur(1px)';
      gb.drawImage(a, 0, 0);
      return gb.getImageData(1, 0, 1, 1).data[3] > 0;
    } catch { return false; }
  })();

  // file: 원본 파일 (용량 줄이기에서 메타데이터만 빼거나 원본을 그대로 둘 때 사용), scaled: 너무 커서 줄여서 열었는지
  function newDoc(base, { name = 'image.png', type = 'image/png', size = null, file = null, scaled = false } = {}) {
    const d = {
      id: ++uid, name, base, origBase: base, file, scaled, objects: [], undo: [], redo: [],
      origType: type, origSize: size, include: true, version: 0, cp: null,
    };
    d.thumb = makeCanvas(1, 1);
    updateThumb(d);
    return d;
  }

  /* =========================================================
     여러 형식 열기 — 형식은 확장자가 아니라 파일 앞부분으로 판단
     (PNG · JPG · WebP · AVIF · GIF · BMP · ICO 는 브라우저가, SVG · TIFF 는 직접 처리)
     ========================================================= */
  const EXT_MIME = {
    png: 'image/png', apng: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', jpe: 'image/jpeg',
    webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', bmp: 'image/bmp', dib: 'image/bmp',
    ico: 'image/x-icon', cur: 'image/x-icon', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff',
    heic: 'image/heic', heif: 'image/heif', hif: 'image/heif',
  };
  const extOf = (name) => (/\.([a-z0-9]+)$/i.exec(name || '')?.[1] || '').toLowerCase();
  const isImageFile = (f) => (f.type || '').startsWith('image/') || !!EXT_MIME[extOf(f.name)];
  const openError = (msg) => Object.assign(new Error(msg), { userMessage: msg });

  async function sniffType(f) {
    const h = new Uint8Array(await f.slice(0, 1024).arrayBuffer());
    const s = (a, b) => String.fromCharCode(...h.subarray(a, b));
    if (h[0] === 0x89 && s(1, 4) === 'PNG') return 'image/png';
    if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return 'image/jpeg';
    if (s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP') return 'image/webp';
    if (s(0, 4) === 'GIF8') return 'image/gif';
    if (s(0, 2) === 'BM') return 'image/bmp';
    if (s(0, 4) === 'II*\0' || s(0, 4) === 'MM\0*') return 'image/tiff';
    if (h[0] === 0 && h[1] === 0 && (h[2] === 1 || h[2] === 2) && h[3] === 0 && (h[4] | h[5])) return 'image/x-icon';
    if (s(4, 8) === 'ftyp') {   // AVIF · HEIC (ISO BMFF)
      const end = Math.min(h.length, ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0);
      const brands = [s(8, 12)];
      for (let i = 16; i + 4 <= end; i += 4) brands.push(s(i, i + 4));
      if (brands.some((b) => b === 'avif' || b === 'avis')) return 'image/avif';
      if (brands.some((b) => /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(b))) return 'image/heic';
    }
    const text = new TextDecoder().decode(h).replace(/^\uFEFF/, '').trimStart();
    if (text.startsWith('<') && (/<svg[\s>]/i.test(text) || extOf(f.name) === 'svg' || f.type === 'image/svg+xml')) return 'image/svg+xml';
    return f.type || EXT_MIME[extOf(f.name)] || '';
  }

  /** File → { src(캔버스에 그릴 수 있는 것), w, h, type, note } */
  async function decodeImage(f) {
    const type = await sniffType(f);
    if (type === 'image/svg+xml') return decodeSvg(f);
    if (type === 'image/tiff') {
      try { return { ...(await decodeTiff(f)), type }; } catch (err) {
        // 직접 못 여는 TIFF(JPEG 압축 등)는 브라우저에 한 번 더 맡겨 봄 (Safari 는 엶)
        try { const img = await U.loadImage(f); return { src: img, w: img.naturalWidth, h: img.naturalHeight, type }; } catch { throw err; }
      }
    }
    let img;
    try {
      img = await U.loadImage(!type || f.type === type ? f : new Blob([f], { type }));
    } catch {
      if (type === 'image/heic' || type === 'image/heif') throw openError('HEIC(아이폰 사진) 형식은 이 브라우저에서 열 수 없습니다 · 사진 앱에서 JPG로 내보낸 뒤 올려 주세요');
      throw openError('이 브라우저에서 열 수 없는 형식입니다');
    }
    let note = '';
    if (type === 'image/gif' && gifFrameCount(new Uint8Array(await f.arrayBuffer())) > 1) note = '움직이는 GIF는 첫 장면만 열어 편집합니다';
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, type, note };
  }

  /** GIF 장면 수 (2 이상이면 바로 멈춤) */
  function gifFrameCount(u8) {
    let p = 13, n = 0;
    if (u8[10] & 0x80) p += 3 << ((u8[10] & 7) + 1);
    const skipBlocks = () => { while (p < u8.length && u8[p]) p += u8[p] + 1; p++; };
    while (p < u8.length) {
      const b = u8[p++];
      if (b === 0x21) { p++; skipBlocks(); } else if (b === 0x2c) {
        if (++n > 1) return n;
        const pk = u8[p + 8];
        p += 9;
        if (pk & 0x80) p += 3 << ((pk & 7) + 1);
        p++;
        skipBlocks();
      } else break;
    }
    return n;
  }

  /** SVG → 그림. 크기가 없으면 viewBox 로 정하고, 아이콘처럼 작은 벡터는 긴 변 1024px 로 그림 */
  async function decodeSvg(f) {
    let text = (await f.text()).replace(/^\uFEFF/, '');
    if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/.test(text)) text = text.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    if (/\bxlink:/.test(text) && !/xmlns:xlink\s*=/.test(text)) text = text.replace(/<svg\b/i, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const svg = doc.documentElement;
    if (!svg || svg.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) throw openError('SVG 파일을 읽을 수 없습니다');
    const len = (v) => {
      const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in)?\s*$/i.exec(v || '');
      if (!m) return 0;
      const n = parseFloat(m[1]) * ({ px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }[(m[2] || 'px').toLowerCase()]);
      return n > 0 && Number.isFinite(n) ? n : 0;
    };
    const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const hasVB = vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0;
    let w = len(svg.getAttribute('width')), h = len(svg.getAttribute('height'));
    const sized = !!(w || h);
    const ratio = hasVB ? vb[2] / vb[3] : w && h ? w / h : 1;
    if (w && !h) h = w / ratio;
    if (h && !w) w = h * ratio;
    if (!w || !h) { if (hasVB) { w = vb[2]; h = vb[3]; } else { w = 1024; h = 1024; } }
    if (!hasVB) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    // 사진 한 장만 담은 SVG 는 그 크기 그대로, 아이콘처럼 작은 벡터는 긴 변 1024px 로 크게
    const rasterOnly = !!svg.querySelector('image') && !svg.querySelector('path, rect, circle, ellipse, line, polyline, polygon, text, use');
    const long = Math.max(w, h), small = !rasterOnly && long < (sized ? 256 : 512);
    const s = small ? 1024 / long : long > 8192 ? 8192 / long : 1;
    const W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(h * s));
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    let img;
    try {
      img = await U.loadImage(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' }));
    } catch { throw openError('이 SVG는 그릴 수 없습니다'); }
    return { src: img, w: W, h: H, type: 'image/svg+xml', note: s > 1 ? `작은 SVG라 ${W}×${H}px로 크게 그려서 엽니다` : '' };
  }

  /* ---------- TIFF 읽기 (첫 장 · 무압축 · LZW · Deflate · PackBits, 회색조 · RGB · 팔레트 · CMYK, 1~16비트) ---------- */
  async function decodeTiff(f) {
    const buf = await f.arrayBuffer(), dv = new DataView(buf), u8 = new Uint8Array(buf);
    const le = u8[0] === 0x49;
    const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
    const bad = (m = '이 TIFF 파일은 열 수 없습니다') => openError(m);
    if (u8.length < 16 || u16(2) !== 42) throw bad();
    const ifd = u32(4);
    if (ifd + 2 > u8.length) throw bad();
    const SZ = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 16: 8 };
    const tags = {};
    for (let i = 0, n = u16(ifd); i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > u8.length) break;
      const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), sz = SZ[type] || 1;
      const off = sz * cnt <= 4 ? e + 8 : u32(e + 8), vals = [];
      for (let j = 0, m = Math.min(cnt, 1 << 20); j < m; j++) {
        const o = off + j * sz;
        if (o + sz > u8.length) break;
        vals.push(type === 3 || type === 8 ? u16(o) : type === 4 || type === 9 ? u32(o) : type === 5 ? u32(o) / (u32(o + 4) || 1) : u8[o]);
      }
      tags[tag] = vals;
    }
    const g = (t, d) => (tags[t] && tags[t].length ? tags[t][0] : d);
    const W = g(256, 0), H = g(257, 0), comp = g(259, 1), photo = g(262, 1), spp = g(277, 1), bps = g(258, 1);
    const pred = g(317, 1), planar = g(284, 1), sfmt = g(339, 1), extra = g(338, 0), cmap = tags[320];
    if (!W || !H) throw bad();
    if (W * H > MAX_PIXELS) throw bad('TIFF 이미지가 너무 큽니다');
    if (![1, 5, 8, 32946, 32773].includes(comp)) throw bad('이 TIFF의 압축 방식(JPEG 등)은 이 브라우저에서 열 수 없습니다');
    const baseCh = { 0: 1, 1: 1, 2: 3, 3: 1, 5: 4 }[photo];
    if (!baseCh || (planar === 2 && spp > 1) || sfmt !== 1 || ![1, 2, 4, 8, 16].includes(bps) || spp < baseCh
      || (bps === 16 && photo === 3) || (bps < 8 && photo !== 0 && photo !== 1 && photo !== 3) || (photo === 3 && !cmap)) {
      throw bad('이 TIFF 형식은 지원하지 않습니다');
    }
    const tiled = !!tags[322];
    const tw = tiled ? g(322) : W, th = tiled ? g(323) : Math.min(g(278, H) || H, H);
    const offs = tags[tiled ? 324 : 273] || [], cnts = tags[tiled ? 325 : 279] || [];
    if (!offs.length) throw bad();
    const rowBytes = Math.ceil((tw * spp * bps) / 8), need = rowBytes * th, across = Math.ceil(W / tw);
    const maxv = (1 << Math.min(bps, 8)) - 1, nc = 1 << bps;
    const alpha = spp > baseCh && (extra === 1 || extra === 2), assoc = extra === 1;
    const out = new ImageData(W, H), o8 = out.data;
    for (let k = 0; k < offs.length; k++) {
      const x0 = tiled ? (k % across) * tw : 0, y0 = tiled ? Math.floor(k / across) * th : k * th;
      if (y0 >= H) break;
      let data = u8.subarray(offs[k], Math.min(u8.length, offs[k] + (cnts[k] ?? u8.length)));
      if (comp === 5) data = lzwTiffDecode(data, need);
      else if (comp === 8 || comp === 32946) data = await inflateZ(data);
      else if (comp === 32773) data = unpackBits(data, need);
      else data = data.slice(0, need);
      if (pred === 2) undoPredictor(data, tw, th, spp, bps, rowBytes, le);
      const get = bps === 8 ? (row, i) => data[row + i]
        : bps === 16 ? (row, i) => data[row + i * 2 + (le ? 1 : 0)]
          : (row, i) => { const bit = i * bps; return (data[row + (bit >> 3)] >> (8 - bps - (bit & 7))) & (nc - 1); };
      const sc = (v) => (bps >= 8 ? v : Math.round((v * 255) / maxv));
      for (let y = 0; y < th && y0 + y < H; y++) {
        const row = y * rowBytes;
        for (let x = 0; x < tw && x0 + x < W; x++) {
          const b0 = x * spp, o = ((y0 + y) * W + x0 + x) * 4;
          let r, gg, b, a = alpha ? sc(get(row, b0 + baseCh)) : 255;
          if (photo === 2) { r = get(row, b0); gg = get(row, b0 + 1); b = get(row, b0 + 2); }
          else if (photo === 3) { const i = get(row, b0); r = cmap[i] >> 8; gg = cmap[i + nc] >> 8; b = cmap[i + 2 * nc] >> 8; }
          else if (photo === 5) {
            const K = 255 - get(row, b0 + 3);
            r = ((255 - get(row, b0)) * K) / 255; gg = ((255 - get(row, b0 + 1)) * K) / 255; b = ((255 - get(row, b0 + 2)) * K) / 255;
          } else { r = gg = b = photo === 0 ? 255 - sc(get(row, b0)) : sc(get(row, b0)); }
          if (assoc && a && a < 255) { r = (r * 255) / a; gg = (gg * 255) / a; b = (b * 255) / a; }
          o8[o] = r; o8[o + 1] = gg; o8[o + 2] = b; o8[o + 3] = a;
        }
      }
    }
    const c = makeCanvas(W, H);
    c.getContext('2d').putImageData(out, 0, 0);
    return { src: c, w: W, h: H };
  }
  function lzwTiffDecode(src, need) {
    if (src[0] === 0 && (src[1] & 1)) throw openError('오래된 방식의 TIFF LZW 압축은 지원하지 않습니다');
    const out = new Uint8Array(need), pre = new Int16Array(4096), suf = new Uint8Array(4096), len = new Uint16Array(4096), first = new Uint8Array(4096);
    for (let i = 0; i < 256; i++) { pre[i] = -1; suf[i] = i; len[i] = 1; first[i] = i; }
    const total = src.length * 8;
    let pos = 0, width = 9, next = 258, old = -1, op = 0;
    const emit = (code) => {
      let c = code;
      for (let i = len[code] - 1; i >= 0; i--) { if (op + i < need) out[op + i] = suf[c]; c = pre[c]; }
      op += len[code];
    };
    while (op < need && pos + width <= total) {
      const byte = pos >> 3, sh = pos & 7;
      const code = ((((src[byte] << 16) | ((src[byte + 1] || 0) << 8) | (src[byte + 2] || 0)) >>> (24 - sh - width)) & ((1 << width) - 1));
      pos += width;
      if (code === 257) break;
      if (code === 256) { width = 9; next = 258; old = -1; continue; }
      if (old < 0) { if (code > 255) break; emit(code); old = code; continue; }
      if (code < next) {
        emit(code);
        if (next < 4096) { pre[next] = old; suf[next] = first[code]; len[next] = len[old] + 1; first[next] = first[old]; next++; }
      } else if (code === next && next < 4096) {
        pre[next] = old; suf[next] = first[old]; len[next] = len[old] + 1; first[next] = first[old]; next++;
        emit(code);
      } else break;
      old = code;
      if (next + 1 >= 1 << width && width < 12) width++;   // TIFF 는 한 칸 일찍 코드 길이를 늘림
    }
    return out;
  }
  function unpackBits(src, need) {
    const out = new Uint8Array(need);
    let i = 0, o = 0;
    while (i < src.length && o < need) {
      const n = (src[i++] << 24) >> 24;
      if (n >= 0) { for (let k = 0; k <= n && o < need; k++) out[o++] = src[i++]; }
      else if (n !== -128) { const v = src[i++]; for (let k = 0; k < 1 - n && o < need; k++) out[o++] = v; }
    }
    return out;
  }
  async function inflateZ(u8) {
    if (typeof DecompressionStream !== 'function') throw openError('이 브라우저에서는 이 TIFF를 열 수 없습니다');
    const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  function undoPredictor(d, w, h, spp, bps, rowBytes, le) {
    for (let y = 0; y < h; y++) {
      const r = y * rowBytes;
      if (r + rowBytes > d.length) break;
      if (bps === 8) { for (let i = spp; i < w * spp; i++) d[r + i] = (d[r + i] + d[r + i - spp]) & 255; }
      else if (bps === 16) {
        const rd = (i) => (le ? d[r + i * 2] | (d[r + i * 2 + 1] << 8) : (d[r + i * 2] << 8) | d[r + i * 2 + 1]);
        for (let i = spp; i < w * spp; i++) {
          const v = (rd(i) + rd(i - spp)) & 0xffff;
          if (le) { d[r + i * 2] = v & 255; d[r + i * 2 + 1] = v >> 8; } else { d[r + i * 2] = v >> 8; d[r + i * 2 + 1] = v & 255; }
        }
      }
    }
  }

  /* =========================================================
     이미지 불러오기
     ========================================================= */
  const dz = U.dropzone('#img-drop', addFiles, { paste: true });

  async function addFiles(files) {
    const added = [];
    const totalBytes = files.reduce((a, f) => a + (f.size || 0), 0);
    // 여러 장이거나 큰 파일이면 진행 표시 (화면은 계속 쓸 수 있음)
    const prog = files.length > 1 || totalBytes > 8 * 1024 * 1024 ? U.progress('이미지 불러오기', { fraction: 0, label: `0/${files.length}장` }) : null;
    let i = 0;
    for (const f of files) {
      prog?.set(i / files.length, `${i + 1}/${files.length}장 · ${f.name || '이미지'}`);
      i++;
      await U.tick();
      try {
        const im = await decodeImage(f);
        let w = im.w, h = im.h;
        if (!w || !h) throw openError('이미지 크기를 알 수 없습니다');
        const s = Math.min(1, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_PIXELS / (w * h)));
        const scaled = s < 1;
        if (s < 1) { w = Math.round(w * s); h = Math.round(h * s); U.toast(`${f.name}: 너무 커서 ${w}×${h}로 줄여서 열었습니다`); }
        const c = makeCanvas(w, h);
        const g = c.getContext('2d');
        g.drawImage(im.src, 0, 0, w, h);
        try { g.getImageData(0, 0, 1, 1); } catch { throw openError('이 이미지는 편집할 수 없습니다 (외부 요소 포함)'); }
        if (im.note) U.toast(`${f.name}: ${im.note}`);
        added.push(newDoc(c, { name: f.name || 'image.png', type: im.type || f.type, size: f.size, file: f, scaled }));
      } catch (err) {
        U.toast(`${f.name || '이미지'}: ${err?.userMessage || '열 수 없는 이미지입니다'}`, 'error', 4600);
      }
    }
    if (prog) { if (added.length) prog.done(`${added.length}장 열었습니다`); else prog.fail('열 수 있는 이미지가 없습니다'); }
    if (added.length) openDocs(added);
  }

  function openDocs(added) {
    if (editing) commitText();
    docs.push(...added);
    if (!stTouched) defaultsFor(added[0]);
    const first = editorEl.hidden;
    if (first) { startEl.hidden = true; editorEl.hidden = false; }
    if (tool === 'merge' && !first) { renderTray(); renderMerge(); }
    else if (tool === 'compress' && !first) { renderTray(); runCompress(); }
    else switchDoc(added[0]);
    if (first) setTool(tool, { force: true });
    if (pendingSave) { pendingSave = false; openSave(); }
  }

  $('#blank-make').addEventListener('click', () => {
    const w = clamp(Math.round(U.num($('#blank-w').value)) || 1200, 16, 8000);
    const h = clamp(Math.round(U.num($('#blank-h').value)) || 800, 16, 8000);
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    openDocs([newDoc(c, { name: 'canvas.png' })]);
  });

  $('#img-add').addEventListener('click', () => dz.open());

  // 편집 중에도 캔버스 영역에 파일을 끌어다 놓으면 추가
  ['dragenter', 'dragover'].forEach((ev) => wrap.addEventListener(ev, (e) => {
    if (Array.from(e.dataTransfer?.types || []).includes('Files')) { e.preventDefault(); wrap.classList.add('is-drop'); }
  }));
  ['dragleave', 'drop'].forEach((ev) => wrap.addEventListener(ev, () => wrap.classList.remove('is-drop')));
  wrap.addEventListener('drop', (e) => {
    const files = Array.from(e.dataTransfer?.files || []).filter(isImageFile);
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  });

  // 처음 연 이미지 크기에 맞춰 굵기 · 글자 크기 기본값
  function defaultsFor(d) {
    const m = Math.min(d.base.width, d.base.height);
    st.width = clamp(Math.round(m / 150), 2, 60);
    st.size = clamp(Math.round(m / 12), 14, 400);
    syncUiFromSt();
  }

  /* =========================================================
     문서 전환 · 화면 배치
     ========================================================= */
  function switchDoc(d) {
    if (editing) commitText();
    finishAction();
    cur = d;
    selectedId = null;
    mountBase();
    resetCrop();
    zoom = { fit: true, k: 1 };
    layout();
    renderTray();
    updateInfo();
    syncButtons();
    refreshOpts();
  }

  function mountBase() {
    const old = stage.querySelector('canvas.img-base');
    if (old === cur.base) return;
    old?.remove();
    cur.base.classList.add('img-base');
    stage.insertBefore(cur.base, layer);
  }

  function layout() {
    if (!cur || !onCanvas()) return;
    const w = imgW(), h = imgH();
    if (zoom.fit) {
      const aw = Math.max(80, wrap.clientWidth - 34), ah = Math.max(120, wrap.clientHeight - 34);
      k = Math.min(1, aw / w, ah / h);
    } else k = zoom.k;
    k = Math.min(k, MAX_CSS / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    k = cw / w;
    stage.style.width = cw + 'px';
    stage.style.height = ch + 'px';
    cur.base.style.width = cw + 'px';
    cur.base.style.height = ch + 'px';
    cur.base.style.imageRendering = k >= 2 ? 'pixelated' : '';
    lr = Math.min(window.devicePixelRatio || 1, 8192 / (cw + M * 2), 8192 / (ch + M * 2));
    layer.width = Math.max(1, Math.round((cw + M * 2) * lr));
    layer.height = Math.max(1, Math.round((ch + M * 2) * lr));
    layer.style.width = cw + M * 2 + 'px';
    layer.style.height = ch + M * 2 + 'px';
    layer.style.left = layer.style.top = -M + 'px';
    $('#zoom-label').textContent = `${Math.round(k * 100)}%`;
    placeEditor();
    render();
  }
  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => { if (tool === 'merge') renderMerge(); else if (zoom.fit) layout(); });
  });

  // 확대 · 축소 (화면 가운데 기준 유지)
  function setZoom(nk) {
    if (!cur || !onCanvas()) return;
    const cx = (wrap.scrollLeft + wrap.clientWidth / 2) / k, cy = (wrap.scrollTop + wrap.clientHeight / 2) / k;
    zoom = { fit: false, k: clamp(nk, 0.02, 16) };
    layout();
    wrap.scrollLeft = cx * k - wrap.clientWidth / 2;
    wrap.scrollTop = cy * k - wrap.clientHeight / 2;
  }
  const STEPS = [0.05, 0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
  $('#zoom-in').addEventListener('click', () => setZoom(STEPS.find((s) => s > k + 1e-3) ?? k * 1.25));
  $('#zoom-out').addEventListener('click', () => setZoom([...STEPS].reverse().find((s) => s < k - 1e-3) ?? k / 1.25));
  $('#zoom-label').addEventListener('click', () => setZoom(1));
  $('#zoom-fit').addEventListener('click', () => { zoom = { fit: true, k: 1 }; layout(); });
  wrap.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !cur || !onCanvas()) return;
    e.preventDefault();
    setZoom(k * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }, { passive: false });

  const toImg = (e) => {
    const r = layer.getBoundingClientRect();
    return { x: (e.clientX - r.left - M) / k, y: (e.clientY - r.top - M) / k };
  };

  function updateInfo() {
    if (!cur) { infoEl.textContent = ''; return; }
    const t = (cur.origType || '').replace('image/', '').replace('jpeg', 'jpg').replace('x-icon', 'ico').replace('vnd.microsoft.icon', 'ico').replace('svg+xml', 'svg').toUpperCase();
    const parts = [cur.name, `${imgW()} × ${imgH()}px`];
    if (cur.origSize) parts.push(`${t} ${U.fmtBytes(cur.origSize)}`);
    if (cur.undo.length) parts.push('편집됨');
    infoEl.textContent = parts.join(' · ');
  }

  /* =========================================================
     개체 그리기
     ========================================================= */
  const fontOf = (o) => `${o.bold ? 700 : 400} ${o.size}px ${FONTS[o.font] || FONTS.sans}`;
  const normRect = (o) => ({ x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1) });

  function textBox(o) {
    mctx.font = fontOf(o);
    const lines = o.text.split('\n');
    const widths = lines.map((l) => mctx.measureText(l).width);
    const pad = o.size * 0.25;
    const tw = Math.max(...widths, o.size * 0.3);
    return { lines, widths, pad, tw, w: tw + pad * 2, h: lines.length * o.size * LH + pad * 2 };
  }

  function drawObj(g, o, d, idx, q = 1) {
    if (o.type === 'mosaic') { drawMosaic(g, o, d, idx, q); return; }
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    switch (o.type) {
      case 'pen': {
        g.strokeStyle = g.fillStyle = o.color;
        g.lineWidth = o.width;
        if (o.hl) g.globalAlpha = 0.4;
        const pts = o.points;
        g.beginPath();
        if (pts.length === 1) {
          g.arc(pts[0].x, pts[0].y, o.width / 2, 0, Math.PI * 2);
          g.fill();
        } else {
          g.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length - 1; i++) {   // 중간점 곡선으로 부드럽게
            g.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
          }
          const last = pts[pts.length - 1];
          g.lineTo(last.x, last.y);
          g.stroke();
        }
        break;
      }
      case 'line':
      case 'arrow': {
        g.globalAlpha = opacityOf(o);
        g.strokeStyle = g.fillStyle = o.color;
        g.lineWidth = o.width;
        if (o.type === 'arrow') { arrowPath(g, o); g.fill(); break; }
        g.beginPath();
        g.moveTo(o.x1, o.y1);
        g.lineTo(o.x2, o.y2);
        g.stroke();
        break;
      }
      case 'rect':
      case 'ellipse': {
        g.globalAlpha = opacityOf(o);
        const b = normRect(o);
        g.beginPath();
        if (o.type === 'rect') g.rect(b.x, b.y, b.w, b.h);
        else g.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
        if (o.fill) { g.fillStyle = o.color; g.fill(); }
        else {
          g.strokeStyle = o.color;
          g.lineWidth = o.width;
          if (o.type === 'rect') g.lineJoin = 'miter';
          g.stroke();
        }
        break;
      }
      case 'text': {
        const m = textBox(o), lh = o.size * LH;
        const bg = TEXT_BG[o.bg];
        if (bg) {
          g.fillStyle = bg;
          g.beginPath();
          if (g.roundRect) g.roundRect(o.x, o.y, m.w, m.h, o.size * 0.18); else g.rect(o.x, o.y, m.w, m.h);
          g.fill();
        }
        g.font = fontOf(o);
        g.textBaseline = 'middle';
        g.fillStyle = o.color;
        const ax = o.align === 'center' ? o.x + m.pad + m.tw / 2 : o.align === 'right' ? o.x + m.pad + m.tw : o.x + m.pad;
        g.textAlign = o.align === 'center' || o.align === 'right' ? o.align : 'left';
        m.lines.forEach((l, i) => g.fillText(l, ax, o.y + m.pad + i * lh + lh / 2));
        break;
      }
    }
    g.restore();
  }
  const opacityOf = (o) => clamp(o.opacity ?? 100, 0, 100) / 100;
  /** 화살표: 몸통과 화살촉을 한 경로로 (반투명일 때 겹친 부분이 진해지지 않게) */
  function arrowPath(g, o) {
    const { x1, y1, x2, y2 } = o;
    const len = Math.hypot(x2 - x1, y2 - y1), ang = Math.atan2(y2 - y1, x2 - x1);
    const ca = Math.cos(ang), sa = Math.sin(ang), nx = -sa, ny = ca;
    const head = Math.min(len, Math.max(14, o.width * 3.5)), sp = Math.PI / 7;
    const back = head * Math.cos(sp), half = head * Math.sin(sp), r = o.width / 2;
    const bx = x2 - ca * back, by = y2 - sa * back;   // 화살촉 밑변 가운데
    g.beginPath();
    g.moveTo(x1 + nx * r, y1 + ny * r);
    g.lineTo(bx + nx * r, by + ny * r);
    g.lineTo(bx + nx * half, by + ny * half);
    g.lineTo(x2, y2);
    g.lineTo(bx - nx * half, by - ny * half);
    g.lineTo(bx - nx * r, by - ny * r);
    g.lineTo(x1 - nx * r, y1 - ny * r);
    g.arc(x1, y1, r, ang - Math.PI / 2, ang + Math.PI / 2, true);   // 시작점은 둥글게
    g.closePath();
  }
  /** 문서의 개체를 순서대로 그리기 (숨긴 레이어는 건너뜀). q: 화면 px / 이미지 px (모자이크 계산 해상도) */
  function drawObjects(g, d, { skipId = null, q = 1 } = {}) {
    d.objects.forEach((o, i) => { if (o.id !== skipId && !o.hidden) drawObj(g, o, d, i, q); });
  }

  /* ---------- 모자이크 · 흐림 · 채우기 (가리기 영역) ----------
     아래에 깔린 원본 + 그보다 아래 개체를 영역만큼 잘라 효과를 줍니다.
     화면에서는 화면 해상도(q)로, 저장할 때는 원본 해상도(q=1)로 계산하며
     모자이크 칸 격자는 이미지 px 기준이라 어떤 배율에서도 같은 모양입니다. */
  const mzBlock = (o) => Math.max(2, Math.round((o.strength / 100) * (o.ref || 1000) / 8));   // 모자이크 칸 크기(이미지 px)
  const mzBlur = (o) => Math.max(0.5, (o.strength / 100) * (o.ref || 1000) / 7);            // 흐림 반경(이미지 px)
  const baseIds = new WeakMap();
  let baseSeq = 0;
  const baseId = (c) => { if (!baseIds.has(c)) baseIds.set(c, ++baseSeq); return baseIds.get(c); };
  const mzCache = new WeakMap();   // 개체 → Map(q → { key, img })

  /** 이미지 영역(x,y,w,h — 이미지 안쪽)의 원본 + idx 아래 개체를 q 배율로 */
  function composite(d, idx, x, y, w, h, q) {
    const cw = Math.max(1, Math.round(w * q)), ch = Math.max(1, Math.round(h * q));
    const c = makeCanvas(cw, ch), g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(d.base, x, y, w, h, 0, 0, cw, ch);
    if (idx > 0) {
      g.setTransform(cw / w, 0, 0, ch / h, (-x * cw) / w, (-y * ch) / h);
      for (let i = 0; i < idx; i++) if (!d.objects[i].hidden) drawObj(g, d.objects[i], d, i, q);
    }
    return c;
  }

  /** 가장자리 늘이기로 여백(pad)을 붙인 영역 이미지 (흐림 경계가 어두워지지 않게) */
  function paddedSource(d, idx, x0, y0, w, h, pad, q) {
    const W = d.base.width, H = d.base.height;
    const px0 = x0 - pad, py0 = y0 - pad, pw = w + pad * 2, ph = h + pad * 2;
    const ix0 = Math.max(0, px0), iy0 = Math.max(0, py0), ix1 = Math.min(W, px0 + pw), iy1 = Math.min(H, py0 + ph);
    const comp = composite(d, idx, ix0, iy0, ix1 - ix0, iy1 - iy0, q);
    const P = makeCanvas(Math.max(1, Math.round(pw * q)), Math.max(1, Math.round(ph * q)));
    const g = P.getContext('2d');
    const L = (ix0 - px0) * q, T = (iy0 - py0) * q, cw = comp.width, ch = comp.height;
    const R = P.width - L - cw, B = P.height - T - ch;
    g.drawImage(comp, L, T);
    // 위 · 아래 · 왼쪽 · 오른쪽 · 모서리 늘이기
    if (L > 0) g.drawImage(comp, 0, 0, 1, ch, 0, T, L, ch);
    if (R > 0) g.drawImage(comp, cw - 1, 0, 1, ch, L + cw, T, R, ch);
    if (T > 0) g.drawImage(comp, 0, 0, cw, 1, L, 0, cw, T);
    if (B > 0) g.drawImage(comp, 0, ch - 1, cw, 1, L, T + ch, cw, B);
    if (L > 0 && T > 0) g.drawImage(comp, 0, 0, 1, 1, 0, 0, L, T);
    if (R > 0 && T > 0) g.drawImage(comp, cw - 1, 0, 1, 1, L + cw, 0, R, T);
    if (L > 0 && B > 0) g.drawImage(comp, 0, ch - 1, 1, 1, 0, T + ch, L, B);
    if (R > 0 && B > 0) g.drawImage(comp, cw - 1, ch - 1, 1, 1, L + cw, T + ch, R, B);
    return P;
  }

  function mosaicImage(d, idx, o, x0, y0, w, h, q) {
    const below = idx > 0 ? JSON.stringify(d.objects.slice(0, idx)) : '';
    const key = [x0, y0, w, h, o.mode, o.mode === 'pixel' ? mzBlock(o) : mzBlur(o), baseId(d.base), below].join('|');
    const qk = q.toFixed(4);
    let per = mzCache.get(o);
    if (!per) { per = new Map(); mzCache.set(o, per); }
    const hit = per.get(qk);
    if (hit && hit.key === key) return hit.img;
    let img;
    if (o.mode === 'pixel') {
      const b = mzBlock(o);
      const nx = Math.max(1, Math.ceil(w / b)), ny = Math.max(1, Math.ceil(h / b));
      const src = composite(d, idx, x0, y0, w, h, Math.max(q, Math.min(1, (nx * 2) / w)));
      img = makeCanvas(nx, ny);
      const g = img.getContext('2d');
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, nx, ny);
    } else {
      const r = mzBlur(o), pad = Math.ceil(r * 3);
      const P = paddedSource(d, idx, x0, y0, w, h, pad, q);
      img = makeCanvas(Math.max(1, Math.round(w * q)), Math.max(1, Math.round(h * q)));
      const g = img.getContext('2d');
      const off = -pad * q;
      if (canFilter) {
        g.filter = `blur(${r * q}px)`;
        g.drawImage(P, off, off);
      } else {   // 축소했다 다시 키우는 방식
        const f = Math.max(1, r * q * 0.7);
        const sm = makeCanvas(Math.max(1, Math.round(P.width / f)), Math.max(1, Math.round(P.height / f)));
        const gs = sm.getContext('2d');
        gs.imageSmoothingQuality = 'high';
        gs.drawImage(P, 0, 0, sm.width, sm.height);
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(sm, off, off, P.width, P.height);
      }
    }
    per.set(qk, { key, img });
    if (per.size > 4) per.delete(per.keys().next().value);
    return img;
  }

  function drawMosaic(g, o, d, idx, q) {
    const R = normRect(o);
    if (R.w < 0.5 || R.h < 0.5) return;
    g.save();
    g.beginPath();
    if (o.shape === 'ellipse') g.ellipse(R.x + R.w / 2, R.y + R.h / 2, R.w / 2, R.h / 2, 0, 0, Math.PI * 2);
    else g.rect(R.x, R.y, R.w, R.h);
    if (o.mode === 'fill') {
      g.fillStyle = o.tint || '#000';
      g.fill();
    } else if (d) {
      g.clip();
      const W = d.base.width, H = d.base.height;
      const x0 = clamp(Math.floor(R.x), 0, W), y0 = clamp(Math.floor(R.y), 0, H);
      const x1 = clamp(Math.ceil(R.x + R.w), 0, W), y1 = clamp(Math.ceil(R.y + R.h), 0, H);
      if (x1 - x0 >= 1 && y1 - y0 >= 1) {
        const img = mosaicImage(d, idx, o, x0, y0, x1 - x0, y1 - y0, clamp(q, 0.02, 1));
        g.imageSmoothingEnabled = o.mode !== 'pixel';
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, x0, y0, x1 - x0, y1 - y0);
      }
    }
    g.restore();
  }

  function bbox(o) {
    if (o.type === 'pen') {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of o.points) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
      const r = o.width / 2;
      return { x: x0 - r, y: y0 - r, w: x1 - x0 + o.width, h: y1 - y0 + o.width };
    }
    if (o.type === 'text') { const m = textBox(o); return { x: o.x, y: o.y, w: m.w, h: m.h }; }
    if (o.type === 'mosaic') return normRect(o);
    const b = normRect(o);
    const r = o.fill && (o.type === 'rect' || o.type === 'ellipse') ? 0 : o.width / 2;
    return { x: b.x - r, y: b.y - r, w: b.w + r * 2, h: b.h + r * 2 };
  }

  // 문서를 임의의 위치 · 크기로 그리기 (미리보기 · 합치기 · 썸네일 · 저장 공용)
  function drawDocRect(g, d, x, y, w, h) {
    g.save();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.translate(x, y);
    g.scale(w / d.base.width, h / d.base.height);
    g.drawImage(d.base, 0, 0);
    drawObjects(g, d, { q: w / d.base.width });
    g.restore();
  }
  // 개체까지 합친 원본 크기 캔버스
  function flatten(d) {
    if (!d.objects.length) return d.base;
    const c = makeCanvas(d.base.width, d.base.height);
    const g = c.getContext('2d');
    g.drawImage(d.base, 0, 0);
    drawObjects(g, d);
    return c;
  }

  /* ---------- 레이어 렌더 ---------- */
  let raf = 0;
  const requestRender = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };

  function render() {
    if (!cur || !onCanvas()) return;
    const s = k * lr;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.clearRect(0, 0, layer.width, layer.height);
    lctx.setTransform(s, 0, 0, s, M * lr, M * lr);
    lctx.save();
    lctx.beginPath();
    lctx.rect(0, 0, imgW(), imgH());
    lctx.clip();
    drawObjects(lctx, cur, { skipId: editing?.id, q: s });
    lctx.restore();
    if (tool === 'crop') drawCrop();
    else drawSelection();
    renderLayers();
  }

  function handlesOf(o) {
    if (o.type === 'line' || o.type === 'arrow') return [{ id: 'p1', x: o.x1, y: o.y1 }, { id: 'p2', x: o.x2, y: o.y2 }];
    if (o.type === 'pen') return [];
    const b = o.type === 'text' ? bbox(o) : normRect(o);
    return [
      { id: 'tl', x: b.x, y: b.y }, { id: 'tr', x: b.x + b.w, y: b.y },
      { id: 'br', x: b.x + b.w, y: b.y + b.h }, { id: 'bl', x: b.x, y: b.y + b.h },
    ];
  }

  function drawSelection() {
    const o = selected();
    if (!o || (editing && editing.id === o.id)) return;
    const px = 1 / k, b = bbox(o), pad = 4 * px;
    const g = lctx;
    g.save();
    g.setLineDash([5 * px, 4 * px]);
    g.lineWidth = 1.5 * px;
    g.strokeStyle = SEL;
    if (o.type !== 'line' && o.type !== 'arrow') g.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
    g.setLineDash([]);
    for (const h of handlesOf(o)) {
      const r = 5 * px;
      g.beginPath();
      if (h.id.startsWith('p')) g.arc(h.x, h.y, r, 0, Math.PI * 2);
      else g.rect(h.x - r, h.y - r, r * 2, r * 2);
      g.fillStyle = '#fff';
      g.fill();
      g.lineWidth = 1.5 * px;
      g.strokeStyle = SEL;
      g.stroke();
    }
    g.restore();
  }

  /* =========================================================
     되돌리기 (문서별)
     ========================================================= */
  const snap = () => ({ base: cur.base, objects: clone(cur.objects) });
  function commit(before) {           // 변경 "전" 상태를 기록
    cur.undo.push(before);
    if (cur.undo.length > 60) cur.undo.shift();
    cur.redo = [];
    changed();
  }
  let changeTimer = 0;
  function changed() {
    cur.version++;
    syncButtons();
    // 레이어 목록은 지금 하던 변경이 끝난 뒤(같은 작업 안의 수정까지 반영해서) 다시 그림
    layKey = '';
    queueMicrotask(() => renderLayers());
    clearTimeout(changeTimer);
    const d = cur;
    changeTimer = setTimeout(() => { updateThumb(d); updateInfo(); }, 150);
  }
  function restore(s) {
    const sizeChanged = s.base.width !== cur.base.width || s.base.height !== cur.base.height;
    cur.base = s.base;
    cur.objects = s.objects;
    if (!selected()) selectedId = null;
    mountBase();
    if (sizeChanged || tool === 'crop') resetCrop();
    layout();
    refreshOpts();
    changed();
  }
  function undo() {
    if (editing) cancelEdit();
    finishAction();
    if (!cur?.undo.length) return;
    cur.redo.push(snap());
    restore(cur.undo.pop());
  }
  function redo() {
    if (editing) cancelEdit();
    finishAction();
    if (!cur?.redo.length) return;
    cur.undo.push(snap());
    restore(cur.redo.pop());
  }
  function syncButtons() {
    $('#img-undo').disabled = !cur?.undo.length;
    $('#img-redo').disabled = !cur?.redo.length;
  }
  $('#img-undo').addEventListener('click', undo);
  $('#img-redo').addEventListener('click', redo);

  /* =========================================================
     선택 · 이동 · 크기 조절
     ========================================================= */
  function distSeg(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
    const t = len2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }
  function hitObj(o, p, tol) {
    if (o.type === 'pen') {
      const r = tol + o.width / 2;
      return o.points.some((q, j) => (j === 0 ? Math.hypot(p.x - q.x, p.y - q.y) : distSeg(p, o.points[j - 1], q)) <= r);
    }
    if (o.type === 'line' || o.type === 'arrow') return distSeg(p, { x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 }) <= tol + o.width / 2;
    const b = bbox(o);
    return p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol;
  }
  function hitTest(p, filter = () => true) {
    const tol = 8 / k;
    for (let i = cur.objects.length - 1; i >= 0; i--) {
      const o = cur.objects[i];
      if (!o.hidden && filter(o) && hitObj(o, p, tol)) return o;
    }
    return null;
  }
  function hitHandle(p) {
    const o = selected();
    if (!o) return null;
    const tol = 9 / k;
    return handlesOf(o).find((h) => Math.abs(h.x - p.x) <= tol && Math.abs(h.y - p.y) <= tol) || null;
  }
  function translate(o, dx, dy) {
    if (o.points) o.points.forEach((q) => { q.x += dx; q.y += dy; });
    else if (o.type === 'text') { o.x += dx; o.y += dy; }
    else { o.x1 += dx; o.y1 += dy; o.x2 += dx; o.y2 += dy; }
  }
  const isShape = (o) => o && ['rect', 'ellipse', 'arrow', 'line'].includes(o.type);
  // 현재 도구에서 손잡이로 크기를 바꿀 수 있는 개체인지
  const canResize = (o) => o && (tool === 'select' || (tool === 'text' && o.type === 'text') || (tool === 'shape' && isShape(o)) || (tool === 'mosaic' && o.type === 'mosaic'));

  function resizeTo(a, p, shift) {
    const o = a.obj, s0 = a.start;
    if (o.type === 'text') {
      const dist = Math.hypot(p.x - a.anchor.x, p.y - a.anchor.y);
      o.size = clamp(Math.round(s0.size * (dist / a.d0)), 4, 4000);
      const m = textBox(o);
      o.x = a.handle.includes('l') ? a.anchor.x - m.w : a.anchor.x;
      o.y = a.handle.includes('t') ? a.anchor.y - m.h : a.anchor.y;
    } else if (o.type === 'line' || o.type === 'arrow') {
      if (a.handle === 'p1') { o.x1 = p.x; o.y1 = p.y; } else { o.x2 = p.x; o.y2 = p.y; }
    } else {
      let { x, y } = p;
      if (shift) {   // 정사각형 · 정원
        const dx = x - a.anchor.x, dy = y - a.anchor.y, d = Math.max(Math.abs(dx), Math.abs(dy));
        x = a.anchor.x + Math.sign(dx || 1) * d;
        y = a.anchor.y + Math.sign(dy || 1) * d;
      }
      o.x1 = a.anchor.x; o.y1 = a.anchor.y; o.x2 = x; o.y2 = y;
    }
  }

  /* =========================================================
     포인터
     ========================================================= */
  layer.addEventListener('pointerdown', (e) => {
    if (!cur || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    if (editing) { commitText(); return; }   // 입력 중 바깥 클릭 → 확정
    const p = toImg(e);
    if (tool === 'crop') { cropDown(e, p); return; }

    // 선택한 개체의 손잡이
    const sel = selected();
    const h = canResize(sel) ? hitHandle(p) : null;
    if (h) {
      layer.setPointerCapture(e.pointerId);
      const a = { kind: 'resize', obj: sel, handle: h.id, before: snap(), committed: false, start: clone(sel) };
      if (sel.type === 'text') {
        const b = bbox(sel);
        a.anchor = { x: h.id.includes('l') ? b.x + b.w : b.x, y: h.id.includes('t') ? b.y + b.h : b.y };
        a.d0 = Math.max(1, Math.hypot(h.x - a.anchor.x, h.y - a.anchor.y));
      } else if (sel.type !== 'line' && sel.type !== 'arrow') {
        const b = normRect(sel);
        a.anchor = { x: h.id.includes('l') ? b.x + b.w : b.x, y: h.id.includes('t') ? b.y + b.h : b.y };
      }
      action = a;
      return;
    }

    if (tool === 'select' || tool === 'text' || tool === 'mosaic') {
      const only = tool === 'text' ? 'text' : tool === 'mosaic' ? 'mosaic' : null;
      const o = hitTest(p, only ? (x) => x.type === only : undefined);
      if (o) {
        selectedId = o.id;
        layer.setPointerCapture(e.pointerId);
        action = { kind: 'move', obj: o, last: p, before: snap(), committed: false };
        syncUiFrom(o);
        refreshOpts();
        render();
        return;
      }
      if (tool === 'text') { startEdit(null, p); return; }
      if (tool === 'select') {
        selectedId = null;
        refreshOpts();
        render();
        return;
      }
    }

    layer.setPointerCapture(e.pointerId);
    const before = snap();
    if (tool === 'pen') {
      selectedId = null;
      const o = { id: oid++, type: 'pen', color: st.color, width: st.width, hl: st.hl, points: [p] };
      cur.objects.push(o);
      action = { kind: 'draw', obj: o, before };
    } else if (tool === 'shape') {
      const o = { id: oid++, type: shapeKind, color: st.color, width: st.width, fill: st.fill, opacity: st.opacity, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      cur.objects.push(o);
      action = { kind: 'shape', obj: o, before, committed: false };
    } else if (tool === 'mosaic') {
      selectedId = null;
      const o = {
        id: oid++, type: 'mosaic', mode: mz.mode, shape: mz.shape, strength: mz.strength, tint: mz.tint,
        ref: Math.min(imgW(), imgH()), x1: p.x, y1: p.y, x2: p.x, y2: p.y,
      };
      cur.objects.push(o);
      action = { kind: 'shape', obj: o, before, committed: false };
    }
    refreshOpts();
    render();
  });

  layer.addEventListener('pointermove', (e) => {
    if (!cur) return;
    if (!action) { updateCursor(toImg(e)); return; }
    if (action.kind.startsWith('crop')) { cropMove(toImg(e)); return; }
    const o = action.obj;
    if (action.kind === 'draw') {
      const evs = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      (evs.length ? evs : [e]).forEach((ev) => o.points.push(toImg(ev)));
    } else if (action.kind === 'move') {
      const p = toImg(e);
      const dx = p.x - action.last.x, dy = p.y - action.last.y;
      if (!dx && !dy) return;
      if (!action.committed) { commit(action.before); action.committed = true; }
      translate(o, dx, dy);
      action.last = p;
    } else if (action.kind === 'resize') {
      if (!action.committed) { commit(action.before); action.committed = true; }
      resizeTo(action, toImg(e), e.shiftKey);
    } else if (action.kind === 'shape') {
      let { x, y } = toImg(e);
      if (e.shiftKey) {
        const dx = x - o.x1, dy = y - o.y1;
        if (o.type === 'line' || o.type === 'arrow') {       // 45° 단위로 고정
          const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy);
          x = o.x1 + len * Math.cos(ang); y = o.y1 + len * Math.sin(ang);
        } else {
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          x = o.x1 + Math.sign(dx || 1) * d; y = o.y1 + Math.sign(dy || 1) * d;
        }
      }
      o.x2 = x; o.y2 = y;
      if (!action.committed && Math.hypot(o.x2 - o.x1, o.y2 - o.y1) > 3 / k) { commit(action.before); action.committed = true; }
    }
    requestRender();
  });

  function finishAction() {
    if (!action) return;
    const a = action;
    action = null;
    if (a.kind === 'shape') {
      if (!a.committed) cur.objects = cur.objects.filter((x) => x !== a.obj);   // 단순 클릭은 버림
      else { selectedId = a.obj.id; refreshOpts(); }
    } else if (a.kind === 'draw') {
      commit(a.before);
    } else if (a.kind === 'resize' && a.obj.type === 'text') {
      st.size = a.obj.size;
      syncUiFrom(a.obj);
    }
    render();
  }
  layer.addEventListener('pointerup', finishAction);
  layer.addEventListener('pointercancel', finishAction);

  layer.addEventListener('dblclick', (e) => {
    if (!cur || (tool !== 'select' && tool !== 'text')) return;
    const o = hitTest(toImg(e), (x) => x.type === 'text');
    if (o) startEdit(o);
  });

  const RESIZE_CURSOR = { tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize', p1: 'crosshair', p2: 'crosshair' };
  const CROP_CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
  function updateCursor(p) {
    let c = 'crosshair';
    if (tool === 'crop') {
      const h = cropHandleAt(p);
      c = h ? CROP_CURSOR[h] : inCrop(p) ? 'move' : 'crosshair';
    } else {
      const h = canResize(selected()) ? hitHandle(p) : null;
      if (h) c = RESIZE_CURSOR[h.id];
      else if (tool === 'select') c = hitTest(p) ? 'move' : 'default';
      else if (tool === 'text') c = hitTest(p, (x) => x.type === 'text') ? 'move' : 'text';
      else if (tool === 'mosaic' && hitTest(p, (x) => x.type === 'mosaic')) c = 'move';
    }
    layer.style.cursor = c;
  }

  /* =========================================================
     글자 입력
     ========================================================= */
  function startEdit(obj, p) {
    if (obj) {
      editing = { id: obj.id, x: obj.x, y: obj.y, color: obj.color, size: obj.size, bold: obj.bold, font: obj.font, bg: obj.bg, align: obj.align };
      selectedId = obj.id;
      syncUiFrom(obj);
      ta.value = obj.text;
    } else {
      // 클릭한 곳이 첫 줄의 세로 가운데가 되도록
      const pad = st.size * 0.25;
      editing = { id: null, x: p.x - pad, y: p.y - pad - (st.size * LH) / 2, color: st.color, size: st.size, bold: st.bold, font: st.font, bg: st.bg, align: st.align };
      selectedId = null;
      ta.value = '';
    }
    ta.hidden = false;
    placeEditor();
    refreshOpts();
    render();
    const focusEnd = () => { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); };
    focusEnd();
    // 포인터 기본 동작이 포커스를 가져갔다면 다시 입력창으로
    setTimeout(() => { if (editing && document.activeElement !== ta) focusEnd(); }, 0);
  }

  function placeEditor() {
    if (!editing) return;
    const ed = editing;
    const pad = ed.size * 0.25 * k;
    ta.style.left = ed.x * k + 'px';
    ta.style.top = ed.y * k + 'px';
    ta.style.font = `${ed.bold ? 700 : 400} ${ed.size * k}px/${LH} ${FONTS[ed.font] || FONTS.sans}`;
    ta.style.padding = pad + 'px';
    ta.style.color = ed.color;
    ta.style.background = TEXT_BG[ed.bg] || 'rgba(255, 255, 255, .25)';
    ta.style.borderRadius = ed.size * 0.18 * k + 'px';
    ta.style.textAlign = ed.align;
    autosize();
  }
  function autosize() {
    const fs = parseFloat(ta.style.fontSize) || 16;
    ta.style.width = '0px';
    ta.style.height = '0px';
    ta.style.width = Math.max(ta.scrollWidth + fs * 0.5, fs) + 'px';
    ta.style.height = ta.scrollHeight + 2 + 'px';
  }
  ta.addEventListener('input', autosize);
  ta.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing || e.keyCode === 229) return;   // 한글 조합 중
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitText(); }
    else if (e.key === 'Escape') { e.preventDefault(); commitText(); }
  });
  // 입력 중 캔버스 · 도구 막대 밖을 누르면 확정 (blur 로는 확정하지 않음: 색 고르기 등과 충돌)
  document.addEventListener('pointerdown', (e) => {
    if (!editing) return;
    const t = e.target;
    if (t === ta || t === layer || t.closest?.('.toolbar') || t.closest?.('.modal-backdrop')) return;
    commitText();
  }, true);

  function commitText() {
    if (!editing) return;
    const ed = editing;
    editing = null;
    const text = ta.value.replace(/\s+$/, '');
    ta.hidden = true;
    const props = { color: ed.color, size: ed.size, bold: ed.bold, font: ed.font, bg: ed.bg, align: ed.align };
    if (ed.id) {
      const o = cur.objects.find((x) => x.id === ed.id);
      if (o) {
        const changedAny = text !== o.text || Object.keys(props).some((key) => o[key] !== props[key]);
        if (!text.trim()) { commit(snap()); cur.objects = cur.objects.filter((x) => x !== o); selectedId = null; }
        else if (changedAny) { commit(snap()); Object.assign(o, props, { text }); }
      }
    } else if (text.trim()) {
      commit(snap());
      const o = { id: oid++, type: 'text', x: ed.x, y: ed.y, text, ...props };
      cur.objects.push(o);
      selectedId = o.id;
    }
    refreshOpts();
    render();
  }
  function cancelEdit() {
    if (!editing) return;
    editing = null;
    ta.hidden = true;
    render();
  }

  /* =========================================================
     개체 동작 · 스타일 옵션
     ========================================================= */
  function deleteSelected() {
    if (!selected()) return;
    commit(snap());
    cur.objects = cur.objects.filter((o) => o.id !== selectedId);
    selectedId = null;
    refreshOpts();
    render();
  }
  $('#obj-del').addEventListener('click', deleteSelected);
  $('#obj-dup').addEventListener('click', () => {
    const o = selected();
    if (!o) return;
    commit(snap());
    const c = { ...clone(o), id: oid++ };
    translate(c, 24 / k, 24 / k);
    cur.objects.push(c);
    selectedId = c.id;
    render();
  });
  $('#obj-front').addEventListener('click', () => {
    const o = selected();
    if (!o || cur.objects[cur.objects.length - 1] === o) return;
    commit(snap());
    cur.objects = cur.objects.filter((x) => x !== o).concat(o);
    render();
  });

  // 도구 · 선택 개체별로 보여줄 옵션
  const PROPS = {
    text: ['font', 'size', 'color', 'bold', 'bg', 'align'],
    pen: ['color', 'width', 'hl'],
    rect: ['color', 'width', 'fill', 'opacity'], ellipse: ['color', 'width', 'fill', 'opacity'],
    arrow: ['color', 'width', 'opacity'], line: ['color', 'width', 'opacity'],
  };
  // 가리기 옵션: 채우기면 색, 아니면 강도
  const mzKeys = (o) => ['mzmode', 'mzshape', o.mode === 'fill' ? 'mzcolor' : 'mzstrength'];
  const propsOf = (o) => (o.type === 'mosaic' ? mzKeys(o) : PROPS[o.type]);
  function refreshOpts() {
    $('#opt-style').hidden = tool === 'crop' || !onCanvas();
    $('#opt-crop').hidden = tool !== 'crop';
    $('#opt-merge').hidden = tool !== 'merge';
    $('#opt-compress').hidden = tool !== 'compress';
    const sel = selected();
    let keys = [];
    if (editing) keys = PROPS.text.slice();
    else if (tool === 'pen') keys = PROPS.pen.slice();
    else if (tool === 'text') keys = sel ? [...PROPS.text, 'actions'] : PROPS.text.slice();
    else if (tool === 'shape') {
      keys = ['shape', 'color', 'width', 'fill', 'opacity'];
      if (sel) keys = ['shape', ...PROPS[sel.type], 'actions'];
    } else if (tool === 'mosaic') keys = sel?.type === 'mosaic' ? [...mzKeys(sel), 'actions'] : mzKeys(mz);
    else if (tool === 'select') keys = sel ? [...propsOf(sel), 'actions'] : ['hint'];
    $$('#opt-style [data-opt]').forEach((el) => { el.hidden = !keys.includes(el.dataset.opt); });
  }

  function syncUiFromSt() {
    ui.font.value = st.font;
    ui.size.value = st.size;
    ui.color.value = st.color;
    ui.width.value = st.width;
    ui.widthVal.textContent = st.width;
    ui.hl.checked = st.hl;
    ui.bold.setAttribute('aria-pressed', String(st.bold));
    ui.bg.value = st.bg;
    ui.fill.checked = st.fill;
    ui.opacity.value = st.opacity;
    ui.opacityVal.textContent = `${st.opacity}%`;
    $$('#st-align button').forEach((b) => b.classList.toggle('active', b.dataset.v === st.align));
    $$('#st-swatches button').forEach((b) => b.classList.toggle('active', b.dataset.c.toLowerCase() === st.color.toLowerCase()));
    $$('#shape-kind button').forEach((b) => b.classList.toggle('active', b.dataset.v === shapeKind));
  }
  // 선택한 개체의 속성을 옵션 막대에 반영
  function syncUiFrom(o) {
    if (o.type === 'mosaic') { ['mode', 'shape', 'strength', 'tint'].forEach((key) => { mz[key] = o[key]; }); syncMzUi(); return; }
    ['color', 'font', 'size', 'bold', 'bg', 'align', 'fill', 'hl', 'opacity'].forEach((key) => { if (key in o) st[key] = o[key]; });
    if ('width' in o) st.width = o.width;
    syncUiFromSt();
  }

  const APPLIES = {
    color: () => true,
    width: (o) => o.type !== 'text',
    fill: (o) => o.type === 'rect' || o.type === 'ellipse',
    hl: (o) => o.type === 'pen',
    size: (o) => o.type === 'text', bold: (o) => o.type === 'text', font: (o) => o.type === 'text',
    bg: (o) => o.type === 'text', align: (o) => o.type === 'text',
    opacity: (o) => isShape(o),
  };
  // 옵션 변경 → 입력 중인 글자 / 선택한 개체에 바로 적용. final=true 면 되돌리기 기록 확정
  function setStyle(key, v, final = true) {
    st[key] = v;
    stTouched = true;
    syncUiFromSt();
    if (editing) {
      if (key in editing) { editing[key] = v; placeEditor(); }
      return;
    }
    const o = selected();
    if (o && APPLIES[key](o) && o[key] !== v) {
      if (!styleBefore) styleBefore = snap();
      o[key] = v;
      requestRender();
    }
    if (final && styleBefore) { commit(styleBefore); styleBefore = null; }
  }
  ui.font.addEventListener('change', () => setStyle('font', ui.font.value));
  ui.size.addEventListener('input', () => { const n = U.num(ui.size.value); if (n >= 4) setStyle('size', clamp(n, 4, 4000), false); });
  ui.size.addEventListener('change', () => { const n = U.num(ui.size.value); setStyle('size', clamp(n >= 4 ? n : st.size, 4, 4000)); });
  ui.color.addEventListener('input', () => setStyle('color', ui.color.value, false));
  ui.color.addEventListener('change', () => setStyle('color', ui.color.value));
  ui.width.addEventListener('input', () => setStyle('width', Number(ui.width.value), false));
  ui.width.addEventListener('change', () => setStyle('width', Number(ui.width.value)));
  ui.hl.addEventListener('change', () => setStyle('hl', ui.hl.checked));
  ui.fill.addEventListener('change', () => setStyle('fill', ui.fill.checked));
  ui.opacity.addEventListener('input', () => setStyle('opacity', Number(ui.opacity.value), false));
  ui.opacity.addEventListener('change', () => setStyle('opacity', Number(ui.opacity.value)));
  ui.bg.addEventListener('change', () => setStyle('bg', ui.bg.value));
  ui.bold.addEventListener('click', () => setStyle('bold', !st.bold));
  $('#st-align').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) setStyle('align', b.dataset.v); });
  $('#st-swatches').addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b) setStyle('color', b.dataset.c); });
  $$('#st-swatches button').forEach((b) => b.style.setProperty('--sw', b.dataset.c));
  /* ---------- 가리기(모자이크) 옵션 ---------- */
  const mzUi = { strength: $('#mz-strength'), strengthVal: $('#mz-strength-val'), color: $('#mz-color') };
  function syncMzUi() {
    $$('#mz-mode button').forEach((b) => b.classList.toggle('active', b.dataset.v === mz.mode));
    $$('#mz-shape button').forEach((b) => b.classList.toggle('active', b.dataset.v === mz.shape));
    mzUi.strength.value = mz.strength;
    mzUi.strengthVal.textContent = mz.strength;
    mzUi.color.value = mz.tint;
    $$('#mz-swatches button').forEach((b) => b.classList.toggle('active', b.dataset.c.toLowerCase() === mz.tint.toLowerCase()));
  }
  // 옵션 변경 → 선택한 가리기 영역에 바로 적용. final=true 면 되돌리기 기록 확정
  function setMz(key, v, final = true) {
    mz[key] = v;
    syncMzUi();
    const o = selected();
    if (o && o.type === 'mosaic' && o[key] !== v) {
      if (!styleBefore) styleBefore = snap();
      o[key] = v;
      requestRender();
    }
    if (final && styleBefore) { commit(styleBefore); styleBefore = null; }
    if (key === 'mode') refreshOpts();
  }
  $('#mz-mode').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) setMz('mode', b.dataset.v); });
  $('#mz-shape').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) setMz('shape', b.dataset.v); });
  mzUi.strength.addEventListener('input', () => setMz('strength', Number(mzUi.strength.value), false));
  mzUi.strength.addEventListener('change', () => setMz('strength', Number(mzUi.strength.value)));
  mzUi.color.addEventListener('input', () => setMz('tint', mzUi.color.value, false));
  mzUi.color.addEventListener('change', () => setMz('tint', mzUi.color.value));
  $('#mz-swatches').addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b) setMz('tint', b.dataset.c); });
  $$('#mz-swatches button').forEach((b) => b.style.setProperty('--sw', b.dataset.c));

  $('#shape-kind').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    shapeKind = b.dataset.v;
    syncUiFromSt();
  });

  /* =========================================================
     레이어 목록 — 위에 있을수록 앞 (포토샵처럼)
     ========================================================= */
  const layList = $('#lay-list'), layEmpty = $('#lay-empty'), layCount = $('#lay-count'), layBg = $('#lay-bg');
  const LAYER_ICON = { text: 'type', pen: 'pen', rect: 'square', ellipse: 'circle', arrow: 'move-up-right', line: 'line', mosaic: 'mosaic' };
  const SHAPE_NAME = { rect: '사각형', ellipse: '원', arrow: '화살표', line: '직선' };
  const MZ_NAME = { pixel: '모자이크', blur: '흐림', fill: '가리기' };
  const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : null);
  function layerName(o) {
    if (o.type === 'text') return o.text.split('\n').find((l) => l.trim())?.trim() || '텍스트';
    if (o.type === 'pen') return o.hl ? '형광펜' : '펜';
    if (o.type === 'mosaic') return MZ_NAME[o.mode] || '모자이크';
    return SHAPE_NAME[o.type] || '도형';
  }
  const layerColor = (o) => safeColor(o.type === 'mosaic' ? (o.mode === 'fill' ? o.tint : null) : o.color);

  let layKey = '';
  function renderLayers(force = false) {
    if (!cur) return;
    const key = `${cur.id}|${cur.version}|${selectedId}|${editing ? editing.id ?? 'new' : ''}`;
    if (!force && key === layKey) return;
    layKey = key;
    const objs = cur.objects;
    layCount.textContent = objs.length ? String(objs.length) : '';
    layEmpty.hidden = objs.length > 0;
    let html = '';
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i], c = layerColor(o), name = U.escapeHtml(layerName(o));
      const eye = o.hidden ? '보이기' : '숨기기';
      html += `<li class="lay-item${o.id === selectedId ? ' active' : ''}${o.hidden ? ' is-hidden' : ''}" data-idx="${i}" data-id="${o.id}" draggable="true" title="${name} · 누르면 선택, 끌어서 순서 바꾸기">
        <button type="button" class="lay-eye" data-act="eye" aria-label="${eye}" title="${eye}"><span data-icon="${o.hidden ? 'eye-off' : 'eye'}"></span></button>
        <span class="lay-ico${c ? '' : ' plain'}"${c ? ` style="--lc:${c}"` : ''} data-icon="${LAYER_ICON[o.type] || 'square'}"></span>
        <span class="lay-name">${name}</span>
        <button type="button" class="lay-del" data-act="del" aria-label="삭제" title="삭제"><span data-icon="trash"></span></button>
      </li>`;
    }
    layList.innerHTML = html;
    U.hydrateIcons(layList);
    layBg.classList.toggle('active', selectedId === null && !editing);
    // 원본 이미지 작은 그림
    const tb = $('#lay-bg-thumb');
    let tc = tb.firstChild;
    if (!tc) { tc = makeCanvas(1, 1); tb.appendChild(tc); }
    const dpr = window.devicePixelRatio || 1, S = Math.round(28 * dpr);
    const sc = Math.min(S / cur.base.width, S / cur.base.height);
    tc.width = Math.max(1, Math.round(cur.base.width * sc));
    tc.height = Math.max(1, Math.round(cur.base.height * sc));
    const tg = tc.getContext('2d');
    tg.imageSmoothingQuality = 'high';
    tg.drawImage(cur.base, 0, 0, tc.width, tc.height);
    tc.style.width = `${tc.width / dpr}px`;
    tc.style.height = `${tc.height / dpr}px`;
  }

  /** 레이어 목록에서 고른 개체 선택 — 지금 도구로 고칠 수 없는 개체면 선택 도구로 바꿈 */
  function selectObject(id) {
    if (editing) commitText();
    finishAction();
    let o = cur.objects.find((x) => x.id === id);
    if (!o) return;
    const fits = tool === 'select' || (tool === 'text' && o.type === 'text') || (tool === 'shape' && isShape(o)) || (tool === 'mosaic' && o.type === 'mosaic');
    if (!fits) setTool('select');
    o = cur.objects.find((x) => x.id === id);
    if (!o) return;
    selectedId = o.id;
    syncUiFrom(o);
    refreshOpts();
    render();
    revealObject(o);
  }
  // 확대해서 보고 있을 때 고른 개체가 화면 밖이면 그쪽으로 이동
  function revealObject(o) {
    const b = bbox(o);
    const sr = stage.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    const cx = sr.left - wr.left + wrap.scrollLeft + (b.x + b.w / 2) * k;
    const cy = sr.top - wr.top + wrap.scrollTop + (b.y + b.h / 2) * k;
    const { scrollLeft: x0, scrollTop: y0, clientWidth: vw, clientHeight: vh } = wrap;
    if (cx < x0 || cx > x0 + vw || cy < y0 || cy > y0 + vh) {
      wrap.scrollLeft = cx - vw / 2;
      wrap.scrollTop = cy - vh / 2;
    }
  }
  function toggleHidden(id) {
    if (editing) commitText();
    const o = cur.objects.find((x) => x.id === id);
    if (!o) return;
    const before = snap();
    o.hidden = !o.hidden;
    commit(before);
    render();
  }

  layList.addEventListener('click', (e) => {
    const it = e.target.closest('.lay-item');
    if (!it || !cur) return;
    const id = Number(it.dataset.id);
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'eye') toggleHidden(id);
    else if (act === 'del') {
      if (editing) commitText();
      selectedId = id;
      deleteSelected();
    } else selectObject(id);
  });
  layList.addEventListener('dblclick', (e) => {
    const it = e.target.closest('.lay-item');
    if (!it || !cur || e.target.closest('[data-act]')) return;
    const o = cur.objects.find((x) => x.id === Number(it.dataset.id));
    if (o?.type === 'text' && !o.hidden) {
      if (tool !== 'select' && tool !== 'text') setTool('text');
      startEdit(o);
    }
  });
  U.sortable(layList, (from, to) => {
    if (!cur) return;
    if (editing) commitText();
    const before = snap();
    U.moveItem(cur.objects, from, to);
    commit(before);
    render();
  });
  layBg.addEventListener('click', () => {
    if (!cur) return;
    if (editing) commitText();
    selectedId = null;
    refreshOpts();
    render();
  });

  /* =========================================================
     도구 전환
     ========================================================= */
  function setTool(t, { force = false } = {}) {
    if (!TOOLS.includes(t)) return;
    if (t === tool && !force) return;
    if (editing) commitText();
    finishAction();
    if (styleBefore && cur) { commit(styleBefore); styleBefore = null; }
    tool = t;
    $$('#img-tools [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    const sel = selected();
    if (t === 'pen' || t === 'crop' || !onCanvas()) selectedId = null;
    else if (t === 'text' && sel?.type !== 'text') selectedId = null;
    else if (t === 'shape' && !isShape(sel)) selectedId = null;
    else if (t === 'mosaic' && sel?.type !== 'mosaic') selectedId = null;
    editorEl.classList.toggle('is-merge', t === 'merge');
    editorEl.classList.toggle('is-compress', t === 'compress');
    stage.hidden = !onCanvas();
    mergeBox.hidden = t !== 'merge';
    cpBox.hidden = t !== 'compress';
    if (t !== 'compress') cpRun++;   // 진행 중인 용량 줄이기 중단
    $('#zoom-in').disabled = $('#zoom-out').disabled = $('#zoom-fit').disabled = !onCanvas();
    if (cur) {
      if (t === 'crop') resetCrop();
      refreshOpts();
      if (t === 'merge') renderMerge();
      else if (t === 'compress') runCompress();
      else layout();
      renderTray();
    }
    layer.style.cursor = t === 'select' ? 'default' : t === 'text' ? 'text' : 'crosshair';
    if (location.hash.slice(1) !== t) history.replaceState(null, '', `#${t}`);
  }
  $('#img-tools').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tool]');
    if (b) setTool(b.dataset.tool);
  });

  /* =========================================================
     자르기 · 회전 · 반전
     ========================================================= */
  const MIN_CROP = 2;
  const cropInputs = { x: $('#crop-x'), y: $('#crop-y'), w: $('#crop-w'), h: $('#crop-h') };
  function ratioValue() {
    const v = $('#crop-ratio').value;
    if (v === '0') return 0;
    if (v === 'orig') return cur ? imgW() / imgH() : 0;
    const [a, b = 1] = v.split('/').map(Number);
    return a / b;
  }
  function resetCrop() {
    if (!cur) return;
    const W = imgW(), H = imgH(), r = ratioValue();
    if (!r) crop = { x: 0, y: 0, w: W, h: H };
    else {
      let w = W, h = W / r;
      if (h > H) { h = H; w = H * r; }
      crop = { x: (W - w) / 2, y: (H - h) / 2, w, h };
    }
    syncCropInputs();
  }
  function syncCropInputs() {
    if (!crop) return;
    for (const key of ['x', 'y', 'w', 'h']) {
      if (document.activeElement !== cropInputs[key]) cropInputs[key].value = Math.round(crop[key]);
    }
  }
  const inCrop = (p) => crop && p.x >= crop.x && p.x <= crop.x + crop.w && p.y >= crop.y && p.y <= crop.y + crop.h;
  function cropHandles() {
    const { x, y, w, h } = crop;
    return [
      ['nw', x, y], ['n', x + w / 2, y], ['ne', x + w, y], ['e', x + w, y + h / 2],
      ['se', x + w, y + h], ['s', x + w / 2, y + h], ['sw', x, y + h], ['w', x, y + h / 2],
    ];
  }
  function cropHandleAt(p) {
    if (!crop) return null;
    const tol = 10 / k;
    const h = cropHandles().find(([, hx, hy]) => Math.abs(hx - p.x) <= tol && Math.abs(hy - p.y) <= tol);
    return h ? h[0] : null;
  }
  // 고정점(ax, ay)에서 포인터까지의 사각형 (방향 sx, sy). 비율 r 유지, 이미지 밖으로 나가지 않게.
  function cornerRect(ax, ay, p, r, sx, sy) {
    const W = imgW(), H = imgH();
    let w = Math.max(MIN_CROP, sx > 0 ? p.x - ax : ax - p.x);
    let h = Math.max(MIN_CROP, sy > 0 ? p.y - ay : ay - p.y);
    const maxW = sx > 0 ? W - ax : ax, maxH = sy > 0 ? H - ay : ay;
    if (r) {
      if (w / h > r) h = w / r; else w = h * r;
      const s = Math.min(1, maxW / w, maxH / h);
      w *= s; h *= s;
    } else { w = Math.min(w, maxW); h = Math.min(h, maxH); }
    return { x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, w, h };
  }
  function edgeRect(s, handle, p, r) {
    const W = imgW(), H = imgH();
    const out = { ...s };
    if (handle === 'e' || handle === 'w') {
      const sx = handle === 'e' ? 1 : -1, ax = sx > 0 ? s.x : s.x + s.w;
      let w = clamp(sx > 0 ? p.x - ax : ax - p.x, MIN_CROP, sx > 0 ? W - ax : ax);
      if (r) {
        const cy = s.y + s.h / 2, maxH = 2 * Math.min(cy, H - cy);
        let h = w / r;
        if (h > maxH) { h = maxH; w = h * r; }
        out.y = cy - h / 2; out.h = h;
      }
      out.w = w; out.x = sx > 0 ? ax : ax - w;
    } else {
      const sy = handle === 's' ? 1 : -1, ay = sy > 0 ? s.y : s.y + s.h;
      let h = clamp(sy > 0 ? p.y - ay : ay - p.y, MIN_CROP, sy > 0 ? H - ay : ay);
      if (r) {
        const cx = s.x + s.w / 2, maxW = 2 * Math.min(cx, W - cx);
        let w = h * r;
        if (w > maxW) { w = maxW; h = w / r; }
        out.x = cx - w / 2; out.w = w;
      }
      out.h = h; out.y = sy > 0 ? ay : ay - h;
    }
    return out;
  }
  function cropDown(e, p) {
    layer.setPointerCapture(e.pointerId);
    const h = cropHandleAt(p);
    if (h) action = { kind: 'crop-resize', handle: h, start: { ...crop } };
    else if (inCrop(p)) action = { kind: 'crop-move', start: { ...crop }, p0: p };
    else action = { kind: 'crop-new', p0: { x: clamp(p.x, 0, imgW()), y: clamp(p.y, 0, imgH()) } };
  }
  function cropMove(p) {
    const a = action, r = ratioValue(), W = imgW(), H = imgH();
    if (a.kind === 'crop-move') {
      crop.x = clamp(a.start.x + p.x - a.p0.x, 0, W - crop.w);
      crop.y = clamp(a.start.y + p.y - a.p0.y, 0, H - crop.h);
    } else if (a.kind === 'crop-resize') {
      const s = a.start, hd = a.handle;
      if (hd.length === 2) {
        const sx = hd.includes('e') ? 1 : -1, sy = hd.includes('s') ? 1 : -1;
        crop = cornerRect(sx > 0 ? s.x : s.x + s.w, sy > 0 ? s.y : s.y + s.h, p, r, sx, sy);
      } else crop = edgeRect(s, hd, p, r);
    } else {
      const sx = p.x >= a.p0.x ? 1 : -1, sy = p.y >= a.p0.y ? 1 : -1;
      crop = cornerRect(a.p0.x, a.p0.y, p, r, sx, sy);
    }
    syncCropInputs();
    requestRender();
  }
  function drawCrop() {
    if (!crop) return;
    const g = lctx, px = 1 / k, W = imgW(), H = imgH(), c = crop;
    g.save();
    g.fillStyle = 'rgba(15, 15, 20, .5)';
    g.beginPath();
    g.rect(0, 0, W, H);
    g.rect(c.x, c.y, c.w, c.h);
    g.fill('evenodd');
    g.strokeStyle = 'rgba(255, 255, 255, .55)';
    g.lineWidth = px;
    g.beginPath();
    for (let i = 1; i < 3; i++) {
      g.moveTo(c.x + (c.w * i) / 3, c.y); g.lineTo(c.x + (c.w * i) / 3, c.y + c.h);
      g.moveTo(c.x, c.y + (c.h * i) / 3); g.lineTo(c.x + c.w, c.y + (c.h * i) / 3);
    }
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5 * px;
    g.strokeRect(c.x, c.y, c.w, c.h);
    const r = 5 * px;
    for (const [, hx, hy] of cropHandles()) {
      g.fillStyle = '#fff';
      g.fillRect(hx - r, hy - r, r * 2, r * 2);
      g.strokeStyle = 'rgba(0, 0, 0, .35)';
      g.lineWidth = px;
      g.strokeRect(hx - r, hy - r, r * 2, r * 2);
    }
    g.restore();
  }
  $('#crop-ratio').addEventListener('change', () => { resetCrop(); render(); });
  Object.entries(cropInputs).forEach(([key, el]) => el.addEventListener('change', () => {
    if (!cur || !crop) return;
    const W = imgW(), H = imgH(), r = ratioValue();
    const v = Math.round(U.num(el.value));
    if (!Number.isFinite(v)) { syncCropInputs(); return; }
    const c = { ...crop };
    c[key] = v;
    if (r && key === 'w') c.h = c.w / r;
    if (r && key === 'h') c.w = c.h * r;
    c.w = clamp(c.w, MIN_CROP, W); c.h = clamp(c.h, MIN_CROP, H);
    if (r) { const s = Math.min(1, W / c.w, H / c.h); c.w *= s; c.h *= s; }
    c.x = clamp(c.x, 0, W - c.w); c.y = clamp(c.y, 0, H - c.h);
    crop = c;
    el.blur();
    syncCropInputs();
    render();
  }));
  $('#crop-reset').addEventListener('click', () => { resetCrop(); render(); });

  // 원본 이미지 바꾸기 (자르기 · 회전 · 반전). map: 옛 좌표 → 새 좌표
  function rasterOp(newBase, map) {
    if (editing) commitText();
    const before = snap();
    for (const o of cur.objects) {
      if (o.points) o.points = o.points.map(map);
      else if (o.type === 'text') {
        const b = bbox(o), c = map({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
        o.x = c.x - b.w / 2; o.y = c.y - b.h / 2;
      } else {
        const a = map({ x: o.x1, y: o.y1 }), b = map({ x: o.x2, y: o.y2 });
        o.x1 = a.x; o.y1 = a.y; o.x2 = b.x; o.y2 = b.y;
      }
    }
    cur.base = newBase;
    commit(before);
    mountBase();
    resetCrop();
    zoom = { fit: true, k: 1 };
    layout();
  }
  function applyCrop() {
    if (!cur || !crop) return;
    const x = Math.round(crop.x), y = Math.round(crop.y);
    const w = Math.max(1, Math.min(Math.round(crop.w), imgW() - x)), h = Math.max(1, Math.min(Math.round(crop.h), imgH() - y));
    if (x === 0 && y === 0 && w === imgW() && h === imgH()) { U.toast('캔버스에서 드래그해 자를 영역을 지정하세요'); return; }
    const c = makeCanvas(w, h);
    c.getContext('2d').drawImage(cur.base, -x, -y);
    rasterOp(c, (p) => ({ x: p.x - x, y: p.y - y }));
    U.toast(`${w} × ${h}px로 잘랐습니다`, 'ok');
  }
  function rotate(dir) {   // dir: 1 = 시계 방향
    if (!cur) return;
    const W = imgW(), H = imgH();
    const c = makeCanvas(H, W), g = c.getContext('2d');
    if (dir > 0) { g.translate(H, 0); g.rotate(Math.PI / 2); } else { g.translate(0, W); g.rotate(-Math.PI / 2); }
    g.drawImage(cur.base, 0, 0);
    rasterOp(c, dir > 0 ? (p) => ({ x: H - p.y, y: p.x }) : (p) => ({ x: p.y, y: W - p.x }));
  }
  function flip(horizontal) {
    if (!cur) return;
    const W = imgW(), H = imgH();
    const c = makeCanvas(W, H), g = c.getContext('2d');
    if (horizontal) { g.translate(W, 0); g.scale(-1, 1); } else { g.translate(0, H); g.scale(1, -1); }
    g.drawImage(cur.base, 0, 0);
    rasterOp(c, horizontal ? (p) => ({ x: W - p.x, y: p.y }) : (p) => ({ x: p.x, y: H - p.y }));
  }
  $('#crop-apply').addEventListener('click', applyCrop);
  $('#rot-left').addEventListener('click', () => rotate(-1));
  $('#rot-right').addEventListener('click', () => rotate(1));
  $('#flip-h').addEventListener('click', () => flip(true));
  $('#flip-v').addEventListener('click', () => flip(false));

  /* =========================================================
     이미지 목록 (트레이)
     ========================================================= */
  function updateThumb(d) {
    const dpr = window.devicePixelRatio || 1;
    const th = Math.round(58 * dpr);
    const tw = Math.max(1, Math.min(Math.round(120 * dpr), Math.round((d.base.width / d.base.height) * th)));
    const thh = Math.max(1, Math.min(th, Math.round(tw * d.base.height / d.base.width)));
    d.thumb.width = tw;
    d.thumb.height = thh;
    d.thumb.style.width = `${tw / dpr}px`;
    d.thumb.style.height = `${thh / dpr}px`;
    drawDocRect(d.thumb.getContext('2d'), d, 0, 0, tw, thh);
  }

  function renderTray() {
    trayEl.textContent = '';
    let n = 0;
    docs.forEach((d, i) => {
      const it = document.createElement('div');
      it.className = 'tray-item';
      it.classList.toggle('active', d === cur);
      it.classList.toggle('included', d.include);
      it.draggable = true;
      it.dataset.idx = String(i);
      it.title = `${d.name} · ${d.base.width}×${d.base.height}`;
      it.appendChild(d.thumb);
      it.insertAdjacentHTML('beforeend', `<span class="tray-check" data-icon="check"></span><span class="tray-num">${d.include ? ++n : ''}</span>
        <button type="button" class="tray-x" data-act="remove" aria-label="목록에서 빼기" title="목록에서 빼기"><span data-icon="x"></span></button>`);
      trayEl.appendChild(it);
    });
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'tray-add';
    add.title = '이미지 추가';
    add.setAttribute('aria-label', '이미지 추가');
    add.innerHTML = '<span data-icon="plus"></span>';
    add.addEventListener('click', () => dz.open());
    trayEl.appendChild(add);
    U.hydrateIcons(trayEl);
  }
  trayEl.addEventListener('click', (e) => {
    const it = e.target.closest('.tray-item');
    if (!it) return;
    const d = docs[Number(it.dataset.idx)];
    if (!d) return;
    if (e.target.closest('[data-act="remove"]')) { removeDoc(d); return; }
    if (tool === 'merge') { d.include = !d.include; renderTray(); renderMerge(); return; }
    if (d !== cur) switchDoc(d);
  });
  U.sortable(trayEl, (from, to) => {
    U.moveItem(docs, from, to);
    renderTray();
    if (tool === 'merge') renderMerge();
  });

  function removeDoc(d) {
    if (d.undo.length && !window.confirm(`"${d.name}"의 편집 내용이 사라집니다. 목록에서 뺄까요?`)) return;
    const i = docs.indexOf(d);
    docs.splice(i, 1);
    if (!docs.length) {
      if (editing) cancelEdit();
      cur = null;
      stage.querySelector('canvas.img-base')?.remove();
      editorEl.hidden = true;
      startEl.hidden = false;
      return;
    }
    if (d === cur) switchDoc(docs[Math.min(i, docs.length - 1)]);
    else renderTray();
    if (tool === 'merge') renderMerge();
    if (tool === 'compress') renderCompress();
  }

  /* =========================================================
     합치기
     ========================================================= */
  const mergeItems = () => docs.filter((d) => d.include);
  const intOf = (el, def = 0) => { const n = Math.round(U.num(el.value)); return Number.isFinite(n) ? n : def; };

  function readMerge() {
    merge.cols = clamp(intOf($('#merge-cols'), 2), 1, 20);
    merge.size = $('#merge-size').value;
    merge.align = Number($('#merge-align').value);
    merge.gap = clamp(intOf($('#merge-gap')), 0, 2000);
    merge.pad = clamp(intOf($('#merge-pad')), 0, 2000);
    const bg = $('#merge-bg').value;
    $('#merge-color').hidden = bg !== 'custom';
    merge.bg = bg === 'custom' ? $('#merge-color').value : bg;
  }

  function mergeLayout(items) {
    const n = items.length, { dir, size, gap, pad, align } = merge;
    const cols = dir === 'h' ? n : dir === 'v' ? 1 : Math.min(merge.cols, n);
    const rows = Math.ceil(n / cols);
    const src = items.map((d) => ({ w: d.base.width, h: d.base.height }));
    const pick = (arr) => (size === 'min' ? Math.min(...arr) : Math.max(...arr));
    let dims;
    if (size === 'orig') dims = src;
    else if (dir === 'h') { const H = pick(src.map((s) => s.h)); dims = src.map((s) => ({ w: (s.w * H) / s.h, h: H })); }
    else { const W = pick(src.map((s) => s.w)); dims = src.map((s) => ({ w: W, h: (s.h * W) / s.w })); }
    dims = dims.map((d) => ({ w: Math.max(1, Math.round(d.w)), h: Math.max(1, Math.round(d.h)) }));
    const colW = Array(cols).fill(0), rowH = Array(rows).fill(0);
    dims.forEach((d, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      colW[c] = Math.max(colW[c], d.w);
      rowH[r] = Math.max(rowH[r], d.h);
    });
    const colX = [], rowY = [];
    colW.reduce((x, w, i) => { colX[i] = x; return x + w + gap; }, pad);
    rowH.reduce((y, h, i) => { rowY[i] = y; return y + h + gap; }, pad);
    const W = colW.reduce((a, b) => a + b, 0) + gap * (cols - 1) + pad * 2;
    const H = rowH.reduce((a, b) => a + b, 0) + gap * (rows - 1) + pad * 2;
    const rects = items.map((d, i) => {
      const c = i % cols, r = Math.floor(i / cols), dm = dims[i];
      return { doc: d, w: dm.w, h: dm.h, x: colX[c] + (colW[c] - dm.w) * align, y: rowY[r] + (rowH[r] - dm.h) * align };
    });
    return { W, H, rects };
  }

  function paintMerge(g, L, s) {
    if (merge.bg !== 'transparent') { g.fillStyle = merge.bg; g.fillRect(0, 0, g.canvas.width, g.canvas.height); }
    for (const r of L.rects) drawDocRect(g, r.doc, r.x * s, r.y * s, r.w * s, r.h * s);
  }

  function renderMerge() {
    if (tool !== 'merge') return;
    readMerge();
    const items = mergeItems();
    const enough = items.length >= 2;
    mergeEmpty.hidden = enough;
    mergeCv.hidden = !enough;
    $('#merge-apply').disabled = !enough;
    if (!enough) { $('#merge-meta').textContent = ''; return; }
    const L = mergeLayout(items);
    const availW = Math.max(100, wrap.clientWidth - 34), availH = Math.max(100, wrap.clientHeight - 34);
    const dpr = window.devicePixelRatio || 1;
    const s = Math.min(1, (availW * dpr) / L.W, (availH * dpr) / L.H, 2400 / Math.max(L.W, L.H));
    mergeCv.width = Math.max(1, Math.round(L.W * s));
    mergeCv.height = Math.max(1, Math.round(L.H * s));
    mergeCv.style.width = `${mergeCv.width / dpr}px`;
    mergeCv.style.height = `${mergeCv.height / dpr}px`;
    paintMerge(mergeCv.getContext('2d'), L, s);
    const fs = fitScale(L.W, L.H);
    $('#merge-meta').textContent = `${items.length}장 · ${Math.round(L.W * fs)} × ${Math.round(L.H * fs)}px`;
  }
  const fitScale = (w, h) => Math.min(1, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_PIXELS / (w * h)));

  $('#merge-dir').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    merge.dir = b.dataset.v;
    $$('#merge-dir button').forEach((x) => x.classList.toggle('active', x === b));
    $('#merge-cols-wrap').hidden = merge.dir !== 'grid';
    const labels = merge.dir === 'h' ? ['위', '가운데', '아래'] : merge.dir === 'v' ? ['왼쪽', '가운데', '오른쪽'] : ['시작', '가운데', '끝'];
    $$('#merge-align option').forEach((o, i) => { o.textContent = labels[i]; });
    renderMerge();
  });
  ['merge-cols', 'merge-size', 'merge-align', 'merge-gap', 'merge-pad', 'merge-bg', 'merge-color'].forEach((id) => {
    $(`#${id}`).addEventListener('input', renderMerge);
    $(`#${id}`).addEventListener('change', renderMerge);
  });

  $('#merge-apply').addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
    readMerge();
    const items = mergeItems();
    if (items.length < 2) U.fail('합칠 이미지를 2장 이상 고르세요');
    const L = mergeLayout(items);
    const s = fitScale(L.W, L.H);
    if (s < 1) U.toast('결과가 너무 커서 비율을 유지한 채 줄였습니다');
    const prog = U.progress('이미지 합치기', { label: `${items.length}장 · ${Math.round(L.W * s)}×${Math.round(L.H * s)}px` });
    await U.tick();
    const c = makeCanvas(Math.max(1, Math.round(L.W * s)), Math.max(1, Math.round(L.H * s)));
    paintMerge(c.getContext('2d'), L, s);
    prog.done('새 이미지로 추가했습니다');
    const d = newDoc(c, { name: 'merged.png', type: 'image/png' });
    docs.push(d);
    setTool('select');
    switchDoc(d);
    U.toast(`${items.length}장을 합쳐 새 이미지로 만들었습니다`, 'ok');
  }));

  /* =========================================================
     저장 — 형식 변환 · 용량 줄이기
     ========================================================= */
  const FORMATS = [
    { id: 'png', label: 'PNG', mime: 'image/png', ext: 'png', lossy: false, alpha: true },
    { id: 'jpg', label: 'JPG', mime: 'image/jpeg', ext: 'jpg', lossy: true, alpha: false },
    { id: 'webp', label: 'WebP', mime: 'image/webp', ext: 'webp', lossy: true, alpha: true },
    { id: 'avif', label: 'AVIF', mime: 'image/avif', ext: 'avif', lossy: true, alpha: true },
    { id: 'gif', label: 'GIF', mime: 'image/gif', ext: 'gif', lossy: false, alpha: true },
    { id: 'tiff', label: 'TIFF', mime: 'image/tiff', ext: 'tif', lossy: false, alpha: true },
    { id: 'bmp', label: 'BMP', mime: 'image/bmp', ext: 'bmp', lossy: false, alpha: false },
    { id: 'ico', label: 'ICO', mime: 'image/x-icon', ext: 'ico', lossy: false, alpha: true },
    { id: 'svg', label: 'SVG', mime: 'image/svg+xml', ext: 'svg', lossy: false, alpha: true },
  ];
  // SVG 는 안에 담는 이미지(PNG/JPG)에 따라 품질 · 투명도가 달라짐
  const lossyOf = (f, o) => (f.id === 'svg' ? o.svgEmbed === 'jpg' : f.lossy);
  const alphaOf = (f, o) => (f.id === 'svg' ? o.svgEmbed !== 'jpg' : f.alpha);
  const FMT = Object.fromEntries(FORMATS.map((f) => [f.id, f]));
  const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
  const supported = { png: true, jpg: true, ico: true, bmp: true, gif: true, tiff: true, svg: true, webp: false, avif: false };
  // 브라우저가 실제로 인코딩할 수 있는 형식만 (1×1 캔버스로 확인)
  const detectFormats = (async () => {
    const c = makeCanvas(1, 1);
    for (const id of ['webp', 'avif']) {
      try {
        const b = await new Promise((res) => c.toBlob(res, FMT[id].mime, 0.8));
        supported[id] = !!b && b.type === FMT[id].mime;
      } catch { supported[id] = false; }
    }
  })();
  const MIME_TO_FMT = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif',
    'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'image/bmp': 'bmp', 'image/gif': 'gif', 'image/tiff': 'tiff',
  };
  const save = { fmt: null, userFmt: false, q: 85, sizeMode: 'orig', width: 0, pct: 50, target: '', bg: '#ffffff', ico: [16, 32, 48, 256], gifColors: 256, gifDither: true, svgEmbed: 'png' };

  function defaultFmt(d) {
    if (save.userFmt && save.fmt && supported[save.fmt]) return save.fmt;
    const f = MIME_TO_FMT[d.origType];
    return f && supported[f] ? f : 'png';
  }

  /** 출력 크기 계산 */
  function outSize(w, h, o) {
    if (o.sizeMode === 'width' && o.width > 0) { const nw = clamp(Math.round(o.width), 1, MAX_SIDE); return { w: nw, h: Math.max(1, Math.round((h * nw) / w)) }; }
    if (o.sizeMode === 'pct' && o.pct > 0) { const s = clamp(o.pct, 1, 400) / 100; return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) }; }
    return { w, h };
  }
  /** 고품질 크기 조절 (큰 폭으로 줄일 땐 반씩 단계적으로). bg 가 있으면 투명 부분을 채움 */
  function resized(src, w, h, bg) {
    if (w === src.width && h === src.height && !bg) return src;
    let s = src;
    while (s.width / 2 >= w && s.height / 2 >= h && s.width > 2) {
      const c = makeCanvas(Math.round(s.width / 2), Math.round(s.height / 2));
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(s, 0, 0, c.width, c.height);
      s = c;
    }
    const out = makeCanvas(w, h), g = out.getContext('2d');
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(s, 0, 0, w, h);
    return out;
  }

  function encodeBmp(c) {   // 24비트 BMP (아래에서 위로)
    const w = c.width, h = c.height;
    const px = c.getContext('2d').getImageData(0, 0, w, h).data;
    const stride = Math.ceil((w * 3) / 4) * 4, size = 54 + stride * h;
    const buf = new ArrayBuffer(size), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8[0] = 0x42; u8[1] = 0x4d;
    dv.setUint32(2, size, true); dv.setUint32(10, 54, true);
    dv.setUint32(14, 40, true); dv.setInt32(18, w, true); dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true); dv.setUint16(28, 24, true); dv.setUint32(30, 0, true);
    dv.setUint32(34, stride * h, true); dv.setInt32(38, 2835, true); dv.setInt32(42, 2835, true);
    for (let y = 0; y < h; y++) {
      const row = h - 1 - y, off = 54 + y * stride;
      for (let x = 0; x < w; x++) {
        const i = (row * w + x) * 4, j = off + x * 3;
        u8[j] = px[i + 2]; u8[j + 1] = px[i + 1]; u8[j + 2] = px[i];
      }
    }
    return new Blob([buf], { type: 'image/bmp' });
  }

  async function encodeIco(src, sizes) {   // PNG 를 담은 다중 크기 ICO
    const list = [...new Set(sizes)].sort((a, b) => a - b);
    if (!list.length) U.fail('아이콘 크기를 하나 이상 고르세요');
    const imgs = [];
    for (const s of list) {
      const c = makeCanvas(s, s), g = c.getContext('2d');
      const sc = Math.min(s / src.width, s / src.height);
      const dw = Math.max(1, Math.round(src.width * sc)), dh = Math.max(1, Math.round(src.height * sc));
      g.drawImage(resized(src, dw, dh), Math.floor((s - dw) / 2), Math.floor((s - dh) / 2));
      imgs.push({ s, data: new Uint8Array(await (await U.canvasToBlob(c, 'image/png')).arrayBuffer()) });
    }
    const head = 6 + 16 * imgs.length;
    const total = head + imgs.reduce((a, b) => a + b.data.length, 0);
    const buf = new ArrayBuffer(total), dv = new DataView(buf), u8 = new Uint8Array(buf);
    dv.setUint16(0, 0, true); dv.setUint16(2, 1, true); dv.setUint16(4, imgs.length, true);
    let off = head;
    imgs.forEach((im, i) => {
      const e = 6 + i * 16;
      u8[e] = im.s >= 256 ? 0 : im.s;
      u8[e + 1] = im.s >= 256 ? 0 : im.s;
      u8[e + 2] = 0; u8[e + 3] = 0;
      dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true);
      dv.setUint32(e + 8, im.data.length, true); dv.setUint32(e + 12, off, true);
      u8.set(im.data, off);
      off += im.data.length;
    });
    return new Blob([buf], { type: 'image/x-icon' });
  }

  /* ---------- LZW (GIF · TIFF 공용 사전: (앞 코드 << 8 | 다음 바이트) → 세대 << 12 | 코드) ---------- */
  let lzwDict = null, lzwGen = 0;
  function lzwTable() {
    if (!lzwDict) lzwDict = new Uint32Array(4096 * 256);
    if (++lzwGen >= 1 << 20) { lzwDict.fill(0); lzwGen = 1; }
    return lzwDict;
  }
  /** 늘어나는 바이트 버퍼 */
  function byteSink(cap = 1 << 16) {
    let buf = new Uint8Array(cap), n = 0;
    return {
      push(v) { if (n === buf.length) { const nb = new Uint8Array(buf.length * 2); nb.set(buf); buf = nb; } buf[n++] = v; },
      bytes: () => buf.subarray(0, n),
    };
  }
  /** TIFF LZW (MSB 먼저 · 한 칸 일찍 코드 길이 늘림 · libtiff 와 같은 규칙) */
  function lzwTiffEncode(src) {
    const dict = lzwTable(), out = byteSink(Math.max(1024, src.length >> 1));
    let acc = 0, nb = 0, width = 9, next = 258;
    const put = (code) => { acc = (acc << width) | code; nb += width; while (nb >= 8) { nb -= 8; out.push((acc >>> nb) & 255); } acc &= (1 << nb) - 1; };
    put(256);
    if (src.length) {
      let w = src[0];
      for (let i = 1; i < src.length; i++) {
        const k = src[i], key = (w << 8) | k, v = dict[key];
        if (v >>> 12 === lzwGen) { w = v & 4095; continue; }
        put(w);
        dict[key] = (lzwGen << 12) | next++;
        if (next === 4094) { put(256); next = 258; width = 9; lzwTable(); } else if (next > (1 << width) - 1) width++;
        w = k;
      }
      put(w);
      next++;
      if (next === 4094) { put(256); width = 9; } else if (next > (1 << width) - 1) width++;
    }
    put(257);
    if (nb > 0) out.push((acc << (8 - nb)) & 255);
    return out.bytes().slice();
  }
  /** GIF LZW (LSB 먼저) */
  function lzwGifEncode(idx, minSize, sink) {
    const dict = lzwTable(), clear = 1 << minSize, eoi = clear + 1;
    let size = minSize + 1, next = eoi + 1, acc = 0, nb = 0;
    const put = (code) => { acc |= code << nb; nb += size; while (nb >= 8) { sink.push(acc & 255); acc >>>= 8; nb -= 8; } };
    put(clear);
    let w = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = (w << 8) | k, v = dict[key];
      if (v >>> 12 === lzwGen) { w = v & 4095; continue; }
      put(w);
      if (next === 4096) { put(clear); next = eoi + 1; size = minSize + 1; lzwTable(); } else {
        if (next >= 1 << size) size++;
        dict[key] = (lzwGen << 12) | next++;
      }
      w = k;
    }
    put(w);
    put(eoi);
    if (nb > 0) sink.push(acc & 255);
  }

  /* ---------- GIF (한 장 · 최대 256색 · 반투명은 50% 기준으로 투명/불투명) ---------- */
  function encodeGif(c, maxColors = 256, dither = true) {
    const w = c.width, h = c.height, px = c.getContext('2d').getImageData(0, 0, w, h).data, N = w * h;
    let nT = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 128) nT++;
    const hasT = nT > 0, cap = Math.max(2, Math.min(256, maxColors) - (hasT ? 1 : 0));
    // 불투명한 픽셀만 모은 배열 (색 고르기용)
    const solid = new Uint8ClampedArray((N - nT) * 4);
    for (let i = 0, j = 0; i < px.length; i += 4) if (px[i + 3] >= 128) { solid[j] = px[i]; solid[j + 1] = px[i + 1]; solid[j + 2] = px[i + 2]; solid[j + 3] = 255; j += 4; }
    // 색이 cap 개 이하면 그대로(무손실), 아니면 색 줄이기
    let exact = new Map();
    const s32 = new Uint32Array(solid.buffer);
    for (let i = 0; i < s32.length && exact; i++) if (!exact.has(s32[i])) { if (exact.size >= cap) exact = null; else exact.set(s32[i], exact.size); }
    let pal;   // ABGR
    const idx = new Uint8Array(N);
    const tIdx = hasT ? 0 : -1, off = hasT ? 1 : 0;
    if (exact) {
      pal = Uint32Array.from(exact.keys());
      for (let i = 0, j = 0; i < N; i++) idx[i] = px[i * 4 + 3] < 128 ? tIdx : exact.get(s32[j++]) + off;
    } else if (solid.length) {
      const qz = quantize(solid, cap);
      pal = qz.colors;
      if (!dither) {
        for (let i = 0, j = 0; i < N; i++) idx[i] = px[i * 4 + 3] < 128 ? tIdx : qz.idx[j++] + off;
      } else {
        // Floyd–Steinberg (가까운 색 찾기는 6비트 칸 단위로 기억)
        const cache = new Int16Array(1 << 18).fill(-1), P = pal.length;
        const pr = new Float32Array(P), pg = new Float32Array(P), pb = new Float32Array(P);
        for (let j = 0; j < P; j++) { pr[j] = pal[j] & 255; pg[j] = (pal[j] >>> 8) & 255; pb[j] = (pal[j] >>> 16) & 255; }
        const near = (r, g, b) => {
          const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
          let k = cache[key];
          if (k >= 0) return k;
          let bd = Infinity;
          for (let j = 0; j < P; j++) { const dr = r - pr[j], dg = g - pg[j], db = b - pb[j], d = dr * dr * 3 + dg * dg * 4 + db * db * 2; if (d < bd) { bd = d; k = j; } }
          cache[key] = k;
          return k;
        };
        let e0 = new Float32Array((w + 2) * 3), e1 = new Float32Array((w + 2) * 3);
        for (let y = 0; y < h; y++) {
          e1.fill(0);
          for (let x = 0; x < w; x++) {
            const i = y * w + x, p = i * 4;
            if (px[p + 3] < 128) { idx[i] = tIdx; continue; }
            const e = (x + 1) * 3;
            const r = Math.min(255, Math.max(0, px[p] + e0[e])), g = Math.min(255, Math.max(0, px[p + 1] + e0[e + 1])), b = Math.min(255, Math.max(0, px[p + 2] + e0[e + 2]));
            const k = near(r | 0, g | 0, b | 0);
            idx[i] = k + off;
            const er = r - pr[k], eg = g - pg[k], eb = b - pb[k];
            e0[e + 3] += er * 7 / 16; e0[e + 4] += eg * 7 / 16; e0[e + 5] += eb * 7 / 16;
            e1[e - 3] += er * 3 / 16; e1[e - 2] += eg * 3 / 16; e1[e - 1] += eb * 3 / 16;
            e1[e] += er * 5 / 16; e1[e + 1] += eg * 5 / 16; e1[e + 2] += eb * 5 / 16;
            e1[e + 3] += er / 16; e1[e + 4] += eg / 16; e1[e + 5] += eb / 16;
          }
          [e0, e1] = [e1, e0];
        }
      }
    } else pal = new Uint32Array(0);
    const total = pal.length + off;
    let bits = 1;
    while (1 << bits < total) bits++;
    const tableSize = 1 << bits, minSize = Math.max(2, bits);
    const out = byteSink(Math.max(4096, N >> 1));
    const put = (...b) => b.forEach((v) => out.push(v));
    const u16 = (v) => put(v & 255, (v >> 8) & 255);
    put(...'GIF89a'.split('').map((ch) => ch.charCodeAt(0)));
    u16(w); u16(h); put(0xf0 | (bits - 1), 0, 0);
    for (let j = 0; j < tableSize; j++) {
      const k = j - off;
      if (k >= 0 && k < pal.length) put(pal[k] & 255, (pal[k] >>> 8) & 255, (pal[k] >>> 16) & 255); else put(0, 0, 0);
    }
    if (hasT) put(0x21, 0xf9, 4, 1, 0, 0, tIdx, 0);
    put(0x2c); u16(0); u16(0); u16(w); u16(h); put(0);
    put(minSize);
    const data = byteSink(Math.max(4096, N >> 1));
    lzwGifEncode(idx, minSize, data);
    const d = data.bytes();
    for (let i = 0; i < d.length; i += 255) { const n = Math.min(255, d.length - i); out.push(n); for (let j = 0; j < n; j++) out.push(d[i + j]); }
    put(0, 0x3b);
    return new Blob([out.bytes().slice()], { type: 'image/gif' });
  }

  /* ---------- TIFF (RGB/RGBA 8비트 · LZW + 가로 예측 · 무손실) ---------- */
  function encodeTiff(c) {
    const w = c.width, h = c.height, px = c.getContext('2d').getImageData(0, 0, w, h).data;
    let opaque = true;
    for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) { opaque = false; break; }
    const spp = opaque ? 3 : 4, rowBytes = w * spp, rps = Math.max(1, Math.min(h, Math.floor(65536 / rowBytes)));
    const strips = [];
    for (let y0 = 0; y0 < h; y0 += rps) {
      const rows = Math.min(rps, h - y0), raw = new Uint8Array(rowBytes * rows);
      for (let y = 0; y < rows; y++) {
        const s = (y0 + y) * w * 4, d = y * rowBytes;
        for (let x = 0; x < w; x++) {
          for (let k = 0; k < spp; k++) raw[d + x * spp + k] = x ? px[s + x * 4 + k] - px[s + (x - 1) * 4 + k] : px[s + k];
        }
      }
      strips.push(lzwTiffEncode(raw));
    }
    const stripOffs = strips.map(() => 0);
    // [태그, 형식(3 SHORT · 4 LONG · 5 RATIONAL), 값]
    const entries = [
      [256, 4, [w]], [257, 4, [h]], [258, 3, Array(spp).fill(8)], [259, 3, [5]], [262, 3, [2]],
      [273, 4, stripOffs], [277, 3, [spp]], [278, 4, [rps]], [279, 4, strips.map((s) => s.length)],
      [282, 5, [72, 1]], [283, 5, [72, 1]], [284, 3, [1]], [296, 3, [2]], [317, 3, [2]],
      ...(spp === 4 ? [[338, 3, [2]]] : []),
    ];
    const TS = { 3: 2, 4: 4, 5: 8 };
    let at = 8 + 2 + entries.length * 12 + 4;
    const laid = entries.map(([tag, type, vals]) => {
      const count = type === 5 ? vals.length / 2 : vals.length, bytes = count * TS[type];
      if (bytes <= 4) return { tag, type, vals, count, off: -1 };
      const off = at;
      at += bytes + (bytes & 1);
      return { tag, type, vals, count, off };
    });
    strips.forEach((s, i) => { stripOffs[i] = at; at += s.length; });
    const buf = new ArrayBuffer(at), dv = new DataView(buf), u8 = new Uint8Array(buf);
    u8[0] = 0x49; u8[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, 8, true);
    dv.setUint16(8, laid.length, true);
    laid.forEach((e, i) => {
      const p = 10 + i * 12;
      dv.setUint16(p, e.tag, true); dv.setUint16(p + 2, e.type, true); dv.setUint32(p + 4, e.count, true);
      const base = e.off < 0 ? p + 8 : e.off;
      if (e.off >= 0) dv.setUint32(p + 8, e.off, true);
      e.vals.forEach((v, j) => { if (e.type === 3) dv.setUint16(base + j * 2, v, true); else dv.setUint32(base + j * 4, v, true); });
    });
    dv.setUint32(10 + laid.length * 12, 0, true);
    strips.forEach((s, i) => u8.set(s, stripOffs[i]));
    return new Blob([buf], { type: 'image/tiff' });
  }

  /* ---------- SVG (이미지를 그대로 담은 SVG — 벡터로 바꾸는 것은 아님) ---------- */
  async function encodeSvg(c, embed, q) {
    const inner = await U.canvasToBlob(c, embed === 'jpg' ? 'image/jpeg' : 'image/png', embed === 'jpg' ? q : undefined);
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(inner); });
    const w = c.width, h = c.height;
    const text = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n`
      + `<image width="${w}" height="${h}" preserveAspectRatio="none" xlink:href="${url}"/>\n</svg>\n`;
    return new Blob([text], { type: 'image/svg+xml' });
  }

  async function blobOf(c, f, q, o = save) {
    switch (f.id) {
      case 'bmp': return encodeBmp(c);
      case 'gif': return encodeGif(c, o.gifColors, o.gifDither);
      case 'tiff': return encodeTiff(c);
      case 'svg': return encodeSvg(c, o.svgEmbed, q);
      default: return U.canvasToBlob(c, f.mime, f.lossy ? q : undefined);
    }
  }

  /**
   * 개체까지 합친 캔버스(src)를 설정대로 인코딩. → { blob, w, h, q, missed }
   * target(KB) 이 있으면 품질을 이분 탐색하고, 그래도 크면 크기를 줄입니다.
   */
  async function encode(src, o) {
    const f = FMT[o.fmt];
    if (f.id === 'ico') {
      const blob = await encodeIco(src, o.ico);
      const m = Math.max(...o.ico);
      return { blob, w: m, h: m };
    }
    let { w, h } = outSize(src.width, src.height, o);
    const lossy = lossyOf(f, o), bg = alphaOf(f, o) ? null : o.bg;
    const q0 = clamp(o.q, 5, 100) / 100;
    const target = o.target > 0 && f.id !== 'bmp' ? o.target * 1024 : 0;
    if (!target) {
      const c = resized(src, w, h, bg);
      return { blob: await blobOf(c, f, q0, o), w, h, q: lossy ? q0 : null };
    }
    let last = null;
    for (let round = 0; round < 8; round++) {
      const c = resized(src, w, h, bg);
      let factor;
      if (lossy) {
        const top = await blobOf(c, f, q0, o);
        if (top.size <= target) return { blob: top, w, h, q: q0 };
        const lowQ = 0.05, low = await blobOf(c, f, lowQ, o);
        if (low.size <= target) {
          let lo = lowQ, hi = q0, best = low, bestQ = lowQ;
          for (let i = 0; i < 7; i++) {
            const mid = (lo + hi) / 2, b = await blobOf(c, f, mid, o);
            if (b.size <= target) { best = b; bestQ = mid; lo = mid; } else hi = mid;
          }
          return { blob: best, w, h, q: bestQ };
        }
        last = { blob: low, w, h, q: lowQ };
        // 가장 낮은 품질로도 크면 크기를 줄임 — 중간 품질(0.6)이 목표에 맞을 만큼
        const mid = q0 > 0.6 ? await blobOf(c, f, 0.6, o) : top;
        factor = Math.sqrt(target / mid.size) * 0.95;
      } else {
        const b = await blobOf(c, f, undefined, o);
        if (b.size <= target) return { blob: b, w, h };
        last = { blob: b, w, h };
        factor = Math.sqrt(target / b.size) * 0.92;
      }
      const nw = Math.max(1, Math.floor(w * factor)), nh = Math.max(1, Math.floor(h * factor));
      if (nw < 8 || nh < 8 || (nw === w && nh === h)) break;
      w = nw; h = nh;
    }
    return { ...last, missed: true };
  }

  function uniqueName(name, used) {
    let n = name, i = 2;
    const dot = name.lastIndexOf('.');
    while (used.has(n.toLowerCase())) { n = `${name.slice(0, dot)} (${i++})${name.slice(dot)}`; }
    used.add(n.toLowerCase());
    return n;
  }

  /* =========================================================
     클립보드 복사 (PNG)
     ========================================================= */
  const canCopyImage = () => !!(window.isSecureContext && navigator.clipboard?.write && typeof window.ClipboardItem === 'function');
  /** makeCanvasFn() 결과를 PNG 로 클립보드에. ClipboardItem 에 Promise 를 넘겨 사용자 동작으로 인정되게 함 */
  async function copyPng(makeCanvasFn, okMsg = '이미지를 복사했습니다') {
    if (!canCopyImage()) {
      U.toast('이 브라우저(또는 연결)에서는 이미지 복사를 지원하지 않습니다. 저장을 이용하세요', 'error', 4200);
      return false;
    }
    const blob = (async () => U.canvasToBlob(makeCanvasFn(), 'image/png'))();
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      U.toast(okMsg, 'ok');
      return true;
    } catch (err) {
      console.warn(err);
      U.toast('복사하지 못했습니다. 브라우저의 클립보드 권한을 확인하거나 저장을 이용하세요', 'error', 4200);
      return false;
    }
  }
  /** 지금 보이는 상태 그대로 복사: 합치기 화면이면 합친 결과, 아니면 현재 이미지(개체 포함, 원본 크기) */
  function copyCurrent() {
    if (!cur) return;
    if (editing) commitText();
    finishAction();
    if (tool === 'merge') {
      readMerge();
      const items = mergeItems();
      if (items.length < 2) { U.toast('합칠 이미지를 2장 이상 고르세요'); return; }
      copyPng(() => {
        const L = mergeLayout(items), s = fitScale(L.W, L.H);
        const c = makeCanvas(Math.max(1, Math.round(L.W * s)), Math.max(1, Math.round(L.H * s)));
        paintMerge(c.getContext('2d'), L, s);
        return c;
      }, '합친 이미지를 복사했습니다');
      return;
    }
    const d = cur;
    copyPng(() => flatten(d));
  }
  $('#img-copy').addEventListener('click', copyCurrent);

  async function openSave() {
    if (!cur) return;
    if (editing) commitText();
    finishAction();
    await detectFormats;
    const d = cur;
    const src = flatten(d);
    save.fmt = defaultFmt(d);

    const body = document.createElement('div');
    body.className = 'sv-form';
    body.innerHTML = `
      <div class="field"><span class="field-label">형식</span>
        <div class="seg" id="sv-fmt">${FORMATS.filter((f) => supported[f.id])
          .map((f) => `<button type="button" data-v="${f.id}">${f.label}</button>`).join('')}</div>
      </div>
      <div class="field" data-sv="gif"><span class="field-label">색 수</span>
        <div class="field-row sv-gif">
          <select class="select" id="sv-gif-colors">${[256, 128, 64, 32, 16].map((n) => `<option value="${n}">${n}색</option>`).join('')}</select>
          <label class="check"><input type="checkbox" id="sv-gif-dither"> 디더링 (사진 · 그라데이션을 부드럽게)</label>
        </div>
        <span class="hint">GIF는 최대 256색입니다. 색이 많은 사진은 거칠어 보일 수 있고, 반투명한 부분은 투명 · 불투명 중 하나가 됩니다.</span></div>
      <div class="field" data-sv="svg"><span class="field-label">SVG 안에 담을 이미지</span>
        <div class="seg" id="sv-svg"><button type="button" data-v="png">PNG (화질 그대로)</button><button type="button" data-v="jpg">JPG (용량 작게)</button></div>
        <span class="hint">이미지를 그대로 담은 SVG입니다. 선 · 도형(벡터)으로 바뀌지는 않습니다.</span></div>
      <p class="hint" data-sv="tiff">TIFF는 화질 손실 없는 LZW 압축으로 저장합니다.</p>
      <div class="field" data-sv="q"><label for="sv-q">품질 <strong id="sv-q-val"></strong></label>
        <input type="range" id="sv-q" min="5" max="100" step="1"></div>
      <div class="grid-2" data-sv="size-row">
        <div class="field"><label for="sv-size">크기</label>
          <div class="field-row">
            <select class="select" id="sv-size"><option value="orig">원본 크기</option><option value="width">너비 지정 (px)</option><option value="pct">비율 (%)</option></select>
            <input class="input" type="number" id="sv-size-val" min="1" style="max-width:110px" hidden>
          </div></div>
        <div class="field" data-sv="target"><label for="sv-target">목표 용량 <span class="faint">(선택)</span></label>
          <div class="input-affix"><input class="input" type="number" id="sv-target" min="1" placeholder="예: 200"><span class="affix">KB</span></div></div>
      </div>
      <div class="field" data-sv="ico"><span class="field-label">아이콘 크기 (px)</span>
        <div class="sv-ico" id="sv-ico">${ICO_SIZES.map((s) => `<label class="check"><input type="checkbox" value="${s}"> ${s}</label>`).join('')}</div></div>
      <div class="field" data-sv="bg"><label for="sv-bg">투명한 부분 채울 색</label>
        <div class="field-row"><input class="input" type="color" id="sv-bg"><span class="hint">이 형식은 투명 배경을 지원하지 않습니다.</span></div></div>
      <div class="field sv-name"><label for="sv-name">파일 이름</label>
        <div class="input-affix"><input class="input" id="sv-name" autocomplete="off" spellcheck="false"><span class="affix" id="sv-ext"></span></div></div>
      <div class="sv-est" id="sv-est" aria-live="polite"></div>
      <p class="hint">다시 저장한 이미지에는 사진의 EXIF 정보(촬영 기기 · 위치 등)가 들어가지 않습니다.</p>
      <div class="sv-actions">
        ${docs.length > 1 ? `<button type="button" class="btn" id="sv-zip"><span data-icon="images"></span>모든 이미지 저장 (ZIP · ${docs.length}장)</button>` : ''}
        <button type="button" class="btn btn-primary" id="sv-go"><span data-icon="download"></span>저장</button>
      </div>`;
    const m = U.modal({ title: `저장 · ${d.name}`, body, width: 640 });
    const q = (sel) => body.querySelector(sel);
    const el = {
      fmt: q('#sv-fmt'), q: q('#sv-q'), qVal: q('#sv-q-val'), size: q('#sv-size'), sizeVal: q('#sv-size-val'),
      target: q('#sv-target'), ico: q('#sv-ico'), bg: q('#sv-bg'), name: q('#sv-name'), ext: q('#sv-ext'), est: q('#sv-est'),
      gifColors: q('#sv-gif-colors'), gifDither: q('#sv-gif-dither'), svg: q('#sv-svg'),
    };
    el.gifColors.value = String(save.gifColors);
    el.gifDither.checked = save.gifDither;
    el.q.value = save.q;
    el.size.value = save.sizeMode;
    el.target.value = save.target;
    el.bg.value = save.bg;
    el.name.value = U.baseName(d.name);
    $$('input', el.ico).forEach((cb) => { cb.checked = save.ico.includes(Number(cb.value)); });

    const opts = () => ({
      fmt: save.fmt, q: Number(el.q.value), sizeMode: el.size.value,
      width: U.num(el.sizeVal.value), pct: U.num(el.sizeVal.value), target: U.num(el.target.value) || 0,
      bg: el.bg.value, ico: $$('input:checked', el.ico).map((cb) => Number(cb.value)),
      gifColors: Number(el.gifColors.value) || 256, gifDither: el.gifDither.checked, svgEmbed: save.svgEmbed,
    });
    function syncForm() {
      const f = FMT[save.fmt];
      $$('button', el.fmt).forEach((b) => b.classList.toggle('active', b.dataset.v === save.fmt));
      $$('button', el.svg).forEach((b) => b.classList.toggle('active', b.dataset.v === save.svgEmbed));
      el.qVal.textContent = el.q.value;
      const show = (key, on) => { q(`[data-sv="${key}"]`).hidden = !on; };
      const o = { svgEmbed: save.svgEmbed };
      show('q', lossyOf(f, o));
      show('size-row', f.id !== 'ico');
      show('target', f.id !== 'bmp');
      show('ico', f.id === 'ico');
      show('gif', f.id === 'gif');
      show('svg', f.id === 'svg');
      show('tiff', f.id === 'tiff');
      show('bg', !alphaOf(f, o));
      el.sizeVal.hidden = el.size.value === 'orig';
      el.ext.textContent = `.${f.ext}`;
    }
    el.size.addEventListener('change', () => {
      el.sizeVal.value = el.size.value === 'width' ? (save.width || Math.round(src.width / 2)) : save.pct;
      syncForm();
      schedule();
    });

    let token = 0, timer = 0, last = null;   // last: 마지막 미리 계산 결과 (같은 설정이면 저장 시 재사용)
    const encodeCached = async () => {
      const o = opts(), key = JSON.stringify(o);
      if (last && last.key === key) return last.r;
      const r = await encode(src, o);
      last = { key, r };
      return r;
    };
    function schedule() { clearTimeout(timer); timer = setTimeout(estimate, 260); }
    async function estimate() {
      const my = ++token;
      el.est.classList.add('is-busy');
      el.est.innerHTML = '<span>예상 용량 계산 중…</span>';
      try {
        const r = await encodeCached();
        if (my !== token) return;
        const parts = [`<strong>${U.fmtBytes(r.blob.size)}</strong>`];
        if (d.origSize) {
          const diff = (r.blob.size - d.origSize) / d.origSize;
          parts.push(`<span>원본 ${U.fmtBytes(d.origSize)} 대비 <span class="${diff <= 0 ? 'down' : 'up'}">${diff <= 0 ? '−' : '+'}${Math.abs(diff * 100).toFixed(diff > -0.1 && diff < 0.1 ? 1 : 0)}%</span></span>`);
        }
        parts.push(`<span class="faint">${save.fmt === 'ico' ? `${opts().ico.length}가지 크기` : `${r.w} × ${r.h}px`}${r.q != null && lossyOf(FMT[save.fmt], save) ? ` · 품질 ${Math.round(r.q * 100)}` : ''}</span>`);
        if (r.missed) parts.push('<span class="warn">목표 용량까지 줄이지 못했습니다</span>');
        el.est.innerHTML = parts.join('');
      } catch (e) {
        if (my !== token) return;
        el.est.innerHTML = `<span class="warn">${U.escapeHtml(e?.userMessage || '미리 계산하지 못했습니다')}</span>`;
      } finally {
        if (my === token) el.est.classList.remove('is-busy');
      }
    }
    function remember() {
      const o = opts();
      save.q = o.q; save.sizeMode = o.sizeMode; save.target = el.target.value; save.bg = o.bg; save.ico = o.ico;
      save.gifColors = o.gifColors; save.gifDither = o.gifDither;
      if (o.sizeMode === 'width' && o.width > 0) save.width = o.width;
      if (o.sizeMode === 'pct' && o.pct > 0) save.pct = o.pct;
    }

    el.fmt.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b || b.disabled) return;
      save.fmt = b.dataset.v;
      save.userFmt = true;
      syncForm();
      schedule();
    });
    el.svg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      save.svgEmbed = b.dataset.v;
      syncForm();
      schedule();
    });
    [el.gifColors, el.gifDither].forEach((x) => x.addEventListener('change', schedule));
    [el.q, el.sizeVal, el.target, el.bg].forEach((x) => x.addEventListener('input', () => { syncForm(); schedule(); }));
    el.ico.addEventListener('change', schedule);

    q('#sv-go').addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
      const slow = opts().target > 0 || src.width * src.height > 12e6;
      const prog = slow ? U.progress('이미지 저장', { label: opts().target > 0 ? '목표 용량에 맞추는 중' : '인코딩 중' }) : null;
      let r;
      try { r = await encodeCached(); } catch (err) { prog?.fail(); throw err; }
      prog?.done(U.fmtBytes(r.blob.size));
      remember();
      const name = (el.name.value.trim() || U.baseName(d.name)).replace(/[\\/:*?"<>|]+/g, '_');
      U.download(r.blob, `${name}.${FMT[save.fmt].ext}`);
      m.close();
      U.toast(r.missed ? `저장했습니다 (${U.fmtBytes(r.blob.size)} · 목표 용량보다 큽니다)` : `저장했습니다 · ${U.fmtBytes(r.blob.size)}`, r.missed ? 'info' : 'ok');
    }));
    q('#sv-zip')?.addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
      if (!window.JSZip) U.fail('ZIP 라이브러리를 불러오지 못했습니다');
      const o = opts();
      remember();
      const zip = new window.JSZip();
      const used = new Set();
      m.close(); // 창을 닫고 진행 상황은 오른쪽 아래 카드로 보여 줌 (그동안 편집기는 계속 쓸 수 있음)
      const blob = await U.withProgress(`이미지 ${docs.length}장 ZIP으로 저장`, async (p) => {
        const list = docs.slice();
        for (let i = 0; i < list.length; i++) {
          const doc = list[i];
          p.set(i / (list.length + 1), `${i + 1}/${list.length}장 · ${doc.name}`);
          await U.tick();
          const r = await encode(doc === d ? src : flatten(doc), o);
          zip.file(uniqueName(`${U.baseName(doc.name).replace(/[\\/:*?"<>|]+/g, '_')}.${FMT[o.fmt].ext}`, used), r.blob);
        }
        return zip.generateAsync({ type: 'blob' }, (meta) => p.set((list.length + meta.percent / 100) / (list.length + 1), 'ZIP 묶는 중'));
      }, { doneText: (zb) => `저장했습니다 · ${U.fmtBytes(zb.size)}` });
      U.download(blob, 'images.zip', 'application/zip');
    }));

    if (el.size.value !== 'orig') el.sizeVal.value = el.size.value === 'width' ? (save.width || Math.round(src.width / 2)) : save.pct;
    syncForm();
    estimate();
  }
  $('#img-save').addEventListener('click', openSave);

  /* =========================================================
     용량 줄이기 — 해상도는 그대로 두고 파일만 작게
     · 자동: 눈으로 구분하기 어려운 수준(PSNR 40dB 이상)까지만 압축
     · 무손실: 픽셀이 하나도 바뀌지 않는 방법만 (메타데이터 빼기, PNG 다시 압축, WebP 무손실)
     · 목표 용량: 품질(PNG 는 색 수)을 낮춰 정한 용량 이하로
     결과가 원본보다 크면 원본을 그대로 둡니다.
     ========================================================= */
  const CP_PSNR = 40;
  const cpBox = $('#cp-box'), cpList = $('#cp-list');
  const cp = { mode: 'auto', fmt: 'same', target: 0 };
  let cpRun = 0;
  const STALE = Symbol('stale');
  const FMT_LABEL = { jpg: 'JPG', png: 'PNG', webp: 'WebP', gif: 'GIF', bmp: 'BMP', ico: 'ICO', avif: 'AVIF', svg: 'SVG', tiff: 'TIFF' };
  const origFmtOf = (d) => MIME_TO_FMT[d.origType] || (d.origType === 'image/gif' ? 'gif' : d.origType === 'image/svg+xml' ? 'svg' : null);
  // 원본 파일을 그대로 쓸 수 있는 상태인지 (편집 · 축소 없음)
  const pristine = (d) => !!d.file && !d.scaled && d.base === d.origBase && !d.objects.some((o) => !o.hidden);
  function sameFmt(d) {
    const f = origFmtOf(d);
    if (f === 'jpg') return 'jpg';
    if (f === 'webp' && supported.webp) return 'webp';
    return 'png';
  }

  /* ---------- 픽셀 ---------- */
  const pixelsOf = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  async function decodePixels(blob, w, h) {
    const bmp = await createImageBitmap(blob);
    try {
      if (bmp.width !== w || bmp.height !== h) return null;
      const c = makeCanvas(w, h), g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      return g.getImageData(0, 0, w, h).data;
    } finally { bmp.close?.(); }
  }
  /** 두 RGBA 픽셀 배열의 PSNR(dB). 투명도가 있으면 투명도를 곱한 색 + 투명도로 비교 */
  function psnr(a, b, opaque) {
    if (!b || a.length !== b.length) return 0;
    let se = 0, n;
    if (opaque) {
      for (let i = 0; i < a.length; i += 4) {
        const dr = a[i] - b[i], dg = a[i + 1] - b[i + 1], db = a[i + 2] - b[i + 2];
        se += dr * dr + dg * dg + db * db;
      }
      n = (a.length / 4) * 3;
    } else {
      for (let i = 0; i < a.length; i += 4) {
        const aa = a[i + 3], ab = b[i + 3];
        const dr = (a[i] * aa - b[i] * ab) / 255, dg = (a[i + 1] * aa - b[i + 1] * ab) / 255, db = (a[i + 2] * aa - b[i + 2] * ab) / 255, da = aa - ab;
        se += dr * dr + dg * dg + db * db + da * da;
      }
      n = a.length;
    }
    return se ? 10 * Math.log10((255 * 255 * n) / se) : Infinity;
  }
  const samePixels = (a, b) => {
    if (!b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  /** 불투명한지 · 회색조인지 · 256색 이하인지(색 → 번호) */
  function analyze(px) {
    const u32 = new Uint32Array(px.buffer, px.byteOffset, px.length >> 2);
    let opaque = true, gray = true, map = new Map(), prev = -1;
    for (let i = 0; i < u32.length; i++) {
      const v = u32[i];
      if (v === prev) continue;
      prev = v;
      if (opaque && (v >>> 24) !== 255) opaque = false;
      if (gray) { const r = v & 255; if (r !== ((v >>> 8) & 255) || r !== ((v >>> 16) & 255)) gray = false; }
      if (map && !map.has(v)) { if (map.size >= 256) map = null; else map.set(v, map.size); }
      if (!opaque && !gray && !map) break;
    }
    return { opaque, gray, colors: map };
  }

  /* ---------- PNG 직접 만들기 (색 수 · 회색조 · 투명도에 맞는 가장 작은 형태 + 줄마다 가장 좋은 필터) ---------- */
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u8, a, b) { let c = 0xffffffff; for (let i = a; i < b; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function pngChunk(type, data) {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
    return out;
  }
  const canDeflate = typeof CompressionStream === 'function';
  async function zlib(u8) {
    const s = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  /**
   * RGBA 픽셀 → PNG Blob.
   * pal: { colors: ABGR Uint32Array, idx: 픽셀별 번호 } — 없으면 256색 이하는 팔레트, 아니면 회색조 · RGB(A) 중 가장 작은 형태
   */
  async function encodePng(px, w, h, info, pal = null, alive = () => true) {
    const u32 = new Uint32Array(px.buffer, px.byteOffset, px.length >> 2);
    let colorType, depth = 8, raw, plte = null, trns = null;
    if (!pal && info.colors && !(info.gray && info.colors.size > 16)) {
      const idx = new Uint8Array(u32.length);
      let prev = -1, pi = 0;
      for (let i = 0; i < u32.length; i++) { const v = u32[i]; if (v !== prev) { prev = v; pi = info.colors.get(v); } idx[i] = pi; }
      pal = { colors: Uint32Array.from(info.colors.keys()), idx };
    }
    if (pal) {
      // 투명한 색을 앞쪽으로 (tRNS 를 짧게)
      const n = pal.colors.length;
      const order = [...Array(n).keys()].sort((a, b) => (pal.colors[a] >>> 24) - (pal.colors[b] >>> 24));
      const remap = new Uint8Array(n), ta = new Uint8Array(n);
      plte = new Uint8Array(n * 3);
      let nt = 0;
      order.forEach((old, i) => {
        const v = pal.colors[old];
        remap[old] = i;
        plte[i * 3] = v & 255; plte[i * 3 + 1] = (v >>> 8) & 255; plte[i * 3 + 2] = (v >>> 16) & 255;
        ta[i] = v >>> 24;
        if (ta[i] !== 255) nt = i + 1;
      });
      if (nt) trns = ta.slice(0, nt);
      colorType = 3;
      depth = n <= 2 ? 1 : n <= 4 ? 2 : n <= 16 ? 4 : 8;
      const per = 8 / depth, stride = Math.ceil(w / per);
      raw = new Uint8Array((stride + 1) * h);
      for (let y = 0; y < h; y++) {
        const off = y * (stride + 1) + 1, row = y * w;
        if (depth === 8) for (let x = 0; x < w; x++) raw[off + x] = remap[pal.idx[row + x]];
        else for (let x = 0; x < w; x++) raw[off + ((x / per) | 0)] |= remap[pal.idx[row + x]] << (8 - depth * ((x % per) + 1));
        if ((y & 255) === 255) { await U.tick(); if (!alive()) throw STALE; }
      }
    } else {
      const gray = info.gray, bpp = gray ? (info.opaque ? 1 : 2) : (info.opaque ? 3 : 4);
      colorType = gray ? (info.opaque ? 0 : 4) : (info.opaque ? 2 : 6);
      const stride = w * bpp;
      raw = new Uint8Array((stride + 1) * h);
      let line = new Uint8Array(stride), prev = new Uint8Array(stride);
      const f = [0, 1, 2, 3, 4].map(() => new Uint8Array(stride));
      const [f0, f1, f2, f3, f4] = f;
      for (let y = 0; y < h; y++) {
        let j = 0;
        for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
          if (gray) { line[j++] = px[i]; if (!info.opaque) line[j++] = px[i + 3]; }
          else { line[j++] = px[i]; line[j++] = px[i + 1]; line[j++] = px[i + 2]; if (!info.opaque) line[j++] = px[i + 3]; }
        }
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0;
        for (let i = 0; i < stride; i++) {
          const x = line[i], a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
          const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          const v1 = (x - a) & 255, v2 = (x - b) & 255, v3 = (x - ((a + b) >> 1)) & 255;
          const v4 = (x - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
          f0[i] = x; f1[i] = v1; f2[i] = v2; f3[i] = v3; f4[i] = v4;
          s0 += x < 128 ? x : 256 - x; s1 += v1 < 128 ? v1 : 256 - v1; s2 += v2 < 128 ? v2 : 256 - v2;
          s3 += v3 < 128 ? v3 : 256 - v3; s4 += v4 < 128 ? v4 : 256 - v4;
        }
        const sums = [s0, s1, s2, s3, s4];
        let best = 0;
        for (let t = 1; t < 5; t++) if (sums[t] < sums[best]) best = t;
        const off = y * (stride + 1);
        raw[off] = best;
        raw.set(f[best], off + 1);
        [line, prev] = [prev, line];
        if ((y & 63) === 63) { await U.tick(); if (!alive()) throw STALE; }
      }
    }
    const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
    dv.setUint32(0, w); dv.setUint32(4, h);
    ihdr[8] = depth; ihdr[9] = colorType;
    const idat = await zlib(raw);
    if (!alive()) throw STALE;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr)];
    if (plte) parts.push(pngChunk('PLTE', plte));
    if (trns) parts.push(pngChunk('tRNS', trns));
    parts.push(pngChunk('IDAT', idat), pngChunk('IEND', new Uint8Array(0)));
    return new Blob(parts, { type: 'image/png' });
  }

  /* ---------- 색 줄이기 (median cut + k-means 다듬기) → PNG 팔레트 ---------- */
  function quantize(px, maxColors) {
    const u32 = new Uint32Array(px.buffer, px.byteOffset, px.length >> 2);
    // 1) 색 모으기: 서로 다른 색이 아주 많으면 RGB 5비트 · 투명도 3비트 칸으로 묶음
    let exact = new Map(), prev = -1, run = null;
    for (let i = 0; i < u32.length; i++) {
      const v = u32[i];
      if (v === prev) { run.n++; continue; }
      prev = v;
      run = exact.get(v);
      if (run) run.n++;
      else {
        if (exact.size >= 120000) { exact = null; break; }
        run = { n: 1 };
        exact.set(v, run);
      }
    }
    const keyOf = exact ? (v) => v
      : (v) => ((v & 0xf8) << 10) | (((v >>> 8) & 0xf8) << 5) | ((v >>> 16) & 0xf8) | (v >>> 29);
    const list = [], idOf = new Map();
    if (exact) {
      for (const [v, e] of exact) { idOf.set(v, list.length); list.push({ r: v & 255, g: (v >>> 8) & 255, b: (v >>> 16) & 255, a: v >>> 24, n: e.n }); }
    } else {
      prev = -1;
      let acc = null;
      for (let i = 0; i < u32.length; i++) {
        const v = u32[i];
        if (v !== prev) {
          prev = v;
          const kk = keyOf(v), id = idOf.get(kk);
          if (id === undefined) { acc = { r: 0, g: 0, b: 0, a: 0, n: 0 }; idOf.set(kk, list.length); list.push(acc); } else acc = list[id];
        }
        acc.r += v & 255; acc.g += (v >>> 8) & 255; acc.b += (v >>> 16) & 255; acc.a += v >>> 24; acc.n++;
      }
      for (const e of list) { e.r /= e.n; e.g /= e.n; e.b /= e.n; e.a /= e.n; }
    }
    // 2) median cut
    const m = list.length;
    const ord = new Int32Array(m).map((_, i) => i);
    const CH = ['r', 'g', 'b', 'a'], WT = { r: 1, g: 1.2, b: 0.9, a: 1.2 };
    function stats(bx) {
      let range = -1, pop = 0;
      for (const ch of CH) {
        let lo = 1e9, hi = -1;
        for (let i = bx.s; i < bx.e; i++) { const v = list[ord[i]][ch]; if (v < lo) lo = v; if (v > hi) hi = v; }
        const r = (hi - lo) * WT[ch];
        if (r > range) { range = r; bx.ch = ch; }
      }
      for (let i = bx.s; i < bx.e; i++) pop += list[ord[i]].n;
      bx.range = range; bx.pop = pop;
      return bx;
    }
    const boxes = [stats({ s: 0, e: m })];
    while (boxes.length < maxColors) {
      let bi = -1, score = 0;
      boxes.forEach((bx, i) => { const sc = bx.e - bx.s > 1 ? bx.range * Math.sqrt(bx.pop) : 0; if (sc > score) { score = sc; bi = i; } });
      if (bi < 0) break;
      const bx = boxes[bi], ch = bx.ch;
      ord.set(Array.from(ord.subarray(bx.s, bx.e)).sort((x, y) => list[x][ch] - list[y][ch]), bx.s);
      let acc = 0, cut = bx.s + 1;
      for (let i = bx.s; i < bx.e - 1; i++) { acc += list[ord[i]].n; if (acc >= bx.pop / 2) { cut = i + 1; break; } }
      boxes.splice(bi, 1, stats({ s: bx.s, e: cut }), stats({ s: cut, e: bx.e }));
    }
    let pal = boxes.map((bx) => {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let i = bx.s; i < bx.e; i++) { const e = list[ord[i]]; r += e.r * e.n; g += e.g * e.n; b += e.b * e.n; a += e.a * e.n; n += e.n; }
      return { r: r / n, g: g / n, b: b / n, a: a / n };
    });
    // 3) k-means 로 한 번 다듬기
    const assign = new Uint16Array(m);
    const nearest = (e) => {
      let bi = 0, bd = Infinity;
      for (let j = 0; j < pal.length; j++) {
        const p = pal[j], dr = e.r - p.r, dg = e.g - p.g, db = e.b - p.b, da = e.a - p.a;
        const dd = dr * dr + dg * dg * 1.3 + db * db * 0.8 + da * da * 1.5;
        if (dd < bd) { bd = dd; bi = j; }
      }
      return bi;
    };
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < m; i++) assign[i] = nearest(list[i]);
      if (it === 1) break;
      const sum = pal.map(() => ({ r: 0, g: 0, b: 0, a: 0, n: 0 }));
      for (let i = 0; i < m; i++) { const e = list[i], s = sum[assign[i]]; s.r += e.r * e.n; s.g += e.g * e.n; s.b += e.b * e.n; s.a += e.a * e.n; s.n += e.n; }
      pal = pal.map((p, j) => (sum[j].n ? { r: sum[j].r / sum[j].n, g: sum[j].g / sum[j].n, b: sum[j].b / sum[j].n, a: sum[j].a / sum[j].n } : p));
    }
    const colors = Uint32Array.from(pal, (p) => {
      const a = Math.round(p.a), r = a ? Math.round(p.r) : 0, g = a ? Math.round(p.g) : 0, b = a ? Math.round(p.b) : 0;
      return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
    });
    // 4) 픽셀마다 번호 + 결과 픽셀 (PSNR 계산용)
    const idx = new Uint8Array(u32.length), out = new Uint32Array(u32.length);
    prev = -1;
    let pi = 0;
    for (let i = 0; i < u32.length; i++) {
      const v = u32[i];
      if (v !== prev) { prev = v; pi = assign[idOf.get(keyOf(v))]; }
      idx[i] = pi;
      out[i] = colors[pi];
    }
    return { colors, idx, px: new Uint8ClampedArray(out.buffer) };
  }

  /* ---------- 원본 파일에서 메타데이터만 빼기 (그림 데이터는 그대로) ---------- */
  const ascii = (u8, a, b) => String.fromCharCode(...u8.subarray(a, b));
  function exifOrientation(seg) {
    if (seg.length < 22 || ascii(seg, 4, 8) !== 'Exif') return 0;
    const t = 10, le = seg[t] === 0x49;
    const dv = new DataView(seg.buffer, seg.byteOffset, seg.byteLength);
    const ifd = t + dv.getUint32(t + 4, le);
    if (ifd + 2 > seg.length) return 0;
    const n = dv.getUint16(ifd, le);
    for (let j = 0; j < n; j++) {
      const e = ifd + 2 + j * 12;
      if (e + 12 > seg.length) break;
      if (dv.getUint16(e, le) === 0x0112) return dv.getUint16(e + 8, le);
    }
    return 0;
  }
  function exifWithOrientation(o) {   // 방향 정보만 담은 최소 EXIF (사진이 돌아가 보이지 않게)
    const b = new Uint8Array(36), dv = new DataView(b.buffer);
    b[0] = 0xff; b[1] = 0xe1; dv.setUint16(2, 34);
    b.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4);
    b.set([0x4d, 0x4d, 0, 0x2a], 10); dv.setUint32(14, 8);
    dv.setUint16(18, 1);
    dv.setUint16(20, 0x0112); dv.setUint16(22, 3); dv.setUint32(24, 1); dv.setUint16(28, o);
    dv.setUint32(32, 0);
    return b;
  }
  /** JPEG: EXIF(촬영 정보 · 위치 · 미리보기) · XMP · 주석 빼기. 색 프로필(ICC)과 Adobe 정보는 둠 */
  async function stripJpeg(file) {
    const u8 = new Uint8Array(await file.arrayBuffer());
    if (u8[0] !== 0xff || u8[1] !== 0xd8) return null;
    const parts = [u8.subarray(0, 2)];
    let i = 2, orient = 1, dropped = 0;
    while (i + 4 <= u8.length) {
      if (u8[i] !== 0xff) return null;
      const m = u8[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { parts.push(u8.subarray(i, i + 2)); i += 2; continue; }
      if (m === 0xd9) break;
      const end = i + 2 + ((u8[i + 2] << 8) | u8[i + 3]);
      if (end > u8.length) return null;
      if (m === 0xda) { parts.push(u8.subarray(i)); break; }   // 그림 데이터부터 끝까지 그대로
      const seg = u8.subarray(i, end);
      const app = m >= 0xe0 && m <= 0xef;
      const icc = m === 0xe2 && seg.length > 16 && ascii(seg, 4, 15) === 'ICC_PROFILE';
      const keep = !(m === 0xfe || (app && m !== 0xe0 && m !== 0xee && !icc));
      if (m === 0xe1) { const o = exifOrientation(seg); if (o) orient = o; }
      if (keep) parts.push(seg); else dropped += seg.length;
      i = end;
    }
    if (!dropped) return null;
    if (orient > 1 && orient <= 8) parts.splice(parts[1]?.[1] === 0xe0 ? 2 : 1, 0, exifWithOrientation(orient));
    return new Blob(parts, { type: 'image/jpeg' });
  }
  const PNG_KEEP = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'sRGB', 'gAMA', 'cHRM', 'iCCP', 'sBIT', 'pHYs']);
  /** PNG 를 덩어리(chunk) 단위로 훑기 */
  function pngChunks(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = [];
    if (ascii(u8, 1, 4) !== 'PNG') return null;
    let i = 8;
    while (i + 12 <= u8.length) {
      const end = i + 12 + dv.getUint32(i), type = ascii(u8, i + 4, i + 8);
      if (end > u8.length) break;
      out.push({ type, a: i, b: end });
      i = end;
      if (type === 'IEND') break;
    }
    return out;
  }
  /** PNG: 글 · 시간 · EXIF 같은 부가 정보 빼기 */
  async function stripPng(file) {
    const u8 = new Uint8Array(await file.arrayBuffer());
    const list = pngChunks(u8);
    if (!list) return null;
    const keep = list.filter((c) => PNG_KEEP.has(c.type));
    if (keep.length === list.length) return null;
    return new Blob([u8.subarray(0, 8), ...keep.map((c) => u8.subarray(c.a, c.b))], { type: 'image/png' });
  }
  /** 움직이는 이미지(GIF · APNG · WebP)인지 — 다시 만들면 첫 장면만 남으므로 건드리지 않음 */
  async function isAnimated(file, type = file.type) {
    const t = type;
    if (t === 'image/gif') {
      const u8 = new Uint8Array(await file.arrayBuffer());
      let n = 0;
      for (let i = 0; i + 2 < u8.length; i++) if (u8[i] === 0x21 && u8[i + 1] === 0xf9 && u8[i + 2] === 0x04 && ++n > 1) return true;
      return false;
    }
    if (t === 'image/png' || t === 'image/apng') {
      const list = pngChunks(new Uint8Array(await file.arrayBuffer()));
      return !!list?.some((c) => c.type === 'acTL');
    }
    if (t === 'image/webp') {
      const u8 = new Uint8Array(await file.slice(0, 64).arrayBuffer());
      return ascii(u8, 12, 16) === 'VP8X' && (u8[20] & 0x02) !== 0;
    }
    return false;
  }
  /** PNG 에 색 프로필(iCCP)이 있는지 — 있으면 다시 만들 때 색이 달라질 수 있어 무손실에서는 메타데이터 빼기만 */
  async function pngHasIcc(file) {
    const list = pngChunks(new Uint8Array(await file.arrayBuffer()));
    return !!list?.some((c) => c.type === 'iCCP');
  }

  /* ---------- 브라우저 WebP 무손실 지원 확인 (품질 1 → 픽셀 그대로인지) ---------- */
  let webpLL = null;
  function webpLossless() {
    if (!webpLL) {
      webpLL = (async () => {
        await detectFormats;
        if (!supported.webp) return false;
        const c = makeCanvas(48, 48), g = c.getContext('2d');
        const id = g.createImageData(48, 48);
        for (let i = 0; i < id.data.length; i += 4) {
          id.data[i] = (i * 7) & 255; id.data[i + 1] = ((i * 13) >> 3) & 255; id.data[i + 2] = (i >> 5) & 255; id.data[i + 3] = 255;
        }
        g.putImageData(id, 0, 0);
        const b = await U.canvasToBlob(c, 'image/webp', 1);
        return samePixels(pixelsOf(c), await decodePixels(b, 48, 48));
      })().catch(() => false);
    }
    return webpLL;
  }

  /* ---------- 손실 압축: 기준 화질을 지키는 가장 낮은 품질 찾기 ---------- */
  // 큰 이미지는 여러 곳에서 떼어 낸 표본으로 품질을 찾고, 마지막에 전체로 한 번 더 확인
  function sampleOf(src) {
    const W = src.width, H = src.height;
    if (W * H <= 3e6) return src;
    const cols = 3, rows = 2;
    const T = Math.max(16, Math.floor(Math.min(512, W / cols, H / rows) / 16) * 16);
    const c = makeCanvas(T * cols, T * rows), g = c.getContext('2d');
    for (let r = 0; r < rows; r++) {
      for (let k2 = 0; k2 < cols; k2++) {
        const sx = clamp(Math.round(((k2 + 0.5) * W) / cols - T / 2), 0, W - T);
        const sy = clamp(Math.round(((r + 0.5) * H) / rows - T / 2), 0, H - T);
        g.drawImage(src, sx, sy, T, T, k2 * T, r * T, T, T);
      }
    }
    return c;
  }
  async function lossyAuto(src, px, opaque, fid, alive, step) {
    const mime = FMT[fid].mime;
    const sample = sampleOf(src), spx = sample === src ? px : pixelsOf(sample);
    const test = async (q) => {
      const b = await U.canvasToBlob(sample, mime, q);
      const d2 = await decodePixels(b, sample.width, sample.height);
      if (!alive()) throw STALE;
      step();
      return psnr(spx, d2, opaque);
    };
    if (await test(0.97) < CP_PSNR) return null;   // 가장 높은 품질로도 기준 미달
    let lo = 0.4, hi = 0.97;
    for (let i = 0; i < 5; i++) {
      const mid = (lo + hi) / 2;
      if (await test(mid) >= CP_PSNR) hi = mid; else lo = mid;
    }
    let q = Math.round(hi * 100) / 100;
    for (let tries = 0; tries < 3; tries++) {
      const blob = await U.canvasToBlob(src, mime, q);
      const p = psnr(px, await decodePixels(blob, src.width, src.height), opaque);
      if (!alive()) throw STALE;
      step();
      if (p >= CP_PSNR - 0.2 || q >= 0.97) return { blob, fmt: fid, q, psnr: p };
      q = Math.min(0.97, q + 0.04);
    }
    return null;
  }
  /** 목표 용량 이하가 되는 가장 높은 품질 */
  async function lossyTarget(src, fid, target, alive, step) {
    const mime = FMT[fid].mime;
    const enc = async (q) => { const b = await U.canvasToBlob(src, mime, q); if (!alive()) throw STALE; step(); return b; };
    const top = await enc(0.95);
    if (top.size <= target) return { blob: top, fmt: fid, q: 0.95 };
    const low = await enc(0.05);
    if (low.size > target) return { blob: low, fmt: fid, q: 0.05, missed: true };
    let lo = 0.05, hi = 0.95, best = low, bq = 0.05;
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2, b = await enc(mid);
      if (b.size <= target) { best = b; bq = mid; lo = mid; } else hi = mid;
    }
    return { blob: best, fmt: fid, q: bq };
  }

  /* ---------- 이미지 한 장 줄이기 ---------- */
  async function compressDoc(d, o, alive, onFrac) {
    const pr = pristine(d), file = pr ? d.file : null, of = origFmtOf(d);
    const fmtOk = o.fmt === 'same' || o.fmt === 'best' || o.fmt === of;   // 원본 형식 그대로 둬도 되는지
    if (file && await isAnimated(file, d.origType)) return { blob: file, kept: true, note: '움직이는 이미지라 그대로 두었습니다' };
    let src = flatten(d);
    const W = src.width, H = src.height;
    let px = pixelsOf(src), info = analyze(px);
    let fmts = o.fmt === 'best' ? ['png', 'webp', 'jpg'] : [o.fmt === 'same' ? sameFmt(d) : o.fmt];
    fmts = fmts.filter((f) => f !== 'webp' || supported.webp);
    if (!fmts.length) fmts = ['png'];
    if (o.fmt === 'best' && !info.opaque) fmts = fmts.filter((f) => f !== 'jpg');
    // 사진처럼 색이 많은 큰 이미지는 '가장 작은 형식'에서 무손실 PNG 를 건너뜀 (손실 압축이 항상 더 작음)
    if (o.fmt === 'best' && o.mode !== 'lossless' && !info.colors && W * H > 4e6) fmts = fmts.filter((f) => f !== 'png');
    let note = '';
    if (fmts.includes('jpg') && !info.opaque) {   // JPG 를 직접 고른 경우: 투명한 부분은 흰색으로
      const c = makeCanvas(W, H), g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, W, H);
      g.drawImage(src, 0, 0);
      src = c; px = pixelsOf(c); info = analyze(px);
      note = '투명한 부분은 흰색으로 채웠습니다';
    }
    let done = 0;
    const total = fmts.length * (o.mode === 'lossless' ? 2 : 9) + 1;
    const step = () => { done++; onFrac(Math.min(0.97, done / total)); };
    const cands = [];
    const add = (r) => { if (r?.blob) cands.push(r); };
    const ll = await webpLossless();
    const pngLossless = async () => (canDeflate ? encodePng(px, W, H, info, null, alive) : U.canvasToBlob(src, 'image/png'));

    function finish(r) {
      if (!r) U.fail('줄이지 못했습니다');
      // 원본보다 크면 원본 그대로
      if (file && fmtOk && r.blob.size >= file.size) return { blob: file, kept: true, note: '이미 충분히 작아 원본을 그대로 둡니다' };
      return { ...r, note: r.note || note };
    }

    if (o.mode === 'target') {
      const target = o.target * 1024;
      if (file && fmtOk && file.size <= target) return { blob: file, kept: true, note: '이미 목표 용량보다 작습니다' };
      for (const f of fmts) {
        if (f !== 'png') { add(await lossyTarget(src, f, target, alive, step)); continue; }
        const b0 = await pngLossless();
        step();
        if (b0.size <= target || !canDeflate) { add({ blob: b0, fmt: 'png', lossless: true, missed: b0.size > target }); continue; }
        let r = { blob: b0, fmt: 'png', lossless: true, missed: true };
        for (const n of [256, 128, 64, 32, 16, 8, 4, 2]) {
          if (info.colors && n >= info.colors.size) continue;
          const qz = quantize(px, n);
          await U.tick();
          if (!alive()) throw STALE;
          const b = await encodePng(qz.px, W, H, info, { colors: qz.colors, idx: qz.idx }, alive);
          step();
          if (b.size < r.blob.size) r = { blob: b, fmt: 'png', colors: n, psnr: psnr(px, qz.px, info.opaque), missed: b.size > target };
          if (b.size <= target) break;
        }
        add(r);
      }
      // 목표를 맞춘 것 중 화질(PSNR)이 가장 좋은 것, 없으면 가장 작은 것
      const ok = cands.filter((c) => !c.missed);
      for (const c of ok) {
        if (c.psnr == null && !c.lossless) c.psnr = psnr(px, await decodePixels(c.blob, W, H), info.opaque);
        if (!alive()) throw STALE;
      }
      const score = (c) => (c.lossless ? Infinity : c.psnr);
      const pick = ok.length ? ok.sort((a, b) => score(b) - score(a))[0] : cands.sort((a, b) => a.blob.size - b.blob.size)[0];
      if (o.fmt === 'same' && pick?.fmt === 'png' && !info.colors && pick.psnr < 35 && supported.webp) {
        note = note || '형식을 ‘가장 작은 형식’으로 바꾸면 같은 용량에서 화질이 훨씬 좋습니다';
      }
      return finish(pick);
    }

    // 무손실 후보: 원본에서 메타데이터만 빼기
    if (file && (fmts.includes(of) || o.fmt === 'best')) {
      if (of === 'jpg') add({ blob: await stripJpeg(file), fmt: 'jpg', lossless: true, stripped: true });
      if (of === 'png') add({ blob: await stripPng(file), fmt: 'png', lossless: true, stripped: true });
      step();
    }
    if (!alive()) throw STALE;
    const iccPng = file && of === 'png' ? await pngHasIcc(file) : false;
    // 무손실 확인: 원본 파일과 새 파일을 같은 방법으로 열어 픽셀이 모두 같은지 (반투명 픽셀은 브라우저 계산 때문에 1씩 어긋날 수 있음)
    let refPx = null;
    const exact = async (b) => {
      if (!file) return true;   // 편집한 이미지: 지금 화면의 픽셀을 그대로 담았으면 무손실
      // 브라우저가 직접 못 여는 원본(TIFF · SVG)은 이 페이지가 연 픽셀이 곧 원본
      refPx ||= await decodePixels(file, W, H).catch(() => null) || px;
      return samePixels(refPx, await decodePixels(b, W, H));
    };
    for (const f of fmts) {
      if (f === 'png') {
        if (!(o.mode === 'lossless' && iccPng)) {
          const b = await pngLossless();
          step();
          if (await exact(b)) add({ blob: b, fmt: 'png', lossless: true });
          else if (o.mode !== 'lossless') add({ blob: b, fmt: 'png', psnr: psnr(px, await decodePixels(b, W, H), info.opaque) });
        }
        if (o.mode === 'auto' && !info.colors && canDeflate) {   // 256색으로 줄여도 화질 기준을 넘는지
          const qz = quantize(px, 256);
          await U.tick();
          if (!alive()) throw STALE;
          const p = psnr(px, qz.px, info.opaque);
          step();
          if (p >= CP_PSNR) add({ blob: await encodePng(qz.px, W, H, info, { colors: qz.colors, idx: qz.idx }, alive), fmt: 'png', colors: 256, psnr: p });
        }
      } else if (f === 'webp') {
        if (ll && (o.mode === 'lossless' || info.colors || W * H <= 4e6)) {
          const b = await U.canvasToBlob(src, 'image/webp', 1);
          step();
          if (file ? await exact(b) : samePixels(px, await decodePixels(b, W, H))) add({ blob: b, fmt: 'webp', lossless: true });
        }
        if (o.mode === 'auto') add(await lossyAuto(src, px, info.opaque, 'webp', alive, step));
      } else if (f === 'jpg' && o.mode === 'auto') {
        add(await lossyAuto(src, px, info.opaque, 'jpg', alive, step));
      }
      if (!alive()) throw STALE;
    }
    if (!cands.length) {
      if (file && fmtOk) {
        return { blob: file, kept: true, note: o.mode === 'lossless' ? '픽셀을 그대로 지키면서 더 줄일 수 없어 원본을 그대로 둡니다' : '화질을 지키며 더 줄일 수 없어 원본을 그대로 둡니다' };
      }
      if (o.mode === 'lossless') {   // 고른 형식으로는 무손실이 안 됨 → PNG
        add({ blob: await pngLossless(), fmt: 'png', lossless: true });
        if (fmts.includes('jpg')) note = note || 'JPG는 다시 만들면 화질이 바뀌어 PNG로 만들었습니다';
        else if (fmts.includes('webp')) note = note || 'WebP 무손실을 쓸 수 없어 PNG로 만들었습니다';
      } else {
        const f = fmts[0];
        add({ blob: await U.canvasToBlob(src, FMT[f].mime, FMT[f].lossy ? 0.95 : undefined), fmt: f, q: FMT[f].lossy ? 0.95 : null });
      }
    }
    const best = cands.sort((a, b) => a.blob.size - b.blob.size)[0];
    // 사진처럼 색이 많은 PNG 를 PNG 로 두면 줄어드는 폭이 작음 → 형식 바꾸기 안내
    if (o.fmt === 'same' && best.fmt === 'png' && !info.colors && W * H > 1e6 && supported.webp) {
      note = note || '사진이라면 형식을 ‘가장 작은 형식’으로 바꾸면 훨씬 줄어듭니다';
    }
    return finish(best);
  }

  /* ---------- 실행 · 화면 ---------- */
  const cpKey = (d) => `${d.version}|${pristine(d)}|${cp.mode}|${cp.fmt}|${cp.mode === 'target' ? cp.target : ''}`;
  const cpResult = (d) => (d.cp && d.cp.key === cpKey(d) ? d.cp : null);
  const resultName = (d, r) => (r.kept ? d.name : `${U.baseName(d.name).replace(/[\\/:*?"<>|]+/g, '_')}.${FMT[r.fmt]?.ext || r.fmt}`);

  async function runCompress() {
    if (tool !== 'compress' || !cur) return;
    const my = ++cpRun;
    const alive = () => my === cpRun && tool === 'compress';
    updateCpHint();
    if (cp.mode === 'target' && !(cp.target > 0)) { renderCompress(); return; }
    await detectFormats;
    if (!alive()) return;
    const todo = docs.filter((d) => !cpResult(d));
    todo.forEach((d) => { d.cpBusy = my; d.cpFrac = 0; });
    renderCompress();
    if (!todo.length) return;
    const heavy = todo.length > 1 || todo.some((d) => d.base.width * d.base.height > 2e6);
    const prog = heavy ? U.progress('용량 줄이기', { fraction: 0, label: `0/${todo.length}장` }) : null;
    for (let i = 0; i < todo.length && alive(); i++) {
      const d = todo[i];
      if (!docs.includes(d)) continue;
      prog?.set(i / todo.length, `${i + 1}/${todo.length}장 · ${d.name}`);
      const key = cpKey(d);
      await U.tick();
      try {
        const r = await compressDoc(d, { ...cp }, alive, (f) => {
          d.cpFrac = f;
          prog?.set((i + f) / todo.length);
          paintRowProgress(d);
        });
        if (!alive()) break;
        d.cp = { key, r };
      } catch (e) {
        if (e === STALE || !alive()) break;
        console.error(e);
        d.cp = { key, err: e?.userMessage || '줄이지 못했습니다' };
      }
      if (d.cpBusy === my) d.cpBusy = 0;
      renderCompress();
    }
    todo.forEach((d) => { if (d.cpBusy === my) d.cpBusy = 0; });
    if (!alive()) { prog?.close(); return; }
    const t = totals();
    prog?.done(t.before ? `${U.fmtBytes(t.before)} → ${U.fmtBytes(t.after)}` : '완료');
  }

  function totals() {
    let before = 0, after = 0, n = 0;
    for (const d of docs) {
      const r = cpResult(d)?.r;
      if (!r || d.cpBusy || !d.file || d.scaled) continue;
      n++;
      after += r.blob.size;
      before += d.file.size;
    }
    return { before, after, n };
  }

  function updateCpHint() {
    const H = {
      auto: '해상도는 그대로 두고, 눈으로 차이를 느끼기 어려운 수준(PSNR 40dB 이상)까지만 압축합니다. 더 작아지지 않으면 원본을 그대로 둡니다.',
      lossless: '픽셀이 하나도 바뀌지 않습니다. 촬영 정보 같은 메타데이터를 빼고 압축 방식만 바꾸므로 줄어드는 폭은 작을 수 있습니다.',
      target: '정한 용량 이하가 될 때까지 품질(PNG는 색 수)을 낮춥니다. 해상도는 줄이지 않습니다.',
    };
    $('#cp-hint').textContent = H[cp.mode];
    $('#cp-target-wrap').hidden = cp.mode !== 'target';
    $('#cp-fmt option[value="jpg"]').disabled = cp.mode === 'lossless';
    if (cp.mode === 'lossless' && cp.fmt === 'jpg') { cp.fmt = 'same'; $('#cp-fmt').value = 'same'; }
    $$('#cp-mode button').forEach((b) => b.classList.toggle('active', b.dataset.v === cp.mode));
  }

  function rowThumb(d) {
    const c = makeCanvas(1, 1), dpr = window.devicePixelRatio || 1, S = Math.round(56 * dpr);
    const sc = Math.min(S / d.thumb.width, S / d.thumb.height, 1);
    c.width = Math.max(1, Math.round(d.thumb.width * sc));
    c.height = Math.max(1, Math.round(d.thumb.height * sc));
    c.getContext('2d').drawImage(d.thumb, 0, 0, c.width, c.height);
    c.style.width = `${c.width / dpr}px`;
    c.style.height = `${c.height / dpr}px`;
    return c;
  }
  function paintRowProgress(d) {
    const bar = cpList.querySelector(`.cp-row[data-id="${d.id}"] .cp-bar > i`);
    if (bar) bar.style.width = `${Math.round((d.cpFrac || 0) * 100)}%`;
  }
  const pctHtml = (diff) => `<span class="cp-pct ${diff <= 0 ? 'down' : 'up'}">${diff <= 0 ? '−' : '+'}${Math.abs(diff * 100).toFixed(Math.abs(diff) < 0.1 ? 1 : 0)}%</span>`;

  function renderCompress() {
    if (tool !== 'compress') return;
    cpList.textContent = '';
    for (const d of docs) {
      const row = document.createElement('div');
      row.className = 'cp-row';
      row.dataset.id = String(d.id);
      const res = cpResult(d), r = res?.r, err = res?.err;
      const before = d.file && !d.scaled ? d.file.size : null;
      const fmtIn = FMT_LABEL[origFmtOf(d)] || '';
      let state;
      if (d.cpBusy) state = '<span class="cp-busy">줄이는 중…</span><span class="cp-bar"><i></i></span>';
      else if (cp.mode === 'target' && !(cp.target > 0)) state = '<span class="faint">목표 용량을 입력하세요</span>';
      else if (err) state = `<span class="cp-err">${U.escapeHtml(err)}</span>`;
      else if (r) {
        const detail = [];
        if (!r.kept) {
          detail.push(FMT_LABEL[r.fmt] || r.fmt);
          if (r.stripped) detail.push('메타데이터만 제거');
          else if (r.lossless) detail.push('무손실');
          else if (r.colors) detail.push(`${r.colors}색`);
          else if (r.q != null) detail.push(`품질 ${Math.round(r.q * 100)}`);
          if (r.psnr != null && Number.isFinite(r.psnr) && !r.lossless) detail.push(`PSNR ${r.psnr.toFixed(1)}dB`);
          if (r.missed) detail.push('<span class="cp-err">목표 용량까지 줄이지 못했습니다</span>');
        }
        if (r.note) detail.push(U.escapeHtml(r.note));
        const pct = before == null ? '' : r.kept ? '<span class="cp-pct same">그대로</span>' : pctHtml((r.blob.size - before) / before);
        state = `<span class="cp-sizes">${before ? `<span class="cp-from">${U.fmtBytes(before)}</span><span class="cp-arrow" data-icon="arrow-right"></span>` : ''}<strong>${U.fmtBytes(r.blob.size)}</strong>${pct}</span>
          <span class="cp-detail">${detail.join(' · ')}</span>`;
      } else state = '<span class="faint">대기 중</span>';
      const th = document.createElement('button');
      th.type = 'button';
      th.className = 'cp-thumb';
      th.title = '크게 보기 · 원본과 비교';
      th.appendChild(rowThumb(d));
      row.appendChild(th);
      const info = document.createElement('div');
      info.className = 'cp-info';
      info.innerHTML = `<div class="cp-name" title="${U.escapeHtml(d.name)}">${U.escapeHtml(d.name)}</div>
        <div class="cp-meta">${d.base.width} × ${d.base.height}px${fmtIn ? ` · ${fmtIn}` : ''}${d.file && !pristine(d) ? ' · 편집한 상태로' : ''}</div>
        <div class="cp-state">${state}</div>`;
      row.appendChild(info);
      const acts = document.createElement('div');
      acts.className = 'cp-acts';
      acts.innerHTML = `<button type="button" class="btn btn-sm" data-act="save"${r && !d.cpBusy ? '' : ' disabled'}><span data-icon="download"></span>저장</button>
        <button type="button" class="ibtn" data-act="remove" title="목록에서 빼기" aria-label="목록에서 빼기"><span data-icon="x"></span></button>`;
      row.appendChild(acts);
      cpList.appendChild(row);
      if (d.cpBusy) paintRowProgress(d);
    }
    U.hydrateIcons(cpList);
    const t = totals();
    $('#cp-sum').innerHTML = t.n && t.before ? `${t.n}장 · ${U.fmtBytes(t.before)} → <strong>${U.fmtBytes(t.after)}</strong> ${pctHtml((t.after - t.before) / t.before)}` : '';
    const ready = docs.filter((d) => cpResult(d)?.r);
    $('#cp-save-all').disabled = !ready.length || docs.some((d) => d.cpBusy);
    $('#cp-save-all-text').textContent = docs.length > 1 ? `모두 저장 (ZIP · ${docs.length}장)` : '저장';
  }

  cpList.addEventListener('click', (e) => {
    const row = e.target.closest('.cp-row');
    if (!row) return;
    const d = docs.find((x) => x.id === Number(row.dataset.id));
    if (!d) return;
    const act = e.target.closest('[data-act]')?.dataset.act;
    const r = cpResult(d)?.r;
    if (act === 'remove') removeDoc(d);
    else if (act === 'save' && r) U.download(r.blob, resultName(d, r));
    else if (e.target.closest('.cp-thumb')) previewResult(d, r);
  });

  function previewResult(d, r) {
    const before = d.file && !d.scaled ? d.file : null;
    const urls = [];
    const url = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
    const showRes = !!(r && !r.kept);
    const body = document.createElement('div');
    body.className = 'cp-preview';
    body.innerHTML = `<div class="seg cpv-seg">
        ${showRes ? `<button type="button" data-v="after" class="active">결과 · ${U.fmtBytes(r.blob.size)}</button>` : ''}
        <button type="button" data-v="before"${showRes ? '' : ' class="active"'}>원본${before ? ` · ${U.fmtBytes(before.size)}` : ''}</button>
      </div>
      <div class="cpv-img" title="눌러서 실제 크기 / 화면 맞춤"><img alt=""></div>
      <p class="hint">이미지를 누르면 실제 크기(100%)로 봅니다. 결과와 원본을 번갈아 눌러 비교하세요.</p>`;
    const img = body.querySelector('img'), seg = body.querySelector('.cpv-seg');
    const srcBefore = before ? url(before) : flatten(d).toDataURL('image/png');
    const srcAfter = showRes ? url(r.blob) : srcBefore;
    img.src = showRes ? srcAfter : srcBefore;
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      $$('button', seg).forEach((x) => x.classList.toggle('active', x === b));
      img.src = b.dataset.v === 'after' ? srcAfter : srcBefore;
    });
    body.querySelector('.cpv-img').addEventListener('click', (e) => e.currentTarget.classList.toggle('actual'));
    U.modal({ title: d.name, body, width: 960, onClose: () => urls.forEach((u) => URL.revokeObjectURL(u)) });
  }

  $('#cp-mode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b || cp.mode === b.dataset.v) return;
    cp.mode = b.dataset.v;
    if (cp.mode === 'target') setTimeout(() => $('#cp-target').focus(), 0);
    runCompress();
  });
  $('#cp-fmt').addEventListener('change', () => { cp.fmt = $('#cp-fmt').value; runCompress(); });
  let cpTimer = 0;
  $('#cp-target').addEventListener('input', () => {
    cp.target = Math.max(0, U.num($('#cp-target').value) || 0);
    clearTimeout(cpTimer);
    cpTimer = setTimeout(runCompress, 450);
  });
  $('#cp-add').addEventListener('click', () => dz.open());
  $('#cp-save-all').addEventListener('click', (e) => U.busy(e.currentTarget, async () => {
    const ready = docs.map((d) => ({ d, r: cpResult(d)?.r })).filter((x) => x.r);
    if (!ready.length) return;
    if (ready.length === 1) { U.download(ready[0].r.blob, resultName(ready[0].d, ready[0].r)); return; }
    if (!window.JSZip) U.fail('ZIP 라이브러리를 불러오지 못했습니다');
    const zip = new window.JSZip(), used = new Set();
    ready.forEach(({ d, r }) => zip.file(uniqueName(resultName(d, r), used), r.blob));
    const blob = await U.withProgress(`이미지 ${ready.length}장 ZIP으로 저장`, (p) =>
      zip.generateAsync({ type: 'blob' }, (m) => p.set(m.percent / 100, 'ZIP 묶는 중')), { doneText: (zb) => `저장했습니다 · ${U.fmtBytes(zb.size)}` });
    U.download(blob, 'images-compressed.zip', 'application/zip');
  }));

  /* =========================================================
     키보드 · 해시
     ========================================================= */
  document.addEventListener('keydown', (e) => {
    if (!cur || editorEl.hidden || editing) return;
    if (document.querySelector('.modal-backdrop')) return;
    const el = document.activeElement;
    const typing = el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ||
      (el.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'button', 'radio'].includes(el.type)));
    if (typing) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'c' && (e.shiftKey || !String(window.getSelection?.() || ''))) { e.preventDefault(); copyCurrent(); }
    else if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && key === 'y') { e.preventDefault(); redo(); }
    else if (mod && key === 's') { e.preventDefault(); openSave(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selected()) { e.preventDefault(); deleteSelected(); }
    else if (e.key === 'Escape') {
      if (tool === 'crop') resetCrop();
      selectedId = null;
      refreshOpts();
      render();
    } else if (e.key === 'Enter' && tool === 'crop') { e.preventDefault(); applyCrop(); }
    else if (!mod && !e.altKey && KEYS[key]) {
      if (key === 'u' && tool === 'shape') {   // 도형 도구에서 U → 다음 도형
        shapeKind = SHAPES[(SHAPES.indexOf(shapeKind) + 1) % SHAPES.length];
        syncUiFromSt();
      } else setTool(KEYS[key]);
    }
  });

  function applyHash() {
    const h = location.hash.slice(1);
    if (h === 'save') {
      if (cur) { history.replaceState(null, '', `#${tool}`); openSave(); } else pendingSave = true;
    } else if (TOOLS.includes(h)) {
      if (cur) setTool(h); else tool = h;
    }
  }
  window.addEventListener('hashchange', applyHash);

  /* ---------- 초기화 ---------- */
  applyHash();
  $$('#img-tools [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  syncUiFromSt();
  syncMzUi();
  refreshOpts();
})();
