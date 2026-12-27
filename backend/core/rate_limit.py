"""Small fixed-window rate limits backed by Redis.

Every function fails open: if Redis is unavailable, requests are allowed.
"""
import logging

from fastapi import HTTPException, Request, status

from db import setup_redis

logger = logging.getLogger(__name__)
PREFIX = "ratelimit:"


def _too_many() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail="Too many requests. Please try again later.",
    )


def client_address(request: Request) -> str:
    """Best guess at the caller's IP behind API Gateway and nginx.

    Only the last entry of a header is used: the caller can prepend their own
    values, but the closest proxy appends the address it actually saw.
    """
    last = request.headers.get("forwarded", "").split(",")[-1]
    for part in last.split(";"):
        name, _, value = part.strip().partition("=")
        if name.lower() == "for" and value:
            return value.strip('"')
    forwarded_for = request.headers.get("x-forwarded-for", "").split(",")[-1].strip()
    if forwarded_for:
        return forwarded_for
    return request.client.host if request.client else "unknown"


async def hit(key: str, limit: int, window_seconds: int) -> None:
    """Count this request and raise 429 once *key* is over *limit*.

    INCR returns the new count atomically, so parallel requests cannot all
    slip under the limit.
    """
    client = setup_redis.redis_client
    if client is None:
        return
    try:
        # One transaction, so a counter can never be left without an expiry.
        async with client.pipeline(transaction=True) as pipe:
            pipe.set(PREFIX + key, 0, ex=window_seconds, nx=True)
            pipe.incr(PREFIX + key)
            _, count = await pipe.execute()
    except Exception as exc:
        logger.warning("Rate limit check failed: %s", exc)
        return
    if count > limit:
        raise _too_many()


async def reset(key: str) -> None:
    client = setup_redis.redis_client
    if client is None:
        return
    try:
        await client.delete(PREFIX + key)
    except Exception as exc:
        logger.warning("Rate limit reset failed: %s", exc)
