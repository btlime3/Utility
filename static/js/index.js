(() => {
  'use strict';
  const input = U.$('#tool-search');
  const cards = U.$$('.tool-card');
  const sections = U.$$('[data-cat]');
  const none = U.$('#no-result');

  const apply = () => {
    const terms = input.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let shown = 0;
    cards.forEach((c) => {
      const ok = terms.every((t) => c.dataset.search.includes(t));
      c.hidden = !ok;
      if (ok) shown++;
    });
    sections.forEach((s) => { s.hidden = !U.$$('.tool-card:not([hidden])', s).length; });
    none.hidden = shown > 0;
  };
  input.addEventListener('input', apply);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = cards.find((c) => !c.hidden);
      if (first) location.href = first.getAttribute('href');
    }
  });
  // "/" 키로 검색창 포커스
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== input) { e.preventDefault(); input.focus(); }
  });
})();
