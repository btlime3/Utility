(() => {
  'use strict';
  const fmt = (n, d = 4) => U.fmtNum(n, d);
  const plain = (n, d = 6) => (Number.isFinite(n) ? String(+n.toFixed(d)) : '');
  const sign = (n) => (n > 0 ? '+' : '');

  // 각 계산식: (a, b) → { [출력키]: { v: 표시값, sub: 보조설명, copy: 복사값, tone: 'pos'|'neg' } }
  const CALCS = {
    of: (a, b) => {
      const r = (a * b) / 100;
      return { '': { v: fmt(r), sub: `${fmt(a)} × ${fmt(b)} ÷ 100`, copy: plain(r) } };
    },
    ratio: (a, b) => {
      if (b === 0) return { '': { v: '0으로 나눌 수 없음' } };
      const r = (a / b) * 100;
      return { '': { v: `${fmt(r, 2)}%`, sub: `${fmt(a)} ÷ ${fmt(b)} × 100`, copy: plain(r, 4) } };
    },
    change: (a, b) => {
      if (a === 0) return { '': { v: '이전 값이 0이면 계산 불가' } };
      const r = ((b - a) / Math.abs(a)) * 100;
      const diff = b - a;
      return {
        '': {
          v: `${sign(r)}${fmt(r, 2)}%`,
          sub: `${r >= 0 ? '증가' : '감소'} · 차이 ${sign(diff)}${fmt(diff)}`,
          copy: plain(r, 4),
          tone: r > 0 ? 'pos' : r < 0 ? 'neg' : '',
        },
      };
    },
    adjust: (a, b) => {
      const up = a * (1 + b / 100);
      const down = a * (1 - b / 100);
      const d = (a * b) / 100;
      return {
        up: { v: fmt(up), sub: `+${fmt(d)}`, copy: plain(up) },
        down: { v: fmt(down), sub: `−${fmt(d)}`, copy: plain(down) },
      };
    },
    whole: (a, b) => {
      if (b === 0) return { '': { v: '0%로는 계산 불가' } };
      const r = a / (b / 100);
      return { '': { v: fmt(r), sub: `${fmt(a)} ÷ ${fmt(b)}%`, copy: plain(r) } };
    },
    point: (a, b) => {
      const p = b - a;
      const rel = a === 0 ? null : ((b - a) / Math.abs(a)) * 100;
      return {
        '': {
          v: `${sign(p)}${fmt(p, 4)}%p`,
          sub: rel === null ? '' : `상대적으로는 ${sign(rel)}${fmt(rel, 2)}% 변화`,
          copy: plain(p, 4),
          tone: p > 0 ? 'pos' : p < 0 ? 'neg' : '',
        },
      };
    },
  };

  U.$$('[data-calc]').forEach((card) => {
    const fn = CALCS[card.dataset.calc];
    const ina = U.$('[data-in="a"]', card);
    const inb = U.$('[data-in="b"]', card);
    const outs = U.$$('[data-out]', card);

    const update = () => {
      const a = U.num(ina.value);
      const b = U.num(inb.value);
      const ready = Number.isFinite(a) && Number.isFinite(b);
      const res = ready ? fn(a, b) : {};
      outs.forEach((o) => {
        const r = res[o.dataset.out] || { v: '-' };
        const val = U.$('.value', o);
        val.textContent = r.v;
        val.classList.toggle('pos', r.tone === 'pos');
        val.classList.toggle('neg', r.tone === 'neg');
        U.$('.sub', o).textContent = r.sub || '';
        o.dataset.copy = r.copy || '';
      });
    };
    [ina, inb].forEach((inp) => {
      inp.addEventListener('input', update);
      // 포커스를 벗어나면 천 단위 콤마로 정리
      inp.addEventListener('blur', () => {
        const n = U.num(inp.value);
        if (Number.isFinite(n)) inp.value = n.toLocaleString('ko-KR', { maximumFractionDigits: 10 });
      });
    });
    outs.forEach((o) => o.addEventListener('click', () => o.dataset.copy && U.copy(o.dataset.copy)));
    update();
  });
})();
