# Utility

`https://utility.akotis.kr` 에 올릴 간단한 도구 모음 사이트입니다.

- **PDF**: 병합, 분할, 페이지 추출, 회전·삭제·순서 변경, 이미지 → PDF, PDF → 이미지
- **이미지**: 자르기, 합치기, 텍스트 추가·그리기, 용량 줄이기(압축·리사이즈·형식 변환)
- **계산기**: 퍼센트, 할인율
- **텍스트·개발**: 해시 생성기(MD5/SHA, 길이 조절, HMAC, 랜덤 문자열), Base64 변환기

## 저장하지 않는 구조

모든 도구는 **브라우저 안(JavaScript)** 에서만 처리합니다.
서버(Python)는 HTML/CSS/JS 정적 파일만 내려주고, **파일 업로드나 입력값을 받는 API 자체가 없습니다** (GET 전용).
파일이 네트워크를 타지 않으니 서버 디스크·메모리·로그 어디에도 남지 않고, 대용량 파일도 서버 부하가 없습니다.

- PDF 처리: [pdf-lib](https://github.com/Hopding/pdf-lib) 1.17.1, 미리보기/이미지 변환: [pdf.js](https://github.com/mozilla/pdf.js) 3.11.174, ZIP: [JSZip](https://github.com/Stuk/jszip) 3.10.1
- 위 라이브러리는 `static/vendor/` 에 들어 있어 CDN 없이 동작합니다 (라이선스: `static/vendor/licenses/`).
- CSP 를 `script-src 'self'` 로 걸어 외부 스크립트가 끼어들 수 없게 했습니다.

## 구조

```
app/
  main.py        # FastAPI 앱: 라우팅, 보안 헤더, 템플릿 렌더
  tools.py       # 도구 목록(레지스트리) — 새 도구는 여기에 등록
templates/
  base.html, index.html, tool_base.html, 404.html, _macros.html
  tools/<카테고리>-<이름>.html   # 도구별 화면
static/
  css/style.css
  js/common.js   # 공통 헬퍼 (window.U): 드롭존, 다운로드, 토스트, 페이지 범위 파싱 등
  js/tools/<카테고리>-<이름>.js  # 도구별 로직
  vendor/        # pdf-lib, pdf.js, jszip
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

## 새 도구 추가

1. `app/tools.py` 의 `TOOLS` 에 `Tool("카테고리", "이름", "제목", "설명", "검색키워드", ("pdf-lib",))` 추가
2. `templates/tools/<카테고리>-<이름>.html` 작성 (`{% extends "tool_base.html" %}`)
3. `static/js/tools/<카테고리>-<이름>.js` 작성 (`U.*` 헬퍼 사용)

CSP 때문에 템플릿 안에 인라인 `<script>` 나 `onclick=` 속성은 쓸 수 없습니다. 스크립트는 반드시 별도 파일로 두세요.
