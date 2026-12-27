"""Small fixed-window rate limits backed by Redis.

Every function fails open: if Redis is unavailable, requests are allowed.
"""
import logging

from fastapi import HTTPException, status

from db import setup_redis

logger = logging.getLogger(__name__)
PREFIX = "ratelimit:"


def _too_many() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail="Too many requests. Please try again later.",
    )


async def hit(key: str, limit: int, window_seconds: int) -> None:
    """Count this request and raise 429 once *key* is over *limit*.

    INCR returns the new count atomically, so parallel requests cannot all
    slip under the limit.
    """
    client = setup_redis.redis_client
    if client is None:
        return
    try:
        count = await client.incr(PREFIX + key)
        if count == 1:
            await client.expire(PREFIX + key, window_seconds)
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
