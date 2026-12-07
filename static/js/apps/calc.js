/* 계산기: 퍼센트 · 할인율 */
(() => {
  'use strict';
  const $ = U.$;
  const fmt = (n, d = 4) => U.fmtNum(n, d);
  const plain = (n, d = 6) => (Number.isFinite(n) ? String(+n.toFixed(d)) : '');
  const sign = (n) => (n > 0 ? '+' : '');
  const won = (n) => (Number.isFinite(n) ? `${U.fmtNum(n, 2)}원` : '-');
  const pct = (n) => (Number.isFinite(n) ? `${U.fmtNum(n, 2)}%` : '-');

  U.tabs('#calc-tabs');

  /** 결과 박스 채우기 */
  const show = (box, value, sub = '', copy = '', tone = '') => {
    $('.value', box).textContent = value;
    $('.sub', box).textContent = sub;
    box.dataset.copy = copy;
    box.classList.toggle('pos', tone === 'pos');
    box.classList.toggle('neg', tone === 'neg');
  };
  // 결과 클릭 → 복사
  document.addEventListener('click', (e) => {
    const box = e.target.closest('.result[data-copy]');
    if (box && box.dataset.copy) U.copy(box.dataset.copy);
  });
  // 포커스를 벗어나면 천 단위 콤마로 정리
  document.addEventListener('focusout', (e) => {
    const inp = e.target;
    if (!(inp instanceof HTMLInputElement) || inp.inputMode !== 'decimal') return;
    const n = U.num(inp.value);
    if (Number.isFinite(n)) inp.value = n.toLocaleString('ko-KR', { maximumFractionDigits: 10 });
  });

  /* =================== 퍼센트 =================== */
  // (a, b) → { [출력키]: { v: 표시값, sub: 보조설명, copy: 복사값, tone } }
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
    const ina = $('[data-in="a"]', card);
    const inb = $('[data-in="b"]', card);
    const outs = U.$$('[data-out]', card);
    const update = () => {
      const a = U.num(ina.value);
      const b = U.num(inb.value);
      const res = Number.isFinite(a) && Number.isFinite(b) ? fn(a, b) : {};
      outs.forEach((o) => {
        const r = res[o.dataset.out] || { v: '-' };
        show(o, r.v, r.sub, r.copy, r.tone);
      });
    };
    [ina, inb].forEach((inp) => inp.addEventListener('input', update));
    update();
  });

  /* =================== 할인율 =================== */
  U.$$('#dc-mode button').forEach((btn) =>
    btn.addEventListener('click', () => {
      U.$$('#dc-mode button').forEach((b) => b.classList.toggle('active', b === btn));
      U.$$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== btn.dataset.mode));
    }));

  /* 1) 정가 + 할인율 → 할인가 */
  const pPrice = $('#p-price');
  const pRate = $('#p-rate');
  const pRound = $('#p-round');
  const extraBox = $('#p-extra');

  const roundWon = (n) => {
    switch (pRound.value) {
      case '1': return Math.round(n);
      case '10f': return Math.floor(n / 10) * 10;
      case '100f': return Math.floor(n / 100) * 100;
      default: return Math.round(n * 100) / 100;
    }
  };

  const calcPrice = () => {
    const price = U.num(pPrice.value);
    const rates = [U.num(pRate.value), ...U.$$('input', extraBox).map((i) => U.num(i.value))].filter(Number.isFinite);
    const detail = $('#p-detail');
    detail.innerHTML = '';
    if (!Number.isFinite(price) || !rates.length) {
      show($('#p-final'), '-'); show($('#p-saved'), '-');
      return;
    }
    let cur = price;
    rates.forEach((r, i) => {
      const before = cur;
      cur *= 1 - r / 100;
      detail.insertAdjacentHTML('beforeend',
        `<dt>${i === 0 ? '할인' : `추가 할인 ${i}`} ${U.escapeHtml(pct(r))}</dt><dd>−${U.escapeHtml(won(before - cur))}</dd>`);
    });
    const final = roundWon(cur);
    const saved = price - final;
    const effective = price ? (saved / price) * 100 : 0;
    show($('#p-final'), won(final), `정가 ${won(price)}`, plain(final, 2));
    show($('#p-saved'), won(saved), rates.length > 1 ? `실제 총 할인율 ${pct(effective)}` : '', plain(saved, 2));
  };

  const addExtra = () => {
    const row = document.createElement('div');
    row.className = 'dc-extra-row';
    row.innerHTML = `<div class="input-affix"><input class="input" inputmode="decimal" placeholder="10" aria-label="추가 할인율"><span class="affix">%</span></div>
      <button type="button" class="btn btn-icon btn-ghost" aria-label="삭제" data-icon="x"></button>`;
    $('button', row).addEventListener('click', () => { row.remove(); calcPrice(); });
    extraBox.appendChild(row);
    U.hydrateIcons(row);
    $('input', row).focus();
  };
  $('#p-add-extra').addEventListener('click', addExtra);
  U.$$('#p-chips [data-rate]').forEach((b) =>
    b.addEventListener('click', () => { pRate.value = b.dataset.rate; calcPrice(); }));
  [pPrice, pRate, pRound].forEach((el) => el.addEventListener('input', calcPrice));
  extraBox.addEventListener('input', calcPrice);

  /* 2) 정가 + 판매가 → 할인율 */
  const calcRate = () => {
    const price = U.num($('#r-price').value);
    const sale = U.num($('#r-sale').value);
    if (!Number.isFinite(price) || !Number.isFinite(sale) || price === 0) {
      show($('#r-rate'), '-'); show($('#r-saved'), '-');
      return;
    }
    const saved = price - sale;
    const rate = (saved / price) * 100;
    show($('#r-rate'), pct(rate), rate < 0 ? '판매가가 정가보다 비쌉니다 (인상)' : `정가의 ${pct(100 - rate)} 가격`, plain(rate, 2));
    show($('#r-saved'), won(saved), '', plain(saved, 2));
  };
  ['#r-price', '#r-sale'].forEach((s) => $(s).addEventListener('input', calcRate));

  /* 3) 판매가 + 할인율 → 정가 */
  const calcOrigin = () => {
    const sale = U.num($('#o-sale').value);
    const rate = U.num($('#o-rate').value);
    if (!Number.isFinite(sale) || !Number.isFinite(rate) || rate >= 100) {
      show($('#o-origin'), rate >= 100 ? '할인율은 100% 미만이어야 합니다' : '-'); show($('#o-saved'), '-');
      return;
    }
    const origin = sale / (1 - rate / 100);
    show($('#o-origin'), won(origin), `${won(sale)} ÷ ${pct(100 - rate)}`, plain(origin, 2));
    show($('#o-saved'), won(origin - sale), '', plain(origin - sale, 2));
  };
  ['#o-sale', '#o-rate'].forEach((s) => $(s).addEventListener('input', calcOrigin));
})();
