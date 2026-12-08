"""'접속 환경 테스트' 페이지용 작은 API.

- 아무것도 저장하거나 기록하지 않습니다 (요청에 대한 응답만 만들고 끝).
- 업로드 속도 측정용 POST 는 받은 바이트 수만 세고 내용은 바로 버립니다.
- 크기 상한을 두어 서버 자원을 과하게 쓰지 못하게 합니다. nginx 에서도 속도 제한을 겁니다.
"""
from __future__ import annotations

import os
import time

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse

router = APIRouter(prefix="/api")

NO_STORE = {"Cache-Control": "no-store, max-age=0"}
DOWN_MAX = 256 * 1024 * 1024  # 다운로드 측정 요청 1회 최대 256MB (빠른 회선은 큰 요청으로 요청 횟수를 줄임)
UP_MAX = 32 * 1024 * 1024  # 업로드 측정 요청 1회 최대 32MB (nginx client_max_body_size 32m 와 맞춤)
CHUNK = 256 * 1024  # 한 번에 보내는 크기 (크게 해서 빠른 회선에서 서버 부담을 줄임)
_RANDOM = os.urandom(CHUNK)  # 압축되지 않는 데이터 (매번 만들 필요 없음)


@router.get("/ip")
async def my_ip(request: Request):
    """접속한 IP (nginx 가 넘겨준 실제 주소)와 서버가 받은 기본 정보."""
    return JSONResponse(
        {
            "ip": request.client.host if request.client else None,
            "user_agent": request.headers.get("user-agent", ""),
            "accept_language": request.headers.get("accept-language", ""),
            "server_time": time.time(),
        },
        headers=NO_STORE,
    )


@router.get("/ping")
async def ping():
    """지연 시간(응답 속도) 측정용 빈 응답."""
    return Response(status_code=204, headers=NO_STORE)


@router.get("/speed/down")
async def speed_down(bytes: int = 5 * 1024 * 1024):  # noqa: A002 - 쿼리 이름
    """다운로드 속도 측정용 데이터. 크기는 1KB ~ 256MB (측정이 끝나면 브라우저가 중간에 끊음)."""
    size = max(1024, min(int(bytes), DOWN_MAX))

    async def gen():
        left = size
        while left > 0:
            n = min(CHUNK, left)
            yield _RANDOM[:n]
            left -= n

    # X-Accel-Buffering: nginx 가 응답을 모아 두지 않고 바로 흘려보내도록 (속도 측정 정확도)
    headers = {**NO_STORE, "Content-Length": str(size), "Content-Encoding": "identity", "X-Accel-Buffering": "no"}
    return StreamingResponse(gen(), media_type="application/octet-stream", headers=headers)


@router.post("/speed/up")
async def speed_up(request: Request):
    """업로드 속도 측정: 받은 바이트 수만 세고 내용은 버립니다."""
    received = 0
    async for chunk in request.stream():
        received += len(chunk)
        if received > UP_MAX:
            return JSONResponse({"error": "too large"}, status_code=413, headers=NO_STORE)
    return JSONResponse({"received": received}, headers=NO_STORE)
