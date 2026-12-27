"""
Run slow AI work outside the request, so gateway timeouts cannot cut it off.

The work runs as an asyncio task in the web process; its state lives in Redis
for a short while so the client can poll for it.
"""
import asyncio
import json
import logging
import secrets
from collections.abc import Awaitable, Callable

from fastapi import HTTPException

from db import setup_redis

logger = logging.getLogger(__name__)

PREFIX = "job:"
TTL_SECONDS = 15 * 60
ATTEMPTS = 3
RETRY_DELAY_SECONDS = 3

# Strong references, so running tasks are not garbage collected.
_tasks: set[asyncio.Task] = set()


async def _save(job_id: str, state: dict) -> None:
    await setup_redis.redis_client.set(
        PREFIX + job_id, json.dumps(state), ex=TTL_SECONDS)


async def _run(job_id: str, user_id: str, work: Callable[[], Awaitable[dict]]):
    state = {"user_id": user_id, "status": "failed", "error": "Analysis failed."}
    for attempt in range(1, ATTEMPTS + 1):
        try:
            state = {"user_id": user_id, "status": "done", "result": await work()}
            break
        except HTTPException as exc:
            state["error"] = str(exc.detail)
            # A 4xx means the input is wrong; trying again will not help.
            if exc.status_code < 500:
                break
        except Exception:
            logger.exception("Job %s failed (attempt %d)", job_id, attempt)
        if attempt < ATTEMPTS:
            await asyncio.sleep(RETRY_DELAY_SECONDS * attempt)
    await _save(job_id, state)


async def start_job(user_id: str, work: Callable[[], Awaitable[dict]]) -> str:
    job_id = secrets.token_urlsafe(16)
    await _save(job_id, {"user_id": user_id, "status": "running"})
    task = asyncio.create_task(_run(job_id, user_id, work))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return job_id


async def get_job(job_id: str, user_id: str) -> dict:
    raw = await setup_redis.redis_client.get(PREFIX + job_id)
    state = json.loads(raw) if raw else None
    if not state or state.pop("user_id") != user_id:
        raise HTTPException(status_code=404, detail="Job not found")
    return state
