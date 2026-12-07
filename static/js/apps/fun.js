/* 사다리 · 뽑기: 사다리타기 · 돌림판 · 제비뽑기 · 팀 나누기
   결과를 정하는 모든 무작위 값은 crypto.getRandomValues 로 만든 편향 없는 정수를 씁니다.
   입력한 목록은 원하면 이 브라우저(localStorage)에만 저장됩니다. */
(() => {
  'use strict';
  const $ = U.$;
  const $$ = U.$$;

  U.registerIcons({
    // 페이지 머리 아이콘 (공통 아이콘에 없을 때 대비)
    'cat-fun': '<rect width="18" height="18" x="3" y="3" rx="3"/><circle cx="8.5" cy="8.5" r="1.3"/><circle cx="15.5" cy="8.5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="8.5" cy="15.5" r="1.3"/><circle cx="15.5" cy="15.5" r="1.3"/>',
    ladder: '<path d="M5 3v18"/><path d="M12 3v18"/><path d="M19 3v18"/><path d="M5 8h7"/><path d="M12 13h7"/><path d="M5 17h7"/>',
    wheel: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M3 12h18"/><path d="m5.6 5.6 12.8 12.8"/><path d="m18.4 5.6-12.8 12.8"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
    cards: '<rect width="11" height="15" x="3" y="6" rx="2" transform="rotate(-10 8.5 13.5)"/><rect width="11" height="15" x="10" y="3" rx="2"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    shuffle: '<path d="m18 14 4 4-4 4"/><path d="m18 2 4 4-4 4"/><path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/>',
    play: '<path d="M6 3v18l14-9z"/>',
  });

  /* ==========================================================
     공통: 무작위 · 움직임 · 저장
     ========================================================== */
  const u32 = new Uint32Array(1);
  /** [0, n) 편향 없는 정수 */
  const randBelow = (n) => {
    const limit = 0x100000000 - (0x100000000 % n);
    for (;;) { crypto.getRandomValues(u32); if (u32[0] < limit) return u32[0] % n; }
  };
  /** [0, 1) 실수 */
  const rand01 = () => { crypto.getRandomValues(u32); return u32[0] / 0x100000000; };
  /** 피셔-예이츠 섞기 (새 배열) */
  const shuffled = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = randBelow(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motion = (ms) => (reduceMotion.matches ? 0 : ms);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const easeOutQuint = (t) => 1 - (1 - t) ** 5;
  /** requestAnimationFrame 으로 duration 동안 step(진행 0~1) 호출 */
  const animate = (duration, step) => new Promise((resolve) => {
    if (duration <= 0) { step(1); resolve(); return; }
    const t0 = performance.now();
    const frame = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      step(t);
      if (t < 1) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
  const lines = (text) => String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const COLORS = ['#e5484d', '#2f6bff', '#12a594', '#e08a00', '#8e4ec6', '#d6409f', '#46a758', '#0090a8', '#c2410c', '#4f46e5', '#a16207', '#0f766e'];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  /* 이 브라우저(localStorage)에 목록 저장. 쓸 수 없는 환경이면 조용히 건너뜀 */
  const LS = (() => {
    try { const k = 'utility.fun.__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch { return null; }
  })();
  const store = {
    get(key, def) {
      if (!LS) return def;
      try { const v = LS.getItem(`utility.fun.${key}`); return v == null ? def : JSON.parse(v); } catch { return def; }
    },
    set(key, val) {
      if (!LS) return false;
      try { LS.setItem(`utility.fun.${key}`, JSON.stringify(val)); return true; } catch { return false; }
    },
  };

  /**
   * 도구별 '목록 저장/불러오기' + 마지막 입력 자동 기억
   * getData(): 저장할 값, setData(v): 값 적용
   */
  const setupPresets = (tool, getData, setData) => {
    const box = $(`.preset[data-tool="${tool}"]`);
    const sel = $('.preset-sel', box);
    const del = $('.preset-del', box);
    const key = `presets.${tool}`;
    if (!LS) {
      box.classList.add('disabled');
      box.title = '이 브라우저에서는 저장 기능을 쓸 수 없습니다';
      [sel, $('.preset-save', box), del].forEach((x) => (x.disabled = true));
    }
    const read = () => store.get(key, []);
    const fill = (selected = '') => {
      const list = read();
      sel.innerHTML = '<option value="">저장한 목록…</option>';
      list.forEach((p) => { const o = el('option', null, p.name); o.value = p.name; sel.appendChild(o); });
      sel.value = list.some((p) => p.name === selected) ? selected : '';
      del.disabled = !sel.value;
    };
    sel.addEventListener('change', () => {
      del.disabled = !sel.value;
      const p = read().find((x) => x.name === sel.value);
      if (p) { setData(p.data); U.toast(`'${p.name}' 목록을 불러왔습니다`); }
    });
    $('.preset-save', box).addEventListener('click', () => {
      const body = el('div', 'stack');
      body.innerHTML = '<div class="field"><label for="preset-name">이름</label><input class="input" id="preset-name" maxlength="30" autocomplete="off"></div><p class="hint">지금 입력한 목록을 이 브라우저에 저장합니다. 같은 이름이면 덮어씁니다.</p><div class="cluster" style="justify-content:flex-end"><button type="button" class="btn btn-primary" id="preset-ok">저장</button></div>';
      const m = U.modal({ title: '목록 저장', body, width: 400 });
      const inp = $('#preset-name', body);
      inp.value = sel.value || `목록 ${read().length + 1}`;
      inp.select();
      inp.focus();
      const save = () => {
        const name = inp.value.trim().slice(0, 30);
        if (!name) { inp.focus(); return; }
        const list = read().filter((p) => p.name !== name);
        list.unshift({ name, data: getData() });
        if (!store.set(key, list.slice(0, 30))) { U.toast('저장하지 못했습니다', 'error'); return; }
        fill(name);
        m.close();
        U.toast(`'${name}' 목록을 저장했습니다`, 'ok');
      };
      $('#preset-ok', body).addEventListener('click', save);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    });
    del.addEventListener('click', () => {
      const name = sel.value;
      if (!name) return;
      const body = el('div', 'stack');
      body.innerHTML = '<p></p><div class="cluster" style="justify-content:flex-end"><button type="button" class="btn" data-no>취소</button><button type="button" class="btn btn-primary" data-yes>지우기</button></div>';
      $('p', body).textContent = `저장한 '${name}' 목록을 지울까요?`;
      const m = U.modal({ title: '목록 지우기', body, width: 380 });
      $('[data-no]', body).addEventListener('click', () => m.close());
      $('[data-yes]', body).addEventListener('click', () => {
        store.set(key, read().filter((p) => p.name !== name));
        fill('');
        m.close();
        U.toast('지웠습니다');
      });
    });
    fill();
    // 마지막으로 입력한 값 기억
    const last = store.get(`last.${tool}`, null);
    if (last) { try { setData(last); } catch { /* 형식이 바뀐 옛 값은 무시 */ } }
    let t;
    return () => { clearTimeout(t); t = setTimeout(() => store.set(`last.${tool}`, getData()), 400); };
  };

  /** 결과 목록을 텍스트로 복사 */
  const copyList = (title, rows) => (rows.length ? U.copy(`${title}\n${rows.join('\n')}`, '결과를 복사했습니다') : U.toast('아직 결과가 없습니다'));

  const panelReady = {};
  U.tabs('#fun-tabs', { onChange: (id) => panelReady[id]?.() });

  /* ==========================================================
     사다리타기
     ========================================================== */
  const LD = {
    names: [], results: [], n: 0,
    rungs: [], // [{ b: 경계(왼쪽 기둥 번호), level, y: 0~1 }]
    order: [], // 아래 칸 p 에 놓인 결과 = results[order[p]]
    end: [], // 참가자 i → 도착 칸 p
    traced: new Set(),
    revealed: new Set(),
    running: new Map(), // 진행 중인 애니메이션 i → progress
    token: 0,
  };
  const ldNamesIn = $('#ld-names-in');
  const ldResultsIn = $('#ld-results-in');
  const ldSvg = $('#ld-svg');
  const ldBoard = $('#ld-board');
  const SVGNS = 'http://www.w3.org/2000/svg';

  const ldRead = () => {
    let names = lines(ldNamesIn.value);
    const hints = [];
    if (names.length > 12) { hints.push('참가자는 12명까지만 씁니다.'); names = names.slice(0, 12); }
    let results = lines(ldResultsIn.value);
    if (names.length >= 2) {
      if (results.length > names.length) hints.push(`결과가 ${names.length}개보다 많아 앞의 ${names.length}개만 씁니다.`);
      if (results.length < names.length) hints.push(`모자란 결과 ${names.length - results.length}개는 '꽝'으로 채웠습니다.`);
      results = results.slice(0, names.length);
      while (results.length < names.length) results.push('꽝');
    } else hints.push('참가자를 2명 이상 입력하세요.');
    $('#ld-hint').textContent = hints.join(' ');
    return { names, results };
  };

  /** 사다리 가로줄 만들기: 같은 높이에서 이웃한 가로줄은 없고, 모든 칸 사이에 가로줄이 최소 하나 */
  const ldGenerate = () => {
    const { n } = LD;
    const levels = Math.max(8, Math.min(14, n + 6));
    const grid = Array.from({ length: levels }, () => new Array(Math.max(0, n - 1)).fill(false));
    for (let lv = 0; lv < levels; lv++) {
      for (let b = 0; b < n - 1; b++) {
        if (b > 0 && grid[lv][b - 1]) continue;
        if (randBelow(100) < 42) grid[lv][b] = true;
      }
    }
    for (let b = 0; b < n - 1; b++) {
      if (grid.some((row) => row[b])) continue;
      const free = [];
      for (let lv = 0; lv < levels; lv++) if (!(b > 0 && grid[lv][b - 1]) && !(b < n - 2 && grid[lv][b + 1])) free.push(lv);
      const lv = free.length ? free[randBelow(free.length)] : randBelow(levels);
      grid[lv][b] = true;
      if (b > 0) grid[lv][b - 1] = false;
      if (b < n - 2) grid[lv][b + 1] = false;
    }
    LD.rungs = [];
    grid.forEach((row, lv) => row.forEach((on, b) => {
      if (on) LD.rungs.push({ b, level: lv, y: (lv + 0.5 + (rand01() - 0.5) * 0.5) / levels });
    }));
    LD.rungs.sort((a, c) => a.y - c.y);
    // 도착 칸 계산 (위에서 아래로 가로줄을 만나면 옆 기둥으로)
    LD.end = Array.from({ length: n }, (_, i) => ldTrace(i).at(-1).col);
    // 결과를 놓는 순서는 무작위 → 누가 무엇을 받을지는 균등하게 정해짐
    LD.order = shuffled([...Array(n).keys()]);
  };
  /** 참가자 i 의 경로 (논리 좌표: col, y 0~1) */
  const ldTrace = (i) => {
    let col = i;
    const pts = [{ col, y: 0 }];
    for (const r of LD.rungs) {
      if (r.b === col) { pts.push({ col, y: r.y }); col += 1; pts.push({ col, y: r.y }); }
      else if (r.b === col - 1) { pts.push({ col, y: r.y }); col -= 1; pts.push({ col, y: r.y }); }
    }
    pts.push({ col, y: 1 });
    return pts;
  };

  const ldGeom = () => {
    const W = ldBoard.clientWidth;
    const H = ldBoard.clientHeight;
    const pad = 6;
    return { W, H, X: (c) => ((c + 0.5) * W) / LD.n, Y: (f) => pad + f * (H - pad * 2) };
  };
  /** 경로의 앞쪽 t(0~1) 만큼을 SVG path 문자열로 */
  const ldPartialPath = (pts, t, g) => {
    const P = pts.map((p) => [g.X(p.col), g.Y(p.y)]);
    let total = 0;
    for (let k = 1; k < P.length; k++) total += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
    let left = total * t;
    let d = `M${P[0][0]} ${P[0][1]}`;
    let last = P[0];
    for (let k = 1; k < P.length; k++) {
      const seg = Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
      if (left >= seg) { d += `L${P[k][0]} ${P[k][1]}`; left -= seg; last = P[k]; continue; }
      const r = seg ? left / seg : 0;
      last = [P[k - 1][0] + (P[k][0] - P[k - 1][0]) * r, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * r];
      d += `L${last[0]} ${last[1]}`;
      break;
    }
    return { d, x: last[0], y: last[1] };
  };

  const ldDraw = () => {
    const g = ldGeom();
    if (!g.W || !g.H || LD.n < 2) { ldSvg.innerHTML = ''; return; }
    ldSvg.setAttribute('viewBox', `0 0 ${g.W} ${g.H}`);
    ldSvg.setAttribute('width', g.W);
    ldSvg.setAttribute('height', g.H);
    let base = '';
    for (let c = 0; c < LD.n; c++) base += `M${g.X(c)} ${g.Y(0)}V${g.Y(1)}`;
    for (const r of LD.rungs) base += `M${g.X(r.b)} ${g.Y(r.y)}H${g.X(r.b + 1)}`;
    ldSvg.innerHTML = '';
    const basePath = document.createElementNS(SVGNS, 'path');
    basePath.setAttribute('d', base);
    basePath.setAttribute('class', 'ld-base');
    ldSvg.appendChild(basePath);
    for (let i = 0; i < LD.n; i++) {
      const prog = LD.traced.has(i) ? 1 : LD.running.get(i);
      if (prog == null) continue;
      const { d, x, y } = ldPartialPath(ldTrace(i), prog, g);
      const p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', 'ld-trace');
      p.style.stroke = COLORS[i % COLORS.length];
      ldSvg.appendChild(p);
      if (prog < 1) {
        const dot = document.createElementNS(SVGNS, 'circle');
        dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('r', 7);
        dot.setAttribute('class', 'ld-dot');
        dot.style.fill = COLORS[i % COLORS.length];
        ldSvg.appendChild(dot);
      }
    }
  };

  const ldRenderHeads = () => {
    const box = $('#ld-names');
    box.style.setProperty('--n', LD.n);
    box.innerHTML = '';
    LD.names.forEach((name, i) => {
      const b = el('button', 'ld-name');
      b.type = 'button';
      b.title = `${name} — 눌러서 따라가기`;
      b.style.setProperty('--c', COLORS[i % COLORS.length]);
      b.append(el('span', 'ld-name-dot'), el('span', 'ld-name-text', name));
      b.classList.toggle('done', LD.traced.has(i));
      b.addEventListener('click', () => ldRun(i));
      box.appendChild(b);
    });
    const res = $('#ld-results');
    res.style.setProperty('--n', LD.n);
    res.innerHTML = '';
    for (let p = 0; p < LD.n; p++) {
      const who = LD.end.indexOf(p);
      const c = el('div', 'ld-res');
      const shown = LD.revealed.has(p);
      c.classList.toggle('covered', !shown);
      if (shown) {
        c.textContent = LD.results[LD.order[p]];
        c.title = `${LD.names[who]} → ${LD.results[LD.order[p]]}`;
        if (LD.traced.has(who)) c.style.setProperty('--c', COLORS[who % COLORS.length]);
      } else c.textContent = '?';
      res.appendChild(c);
    }
    ldRenderSummary();
  };
  const ldSummaryRows = () => [...Array(LD.n).keys()]
    .filter((i) => LD.revealed.has(LD.end[i]))
    .map((i) => `${LD.names[i]} → ${LD.results[LD.order[LD.end[i]]]}`);
  const ldRenderSummary = () => {
    const rows = [...Array(LD.n).keys()].filter((i) => LD.revealed.has(LD.end[i]));
    $('#ld-summary-wrap').hidden = !rows.length;
    const ol = $('#ld-summary');
    ol.innerHTML = '';
    rows.forEach((i) => {
      const li = el('li');
      li.style.setProperty('--c', COLORS[i % COLORS.length]);
      li.append(el('strong', null, LD.names[i]), el('span', 'arrow', '→'), el('span', null, LD.results[LD.order[LD.end[i]]]));
      ol.appendChild(li);
    });
  };

  const ldReset = () => {
    LD.token++;
    LD.running.clear();
    LD.traced.clear();
    LD.revealed.clear();
    const { names, results } = ldRead();
    LD.names = names;
    LD.results = results;
    LD.n = names.length >= 2 ? names.length : 0;
    $('#ld-all').disabled = $('#ld-reveal').disabled = $('#ld-shuffle').disabled = !LD.n;
    if (LD.n) ldGenerate(); else { LD.rungs = []; LD.end = []; LD.order = []; }
    ldRenderHeads();
    ldDraw();
  };

  /** 참가자 i 의 길을 따라 내려가는 애니메이션 */
  const ldRun = async (i, duration = 2000) => {
    if (!LD.n || LD.traced.has(i) || LD.running.has(i)) return;
    const token = LD.token;
    LD.running.set(i, 0);
    const btn = $$('.ld-name')[i];
    btn?.classList.add('running');
    await animate(motion(duration), (t) => {
      if (token !== LD.token) return;
      LD.running.set(i, easeInOut(t));
      ldDraw();
    });
    if (token !== LD.token) return;
    LD.running.delete(i);
    LD.traced.add(i);
    LD.revealed.add(LD.end[i]);
    ldRenderHeads();
    ldDraw();
    const cell = $$('.ld-res')[LD.end[i]];
    cell?.classList.add('pop');
  };
  $('#ld-all').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const token = LD.token;
    for (let i = 0; i < LD.n; i++) {
      if (token !== LD.token) break;
      if (LD.traced.has(i) || LD.running.has(i)) continue;
      await ldRun(i, 900);
    }
    btn.disabled = !LD.n;
  });
  $('#ld-shuffle').addEventListener('click', () => { ldReset(); ldBoard.classList.remove('shake'); void ldBoard.offsetWidth; ldBoard.classList.add('shake'); });
  $('#ld-reveal').addEventListener('click', () => {
    for (let p = 0; p < LD.n; p++) LD.revealed.add(p);
    ldRenderHeads();
  });
  $('#ld-copy').addEventListener('click', () => copyList('사다리타기 결과', ldSummaryRows()));
  $$('[data-fill]').forEach((b) => b.addEventListener('click', () => {
    const n = Math.max(2, Math.min(12, lines(ldNamesIn.value).length || 4));
    const kind = b.dataset.fill;
    const out = kind === 'win1' ? ['당첨', ...Array(n - 1).fill('꽝')]
      : kind === 'rank' ? Array.from({ length: n }, (_, i) => `${i + 1}등`)
        : Array.from({ length: n }, (_, i) => `${i + 1}번`);
    ldResultsIn.value = out.join('\n');
    ldChanged();
  }));

  let ldSaveLast = () => {};
  ldSaveLast = setupPresets('ladder',
    () => ({ names: ldNamesIn.value, results: ldResultsIn.value }),
    (v) => { ldNamesIn.value = v.names ?? ''; ldResultsIn.value = v.results ?? ''; ldReset(); });
  let ldTimer;
  const ldChanged = () => { ldSaveLast(); clearTimeout(ldTimer); ldTimer = setTimeout(ldReset, 250); };
  [ldNamesIn, ldResultsIn].forEach((x) => x.addEventListener('input', ldChanged));
  if (!ldNamesIn.value) {
    ldNamesIn.value = ['A', 'B', 'C', 'D'].join('\n');
    ldResultsIn.value = ['당첨', '꽝', '커피', '간식'].join('\n');
  }
  ldReset();
  new ResizeObserver(() => ldDraw()).observe(ldBoard);

  /* ==========================================================
     돌림판
     ========================================================== */
  const rlItemsIn = $('#rl-items');
  const rlCanvas = $('#rl-canvas');
  const rlWrap = $('#rl-wrap');
  const RL = { items: [], total: 0, theta: 0, spinning: false, history: [], size: 0 };

  /** "커피*3" → { label: '커피', w: 3 } */
  const rlParse = () => lines(rlItemsIn.value).slice(0, 60).map((s) => {
    const m = /^(.*?)\s*[*×xX]\s*(\d{1,3})$/.exec(s);
    const label = (m && m[1].trim()) || s;
    const w = m ? Math.max(1, Math.min(100, Number(m[2]))) : 1;
    return { label, w };
  });
  /** 각 항목의 시작·끝 각도 (0 = 오른쪽, 시계 방향) */
  const rlLayout = () => {
    let a = 0;
    RL.total = RL.items.reduce((s, it) => s + it.w, 0);
    RL.items.forEach((it) => { it.a0 = a; a += (it.w / RL.total) * Math.PI * 2; it.a1 = a; });
  };
  const textColorFor = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const l = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
    return l > 165 ? '#18181b' : '#fff';
  };
  const rlColor = (i, count) => {
    let c = i % COLORS.length;
    if (count > 1 && i === count - 1 && c === 0) c = 1; // 첫 칸과 마지막 칸이 같은 색이 되지 않게
    return COLORS[c];
  };
  const rlDraw = () => {
    const css = Math.min(rlWrap.clientWidth, 460);
    if (!css) return;
    RL.size = css;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    rlCanvas.width = Math.round(css * dpr);
    rlCanvas.height = Math.round(css * dpr);
    rlCanvas.style.width = rlCanvas.style.height = `${css}px`;
    rlWrap.style.height = `${css}px`;
    const g = rlCanvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const R = css / 2;
    g.clearRect(0, 0, css, css);
    if (!RL.items.length) {
      g.fillStyle = '#f1f1f3';
      g.beginPath(); g.arc(R, R, R - 4, 0, Math.PI * 2); g.fill();
      return;
    }
    RL.items.forEach((it, i) => {
      const color = rlColor(i, RL.items.length);
      g.beginPath();
      g.moveTo(R, R);
      g.arc(R, R, R - 4, it.a0, it.a1);
      g.closePath();
      g.fillStyle = color;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = '#fff';
      g.stroke();
      // 글자: 칸 가운데 각도로 바깥쪽에서 안쪽 방향
      const mid = (it.a0 + it.a1) / 2;
      const span = it.a1 - it.a0;
      const fs = Math.max(10, Math.min(18, R * span * 0.42, R * 0.085));
      if (R * span * 0.6 < 9) return; // 너무 좁은 칸은 글자 생략
      g.save();
      g.translate(R, R);
      g.rotate(mid);
      g.fillStyle = textColorFor(color);
      g.font = `700 ${fs}px ${getComputedStyle(document.body).fontFamily}`;
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      const maxW = R * 0.62;
      let label = it.label;
      if (g.measureText(label).width > maxW) {
        while (label.length > 1 && g.measureText(`${label}…`).width > maxW) label = label.slice(0, -1);
        label += '…';
      }
      g.fillText(label, R - 18, 0);
      g.restore();
    });
    // 바깥 테두리
    g.beginPath(); g.arc(R, R, R - 3, 0, Math.PI * 2);
    g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke();
    rlCanvas.style.transform = `rotate(${RL.theta}rad)`;
  };
  const rlRefresh = () => {
    RL.items = rlParse();
    rlLayout();
    $('#rl-spin').disabled = RL.spinning || RL.items.length < 1;
    rlDraw();
  };
  /** 회전각 θ 일 때 위쪽 바늘이 가리키는 항목 */
  const rlAt = (theta) => {
    const TAU = Math.PI * 2;
    const phi = (((1.5 * Math.PI - theta) % TAU) + TAU) % TAU;
    return RL.items.findIndex((it) => phi >= it.a0 && phi < it.a1);
  };
  /** 가중치에 따라 공정하게 항목 하나 고르기 */
  const rlPick = () => {
    let r = randBelow(RL.total);
    for (let i = 0; i < RL.items.length; i++) { r -= RL.items[i].w; if (r < 0) return i; }
    return RL.items.length - 1;
  };
  /** 고른 항목 k 칸 안쪽 무작위 지점에서 멈추도록 최종 회전각 계산 */
  const rlTarget = (k, theta0) => {
    const TAU = Math.PI * 2;
    const it = RL.items[k];
    const phi = it.a0 + (it.a1 - it.a0) * (0.12 + 0.76 * rand01());
    const want = (((1.5 * Math.PI - phi) % TAU) + TAU) % TAU;
    const cur = ((theta0 % TAU) + TAU) % TAU;
    const delta = ((want - cur) % TAU + TAU) % TAU;
    return theta0 + delta + TAU * (5 + randBelow(3));
  };

  const rlSpin = async () => {
    if (RL.spinning || !RL.items.length) return;
    RL.spinning = true;
    $('#rl-spin').disabled = true;
    rlItemsIn.disabled = true;
    const res = $('#rl-result');
    res.classList.remove('show');
    const k = rlPick();
    const from = RL.theta;
    const to = rlTarget(k, from);
    const dur = motion(4600 + randBelow(1200));
    await animate(dur, (t) => {
      RL.theta = from + (to - from) * easeOutQuint(t);
      rlCanvas.style.transform = `rotate(${RL.theta}rad)`;
    });
    RL.theta = to % (Math.PI * 2);
    rlCanvas.style.transform = `rotate(${RL.theta}rad)`;
    const landed = rlAt(RL.theta);
    const item = RL.items[landed === -1 ? k : landed];
    $('#rl-pointer').classList.remove('bump'); void rlWrap.offsetWidth; $('#rl-pointer').classList.add('bump');
    res.innerHTML = '';
    res.append(el('span', 'wheel-result-label', '결과'), el('strong', null, item.label));
    res.style.setProperty('--c', rlColor(RL.items.indexOf(item), RL.items.length));
    res.classList.add('show');
    RL.history.push(item.label);
    rlRenderHistory();
    confetti(rlWrap);
    RL.spinning = false;
    rlItemsIn.disabled = false;
    if ($('#rl-remove').checked && RL.items.length > 1) {
      // 당첨된 항목 한 줄 빼기
      const all = rlItemsIn.value.split(/\r?\n/);
      const idx = all.findIndex((s) => s.trim() && rlParseOne(s).label === item.label);
      if (idx >= 0) { all.splice(idx, 1); rlItemsIn.value = all.join('\n'); }
      await sleep(motion(700));
      rlRefresh();
      rlSaveLast();
    }
    $('#rl-spin').disabled = RL.items.length < 1;
  };
  const rlParseOne = (s) => { const m = /^(.*?)\s*[*×xX]\s*(\d{1,3})$/.exec(s.trim()); return { label: (m && m[1].trim()) || s.trim() }; };
  const rlRenderHistory = () => {
    $('#rl-history-wrap').hidden = !RL.history.length;
    const ol = $('#rl-history');
    ol.innerHTML = '';
    RL.history.forEach((h) => ol.appendChild(el('li', null, h)));
  };
  $('#rl-spin').addEventListener('click', rlSpin);
  $('#rl-copy').addEventListener('click', () => copyList('돌림판 결과', RL.history.map((h, i) => `${i + 1}. ${h}`)));
  $('#rl-clear').addEventListener('click', () => { RL.history = []; rlRenderHistory(); });
  let rlSaveLast = () => {};
  rlSaveLast = setupPresets('roulette',
    () => ({ items: rlItemsIn.value, remove: $('#rl-remove').checked }),
    (v) => { rlItemsIn.value = v.items ?? ''; $('#rl-remove').checked = !!v.remove; rlRefresh(); });
  rlItemsIn.addEventListener('input', () => { rlSaveLast(); rlRefresh(); });
  $('#rl-remove').addEventListener('change', rlSaveLast);
  if (!rlItemsIn.value) rlItemsIn.value = ['짜장면', '짬뽕', '김치찌개', '돈가스', '샐러드', '국밥'].join('\n');
  rlRefresh();
  new ResizeObserver(() => rlDraw()).observe(rlWrap);

  /* 가벼운 꽃가루 */
  const confetti = (anchor) => {
    if (reduceMotion.matches) return;
    const rect = anchor.getBoundingClientRect();
    const cv = el('canvas', 'confetti');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    document.body.appendChild(cv);
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height * 0.35;
    const parts = Array.from({ length: 110 }, () => {
      const a = rand01() * Math.PI * 2;
      const v = 4 + rand01() * 7;
      return { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5, r: rand01() * Math.PI, vr: (rand01() - 0.5) * 0.4, w: 5 + rand01() * 6, h: 3 + rand01() * 4, c: COLORS[randBelow(COLORS.length)] };
    });
    animate(1700, (t) => {
      g.clearRect(0, 0, innerWidth, innerHeight);
      g.globalAlpha = 1 - t ** 3;
      parts.forEach((p) => {
        p.vy += 0.28; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
      });
    }).then(() => cv.remove());
  };

  /* ==========================================================
     제비뽑기
     ========================================================== */
  const DR = { cards: [], flipped: [], mode: 'win', busy: false };
  let drTimer;
  const drCards = $('#dr-cards');
  const drMode = (() => {
    const btns = $$('#dr-mode button');
    btns.forEach((b) => b.addEventListener('click', () => {
      btns.forEach((x) => x.classList.toggle('active', x === b));
      DR.mode = b.dataset.mode;
      $('#dr-win-pane').hidden = DR.mode !== 'win';
      $('#dr-list-pane').hidden = DR.mode !== 'list';
      drChanged();
    }));
    return (m) => btns.find((b) => b.dataset.mode === m)?.click();
  })();
  const clampInt = (inp, lo, hi, def) => {
    let v = Math.trunc(Number(inp.value));
    if (!Number.isFinite(v)) v = def;
    return Math.min(hi, Math.max(lo, v));
  };
  const drBuild = () => {
    const hint = $('#dr-hint');
    hint.textContent = '';
    let contents;
    if (DR.mode === 'win') {
      const total = clampInt($('#dr-total'), 2, 60, 8);
      const wins = clampInt($('#dr-wins'), 1, total - 1, 1);
      const W = $('#dr-win-label').value.trim() || '당첨';
      const L = $('#dr-lose-label').value.trim() || '꽝';
      contents = [...Array(wins).fill({ text: W, win: true }), ...Array(total - wins).fill({ text: L, win: false })];
    } else {
      let list = lines($('#dr-list').value);
      if (list.length > 60) { hint.textContent = '60장까지만 씁니다.'; list = list.slice(0, 60); }
      if (list.length < 2) { hint.textContent = '카드를 2장 이상 입력하세요.'; list = []; }
      contents = list.map((text) => ({ text, win: false }));
    }
    return shuffled(contents);
  };
  const drRender = () => {
    drCards.innerHTML = '';
    DR.cards.forEach((c, i) => {
      const card = el('button', 'card');
      card.type = 'button';
      card.setAttribute('aria-label', `${i + 1}번 카드`);
      card.style.setProperty('--i', i);
      const inner = el('span', 'card-inner');
      const back = el('span', 'card-face card-back');
      back.append(el('span', 'card-no', String(i + 1)));
      const front = el('span', `card-face card-front${c.win ? ' win' : ''}${DR.mode === 'list' ? ' list' : ''}`);
      front.append(el('span', 'card-text', c.text));
      inner.append(back, front);
      card.appendChild(inner);
      card.addEventListener('click', () => drFlip(i));
      drCards.appendChild(card);
    });
    drRenderSummary();
  };
  const drFlip = (i) => {
    if (DR.busy || DR.flipped.includes(i)) return;
    DR.flipped.push(i);
    const card = drCards.children[i];
    card.classList.add('flipped');
    card.setAttribute('aria-label', `${i + 1}번 카드: ${DR.cards[i].text}`);
    drRenderSummary();
  };
  const drSummaryRows = () => DR.flipped.map((i) => `${i + 1}번 → ${DR.cards[i].text}`);
  const drRenderSummary = () => {
    $('#dr-summary-wrap').hidden = !DR.flipped.length;
    const ol = $('#dr-summary');
    ol.innerHTML = '';
    DR.flipped.forEach((i) => {
      const li = el('li');
      li.append(el('strong', null, `${i + 1}번`), el('span', 'arrow', '→'), el('span', DR.cards[i].win ? 'win-text' : null, DR.cards[i].text));
      ol.appendChild(li);
    });
  };
  /** 섞는 애니메이션: 카드가 가운데로 모였다가 다시 흩어짐 */
  const drShuffle = async () => {
    if (DR.busy) return;
    DR.busy = true;
    const cards = [...drCards.children];
    if (DR.flipped.length) {
      cards.forEach((c) => c.classList.remove('flipped'));
      await sleep(motion(450));
    }
    DR.cards = drBuild();
    DR.flipped = [];
    if (!reduceMotion.matches && cards.length && cards.length === DR.cards.length) {
      const box = drCards.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const cy = box.top + Math.min(box.height, 300) / 2;
      await Promise.all(cards.map((c, i) => {
        const r = c.getBoundingClientRect();
        const dx = cx - (r.left + r.width / 2);
        const dy = cy - (r.top + r.height / 2);
        const rot = (rand01() - 0.5) * 30;
        const anim = c.animate([
          { transform: 'none' },
          { transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg)`, offset: 0.45 },
          { transform: `translate(${dx}px, ${dy}px) rotate(${-rot}deg)`, offset: 0.6 },
          { transform: 'none' },
        ], { duration: 900, delay: i * 12, easing: 'cubic-bezier(.4,0,.2,1)' });
        // 탭이 가려져 애니메이션 시간이 멈춰도 멈춘 채로 남지 않게
        return Promise.race([anim.finished.catch(() => {}), sleep(1400)]).then(() => anim.cancel());
      }));
      drRender();
    } else {
      drRender();
      if (!reduceMotion.matches) [...drCards.children].forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(10px) scale(.95)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 18, easing: 'ease-out', fill: 'backwards' }));
    }
    DR.busy = false;
  };
  $('#dr-shuffle').addEventListener('click', drShuffle);
  $('#dr-flipall').addEventListener('click', async () => {
    for (let i = 0; i < DR.cards.length; i++) {
      if (DR.flipped.includes(i)) continue;
      drFlip(i);
      await sleep(motion(60));
    }
  });
  $('#dr-copy').addEventListener('click', () => copyList('제비뽑기 결과', drSummaryRows()));
  let drSaveLast = () => {};
  drSaveLast = setupPresets('draw',
    () => ({ mode: DR.mode, total: $('#dr-total').value, wins: $('#dr-wins').value, winLabel: $('#dr-win-label').value, loseLabel: $('#dr-lose-label').value, list: $('#dr-list').value }),
    (v) => {
      $('#dr-total').value = v.total ?? 8; $('#dr-wins').value = v.wins ?? 1;
      $('#dr-win-label').value = v.winLabel ?? '당첨'; $('#dr-lose-label').value = v.loseLabel ?? '꽝';
      $('#dr-list').value = v.list ?? '';
      drMode(v.mode === 'list' ? 'list' : 'win');
    });
  function drChanged() {
    drSaveLast();
    clearTimeout(drTimer);
    drTimer = setTimeout(() => { DR.cards = drBuild(); DR.flipped = []; drRender(); }, 250);
  }
  ['#dr-total', '#dr-wins', '#dr-win-label', '#dr-lose-label', '#dr-list'].forEach((s) => $(s).addEventListener('input', drChanged));
  if (!$('#dr-list').value) $('#dr-list').value = ['청소', '설거지', '분리수거', '장보기', '쉬기'].join('\n');
  DR.cards = drBuild();
  drRender();

  /* ==========================================================
     팀 나누기
     ========================================================== */
  const tmNames = $('#tm-names');
  const TM = { mode: 'teams', teams: [] };
  const tmSetMode = (() => {
    const btns = $$('#tm-mode button');
    btns.forEach((b) => b.addEventListener('click', () => {
      btns.forEach((x) => x.classList.toggle('active', x === b));
      TM.mode = b.dataset.mode;
      $('#tm-value-label').textContent = TM.mode === 'teams' ? '팀 수' : '팀당 인원';
      tmSaveLast();
    }));
    return (m) => btns.find((b) => b.dataset.mode === m)?.click();
  })();
  const tmParse = () => String(tmNames.value || '').split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).slice(0, 300);
  const tmSplit = () => {
    const names = tmParse();
    const hint = $('#tm-hint');
    hint.textContent = '';
    if (names.length < 2) { hint.textContent = '이름을 2명 이상 입력하세요.'; return null; }
    const v = clampInt($('#tm-value'), 1, 300, 2);
    let T = TM.mode === 'teams' ? v : Math.ceil(names.length / v);
    T = Math.max(2, Math.min(names.length, T));
    if (TM.mode === 'teams' && v > names.length) hint.textContent = `사람 수보다 팀이 많아 ${T}팀으로 나눴습니다.`;
    if (TM.mode === 'size' && v >= names.length) hint.textContent = '팀당 인원이 전체보다 많아 2팀으로 나눴습니다.';
    const mixed = shuffled(names);
    const teams = Array.from({ length: T }, () => []);
    // 시작 팀도 무작위로 → 인원이 남을 때 어느 팀이 한 명 더 받을지도 공정
    const start = randBelow(T);
    mixed.forEach((n, i) => teams[(start + i) % T].push(n));
    return teams;
  };
  const tmRender = () => {
    const box = $('#tm-teams');
    box.innerHTML = '';
    let k = 0;
    TM.teams.forEach((members, t) => {
      const card = el('div', 'team');
      card.style.setProperty('--c', COLORS[t % COLORS.length]);
      card.style.setProperty('--t', t);
      const head = el('div', 'team-head');
      head.append(el('strong', null, `${t + 1}팀`), el('span', 'faint small', `${members.length}명`));
      const ul = el('ul', 'team-list');
      members.forEach((m) => { const li = el('li', null, m); li.style.setProperty('--k', k++); ul.appendChild(li); });
      card.append(head, ul);
      box.appendChild(card);
    });
    $('#tm-copy').disabled = !TM.teams.length;
  };
  $('#tm-go').addEventListener('click', () => {
    const teams = tmSplit();
    if (!teams) { U.toast('이름을 2명 이상 입력하세요', 'error'); return; }
    TM.teams = teams;
    tmRender();
  });
  $('#tm-copy').addEventListener('click', () => copyList('팀 나누기 결과', TM.teams.map((m, t) => `${t + 1}팀: ${m.join(', ')}`)));
  let tmSaveLast = () => {};
  tmSaveLast = setupPresets('team',
    () => ({ names: tmNames.value, mode: TM.mode, value: $('#tm-value').value }),
    (v) => { tmNames.value = v.names ?? ''; $('#tm-value').value = v.value ?? 2; tmSetMode(v.mode === 'size' ? 'size' : 'teams'); });
  [tmNames, $('#tm-value')].forEach((x) => x.addEventListener('input', tmSaveLast));
  if (!tmNames.value) tmNames.value = ['민준', '서연', '도윤', '하은', '시우', '지유', '주원', '서윤'].join('\n');

  panelReady.ladder = () => ldDraw();
  panelReady.roulette = () => rlDraw();
})();
