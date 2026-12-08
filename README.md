# Utility

설치·가입 없이 브라우저에서 바로 쓰는 도구 모음 웹사이트입니다.
파일 처리와 계산은 모두 사용자의 브라우저 안에서 이뤄지고, 서버는 화면(HTML·CSS·JS)만 내려줍니다.

## 기능

| 페이지 | 내용 |
|---|---|
| PDF 편집 `/pdf` | 병합 · 분할 · 페이지 추출 · 회전 · 순서 변경, PDF ↔ 이미지, 암호 걸기 · 풀기, DOCX · HWPX 변환 |
| 이미지 편집 `/image` | 자르기 · 합치기 · 텍스트 · 펜 · 도형 · 모자이크(레이어로 편집), 복사, 용량 줄이기(해상도 유지), 형식 변환(PNG · JPG · WebP · GIF · TIFF · BMP · ICO · SVG) |
| 계산기 `/calc` | 퍼센트, 할인율 |
| 텍스트 `/text` | 글자 수, 특수문자, JSON 보기, Base64, 해시, bcrypt, 난수, OpenSSL rand, QR 코드 만들기 · 읽기 |
| 랜덤 뽑기 `/fun` | 사다리타기, 돌림판, 제비뽑기, 팀 나누기 |
| 접속 환경 테스트 `/test` | 기기 정보, 접속 IP, 인터넷 속도 |

페이지 안의 기능은 주소 뒤 `#이름`으로 바로 열 수 있습니다. 예: `/pdf#convert`, `/text#qr`

## 특징

- **브라우저에서 처리**: 파일과 입력값을 서버로 보내지 않습니다. 서버에는 업로드·저장 기능이 없습니다.
  예외는 접속 환경 테스트용 API(`app/api.py`: IP 확인, 속도 측정)이며 이것도 아무것도 저장하지 않습니다.
- **난수**: 난수 · OpenSSL rand · bcrypt 솔트 · 뽑기는 각 브라우저의 `crypto.getRandomValues`로 매번 새로 만듭니다.
- **보안 헤더**: CSP(외부·인라인 스크립트 금지), 프레임 삽입 금지, nosniff 등. 외부 CDN 없이 라이브러리를 직접 포함합니다.
- **긴 작업**: 오른쪽 아래 진행 카드로 진행률을 보여 주며 그동안 화면을 계속 쓸 수 있습니다.

## 실행

```bash
python -m venv .venv
.venv/bin/pip install -r requirements.txt      # Windows: .venv\Scripts\python.exe -m pip install -r requirements.txt
.venv/bin/python run.py --reload               # http://127.0.0.1:18437
```

## 배포 (Ubuntu)

서버 주소·인증서 경로 같은 서버 정보가 들어가는 배포 설정(`deploy/`)은 저장소에 올리지 않습니다(`.gitignore`).
서버에서 한 번만 아래처럼 만들어 두면, 이후에는 `git pull` 로 코드만 받아 업데이트할 수 있습니다.

**1. 코드와 실행 환경**

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin utility
sudo git clone <저장소> /opt/utility && cd /opt/utility
sudo python3 -m venv .venv && sudo .venv/bin/pip install -r requirements.txt
sudo chown -R root:utility /opt/utility && sudo chmod -R u=rwX,g=rX,o= /opt/utility   # 서비스는 읽기만
```

**2. 서비스 등록** — `/etc/systemd/system/utility.service`

```ini
[Unit]
Description=Utility web tools
After=network.target

[Service]
User=utility
Group=utility
WorkingDirectory=/opt/utility
ExecStart=/opt/utility/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 18437 --workers 2 --proxy-headers --forwarded-allow-ips=127.0.0.1 --no-server-header
Restart=always
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now utility
curl http://127.0.0.1:18437/healthz     # {"status":"ok"}
```

**3. nginx (HTTPS 리버스 프록시)** — 도메인·인증서 경로를 서버에 맞게 바꿔 사용

```nginx
limit_req_zone $binary_remote_addr zone=utility_rl:10m rate=30r/s;     # server 블록 바깥(http 영역)
limit_req_zone $binary_remote_addr zone=utility_speed:10m rate=2r/s;

server {
    listen 443 ssl;
    server_name tools.example.com;
    ssl_certificate     /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;
    server_tokens off;
    client_max_body_size 1M;
    add_header Strict-Transport-Security "max-age=15552000" always;
    gzip on;
    gzip_types text/css text/javascript application/javascript image/svg+xml application/json;

    location = /api/speed/up {          # 속도 측정 업로드 (내용은 앱이 바로 버림)
        limit_except POST { deny all; }
        limit_req zone=utility_speed burst=10 nodelay;
        client_max_body_size 32m;
        proxy_request_buffering off;
        proxy_pass http://127.0.0.1:18437;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    location = /api/speed/down {        # 속도 측정 다운로드
        limit_req zone=utility_speed burst=10 nodelay;
        proxy_buffering off;
        proxy_pass http://127.0.0.1:18437;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    location / {
        limit_except GET HEAD { deny all; }
        limit_req zone=utility_rl burst=100 nodelay;
        proxy_pass http://127.0.0.1:18437;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

`sudo nginx -t && sudo systemctl reload nginx` 로 확인 후 적용합니다.

**4. 업데이트**

```bash
cd /opt/utility && sudo git pull && sudo .venv/bin/pip install -r requirements.txt && sudo systemctl restart utility
```

## 구조

```
app/        FastAPI 앱 (main.py 라우팅·보안 헤더, tools.py 페이지 목록, api.py 테스트용 API)
templates/  화면 템플릿 (apps/<페이지>.html)
static/     css · js (apps/<페이지>.js, common.js 공통 헬퍼) · vendor (외부 라이브러리)
```

새 페이지는 `app/tools.py` 에 등록하고 `templates/apps/`, `static/js/apps/` 에 파일을 추가하면 됩니다.

## 사용한 라이브러리

[pdf.js](https://github.com/mozilla/pdf.js) 6.5.438 · [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) 2.11.1 ·
[JSZip](https://github.com/Stuk/jszip) 3.10.1 · [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 ·
[jsQR](https://github.com/cozmo/jsQR) 1.4.0 · [bcryptjs](https://github.com/dcodeIO/bcrypt.js) 3.0.3
— 라이선스는 `static/vendor/licenses/` 에 있습니다.

© Akotis
