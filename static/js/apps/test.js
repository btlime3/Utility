/* 접속 환경 테스트: 기기 정보 · IP · 인터넷 속도
   - 기기 정보는 브라우저가 웹사이트에 알려 주는 값만 읽습니다.
   - IP 와 속도는 이 사이트 서버(/api/*)와만 주고받으며, 서버는 아무것도 저장하지 않습니다. */
(() => {
  'use strict';
  const $ = U.$;
  const NA = '알 수 없음';

  U.registerIcons({
    monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    cpu: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    wifi: '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>',
  });

  /* ---------- 공통 ---------- */
  const safe = (fn, fallback = null) => { try { const v = fn(); return v === undefined ? fallback : v; } catch { return fallback; } };
  const yn = (b) => (b == null ? null : b ? '예' : '아니요');
  const mm = (q) => safe(() => window.matchMedia(q).matches, null);
  const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
  const fmtMbps = (v) => (!Number.isFinite(v) ? '-' : v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : String(Math.round(v)));

  /**
   * dl 에 [항목, 값, { live: 'key', html: true }] 줄을 그립니다. 값이 null/'' 이면 '알 수 없음'.
   * live 키를 주면 나중에 liveSet(key, 값) 으로 갱신할 수 있습니다.
   */
  const liveCells = {};
  const renderKV = (dl, rows) => {
    dl.innerHTML = '';
    rows.forEach(([k, v, opt = {}]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      setCell(dd, v);
      if (opt.title) dd.title = opt.title;
      if (opt.live) liveCells[opt.live] = dd;
      dl.append(dt, dd);
    });
  };
  function setCell(dd, v) {
    const empty = v == null || v === '';
    dd.classList.toggle('na', empty);
    if (empty) { dd.textContent = NA; return; }
    if (v === '예' || v === '아니요') {
      dd.innerHTML = `<span class="${v === '예' ? 'ts-yes' : 'ts-no'}">${v}</span>`;
      return;
    }
    dd.textContent = v;
  }
  const liveSet = (key, v) => { if (liveCells[key]) setCell(liveCells[key], v); };

  /* ==========================================================
     운영체제 · 브라우저 해석
     ========================================================== */
  const UA = navigator.userAgent || '';
  function parseUA(ua) {
    let os = null, osVer = '', m;
    // UA 만으로는 Windows 10 과 11 을 구분할 수 없음 (아래 userAgentData 로 정확히 확인)
    if ((m = /Windows NT ([\d.]+)/.exec(ua))) { os = 'Windows'; osVer = { '10.0': '10 / 11', '6.3': '8.1', '6.2': '8', '6.1': '7' }[m[1]] || m[1]; }
    else if ((m = /(iPhone|iPad|iPod)[^)]*? OS ([\d_]+)/.exec(ua))) { os = m[1] === 'iPad' ? 'iPadOS' : 'iOS'; osVer = m[2].replace(/_/g, '.'); }
    else if ((m = /Android ([\d.]+)/.exec(ua))) { os = 'Android'; osVer = m[1]; }
    else if ((m = /Mac OS X ([\d_.]+)/.exec(ua))) { os = 'macOS'; osVer = m[1].replace(/_/g, '.'); }
    else if (/CrOS/.test(ua)) os = 'ChromeOS';
    else if (/Linux/.test(ua)) os = 'Linux';
    const tests = [
      ['카카오톡 인앱 브라우저', /KAKAOTALK\/?\s?([\d.]+)?/i],
      ['네이버 앱', /NAVER\(inapp;[^)]*?([\d.]+)?\)/],
      ['삼성 인터넷', /SamsungBrowser\/([\d.]+)/],
      ['네이버 웨일', /Whale\/([\d.]+)/],
      ['Microsoft Edge', /Edg(?:e|A|iOS)?\/([\d.]+)/],
      ['Opera', /(?:OPR|OPiOS)\/([\d.]+)/],
      ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/],
      ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/],
      ['Safari', /Version\/([\d.]+)[^]*Safari/],
    ];
    let browser = null, bVer = '';
    for (const [name, re] of tests) { const r = re.exec(ua); if (r) { browser = name; bVer = r[1] || ''; break; } }
    const engine = /Firefox|FxiOS/.test(ua) && !/iPhone|iPad/.test(ua) ? 'Gecko'
      : /iPhone|iPad|iPod/.test(ua) || (browser === 'Safari') ? 'WebKit'
        : /Chrome|Chromium|Edg|OPR|Whale|SamsungBrowser/.test(ua) ? 'Blink' : null;
    return { os, osVer, browser, bVer, engine };
  }
  const BRAND_NAMES = { 'Google Chrome': 'Chrome', 'Microsoft Edge': 'Microsoft Edge', Whale: '네이버 웨일', Opera: 'Opera', 'Samsung Internet': '삼성 인터넷', 'Brave': 'Brave', 'Yandex': 'Yandex', 'Vivaldi': 'Vivaldi' };
  async function systemInfo() {
    const p = parseUA(UA);
    let os = p.os, osVer = p.osVer, browser = p.browser, bVer = p.bVer, arch = null, model = null, mobile = null;
    const uad = navigator.userAgentData;
    if (uad) {
      mobile = uad.mobile;
      const hi = await withTimeout(safe(() => uad.getHighEntropyValues(['platformVersion', 'architecture', 'bitness', 'model', 'fullVersionList']), Promise.resolve(null)).catch(() => null), 1500);
      if (hi) {
        const pv = hi.platformVersion || '';
        const major = parseInt(pv, 10);
        if (uad.platform === 'Windows' || hi.platform === 'Windows') {
          os = 'Windows';
          if (Number.isFinite(major)) osVer = major >= 13 ? '11' : major > 0 ? '10' : osVer;
        } else if (uad.platform === 'macOS' && pv) { os = 'macOS'; osVer = pv.replace(/\.0$/, ''); }
        else if (uad.platform === 'Android' && pv) { os = 'Android'; osVer = pv.replace(/(\.0)+$/, ''); }
        else if (uad.platform === 'Chrome OS') os = 'ChromeOS';
        if (hi.architecture) arch = `${hi.architecture === 'x86' ? 'x86' : hi.architecture.toUpperCase()}${hi.bitness ? ` ${hi.bitness}비트` : ''}`;
        if (hi.model) model = hi.model;
        const list = (hi.fullVersionList || []).filter((b) => !/not.?a.?brand/i.test(b.brand));
        const pick = list.find((b) => BRAND_NAMES[b.brand]) || list.find((b) => b.brand !== 'Chromium') || list[0];
        // 인앱·삼성 인터넷처럼 UA 로만 알 수 있는 경우는 UA 해석 결과를 우선
        if (pick && !['카카오톡 인앱 브라우저', '네이버 앱', '삼성 인터넷', '네이버 웨일'].includes(browser)) {
          browser = BRAND_NAMES[pick.brand] || pick.brand;
          bVer = pick.version;
        }
      }
    }
    const touch = navigator.maxTouchPoints || 0;
    let type;
    if (mobile === true || /Mobi|iPhone|iPod/.test(UA)) type = '모바일';
    else if (/iPad/.test(UA) || (/Macintosh/.test(UA) && touch > 1) || (/Android/.test(UA) && !/Mobile/.test(UA))) type = '태블릿';
    else type = '데스크톱 (PC)';
    return { os, osVer, browser, bVer, engine: p.engine, arch, model, type };
  }

  /* ---------- GPU ---------- */
  function gpuInfo() {
    const out = { webgl: false, webgl2: false, renderer: null, vendor: null };
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (gl) {
        out.webgl = true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        out.renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        out.vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      const c2 = document.createElement('canvas');
      const gl2 = c2.getContext('webgl2');
      if (gl2) { out.webgl2 = true; gl2.getExtension('WEBGL_lose_context')?.loseContext(); }
    } catch { /* 지원 안 함 */ }
    return out;
  }
  /** "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)" → "NVIDIA GeForce RTX 3060" */
  const cleanGpu = (s) => {
    if (!s) return null;
    const m = /^ANGLE \((.*)\)$/.exec(s);
    let name = m ? (m[1].split(', ')[1] || m[1]) : s;
    name = name.replace(/\s*\(0x[0-9a-f]+\)/i, '').replace(/\s+Direct3D.*$/i, '').replace(/\s+\(.*?\)\s*$/, '').trim();
    return name || s;
  };

  /* ==========================================================
     기기 정보 그리기
     ========================================================== */
  let sys = null;
  const screenRows = () => {
    const dpr = window.devicePixelRatio || 1;
    const sw = screen.width, sh = screen.height;
    const orient = safe(() => screen.orientation.type, null);
    return [
      ['화면 해상도', sw ? `${sw} × ${sh}` : null],
      ['실제 픽셀', sw ? `${Math.round(sw * dpr)} × ${Math.round(sh * dpr)}` : null],
      ['사용 가능한 영역', screen.availWidth ? `${screen.availWidth} × ${screen.availHeight}` : null],
      ['브라우저 창 (보이는 영역)', `${window.innerWidth} × ${window.innerHeight}`, { live: 'viewport' }],
      ['픽셀 비율 (배율)', `${+dpr.toFixed(3)} (${Math.round(dpr * 100)}%)`, { live: 'dpr' }],
      ['색 깊이', screen.colorDepth ? `${screen.colorDepth}비트` : null],
      ['색 영역', mm('(color-gamut: rec2020)') ? 'Rec.2020' : mm('(color-gamut: p3)') ? 'Display P3 (넓은 색)' : mm('(color-gamut: srgb)') ? 'sRGB' : null],
      ['HDR', mm('(dynamic-range: high)') == null ? null : mm('(dynamic-range: high)') ? '지원' : '지원 안 함'],
      ['방향', orient ? `${orient.startsWith('portrait') ? '세로' : '가로'}${Number.isFinite(screen.orientation?.angle) ? ` (${screen.orientation.angle}°)` : ''}` : null, { live: 'orient' }],
    ];
  };
  const tz = safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone, null);
  const utcOffset = () => {
    const off = -new Date().getTimezoneOffset();
    const s = off >= 0 ? '+' : '−';
    const a = Math.abs(off);
    return `UTC${s}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
  };
  const nowText = () => new Date().toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'medium' });

  /** 한 묶음에서 오류가 나도 다른 묶음은 그려지도록 */
  const guard = (dl, fn) => { try { fn(); } catch (e) { console.warn(e); renderKV(dl, [['정보', null]]); } };

  async function renderDevice() {
    try { sys = await systemInfo(); } catch { sys = parseUA(UA); sys.type = null; }
    const gpu = gpuInfo();
    const osText = sys.os ? `${sys.os}${sys.osVer ? ` ${sys.osVer}` : ''}` : null;
    const brText = sys.browser ? `${sys.browser}${sys.bVer ? ` ${sys.bVer}` : ''}` : null;

    guard($('#kv-system'), () => renderKV($('#kv-system'), [
      ['운영체제', osText],
      ['브라우저', brText],
      ['렌더링 엔진', sys.engine],
      ['기기 종류', sys.type],
      ...(sys.arch ? [['CPU 구조', sys.arch]] : []),
      ...(sys.model ? [['기기 모델', sys.model]] : []),
      ['User-Agent', UA, { title: UA }],
    ]));
    $('#kv-system').lastElementChild?.classList.add('small');

    const mem = navigator.deviceMemory;
    const hwRows = [
      ['CPU 논리 코어', navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency}개` : null],
      ['메모리 (대략)', mem ? `약 ${mem}GB` : null, { title: '브라우저가 개인정보 보호를 위해 반올림해서 알려 주는 값입니다 (실제보다 적게 나올 수 있음)' }],
      ['그래픽 (GPU)', cleanGpu(gpu.renderer), { title: gpu.renderer || '' }],
      ['GPU 제조사', gpu.vendor && !/^WebKit$|^Mozilla$/i.test(gpu.vendor) ? gpu.vendor.replace(/^Google Inc\. \((.+)\)$/, '$1') : null],
      ['터치 지원', navigator.maxTouchPoints > 0 ? `예 (동시 ${navigator.maxTouchPoints}점)` : '아니요'],
      ['배터리', null, { live: 'battery' }],
    ];
    guard($('#kv-hardware'), () => renderKV($('#kv-hardware'), hwRows));

    guard($('#kv-screen'), () => renderKV($('#kv-screen'), screenRows()));

    guard($('#kv-locale'), () => renderKV($('#kv-locale'), [
      ['언어', navigator.language || null],
      ['선호 언어 순서', (navigator.languages || []).join(', ') || null],
      ['시간대', tz],
      ['UTC 기준 시차', utcOffset()],
      ['현재 시각', nowText(), { live: 'clock' }],
      ['숫자 표기', safe(() => (1234567.89).toLocaleString(), null)],
    ]));

    const isDark = mm('(prefers-color-scheme: dark)');
    guard($('#kv-features'), () => renderKV($('#kv-features'), [
      ['쿠키 사용', yn(navigator.cookieEnabled)],
      ['온라인', yn(navigator.onLine), { live: 'online' }],
      ['추적 안 함 (DNT)', navigator.doNotTrack == null ? null : navigator.doNotTrack === '1' ? '켜짐' : '꺼짐'],
      ['GPC (개인정보 보호 신호)', navigator.globalPrivacyControl == null ? '지원 안 함' : navigator.globalPrivacyControl ? '켜짐' : '꺼짐'],
      ['선호 테마', isDark == null ? null : isDark ? '다크 모드' : '라이트 모드'],
      ['움직임 줄이기', mm('(prefers-reduced-motion: reduce)') == null ? null : mm('(prefers-reduced-motion: reduce)') ? '켜짐' : '꺼짐'],
      ['보안 연결 (HTTPS)', yn(window.isSecureContext)],
      ['WebGL', gpu.webgl ? (gpu.webgl2 ? '지원 (WebGL 2)' : '지원 (WebGL 1)') : '지원 안 함'],
      ['WebGPU', navigator.gpu ? '확인 중…' : '지원 안 함', { live: 'webgpu' }],
      ['WebAssembly', typeof WebAssembly === 'object' ? '지원' : '지원 안 함'],
      ['내장 PDF 보기', navigator.pdfViewerEnabled == null ? null : navigator.pdfViewerEnabled ? '지원' : '지원 안 함'],
      ['클립보드 쓰기', navigator.clipboard?.write ? '지원' : '지원 안 함'],
      ['저장 공간 (이 사이트 할당)', navigator.storage?.estimate ? '확인 중…' : null, { live: 'storage', title: '브라우저가 이 사이트에 허용하는 최대 저장 공간 추정치 (디스크 전체 용량이 아님)' }],
    ]));

    // 요약 카드
    $('#sum-os').textContent = osText || NA;
    $('#sum-browser').textContent = [brText, sys.type].filter(Boolean).join(' · ');
    updateScreenSummary();

    // 비동기로 알 수 있는 값들
    if (navigator.getBattery) {
      safe(() => navigator.getBattery(), Promise.resolve(null)).then((b) => {
        if (!b) return;
        const show = () => liveSet('battery', `${Math.round(b.level * 100)}%${b.charging ? ' · 충전 중' : ''}`);
        show();
        b.addEventListener('levelchange', show);
        b.addEventListener('chargingchange', show);
      }).catch(() => {});
    }
    if (navigator.gpu) {
      withTimeout(safe(() => navigator.gpu.requestAdapter(), Promise.resolve(null)).catch(() => null), 2000).then((ad) => {
        if (!ad) { liveSet('webgpu', '지원 (어댑터 없음)'); return; }
        const info = ad.info || {};
        const extra = [info.vendor, info.architecture].filter(Boolean).join(' · ');
        liveSet('webgpu', `지원${extra ? ` (${extra})` : ''}`);
      });
    }
    if (navigator.storage?.estimate) {
      safe(() => navigator.storage.estimate(), Promise.resolve(null)).then((est) => {
        liveSet('storage', est?.quota ? `약 ${U.fmtBytes(est.quota)}` : null);
      }).catch(() => liveSet('storage', null));
    }
  }

  function updateScreenSummary() {
    const dpr = window.devicePixelRatio || 1;
    $('#sum-screen').textContent = screen.width ? `${screen.width} × ${screen.height}` : NA;
    $('#sum-screen-sub').textContent = `배율 ${Math.round(dpr * 100)}% · 창 ${window.innerWidth} × ${window.innerHeight}`;
  }

  // 실시간으로 바뀌는 값
  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      liveSet('viewport', `${window.innerWidth} × ${window.innerHeight}`);
      const dpr = window.devicePixelRatio || 1;
      liveSet('dpr', `${+dpr.toFixed(3)} (${Math.round(dpr * 100)}%)`);
      const o = safe(() => screen.orientation, null);
      if (o?.type) liveSet('orient', `${o.type.startsWith('portrait') ? '세로' : '가로'} (${o.angle}°)`);
      updateScreenSummary();
      drawChart();
    });
  });
  setInterval(() => liveSet('clock', nowText()), 1000);
  const onlineChange = () => { liveSet('online', yn(navigator.onLine)); renderConn(); };
  window.addEventListener('online', onlineChange);
  window.addEventListener('offline', onlineChange);

  /* ==========================================================
     IP · 연결
     ========================================================== */
  let ipInfo = null;
  const ipKind = (ip) => {
    if (!ip) return null;
    const v4 = ip.replace(/^::ffff:/i, '');
    if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) return { ip: v4, ver: 'IPv4' };
    return { ip, ver: ip.includes(':') ? 'IPv6' : null };
  };
  const isPrivate = (ip) => /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip) || ip === '::1' || /^f[cd]/i.test(ip) || /^fe80:/i.test(ip);

  async function loadIp() {
    const btn = $('#net-refresh');
    btn.disabled = true;
    $('#net-ip').textContent = '확인 중…';
    $('#sum-ip').textContent = '확인 중…';
    try {
      const t0 = Date.now();
      const r = await fetch('/api/ip', { cache: 'no-store' });
      const t1 = Date.now();
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json();
      const k = ipKind(d.ip) || { ip: null, ver: null };
      ipInfo = { ...d, ...k, skewMs: d.server_time ? Math.round((t0 + t1) / 2 - d.server_time * 1000) : null };
      $('#net-ip').textContent = k.ip || NA;
      $('#net-ip-ver').textContent = k.ver || '';
      $('#net-ip-ver').hidden = !k.ver;
      $('#net-ip-note').textContent = k.ip && isPrivate(k.ip)
        ? '내부(로컬) 주소입니다. 같은 컴퓨터나 같은 내부망에서 접속하면 이렇게 보입니다.'
        : '인터넷에서 이 사이트가 보는 주소입니다. 공유기·통신사 장비를 거치면 여러 기기가 같은 주소로 보일 수 있습니다.';
      $('#sum-ip').textContent = k.ip || NA;
      $('#sum-ip-sub').textContent = k.ver || '';
      $('#net-copy-ip').disabled = !k.ip;
      const skew = ipInfo.skewMs;
      renderKV($('#kv-server'), [
        ['IP 주소', k.ip],
        ['주소 종류', k.ver],
        ['서버가 받은 브라우저 정보', d.user_agent || null, { title: d.user_agent || '' }],
        ['서버가 받은 언어 설정', d.accept_language || null],
        ['내 시계와 서버 시계 차이', skew == null ? null : Math.abs(skew) < 1000 ? '1초 이내 (정확함)' : `약 ${(Math.abs(skew) / 1000).toFixed(1)}초 ${skew > 0 ? '빠름' : '느림'}`],
      ]);
      $('#kv-server').children[5]?.classList.add('small');
    } catch {
      ipInfo = null;
      $('#net-ip').textContent = '확인하지 못했습니다';
      $('#sum-ip').textContent = NA;
      $('#net-ip-note').textContent = '서버에 연결하지 못했습니다. 잠시 후 "다시 확인"을 눌러 보세요.';
      renderKV($('#kv-server'), [['IP 주소', null]]);
    } finally {
      btn.disabled = false;
    }
  }

  const CONN_TYPE = { wifi: '와이파이', ethernet: '유선 (이더넷)', cellular: '모바일 데이터', bluetooth: '블루투스', wimax: 'WiMAX', none: '연결 없음', other: '기타', unknown: null };
  function renderConn() {
    const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const nav = safe(() => performance.getEntriesByType('navigation')[0], null);
    const proto = nav?.nextHopProtocol;
    const protoText = !proto ? null : proto === 'h2' ? 'HTTP/2' : proto === 'h3' ? 'HTTP/3' : proto.toUpperCase();
    renderKV($('#kv-conn'), [
      ['보안 연결 (HTTPS)', yn(location.protocol === 'https:' || window.isSecureContext)],
      ['통신 방식', protoText],
      ['온라인', yn(navigator.onLine)],
      ['연결 종류', c?.type ? (CONN_TYPE[c.type] ?? c.type) : null],
      ['예상 연결 품질', c?.effectiveType ? `${c.effectiveType.toUpperCase()} 수준` : null, { title: '브라우저가 최근 통신을 보고 추정한 값 (4G 가 최고 단계)' }],
      ['예상 다운로드 속도', c?.downlink != null ? `${c.downlink} Mbps (브라우저 추정)` : null],
      ['예상 왕복 시간', c?.rtt != null ? `${c.rtt} ms (브라우저 추정)` : null],
      ['데이터 절약 모드', c?.saveData == null ? null : c.saveData ? '켜짐' : '꺼짐'],
    ]);
  }
  const conn = navigator.connection;
  safe(() => conn?.addEventListener('change', renderConn));
  $('#net-refresh').addEventListener('click', loadIp);
  $('#net-copy-ip').addEventListener('click', () => ipInfo?.ip && U.copy(ipInfo.ip, 'IP 주소를 복사했습니다'));

  /* ==========================================================
     인터넷 속도
     ========================================================== */
  const MB = 1024 * 1024;
  /*
   * 측정 방식
   * - 작은 요청으로 시작해 속도를 보며 동시 연결을 1 → 최대 8개까지 늘리고, 요청 크기도 속도에 맞춰 키웁니다.
   *   빠른 유선 회선일수록 더 많은 데이터로 재서 회선을 꽉 채운 속도를 잽니다.
   * - 한 방향당 첫 데이터 이후 최소 5초 ~ 최대 30초. 평균 속도가 더는 변하지 않으면(2.5초 동안 ±3% 이내) 끝냅니다.
   * - 처음 속도가 오르는 구간(TCP 슬로 스타트), 연결을 늘린 직후, 요청 한도 때문에 쉬던 구간은 결과에서 뺍니다.
   * - 모바일 데이터(또는 데이터 절약 모드)로 보이면 light 로 데이터 양을 제한합니다 (다운로드 30MB · 업로드 15MB).
   * 요청 1회 크기 상한: 다운로드 256MB (app/api.py) · 업로드 32MB (app/api.py, nginx client_max_body_size)
   */
  const PROFILES = {
    normal: {
      minTime: 5000, maxTime: 30000, streams: 8,
      down: { cap: 4096 * MB, per: 256 * MB, first: MB },
      up: { cap: 2048 * MB, per: 31 * MB, first: MB / 2 },
    },
    light: {
      minTime: 5000, maxTime: 10000, streams: 4,
      down: { cap: 30 * MB, per: 10 * MB, first: MB / 2 },
      up: { cap: 15 * MB, per: 5 * MB, first: MB / 4 },
    },
  };
  const isMeteredLink = () => {
    const c = navigator.connection;
    return !!c && (c.saveData || c.type === 'cellular' || ['slow-2g', '2g', '3g'].includes(c.effectiveType));
  };
  let PROFILE = PROFILES.normal;
  const PING_N = 10;

  /*
   * 운영 서버(nginx)는 속도 측정 요청을 IP 당 초당 2회(순간 10회까지)로 제한합니다.
   * 한도에 걸려 측정이 끊기지 않도록 브라우저에서도 같은 규칙(여유를 두고 순간 9회 · 초당 1.9회)으로 요청 횟수를 조절합니다.
   * 개발용 로컬 서버에는 이런 제한이 없으므로 적용하지 않습니다.
   */
  const LIMITED = !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const bucket = { cap: 9, rate: 1.9, tokens: 9, at: performance.now() };
  const refill = () => {
    const now = performance.now();
    bucket.tokens = Math.min(bucket.cap, bucket.tokens + ((now - bucket.at) / 1000) * bucket.rate);
    bucket.at = now;
  };

  const SP = { running: false, ctrl: null, xhrs: new Set(), phase: null, target: 0, shown: 0, unit: 'Mbps', series: { down: [], up: [] }, overall: 0, label: '', result: {} };
  let bgProgress = null;
  const rnd = () => Math.random().toString(36).slice(2, 10);
  const rateError = () => Object.assign(new Error('rate'), { userMessage: '요청이 많아 잠시 제한되었습니다. 30초쯤 뒤에 다시 시도하세요' });
  const netError = () => Object.assign(new Error('net'), { userMessage: '측정 중 연결이 끊겼습니다. 다시 시도해 보세요' });
  const httpError = (status) => Object.assign(new Error(String(status)), { status });
  const isAbort = (e) => e?.name === 'AbortError' || e?.aborted;
  /** ms 동안 기다림 (signal 이 끊기면 바로 끝남) */
  const sleep = (ms, signal) => new Promise((resolve) => {
    if (signal?.aborted) { resolve(); return; }
    const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });

  /* ---------- 등급: 빠른지 느린지 색으로 ---------- */
  const SPEED_NAMES = ['매우 빠름', '빠름', '보통', '느림', '매우 느림'];
  const GRADES = {
    // low: 값이 작을수록 좋음. cuts: 1~4등급의 경계
    ping: {
      low: true, cuts: [20, 50, 100, 200], names: SPEED_NAMES,
      notes: ['온라인 게임·화상회의도 아주 쾌적해요', '게임·화상회의에 충분해요', '웹·영상은 괜찮고, 빠른 게임은 조금 늦게 느껴질 수 있어요', '화상회의·게임에서 지연이 느껴질 수 있어요', '페이지를 여는 것부터 답답할 수 있어요'],
    },
    jitter: {
      low: true, cuts: [5, 15, 30, 60], names: ['매우 안정', '안정', '보통', '불안정', '매우 불안정'],
      notes: ['통화·게임이 끊김 없이 안정적이에요', '실시간 통화·게임에 문제없어요', '가끔 통화 소리나 게임이 끊길 수 있어요', '통화·화상회의가 자주 끊길 수 있어요', '실시간 서비스는 쓰기 어려울 수 있어요'],
    },
    down: {
      low: false, cuts: [500, 100, 25, 5], names: SPEED_NAMES,
      notes: ['기가 인터넷급, 큰 파일도 금방 받아요', '4K 영상·큰 파일 받기도 여유 있어요', 'HD 영상·화상회의에 충분해요', '웹 서핑·일반 화질 영상 정도는 괜찮아요', '웹 페이지도 느리게 열릴 수 있어요'],
    },
    up: {
      low: false, cuts: [300, 50, 10, 3], names: SPEED_NAMES,
      notes: ['큰 파일·영상도 금방 올려요', '고화질 방송·큰 파일 올리기도 여유 있어요', '화상회의·사진 올리기에 충분해요', '메신저·작은 파일 정도는 괜찮아요', '사진 한 장 올리는 것도 오래 걸릴 수 있어요'],
    },
  };
  function grade(kind, v) {
    if (!Number.isFinite(v)) return null;
    const g = GRADES[kind];
    let i = 0;
    while (i < 4 && (g.low ? v > g.cuts[i] : v < g.cuts[i])) i++;
    return { lv: i + 1, name: g.names[i], note: g.notes[i] };
  }
  function showGrade(kind, v) {
    const box = $(`.ts-res[data-res="${kind}"]`);
    const pill = $(`#grade-${kind}`);
    const gr = grade(kind, v);
    if (gr) box.dataset.lv = gr.lv; else box.removeAttribute('data-lv');
    pill.textContent = gr ? gr.name : '';
    pill.hidden = !gr;
    $(`#note-${kind}`).textContent = gr ? gr.note : '';
  }
  const clearGrades = () => ['down', 'up', 'ping', 'jitter'].forEach((k) => showGrade(k, NaN));

  /* ---------- 이 속도로 할 수 있는 것 (2: 원활, 1: 보통, 0: 어려움) ---------- */
  const USES = [
    ['웹 서핑', (r) => (r.down >= 5 && r.ping <= 150 ? 2 : r.down >= 1 ? 1 : 0)],
    ['HD 영상', (r) => (r.down >= 10 ? 2 : r.down >= 5 ? 1 : 0)],
    ['4K 영상', (r) => (r.down >= 35 ? 2 : r.down >= 20 ? 1 : 0)],
    ['화상회의', (r) => (r.down >= 5 && r.up >= 3 && r.ping <= 100 && r.jitter <= 30 ? 2
      : r.down >= 2 && r.up >= 1 && r.ping <= 250 && r.jitter <= 60 ? 1 : 0)],
    ['온라인 게임', (r) => (r.ping <= 50 && r.jitter <= 15 && r.down >= 3 ? 2 : r.ping <= 100 && r.jitter <= 30 ? 1 : 0)],
    ['파일 올리기', (r) => (r.up >= 50 ? 2 : r.up >= 10 ? 1 : 0)],
  ];
  const USE_STATE = [['bad', '✕', '어려움'], ['ok', '△', '보통'], ['good', '✓', '원활']];
  function renderUses(r) {
    const list = $('#sp-uses-list');
    list.innerHTML = '';
    USES.forEach(([name, fn]) => {
      const [cls, mark, word] = USE_STATE[fn(r)];
      const el = document.createElement('div');
      el.className = `ts-use ${cls}`;
      el.innerHTML = `<i aria-hidden="true">${mark}</i><span></span><small>${word}</small>`;
      el.querySelector('span').textContent = name;
      list.appendChild(el);
    });
    $('#sp-uses').hidden = false;
  }

  /* ---------- 계기판 ---------- */
  const G = { cx: 150, cy: 150, r: 110, start: 150, sweep: 240 };
  const MARKS = [0, 1, 5, 10, 25, 50, 100, 250, 500, 1000];
  const pt = (deg, r) => { const a = (deg * Math.PI) / 180; return [G.cx + r * Math.cos(a), G.cy + r * Math.sin(a)]; };
  const fracOf = (v) => {
    if (!(v > 0)) return 0;
    for (let i = 1; i < MARKS.length; i++) if (v <= MARKS[i]) return (i - 1 + (v - MARKS[i - 1]) / (MARKS[i] - MARKS[i - 1])) / (MARKS.length - 1);
    return 1;
  };
  (function buildGauge() {
    const [x1, y1] = pt(G.start, G.r);
    const [x2, y2] = pt(G.start + G.sweep, G.r);
    const d = `M${x1.toFixed(2)} ${y1.toFixed(2)} A${G.r} ${G.r} 0 1 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
    $('#g-bg').setAttribute('d', d);
    $('#g-fg').setAttribute('d', d);
    const ns = 'http://www.w3.org/2000/svg';
    const g = $('#g-ticks');
    MARKS.forEach((m, i) => {
      const ang = G.start + (G.sweep * i) / (MARKS.length - 1);
      const [lx, ly] = pt(ang, G.r - 30);
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('class', 'g-tick');
      t.setAttribute('x', lx.toFixed(1));
      t.setAttribute('y', ly.toFixed(1));
      t.textContent = m >= 1000 ? '1G' : String(m);
      g.appendChild(t);
      const [ax, ay] = pt(ang, G.r - 16);
      const [bx, by] = pt(ang, G.r - 11);
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('class', 'g-tick-mark');
      l.setAttribute('x1', ax.toFixed(1)); l.setAttribute('y1', ay.toFixed(1));
      l.setAttribute('x2', bx.toFixed(1)); l.setAttribute('y2', by.toFixed(1));
      g.appendChild(l);
    });
  })();

  let gaugeRaf = 0;
  const gaugeLoop = () => {
    const diff = SP.target - SP.shown;
    SP.shown = Math.abs(diff) < 0.005 ? SP.target : SP.shown + diff * 0.14;
    const isMs = SP.unit === 'ms';
    const f = isMs ? 0 : fracOf(SP.shown);
    $('#g-fg').style.strokeDasharray = `${(f * 1000).toFixed(1)} 2000`;
    placeKnob(f);
    const num = $('#sp-num');
    num.textContent = isMs ? (SP.shown > 0 ? Math.round(SP.shown) : '-') : fmtMbps(SP.shown);
    // 핑은 숫자 색으로 빠름(초록) ~ 느림(빨강)
    const lv = isMs && SP.shown > 0 ? String(grade('ping', SP.shown).lv) : '';
    if (num.dataset.lv !== lv) num.dataset.lv = lv;
    $('#sp-unit').textContent = SP.unit;
    if (SP.running || Math.abs(SP.target - SP.shown) > 0.005) gaugeRaf = requestAnimationFrame(gaugeLoop);
    else gaugeRaf = 0;
  };
  const kickGauge = () => { if (!gaugeRaf) gaugeRaf = requestAnimationFrame(gaugeLoop); };
  const setGauge = (v, unit = 'Mbps') => {
    if (unit !== SP.unit) { SP.unit = unit; SP.shown = 0; }
    SP.target = Math.max(0, v || 0);
    kickGauge();
  };
  /** 진행 호 끝에 동그란 손잡이 */
  function placeKnob(f) {
    const [x, y] = pt(G.start + G.sweep * f, G.r);
    const k = $('#g-knob');
    k.setAttribute('cx', x.toFixed(2));
    k.setAttribute('cy', y.toFixed(2));
  }
  placeKnob(0);

  /* ---------- 실시간 그래프 ---------- */
  const chart = $('#sp-chart');
  function drawChart() {
    const dpr = window.devicePixelRatio || 1;
    const w = chart.clientWidth, h = chart.clientHeight;
    if (!w || !h) return;
    if (chart.width !== Math.round(w * dpr) || chart.height !== Math.round(h * dpr)) {
      chart.width = Math.round(w * dpr);
      chart.height = Math.round(h * dpr);
    }
    const g = chart.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const all = [...SP.series.down, ...SP.series.up].map((p) => p[1]);
    const maxV = Math.max(1, ...all) * 1.15;
    const padL = 34, padB = 16, padT = 6;
    const iw = w - padL - 6, ih = h - padB - padT;
    // 눈금
    g.font = '10.5px system-ui, sans-serif';
    g.fillStyle = '#8a8a93';
    g.strokeStyle = '#ececf0';
    g.lineWidth = 1;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (let i = 0; i <= 3; i++) {
      const y = padT + ih - (ih * i) / 3;
      g.beginPath(); g.moveTo(padL, y + 0.5); g.lineTo(padL + iw, y + 0.5); g.stroke();
      g.fillText(fmtMbps((maxV * i) / 3), padL - 6, y);
    }
    g.textAlign = 'center';
    g.textBaseline = 'top';
    // 가로축: 측정이 길어지면 늘어남 (최소 10초, 5초 단위)
    const lastT = (s) => (s.length ? s[s.length - 1][0] : 0);
    const spanMs = Math.max(10000, Math.ceil(Math.max(lastT(SP.series.down), lastT(SP.series.up)) / 5000) * 5000);
    const spanS = spanMs / 1000;
    for (let s = 0; s <= spanS; s += spanS <= 10 ? 2 : 5) {
      g.textAlign = s === spanS ? 'right' : 'center'; // 마지막 눈금은 잘리지 않게 오른쪽 맞춤
      g.fillText(`${s}초`, padL + (iw * s) / spanS + (s === spanS ? 6 : 0), padT + ih + 3);
    }
    const line = (pts, color) => {
      if (pts.length < 2) return;
      const X = (t) => padL + (iw * Math.min(t, spanMs)) / spanMs;
      const Y = (v) => padT + ih - (ih * v) / maxV;
      g.beginPath();
      pts.forEach(([t, v], i) => (i ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v))));
      g.strokeStyle = color; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
      g.lineTo(X(pts[pts.length - 1][0]), padT + ih);
      g.lineTo(X(pts[0][0]), padT + ih);
      g.closePath();
      const grad = g.createLinearGradient(0, padT, 0, padT + ih);
      grad.addColorStop(0, `${color}33`);
      grad.addColorStop(1, `${color}00`);
      g.fillStyle = grad;
      g.fill();
    };
    line(SP.series.down, '#2f6bff');
    line(SP.series.up, '#12a594');
  }

  /* ---------- 진행 상태 표시 ---------- */
  const PHASE_RANGE = { ping: [0, 0.1], down: [0.1, 0.55], up: [0.55, 1] };
  function setPhase(phase, frac, label) {
    SP.phase = phase;
    if (label != null) { SP.label = label; $('#sp-phase').textContent = label; }
    if (frac != null) {
      $('#sp-phase-fill').style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
      const [a, b] = PHASE_RANGE[phase] || [0, 1];
      SP.overall = a + (b - a) * Math.max(0, Math.min(1, frac));
    }
    U.$$('#sp-steps [data-step]').forEach((s) => {
      const order = ['ping', 'down', 'up'];
      const i = order.indexOf(s.dataset.step), cur = order.indexOf(phase);
      s.classList.toggle('active', s.dataset.step === phase);
      s.classList.toggle('done', cur > i || phase === 'done');
    });
    U.$$('.ts-res').forEach((r) => r.classList.toggle('live', r.dataset.res === phase || (phase === 'ping' && r.dataset.res === 'jitter')));
    bgProgress?.set(SP.overall, SP.label);
  }
  const showResult = (key, text) => {
    const el = $(`#res-${key}`);
    el.textContent = text;
    const box = el.closest('.ts-res');
    box.classList.remove('got'); void box.offsetWidth; box.classList.add('got');
  };

  /* ---------- 핑 ---------- */
  async function runPing(signal) {
    setGauge(0, 'ms');
    setPhase('ping', 0, '응답 속도(핑)를 재는 중…');
    const times = [];
    for (let i = 0; i <= PING_N; i++) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      const t = performance.now();
      const r = await fetch(`/api/ping?n=${rnd()}`, { cache: 'no-store', signal });
      const dt = performance.now() - t;
      if (r.status === 429) throw rateError();
      if (!r.ok) throw netError();
      if (i === 0) continue; // 첫 요청은 연결 준비 시간이 섞이므로 제외
      times.push(dt);
      setGauge(dt, 'ms');
      setPhase('ping', i / PING_N, `응답 속도(핑)를 재는 중… ${i}/${PING_N}`);
    }
    const sorted = [...times].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    let jitter = 0;
    for (let i = 1; i < times.length; i++) jitter += Math.abs(times[i] - times[i - 1]);
    jitter /= Math.max(1, times.length - 1);
    SP.result.ping = median;
    SP.result.jitter = jitter;
    showResult('ping', median < 10 ? median.toFixed(1) : String(Math.round(median)));
    showResult('jitter', jitter < 10 ? jitter.toFixed(1) : String(Math.round(jitter)));
    showGrade('ping', median);
    showGrade('jitter', jitter);
  }

  /* ---------- 다운로드 · 업로드 공통 진행 ---------- */
  async function runTransfer(kind, signal) {
    const P = PROFILE;
    const cfg = P[kind];
    setPhase(kind, 0, kind === 'down' ? '다운로드 속도를 재는 중…' : '업로드 속도를 재는 중…');
    if (LIMITED) {
      // 앞 단계에서 요청 한도를 거의 다 썼으면(아주 빠른 회선) 조금 채워질 때까지 기다렸다 시작
      refill();
      const need = Math.min(bucket.cap, 7) - bucket.tokens;
      if (need > 0) await sleep(Math.min(4000, (need / bucket.rate) * 1000), signal);
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    }
    const ctrl = new AbortController(); // 이 방향 측정을 끝낼 때
    const t0 = performance.now();
    const st = { total: 0, planned: 0, reqs: 0, streams: 0, waiting: 0, waitSince: null, r429: 0, lastRamp: t0, firstByte: null, failed: null, reqBps: 0 };
    const samples = []; // [시각, 누적 바이트, 모든 연결이 쉬지 않고 있었는지]
    const est = []; // [시각, 결과 속도, 측정 구간 길이] (수렴 판단용)
    const settle = Math.max(1000, 5 * (SP.result.ping || 0)); // 연결을 늘린 뒤 속도가 오를 때까지 빼는 시간
    const workers = new Set();
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      samples.push([performance.now(), st.total, st.waiting === 0]);
      ctrl.abort();
    };
    signal.addEventListener('abort', stop, { once: true });

    const add = (n) => {
      if (!(n > 0)) return;
      if (st.firstByte == null) {
        st.firstByte = performance.now();
        samples.push([st.firstByte, st.total, st.waiting === 0]);
      }
      st.total += n;
    };
    /** 최근 ms 동안의 속도 (Mbps) */
    const rateOver = (ms) => {
      const n = samples.length;
      if (n < 2) return 0;
      const [tn, bn] = samples[n - 1];
      let j = 0;
      for (let k = n - 2; k >= 0; k--) if (tn - samples[k][0] >= ms) { j = k; break; }
      const [tj, bj] = samples[j];
      return tn > tj ? ((bn - bj) * 8) / ((tn - tj) / 1000) / 1e6 : 0;
    };
    /** 다음 요청 크기를 정할 때 쓰는 지금 속도 (바이트/초) */
    const liveBps = () => {
      if (st.firstByte == null) return 0;
      const now = performance.now();
      let base = [st.firstByte, 0];
      for (let k = samples.length - 1; k >= 0; k--) if (now - samples[k][0] >= 1500) { base = samples[k]; break; }
      return now > base[0] ? (st.total - base[1]) / ((now - base[0]) / 1000) : 0;
    };
    /**
     * 결과 속도 (Mbps): 첫 데이터 뒤 속도가 오르는 구간, 연결을 늘린 직후, 요청 한도 때문에 쉬던 구간을 뺀 평균.
     * main: 정상 구간이 1초 이상 있어 그것만으로 계산했는지
     */
    const measure = () => {
      const n = samples.length;
      if (st.firstByte == null || n < 2) return { mbps: 0, ms: 0, main: false };
      const end = samples[n - 1][0];
      const sum = (from, needFull) => {
        let bytes = 0, ms = 0;
        for (let i = 1; i < n; i++) {
          const [ta, ba, fa] = samples[i - 1];
          const [tb, bb, fb] = samples[i];
          if (ta < from || (needFull && !(fa && fb))) continue;
          bytes += bb - ba;
          ms += tb - ta;
        }
        return { mbps: ms > 0 ? (bytes * 8) / (ms / 1000) / 1e6 : 0, ms };
      };
      const warm = st.firstByte + Math.min(2000, (end - st.firstByte) * 0.2);
      let r = sum(Math.max(warm, st.lastRamp + settle), true);
      if (r.ms >= 1000) return { ...r, main: true };
      // 아주 빠른 회선이라 요청 한도에 먼저 닿았거나 너무 짧게 끝난 경우: 구간을 넓혀서
      r = sum(st.firstByte + Math.min(500, (end - st.firstByte) * 0.2), true);
      if (r.ms >= 300) return { ...r, main: false };
      r = sum(st.firstByte, true);
      if (r.ms > 0) return { ...r, main: false };
      return { ...sum(st.firstByte, false), main: false };
    };
    /** 결과 속도가 2.5초 넘게 ±3% 안에서 움직이지 않으면 충분히 잰 것 */
    const converged = (now) => {
      const cur = est[est.length - 1];
      if (!cur || cur[2] < 2000 || !(cur[1] > 0)) return false;
      let count = 0, oldest = now;
      for (let i = est.length - 1; i >= 0 && est[i][0] >= now - 3000; i--) {
        if (est[i][2] <= 0 || Math.abs(est[i][1] - cur[1]) / cur[1] > 0.03) return false;
        count++;
        oldest = est[i][0];
      }
      // 다른 탭을 보는 동안 타이머가 느려져도(초당 1회) 판단할 수 있게 개수 대신 시간 폭으로
      return count >= 3 && now - oldest >= 2400;
    };

    const beginWait = () => { if (st.waiting++ === 0) st.waitSince = performance.now(); };
    const endWait = () => { if (--st.waiting === 0) st.waitSince = null; };
    /** 요청 한 번 쓸 수 있을 때까지 기다림 (기다리는 동안은 결과 계산에서 빠짐) */
    const takeToken = async () => {
      for (;;) {
        refill();
        if (bucket.tokens >= 1) { bucket.tokens -= 1; return true; }
        beginWait();
        await sleep(((1 - bucket.tokens) / bucket.rate) * 1000 + 15, ctrl.signal);
        endWait();
        if (ctrl.signal.aborted) return false;
      }
    };
    /** 요청 1회 크기: 첫 요청은 작게, 그 뒤로는 한 번에 몇 초씩 걸리도록 (요청 횟수는 초당 약 1.2회 이하) */
    const nextSize = () => {
      if (!st.reqs || st.firstByte == null) return cfg.first;
      // 연결 하나의 속도: 끝난 요청들의 속도 (요청 한도로 쉰 시간이 섞이지 않음)
      const perStream = st.reqBps || liveBps() / Math.max(1, st.streams);
      const secs = Math.max(3, st.streams / 1.2);
      return Math.max(128 * 1024, Math.min(cfg.per, perStream * secs));
    };
    const worker = async () => {
      while (!ctrl.signal.aborted) {
        const left = cfg.cap - st.planned;
        if (left < 64 * 1024) return;
        if (LIMITED && !(await takeToken())) return;
        const size = Math.round(Math.min(nextSize(), left));
        st.planned += size;
        st.reqs++;
        try {
          const rt = performance.now();
          await (kind === 'down' ? downOne(size, ctrl.signal, add) : upOne(size, ctrl.signal, add));
          const bps = size / Math.max(0.001, (performance.now() - rt) / 1000);
          st.reqBps = st.reqBps ? st.reqBps * 0.5 + bps * 0.5 : bps;
        } catch (e) {
          if (ctrl.signal.aborted || isAbort(e)) return;
          if (e?.status === 429) {
            // 서버 요청 한도: 잠깐 쉬었다가 다시 (쉬는 구간은 결과에서 빠짐)
            st.planned -= size;
            bucket.tokens = 0;
            bucket.at = performance.now();
            if (++st.r429 > 40) { st.failed = rateError(); stop(); return; }
            beginWait();
            await sleep(800, ctrl.signal);
            endWait();
            continue;
          }
          st.failed = e?.userMessage ? e : netError();
          stop();
          return;
        }
      }
    };
    const spawn = (n) => {
      for (let i = 0; i < n; i++) {
        st.streams++;
        const p = worker().catch(() => {}).finally(() => {
          workers.delete(p);
          st.streams--;
          if (!workers.size) stop(); // 데이터 상한까지 다 씀
        });
        workers.add(p);
      }
    };

    const tick = () => {
      if (stopped) return;
      const now = performance.now();
      samples.push([now, st.total, st.waiting === 0]);
      const v = rateOver(1000);
      const m = measure();
      est.push([now, m.mbps, m.main ? m.ms : 0]);
      const since = st.firstByte == null ? 0 : now - st.firstByte;
      // 속도를 보고 동시 연결 늘리기 (5Mbps → 2개, 15 → 3, 35 → 4, 75 → 5, 155 → 6, 315 → 7, 635Mbps 이상 → 8개)
      if (st.firstByte != null && st.streams < P.streams && now - st.lastRamp >= 400 && cfg.cap - st.planned > cfg.first) {
        const perReq = ((st.reqBps * 8) / 1e6) * st.streams; // 끝난 요청 속도 × 연결 수 (쉬는 시간 제외)
        const want = Math.min(P.streams, 1 + Math.floor(Math.log2(1 + Math.max(v, rateOver(2000), perReq) / 5)));
        if (want > st.streams) {
          st.lastRamp = now;
          spawn(Math.min(2, want - st.streams));
        }
      }
      if (now - t0 >= P.maxTime || st.total >= cfg.cap) stop();
      else if (since >= P.minTime && converged(now)) stop();
      // 요청 한도에 닿아 계속 쉬어야 하는 상황 (아주 빠른 회선): 더 재도 정확해지지 않으므로 끝냄
      else if (st.waitSince != null && now - st.waitSince >= 1000 && since >= 3000 && (m.main || now - st.waitSince >= 4000)) stop();
      setGauge(v);
      SP.series[kind].push([now - t0, v]);
      drawChart();
      $(`#res-${kind}`).textContent = fmtMbps(v);
      const el = now - t0;
      setPhase(kind, el < P.minTime ? (0.7 * el) / P.minTime : 0.7 + 0.28 * (1 - Math.exp(-(el - P.minTime) / 4000)), null);
    };

    SP.series[kind] = [];
    setGauge(0, 'Mbps');
    const ticker = setInterval(tick, 200);
    spawn(1);
    await new Promise((resolve) => (stopped ? resolve() : ctrl.signal.addEventListener('abort', resolve, { once: true })));
    clearInterval(ticker);
    signal.removeEventListener('abort', stop);
    await Promise.race([Promise.allSettled([...workers]), sleep(1500)]);
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    if (!st.total) throw st.failed || netError();
    const m = measure();
    if (st.failed && m.ms < 1000) throw st.failed;
    const result = m.mbps;
    SP.result[kind] = result;
    SP.series[kind].push([performance.now() - t0, result]);
    drawChart();
    setGauge(result);
    showResult(kind, fmtMbps(result));
    showGrade(kind, result);
    SP.reqCount = (SP.reqCount || 0) + st.reqs;
    SP.used = (SP.used || 0) + st.total;
    return result;
  }

  async function downOne(size, signal, add) {
    const r = await fetch(`/api/speed/down?bytes=${size}&n=${rnd()}`, { cache: 'no-store', signal });
    if (r.status === 429) { r.body?.cancel().catch(() => {}); throw httpError(429); }
    if (!r.ok || !r.body) throw netError();
    const reader = r.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        add(value.byteLength);
      }
    } finally {
      try { reader.releaseLock(); } catch { /* 이미 끝남 */ }
    }
  }

  // 업로드용 무작위 데이터: 1MB 를 이어 붙인 Blob 하나를 잘라 씀 (요청마다 새로 만들지 않음)
  let upBlob = null;
  function upData(size) {
    if (!upBlob || upBlob.size < size) {
      const chunk = new Uint8Array(MB);
      for (let i = 0; i < MB; i += 65536) crypto.getRandomValues(chunk.subarray(i, i + 65536));
      upBlob = new Blob(Array(Math.ceil(size / MB)).fill(chunk), { type: 'application/octet-stream' });
    }
    return upBlob.slice(0, size);
  }
  function upOne(size, signal, add) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) { reject(new DOMException('aborted', 'AbortError')); return; }
      const xhr = new XMLHttpRequest();
      SP.xhrs.add(xhr);
      let sent = 0;
      const onAbort = () => xhr.abort();
      const cleanup = () => { SP.xhrs.delete(xhr); signal.removeEventListener('abort', onAbort); };
      signal.addEventListener('abort', onAbort, { once: true });
      xhr.upload.onprogress = (e) => { add(e.loaded - sent); sent = e.loaded; };
      xhr.onload = () => {
        cleanup();
        if (xhr.status === 429) reject(httpError(429));
        else if (xhr.status >= 200 && xhr.status < 300) { add(size - sent); sent = size; resolve(); }
        else reject(netError());
      };
      xhr.onerror = () => { cleanup(); reject(netError()); };
      xhr.onabort = () => { cleanup(); reject(new DOMException('aborted', 'AbortError')); };
      xhr.open('POST', `/api/speed/up?n=${rnd()}`);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.send(upData(size));
    });
  }

  /* ---------- 시작 · 중지 ---------- */
  function setRunningUI(on) {
    SP.running = on;
    $('#sp-start').hidden = on;
    $('#sp-stop').hidden = !on;
    if (on) kickGauge();
  }
  async function startTest() {
    if (SP.running) return;
    SP.ctrl = new AbortController();
    SP.result = {};
    SP.reqCount = 0;
    SP.used = 0;
    PROFILE = isMeteredLink() ? PROFILES.light : PROFILES.normal;
    SP.series = { down: [], up: [] };
    ['down', 'up', 'ping', 'jitter'].forEach((k) => { $(`#res-${k}`).textContent = '-'; });
    clearGrades();
    $('#sp-uses').hidden = true;
    drawChart();
    setRunningUI(true);
    $('#sum-speed').textContent = '측정 중…';
    $('#sum-speed-sub').textContent = '';
    const signal = SP.ctrl.signal;
    try {
      await runPing(signal);
      await runTransfer('down', signal);
      await runTransfer('up', signal);
      setPhase('done', 1, `측정을 마쳤습니다 · 사용한 데이터 약 ${U.fmtBytes(SP.used)}${PROFILE === PROFILES.light ? ' (데이터 절약 측정)' : ''}`);
      SP.overall = 1;
      $('#sp-phase-fill').style.width = '100%';
      U.$$('.ts-res').forEach((r) => r.classList.remove('live'));
      setGauge(SP.result.down || 0);
      const { down, up, ping } = SP.result;
      renderUses(SP.result);
      $('#sum-speed').textContent = `↓ ${fmtMbps(down)} · ↑ ${fmtMbps(up)}`;
      $('#sum-speed-sub').textContent = `Mbps · 핑 ${Math.round(ping)}ms · 누르면 재측정`;
      bgProgress?.done(`↓ ${fmtMbps(down)} · ↑ ${fmtMbps(up)} Mbps`);
    } catch (e) {
      U.$$('.ts-res').forEach((r) => r.classList.remove('live'));
      // 끝까지 재지 못한 항목은 중간값을 지우고 '-' 로
      ['down', 'up'].forEach((k) => { if (SP.result[k] == null) { $(`#res-${k}`).textContent = '-'; showGrade(k, NaN); } });
      if (SP.result.ping == null) { $('#res-ping').textContent = '-'; $('#res-jitter').textContent = '-'; showGrade('ping', NaN); showGrade('jitter', NaN); }
      if (isAbort(e)) {
        $('#sp-phase').textContent = '측정을 중지했습니다';
        bgProgress?.close();
      } else {
        if (!e?.userMessage) console.error(e);
        const msg = e?.userMessage || '측정하지 못했습니다. 다시 시도해 보세요';
        $('#sp-phase').textContent = msg;
        U.toast(msg, 'error', 4000);
        bgProgress?.fail(msg);
      }
      setGauge(0, SP.unit === 'ms' ? 'Mbps' : SP.unit);
      $('#sum-speed').textContent = SP.result.down ? `↓ ${fmtMbps(SP.result.down)} Mbps` : '측정 전';
      $('#sum-speed-sub').textContent = '눌러서 측정하기';
    } finally {
      bgProgress = null;
      SP.xhrs.forEach((x) => x.abort());
      SP.xhrs.clear();
      setRunningUI(false);
      kickGauge();
    }
  }
  function stopTest() {
    SP.ctrl?.abort();
    SP.xhrs.forEach((x) => x.abort());
  }
  $('#sp-start').addEventListener('click', startTest);
  $('#sp-stop').addEventListener('click', stopTest);

  /* ==========================================================
     탭 · 요약 카드 · 모두 복사
     ========================================================== */
  const tabs = U.tabs('#test-tabs', {
    onChange: (id) => {
      // 측정 중에 다른 탭을 보면 오른쪽 아래에 진행 상황을 띄움
      if (SP.running && id !== 'speed' && !bgProgress) bgProgress = U.progress('인터넷 속도 측정', { label: SP.label, fraction: SP.overall });
      else if (id === 'speed' && bgProgress) { bgProgress.close(); bgProgress = null; }
      if (id === 'speed') requestAnimationFrame(drawChart);
    },
  });
  U.$$('[data-go]').forEach((b) => b.addEventListener('click', () => {
    tabs.set(b.dataset.go);
    if (b.dataset.go === 'speed' && !SP.running) startTest();
  }));

  function dlText(dl) {
    const out = [];
    const items = Array.from(dl.children);
    for (let i = 0; i + 1 < items.length; i += 2) out.push(`${items[i].textContent}: ${items[i + 1].textContent}`);
    return out;
  }
  $('#ts-copy-all').addEventListener('click', () => {
    const lines = [`[접속 환경 테스트] ${nowText()}`];
    const sec = (title, dl) => { lines.push('', `■ ${title}`, ...dlText(dl).map((l) => `- ${l}`)); };
    lines.push('', '■ IP', `- IP 주소: ${ipInfo?.ip || NA}${ipInfo?.ver ? ` (${ipInfo.ver})` : ''}`);
    sec('운영체제 · 브라우저', $('#kv-system'));
    sec('하드웨어', $('#kv-hardware'));
    sec('화면', $('#kv-screen'));
    sec('언어 · 시간', $('#kv-locale'));
    sec('브라우저 설정 · 지원 기능', $('#kv-features'));
    sec('연결', $('#kv-conn'));
    const r = SP.result;
    if (r.down || r.up || r.ping) {
      const gn = (k) => { const g = grade(k, r[k]); return g ? ` (${g.name})` : ''; };
      lines.push('', '■ 인터넷 속도 (이 사이트 서버 기준)',
        `- 다운로드: ${fmtMbps(r.down)} Mbps${gn('down')}`, `- 업로드: ${fmtMbps(r.up)} Mbps${gn('up')}`,
        `- 핑: ${r.ping != null ? Math.round(r.ping) : '-'} ms${gn('ping')}`, `- 지터: ${r.jitter != null ? r.jitter.toFixed(1) : '-'} ms${gn('jitter')}`);
    }
    U.copy(lines.join('\n'), '모든 정보를 복사했습니다');
  });

  /* ---------- 시작 ---------- */
  renderDevice().catch((e) => console.error(e));
  renderConn();
  loadIp();
  drawChart();
})();
