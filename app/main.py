"""Utility 웹 서버.

모든 도구는 브라우저 안에서만 동작합니다. 서버는 HTML/JS/CSS 정적 자원만 내려주며,
파일 업로드나 입력 텍스트를 받는 엔드포인트가 아예 없습니다(GET 전용).
"""
from __future__ import annotations

import functools
import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.exceptions import HTTPException as StarletteHTTPException

from .tools import CATEGORIES, CATEGORY_BY_ID, TOOLS, TOOLS_BY_PATH, tools_in

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
SITE_NAME = "Utility"
COPYRIGHT_OWNER = "Akotis"
DEV = os.environ.get("UTILITY_DEV") == "1"  # run.py --reload 일 때 켜짐


def _file_version(path: str) -> str:
    """캐시 무효화용 버전 = 파일 수정 시각. 워커가 여러 개여도 같은 값."""
    try:
        return str(int((STATIC_DIR / path).stat().st_mtime))
    except OSError:
        return "0"


_cached_version = functools.lru_cache(maxsize=None)(_file_version)


def static_url(path: str) -> str:
    return f"/static/{path}?v={(_file_version if DEV else _cached_version)(path)}"


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

templates = Jinja2Templates(directory=BASE_DIR / "templates")
templates.env.globals.update(
    site_name=SITE_NAME,
    copyright_owner=COPYRIGHT_OWNER,
    categories=CATEGORIES,
    category_by_id=CATEGORY_BY_ID,
    tools=TOOLS,
    tools_in=tools_in,
    static_url=static_url,
)

CSP = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self' data: blob:",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ]
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    h = response.headers
    h.setdefault("Content-Security-Policy", CSP)
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), interest-cohort=()")
    if request.url.path.startswith("/static/") and not DEV:
        h.setdefault("Cache-Control", "public, max-age=604800")
    else:
        h.setdefault("Cache-Control", "no-cache")
    return response


@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    return templates.TemplateResponse(request, "index.html", {"page_title": None})


@app.get("/healthz")
async def healthz():
    return JSONResponse({"status": "ok"})


@app.get("/robots.txt", response_class=PlainTextResponse)
async def robots():
    return "User-agent: *\nAllow: /\n"


@app.get("/{category}/{slug}", response_class=HTMLResponse)
async def tool_page(request: Request, category: str, slug: str):
    tool = TOOLS_BY_PATH.get((category, slug))
    if tool is None:
        raise StarletteHTTPException(status_code=404)
    return templates.TemplateResponse(
        request,
        tool.template,
        {"tool": tool, "category": CATEGORY_BY_ID[tool.category], "page_title": tool.name},
    )


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    if exc.status_code == 404:
        return templates.TemplateResponse(
            request, "404.html", {"page_title": "페이지를 찾을 수 없음"}, status_code=404
        )
    return PlainTextResponse(str(exc.detail), status_code=exc.status_code)
