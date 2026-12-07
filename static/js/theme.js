// <head> 에서 동기 로드: 저장된 테마를 먼저 적용해 깜빡임 방지
try {
  var t = localStorage.getItem('theme');
  if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
} catch (e) {}
