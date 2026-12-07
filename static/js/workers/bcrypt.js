/* bcrypt 계산용 웹 워커. 비용(cost)이 높으면 수 초가 걸리므로 화면이 멈추지 않게 따로 돌립니다.
   메시지: { id, op: 'hash', password, cost, prefix } | { id, op: 'compare', password, hash }
   bcryptjs 는 crypto.getRandomValues 로 솔트를 만듭니다. */
'use strict';
// 라이브러리 주소는 캐시 무효화용 버전이 붙은 채로 ?lib= 로 전달됨 (같은 사이트 경로만 허용)
const LIB = new URL(self.location.href).searchParams.get('lib');
self.importScripts(LIB && /^\/static\/vendor\/bcrypt\.js(\?v=\d+)?$/.test(LIB) ? LIB : '/static/vendor/bcrypt.js');

self.onmessage = (e) => {
  const { id, op, password, cost, prefix, hash } = e.data || {};
  const t0 = performance.now();
  try {
    if (op === 'hash') {
      let h = self.bcrypt.hashSync(password, self.bcrypt.genSaltSync(cost));
      if (prefix && /^\$2[aby]\$$/.test(prefix)) h = prefix + h.slice(4);
      self.postMessage({ id, ok: true, hash: h, ms: performance.now() - t0, truncated: self.bcrypt.truncates(password) });
    } else if (op === 'compare') {
      // $2y$ / $2a$ 도 같은 알고리즘이므로 $2b$ 로 바꿔 비교
      const norm = /^\$2[aby]\$/.test(hash) ? `$2b$${hash.slice(4)}` : hash;
      self.postMessage({ id, ok: true, match: self.bcrypt.compareSync(password, norm), ms: performance.now() - t0 });
    } else {
      throw new Error('unknown op');
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
