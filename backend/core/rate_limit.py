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


async def check_limit(key: str, limit: int) -> None:
    """Raise 429 if *key* has already been recorded *limit* times."""
    client = setup_redis.redis_client
    if client is None:
        return
    try:
        count = int(await client.get(PREFIX + key) or 0)
    except Exception as exc:
        logger.warning("Rate limit read failed: %s", exc)
        return
    if count >= limit:
        raise _too_many()


async def record(key: str, window_seconds: int) -> None:
    client = setup_redis.redis_client
    if client is None:
        return
    try:
        if await client.incr(PREFIX + key) == 1:
            await client.expire(PREFIX + key, window_seconds)
    except Exception as exc:
        logger.warning("Rate limit write failed: %s", exc)


async def reset(key: str) -> None:
    client = setup_redis.redis_client
    if client is None:
        return
    try:
        await client.delete(PREFIX + key)
    except Exception as exc:
        logger.warning("Rate limit reset failed: %s", exc)


async def hit(key: str, limit: int, window_seconds: int) -> None:
    """Check the limit and count this request."""
    await check_limit(key, limit)
    await record(key, window_seconds)
