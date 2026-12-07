/* pdf.js(ES 모듈)를 불러와 window.pdfjsLib 로 노출합니다.
   버전을 올릴 때는 폴더 이름(PDFJS_DIR)만 바꾸면 됩니다 (폴더 이름이 바뀌므로 브라우저 캐시도 새로 받음). */
const PDFJS_DIR = '/static/vendor/pdfjs-6.5.438/';

import(`${PDFJS_DIR}pdf.min.mjs`)
  .then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = `${PDFJS_DIR}pdf.worker.min.mjs`;
    window.pdfjsLib = lib;
    window.PDFJS_DIR = PDFJS_DIR;
    window.dispatchEvent(new Event('pdfjs-ready'));
  })
  .catch((e) => {
    console.error(e);
    window.pdfjsLoadError = e;
    window.dispatchEvent(new Event('pdfjs-ready'));
  });
