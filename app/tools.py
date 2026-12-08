"""앱(기능 묶음) 목록.

홈 화면의 큰 버튼 하나가 앱 하나입니다. 앱 페이지 안에서는 상단 탭/도구 막대로
세부 기능을 고릅니다. 세부 기능은 URL 해시(#id)로 바로 열 수 있습니다. 예: /text#openssl

새 앱을 추가하려면:
  1) 아래 APPS 에 항목을 추가하고
  2) templates/apps/<id>.html 템플릿 (app_base.html 상속)
  3) static/js/apps/<id>.js 스크립트
  4) (선택) static/css/apps/<id>.css 를 만들고 css=True 로 지정합니다.
"""
from __future__ import annotations

from dataclasses import dataclass, field

# 프런트엔드 라이브러리 (static/vendor 에 포함되어 있음)
VENDOR_SCRIPTS: dict[str, list[str]] = {
    "pdf-lib": ["vendor/pdf-lib.min.js"],
    "pdfjs": ["js/pdfjs-loader.mjs"],  # pdf.js 6 (ES 모듈) → window.pdfjsLib
    "jszip": ["vendor/jszip.min.js"],
}
# 텍스트 페이지의 vendor/qrcode.js · vendor/jsQR.js 는 QR 탭을 열 때 불러오고,
# vendor/bcrypt.js 는 화면이 멈추지 않도록 웹 워커(js/workers/bcrypt.js) 안에서만 불러옵니다.


@dataclass(frozen=True)
class Feature:
    id: str  # 페이지 안 탭/모드 id → /<app>#<id>
    name: str


@dataclass(frozen=True)
class App:
    id: str
    name: str  # 메뉴에 쓰는 짧은 이름
    title: str  # 페이지 제목
    desc: str
    features: tuple[Feature, ...]
    libs: tuple[str, ...] = field(default_factory=tuple)
    wide: bool = False  # 작업 공간형 페이지(넓은 화면)
    css: bool = False  # static/css/apps/<id>.css 사용
    short: str = ""  # 홈 카드에 쓰는 한 줄 소개 (없으면 desc)

    @property
    def url(self) -> str:
        return f"/{self.id}"

    @property
    def template(self) -> str:
        return f"apps/{self.id}.html"

    @property
    def script(self) -> str:
        return f"js/apps/{self.id}.js"

    @property
    def stylesheet(self) -> str:
        return f"css/apps/{self.id}.css"

    @property
    def vendor_scripts(self) -> list[str]:
        out: list[str] = []
        for lib in self.libs:
            out.extend(VENDOR_SCRIPTS[lib])
        return out


APPS: list[App] = [
    App(
        "pdf", "PDF", "PDF 편집",
        "PDF를 한 화면에 올려 병합·분할·페이지 추출, 이미지·문서(DOCX·HWPX) 변환, 암호 걸기·풀기까지.",
        (
            Feature("merge", "병합"),
            Feature("split", "분할"),
            Feature("extract", "페이지 추출"),
            Feature("merge", "회전 · 삭제 · 순서"),
            Feature("images", "PDF → 이미지"),
            Feature("merge", "이미지 → PDF"),
            Feature("protect", "암호 걸기"),
            Feature("unlock", "암호 풀기"),
            Feature("convert", "DOCX · HWPX 변환"),
        ),
        libs=("pdf-lib", "pdfjs", "jszip"), wide=True, css=True,
        short="여러 PDF를 한 화면에서 합치고, 나누고, 변환합니다.",
    ),
    App(
        "image", "이미지", "이미지 편집",
        "자르기·합치기·텍스트·펜·도형·모자이크를 레이어로. 복사, 용량 줄이기와 형식 변환까지.",
        (
            Feature("crop", "자르기"),
            Feature("merge", "합치기"),
            Feature("text", "텍스트"),
            Feature("pen", "펜 그리기"),
            Feature("shape", "도형"),
            Feature("mosaic", "모자이크"),
            Feature("compress", "용량 줄이기"),
            Feature("save", "형식 변환 · 저장"),
        ),
        libs=("jszip",), wide=True, css=True,
        short="레이어로 편집하고, 가볍게 줄여서 저장합니다.",
    ),
    App(
        "calc", "계산기", "계산기",
        "퍼센트와 할인율을 입력하는 즉시 계산합니다.",
        (
            Feature("percent", "퍼센트"),
            Feature("discount", "할인율"),
        ),
        short="퍼센트와 할인율을 입력하는 즉시 계산합니다.",
    ),
    App(
        "text", "텍스트", "텍스트",
        "글자 수, 특수문자, JSON 정리, Base64, 해시·bcrypt, 난수, QR 코드를 한 곳에서.",
        (
            Feature("count", "글자 수"),
            Feature("symbols", "특수문자"),
            Feature("json", "JSON 보기"),
            Feature("base64", "Base64"),
            Feature("hash", "해시"),
            Feature("bcrypt", "bcrypt"),
            Feature("random", "난수"),
            Feature("openssl", "OpenSSL rand"),
            Feature("qr", "QR 코드"),
        ),
        css=True,
        short="글자 수부터 JSON, 해시, 난수, QR 코드까지.",
    ),
]

APPS += [
    App(
        "fun", "사다리 · 뽑기", "사다리 · 뽑기",
        "사다리타기, 돌림판, 제비뽑기로 순서나 당첨자를 재미있게 정합니다.",
        (
            Feature("ladder", "사다리타기"),
            Feature("roulette", "돌림판"),
            Feature("draw", "제비뽑기"),
            Feature("team", "팀 나누기"),
        ),
        wide=True, css=True,
        short="사다리타기와 돌림판으로 재미있게 정합니다.",
    ),
    App(
        "test", "테스트", "접속 환경 테스트",
        "지금 접속한 기기 정보, IP 주소, 인터넷 속도를 확인합니다.",
        (
            Feature("device", "기기 정보"),
            Feature("network", "IP · 연결"),
            Feature("speed", "인터넷 속도"),
        ),
        css=True,
        short="기기 정보, 접속 IP, 인터넷 속도를 확인합니다.",
    ),
]

APP_BY_ID: dict[str, App] = {a.id: a for a in APPS}
FEATURE_COUNT = len({(a.id, f.name) for a in APPS for f in a.features})
