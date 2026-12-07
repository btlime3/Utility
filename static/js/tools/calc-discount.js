(() => {
  'use strict';
  const $ = U.$;
  const won = (n) => (Number.isFinite(n) ? `${U.fmtNum(n, 2)}원` : '-');
  const pct = (n) => (Number.isFinite(n) ? `${U.fmtNum(n, 2)}%` : '-');
  const plain = (n, d = 2) => (Number.isFinite(n) ? String(+n.toFixed(d)) : '');

  /** 결과 박스 채우기 */
  const show = (box, value, sub = '', copy = '') => {
    $('.value', box).textContent = value;
    $('.sub', box).textContent = sub;
    box.dataset.copy = copy;
  };
  U.$$('.result').forEach((b) => b.addEventListener('click', () => b.dataset.copy && U.copy(b.dataset.copy)));

  /* ---------- 모드 전환 ---------- */
  U.$$('#dc-mode button').forEach((btn) =>
    btn.addEventListener('click', () => {
      U.$$('#dc-mode button').forEach((b) => b.classList.toggle('active', b === btn));
      U.$$('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== btn.dataset.mode));
    }));

  /* ---------- 1) 할인가 ---------- */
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

  const addExtra = (val = '') => {
    const row = document.createElement('div');
    row.className = 'dc-extra-row';
    row.innerHTML = `<div class="input-affix"><input class="input" inputmode="decimal" placeholder="10" aria-label="추가 할인율"><span class="affix">%</span></div>
      <button type="button" class="btn btn-icon btn-ghost" aria-label="삭제" data-icon="x"></button>`;
    $('input', row).value = val;
    $('button', row).addEventListener('click', () => { row.remove(); calcPrice(); });
    extraBox.appendChild(row);
    U.hydrateIcons(row);
    $('input', row).focus();
  };
  $('#p-add-extra').addEventListener('click', () => addExtra());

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
      cur = cur * (1 - r / 100);
      detail.insertAdjacentHTML('beforeend',
        `<dt>${i === 0 ? '할인' : `추가 할인 ${i}`} ${U.escapeHtml(pct(r))}</dt><dd>−${U.escapeHtml(won(before - cur))}</dd>`);
    });
    const final = roundWon(cur);
    const saved = price - final;
    const effective = price ? (saved / price) * 100 : 0;
    show($('#p-final'), won(final), `정가 ${won(price)}`, plain(final));
    show($('#p-saved'), won(saved), rates.length > 1 ? `실제 총 할인율 ${pct(effective)}` : '', plain(saved));
  };

  U.$$('#p-chips [data-rate]').forEach((b) =>
    b.addEventListener('click', () => { pRate.value = b.dataset.rate; calcPrice(); }));
  [pPrice, pRate, pRound].forEach((el) => el.addEventListener('input', calcPrice));
  extraBox.addEventListener('input', calcPrice);

  /* ---------- 2) 할인율 ---------- */
  const calcRate = () => {
    const price = U.num($('#r-price').value);
    const sale = U.num($('#r-sale').value);
    if (!Number.isFinite(price) || !Number.isFinite(sale) || price === 0) {
      show($('#r-rate'), '-'); show($('#r-saved'), '-');
      return;
    }
    const saved = price - sale;
    const rate = (saved / price) * 100;
    show($('#r-rate'), pct(rate), rate < 0 ? '판매가가 정가보다 비쌉니다 (인상)' : `정가의 ${pct(100 - rate)} 가격`, plain(rate));
    show($('#r-saved'), won(saved), '', plain(saved));
  };
  ['#r-price', '#r-sale'].forEach((s) => $(s).addEventListener('input', calcRate));

  /* ---------- 3) 정가 역산 ---------- */
  const calcOrigin = () => {
    const sale = U.num($('#o-sale').value);
    const rate = U.num($('#o-rate').value);
    if (!Number.isFinite(sale) || !Number.isFinite(rate) || rate >= 100) {
      show($('#o-origin'), rate >= 100 ? '할인율은 100% 미만이어야 합니다' : '-'); show($('#o-saved'), '-');
      return;
    }
    const origin = sale / (1 - rate / 100);
    show($('#o-origin'), won(origin), `${won(sale)} ÷ ${pct(100 - rate)}`, plain(origin));
    show($('#o-saved'), won(origin - sale), '', plain(origin - sale));
  };
  ['#o-sale', '#o-rate'].forEach((s) => $(s).addEventListener('input', calcOrigin));

  /* ---------- 입력 정리: 포커스 벗어나면 천 단위 콤마 ---------- */
  document.addEventListener('focusout', (e) => {
    const inp = e.target;
    if (!(inp instanceof HTMLInputElement) || inp.inputMode !== 'decimal') return;
    const n = U.num(inp.value);
    if (Number.isFinite(n)) inp.value = n.toLocaleString('ko-KR', { maximumFractionDigits: 10 });
  });
})();
