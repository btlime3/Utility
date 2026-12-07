# Utility

`https://utility.akotis.kr` 에 올릴 간단한 도구 모음 사이트입니다.

홈 화면의 큰 버튼 4개가 각각 하나의 페이지(앱)이고, 페이지 안에서는 상단 탭·도구 막대로 기능을 고릅니다.
세부 기능은 주소 뒤 `#id` 로 바로 열 수 있습니다 (예: `/text#openssl`, `/pdf#split`).

| 페이지 | 기능 |
|---|---|
| `/pdf` PDF 편집 | 왼쪽 파일 목록 + 큰 미리보기, 여러 PDF 병합 · 분할 · 페이지 추출 · 회전 · 삭제 · 순서 변경, PDF → 이미지, 이미지 → PDF, 암호 풀기 · 걸기(AES-256) |
| `/image` 이미지 편집 | 자르기 · 합치기 · 텍스트 · 펜 · 도형 · 모자이크(흐림 · 채우기), 클립보드 복사, 저장할 때 용량 줄이기와 형식 변환(PNG · JPG · WebP · ICO · BMP) |
| `/calc` 계산기 | 퍼센트, 할인율 |
| `/text` 텍스트 | 글자 수, JSON 보기, Base64, 해시(MD5/SHA, HMAC, 길이 조절), bcrypt(.htpasswd), 난수(숫자 · 문자열 · UUID), OpenSSL rand(`-hex` / `-base64`), QR 코드 만들기 · 읽기 |

난수와 OpenSSL 값은 페이지를 열 때마다 브라우저의 `crypto.getRandomValues` 로 새로 만들어집니다.
서버가 값을 만들거나 내려주지 않으므로 접속할 때마다, 사람마다 다른 값이 나옵니다.

## 저장하지 않는 구조

모든 도구는 **브라우저 안(JavaScript)** 에서만 처리합니다.
서버(Python)는 HTML/CSS/JS 정적 파일만 내려주고, **파일 업로드나 입력값을 받는 API 자체가 없습니다** (GET 전용).
파일이 네트워크를 타지 않으니 서버 디스크·메모리·로그 어디에도 남지 않고, 대용량 파일도 서버 부하가 없습니다.

