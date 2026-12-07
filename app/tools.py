"""도구 목록(레지스트리).

새 도구를 추가하려면:
  1) 아래 TOOLS 에 항목을 추가하고
  2) templates/tools/<category>-<slug>.html 템플릿을 만들고
  3) static/js/tools/<category>-<slug>.js 스크립트를 만들면 됩니다.
"""
from __future__ import annotations

from dataclasses import dataclass, field

# 프런트엔드 라이브러리 (static/vendor 에 포함되어 있음)
VENDOR_SCRIPTS: dict[str, list[str]] = {
    "pdf-lib": ["vendor/pdf-lib.min.js"],
    "pdfjs": ["vendor/pdf.min.js"],
    "jszip": ["vendor/jszip.min.js"],
}


@dataclass(frozen=True)
class Category:
    id: str
    name: str
    desc: str


@dataclass(frozen=True)
class Tool:
    category: str
    slug: str
    name: str
    desc: str
    keywords: str = ""
    libs: tuple[str, ...] = field(default_factory=tuple)

    @property
    def key(self) -> str:
        return f"{self.category}-{self.slug}"

    @property
    def url(self) -> str:
        return f"/{self.category}/{self.slug}"

    @property
    def template(self) -> str:
        return f"tools/{self.key}.html"

    @property
    def script(self) -> str:
        return f"js/tools/{self.key}.js"

    @property
    def vendor_scripts(self) -> list[str]:
        out: list[str] = []
        for lib in self.libs:
            out.extend(VENDOR_SCRIPTS[lib])
        return out


CATEGORIES: list[Category] = [
    Category("pdf", "PDF", "병합 · 분할 · 페이지 추출 · 회전"),
    Category("image", "이미지", "자르기 · 합치기 · 텍스트 · 용량 줄이기"),
    Category("calc", "계산기", "퍼센트 · 할인율"),
    Category("text", "텍스트 · 개발", "해시 · Base64"),
]

TOOLS: list[Tool] = [
    # PDF
    Tool("pdf", "merge", "PDF 병합", "여러 PDF 파일을 원하는 순서로 하나로 합칩니다.",
         "합치기 merge combine", ("pdf-lib",)),
    Tool("pdf", "split", "PDF 분할", "페이지 범위나 N페이지 단위로 PDF를 여러 파일로 나눕니다.",
         "자르기 나누기 split", ("pdf-lib", "jszip")),
    Tool("pdf", "extract", "페이지 추출", "필요한 페이지만 골라 새 PDF로 저장합니다.",
         "추출 extract pages 선택", ("pdf-lib", "pdfjs")),
    Tool("pdf", "organize", "페이지 회전 · 삭제 · 순서", "페이지를 회전·삭제하거나 순서를 바꿔 저장합니다.",
         "회전 rotate 삭제 delete 정렬 순서 organize", ("pdf-lib", "pdfjs")),
    Tool("pdf", "from-images", "이미지 → PDF", "JPG/PNG 이미지를 한 장씩 PDF 페이지로 만듭니다.",
         "jpg png 변환 convert", ("pdf-lib",)),
    Tool("pdf", "to-images", "PDF → 이미지", "PDF 각 페이지를 PNG/JPG 이미지로 변환합니다.",
         "png jpg 변환 convert render", ("pdfjs", "jszip")),
    # 이미지
    Tool("image", "crop", "이미지 자르기", "드래그로 영역을 선택해 이미지를 잘라냅니다.",
         "crop 크롭 자르기 비율"),
    Tool("image", "merge", "이미지 합치기", "여러 이미지를 가로·세로·격자로 이어 붙입니다.",
         "merge 이어붙이기 콜라주 collage"),
    Tool("image", "annotate", "텍스트 추가 · 그리기", "이미지 위에 글자를 넣고 펜으로 그립니다.",
         "text draw 그리기 펜 낙서 도형 annotate"),
    Tool("image", "compress", "이미지 용량 줄이기", "화질·크기를 조절해 이미지 용량을 줄이고 형식을 바꿉니다.",
         "압축 compress resize 리사이즈 webp jpg 변환"),
    # 계산기
    Tool("calc", "percent", "퍼센트 계산기", "비율, 증감률, 몇 퍼센트인지 바로 계산합니다.",
         "percent 퍼센트 비율 증감 백분율"),
    Tool("calc", "discount", "할인율 계산기", "정가와 할인율로 할인가를, 판매가로 할인율을 계산합니다.",
         "discount 할인 세일 가격 sale"),
    # 텍스트 · 개발
    Tool("text", "hash", "해시 생성기", "MD5 · SHA 해시를 만들고 원하는 길이로 자릅니다. 랜덤 문자열도 생성.",
         "hash md5 sha256 sha512 sha1 random 랜덤 토큰"),
    Tool("text", "base64", "Base64 변환기", "텍스트·파일을 Base64로 인코딩하거나 디코딩합니다.",
         "base64 encode decode 인코딩 디코딩"),
]

TOOLS_BY_PATH: dict[tuple[str, str], Tool] = {(t.category, t.slug): t for t in TOOLS}
CATEGORY_BY_ID: dict[str, Category] = {c.id: c for c in CATEGORIES}


def tools_in(category_id: str) -> list[Tool]:
    return [t for t in TOOLS if t.category == category_id]
