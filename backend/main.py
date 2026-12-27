import logging
import re
from fastapi import FastAPI, Request, Depends
from contextlib import asynccontextmanager
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException
from db import init_db, close_db, init_redis, close_redis
from fastapi_cache import FastAPICache
from fastapi_cache.backends.redis import RedisBackend
from routes import auth_router, user_router, availability_router, wardrobe_router, profile_router
from services.bg_removal import schedule_preload
from routes.recommend import recommend_router
from routes.auth import get_current_user
from workers.main import broker
from core.logging_config import configure_logging
from core.config import settings


configure_logging()
logger = logging.getLogger(__name__)


class ServiceUnavailable(Exception):
    def __init__(self, detail: str = "Service temporarily unavailable"):
        self.detail = detail


# Startup and Shutdown Events
@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        # Start the Taskiq broker in the web process only.
        # The worker process manages its own lifecycle via taskiq_fastapi.
        if not broker.is_worker_process:
            await broker.startup()
        await init_db()
        redis_client = await init_redis()
        FastAPICache.init(RedisBackend(redis_client), prefix="fastapi-cache")
        # Fire-and-forget: download & warm up rembg ONNX models in the background.
        # The API is immediately available; bg-removal routes return 503 until ready.
        schedule_preload()
        yield
    except Exception as e:
        logger.exception("Error during startup: %s", e)
        raise ServiceUnavailable("Failed to initialize services")
    finally:
        await close_db()
        await close_redis()
        if not broker.is_worker_process:
            await broker.shutdown()

# App Instance
app = FastAPI(title="StyleO API", lifespan=lifespan,
              description="API for StyleO", version="1.0.0")

# The origin is the website making the request (the Vercel frontend), not the
# host the API is served from, so API Gateway / CloudFront need no entry here.
allowed_origins = ["http://localhost:5173", "https://styleo.vercel.app"]
frontend_origin = str(settings.FRONTEND_URL).strip().rstrip("/")
if frontend_origin:
    allowed_origins.append(frontend_origin)

cors_origin_regex = r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"

# Middleware
@app.middleware("http")
async def block_cross_site_writes(request: Request, call_next):
    """CSRF guard: the auth cookie is SameSite=None, so check who is writing."""
    origin = request.headers.get("origin")
    if origin:
        trusted = origin in allowed_origins or bool(re.match(cors_origin_regex, origin))
    else:
        # Without an Origin, only callers that do not rely on the cookie pass.
        trusted = ("access_token" not in request.cookies
                   or "authorization" in request.headers)
    if (
        request.method in ("POST", "PUT", "PATCH", "DELETE")
        and not trusted
        # Browsers set this themselves; keeps the API's own /docs working.
        and request.headers.get("sec-fetch-site") != "same-origin"
    ):
        return JSONResponse(
            status_code=403,
            content={"error": "http_error", "message": "Origin not allowed"},
        )
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=cors_origin_regex,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    allow_credentials=True,
    expose_headers=["Set-Cookie"],
)


@app.middleware("http")
async def add_coop_header(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin-allow-popups"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    return response


# Routes
app.include_router(auth_router)
app.include_router(availability_router)
app.include_router(user_router, dependencies=[Depends(get_current_user)])
app.include_router(wardrobe_router, dependencies=[Depends(get_current_user)])
app.include_router(recommend_router, dependencies=[Depends(get_current_user)])
app.include_router(profile_router, dependencies=[Depends(get_current_user)])


@app.get("/health")
async def health_check():
    return {"status": "ok"}


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    if exc.status_code == 404:
        return JSONResponse(
            status_code=404,
            content={
                "error": "unreachable_path",
                "message": f"Path '{request.url.path}' not found"
            },
        )
    if exc.status_code == 503:
        return JSONResponse(
            status_code=503,
            content={
                "error": "service_unavailable",
                "message": exc.detail or "Service temporarily unavailable"
            },
        )
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": "http_error", "message": exc.detail},
    )


@app.exception_handler(ServiceUnavailable)
async def service_unavailable_handler(request: Request, exc: ServiceUnavailable):
    return JSONResponse(
        status_code=503,
        content={"error": "service_unavailable", "message": exc.detail},
    )


@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=503,
        content={
            "error": "service_unavailable",
            "message": "An unexpected error occurred. Please try again later."
        },
    )
