from threading import Lock

from fastapi import APIRouter, HTTPException
from threadpoolctl import threadpool_limits

from app.gdd.evaluate import Evaluation, evaluate

router = APIRouter(prefix="/api/gdd", tags=["GDD"])
gate = Lock()


@router.post("/evaluate")
def run(job: Evaluation):
    if not gate.acquire(blocking=False):
        raise HTTPException(429, "A benchmark is already running. Retry after it finishes.")
    try:
        with threadpool_limits(limits=1):
            return evaluate(job)
    finally:
        gate.release()
