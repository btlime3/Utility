"""로컬 개발용 실행 스크립트.

    python run.py            # http://127.0.0.1:18437
    python run.py --reload   # 코드 수정 시 자동 재시작

운영 서버에서는 deploy/utility.service (systemd) 를 사용하세요.
"""
import os
import sys

import uvicorn

if __name__ == "__main__":
    if "--reload" in sys.argv:
        os.environ["UTILITY_DEV"] = "1"  # 정적 파일 캐시 끄기
    uvicorn.run(
        "app.main:app",
        host=os.environ.get("UTILITY_HOST", "127.0.0.1"),
        port=int(os.environ.get("UTILITY_PORT", "18437")),
        reload="--reload" in sys.argv,
    )