- PDF 처리·암호: [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) 2.11.1 (pdf-lib 개량판), 미리보기/이미지 변환: [pdf.js](https://github.com/mozilla/pdf.js) 3.11.174, ZIP: [JSZip](https://github.com/Stuk/jszip) 3.10.1
- QR: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 (만들기), [jsQR](https://github.com/cozmo/jsQR) 1.4.0 (읽기), bcrypt: [bcryptjs](https://github.com/dcodeIO/bcrypt.js) 3.0.3 (웹 워커에서 실행)
- 위 라이브러리는 `static/vendor/` 에 들어 있어 CDN 없이 동작합니다 (라이선스: `static/vendor/licenses/`).
- CSP 를 `script-src 'self'` 로 걸어 외부 스크립트가 끼어들 수 없게 했습니다.

## 보안 메모 (공개 운영)

- **사용자끼리 데이터가 섞일 수 없는 구조**: 서버에 저장소·세션·업로드 API 가 없고(GET 전용, 그 외 메서드는 405),
  앱 코드에는 `fetch`/`XHR`/`localStorage`/쿠키 같은 전송·저장 코드가 없습니다. CSP `connect-src 'self'` 로 외부 전송도 막혀 있습니다.
- **난수·비밀 값**: 난수, OpenSSL rand, bcrypt 솔트는 각 브라우저의 `crypto.getRandomValues` 로 만듭니다. 서버는 값을 모릅니다.
- **응답 헤더**: CSP(`script-src 'self'`, 인라인 스크립트·eval 불가), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, `Cross-Origin-Opener-Policy`/`Cross-Origin-Resource-Policy: same-origin`, 서버 이름 헤더 숨김. HSTS 는 nginx 에서.
- **nginx**: GET/HEAD 외 요청 거절, IP 당 요청 속도 제한(`limit_req`), 요청 본문 1MB 제한, `server_tokens off`.
- **pdf.js 3.11.174**: 악성 PDF 로 스크립트를 실행하는 취약점(CVE-2024-4367)이 알려진 버전이지만,
  `isEvalSupported: false` 와 CSP(eval 금지) 두 겹으로 막혀 있습니다. 여유가 될 때 pdf.js 4.x 이상으로 올리는 것을 권장합니다.
- **운영 시 할 일**: `pip install -U -r requirements.txt` 로 서버 패키지를 가끔 올리고, Ubuntu 보안 업데이트를 켜 두세요.
  사이트 JS 가 바뀌면 사용자 브라우저가 그 코드를 그대로 실행하므로, 서버 계정(SSH)과 배포 경로(/opt/utility) 권한 관리가 가장 중요합니다.

## 구조

```
app/
  main.py        # FastAPI 앱: 라우팅, 보안 헤더, 템플릿 렌더
  tools.py       # 앱(페이지) 목록 — 새 페이지는 여기에 등록
templates/
  base.html, index.html, app_base.html, 404.html, _macros.html
  apps/<id>.html # 페이지별 화면 (pdf, image, calc, text)
static/
  css/style.css      # 공통 스타일 (도구 막대 .toolbar/.tabs, 모달 등)
  css/apps/<id>.css  # 페이지 전용 스타일 (pdf, image)
  js/common.js       # 공통 헬퍼 (window.U): 탭, 모달, 드롭존, 다운로드, 토스트, 페이지 범위 파싱 등
  js/apps/<id>.js    # 페이지별 로직
  js/workers/         # 웹 워커 (bcrypt)
  vendor/            # pdf-lib(@cantoo), pdf.js, jszip, qrcode-generator, jsQR, bcryptjs
deploy/
  utility.service       # systemd 유닛
  nginx-utility.conf    # nginx 리버스 프록시 예시
  install.sh            # 서버 설치/업데이트 스크립트
run.py           # 로컬 개발 실행
```

## 로컬 실행 (Windows)

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run.py --reload
```

→ http://127.0.0.1:18437

## 서버 배포 (Ubuntu)

포트는 **18437** (127.0.0.1 에서만 열림). 바꾸려면 `deploy/utility.service` 의 `UTILITY_PORT` 와 nginx 의 `proxy_pass` 를 함께 바꾸세요.

```bash
# 1) 프로젝트 폴더를 서버로 복사 (.venv 는 제외)
#    예: scp -r ./Utility user@server:~/utility   또는 git clone

# 2) 설치 (→ /opt/utility 로 복사, venv 생성, systemd 등록·시작)
cd ~/utility
sudo bash deploy/install.sh

# 3) 프록시 연결 (n8n·cloud 와 같은 akotis.kr-0001 인증서 사용)
sudo certbot certificates      # akotis.kr-0001 의 Domains 에 *.akotis.kr 또는 utility.akotis.kr 가 있는지 확인
sudo cp deploy/nginx-utility.conf /etc/nginx/sites-available/utility.akotis.kr
sudo ln -s /etc/nginx/sites-available/utility.akotis.kr /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

인증서가 와일드카드가 아니라 도메인을 하나씩 나열한 인증서라면, 기존 도메인 전부에 `utility.akotis.kr` 를 더해 확장해야 합니다:
`sudo certbot certonly --nginx --cert-name akotis.kr-0001 -d akotis.kr -d n8n.akotis.kr -d cloud.akotis.kr -d utility.akotis.kr` (기존 도메인 목록은 위 `certbot certificates` 결과대로).

업데이트할 때는 바뀐 파일을 다시 올리고 `sudo bash deploy/install.sh` 를 한 번 더 실행하면 됩니다.

```bash
sudo systemctl status utility      # 상태
journalctl -u utility -f           # 로그
curl http://127.0.0.1:18437/healthz
```

**프록시가 다른 서버인 경우**: `utility.service` 에서 `UTILITY_HOST=0.0.0.0`, `--forwarded-allow-ips=<프록시IP>` 로 바꾸고,
방화벽(`ufw allow from <프록시IP> to any port 18437`)으로 프록시에서만 접근하게 하세요.
Caddy 를 쓴다면 `utility.akotis.kr { reverse_proxy 127.0.0.1:18437 }` 한 줄이면 됩니다.

## 기능 추가

- **기존 페이지에 탭 추가**: `templates/apps/<id>.html` 의 `.tabs` 에 `<button class="tab" data-tab="새id">` 와
  `data-panel="새id"` 영역을 넣고, `app/tools.py` 의 해당 앱 `features` 에 `Feature("새id", "이름")` 을 추가하면 홈 화면 칩에도 나옵니다.
- **새 페이지 추가**: `app/tools.py` 의 `APPS` 에 `App(...)` 추가 → `templates/apps/<id>.html` (`{% extends "app_base.html" %}`) →
  `static/js/apps/<id>.js` (필요하면 `css=True` 와 `static/css/apps/<id>.css`).

CSP 때문에 템플릿 안에 인라인 `<script>` 나 `onclick=` 속성은 쓸 수 없습니다. 스크립트는 반드시 별도 파일로 두세요.
