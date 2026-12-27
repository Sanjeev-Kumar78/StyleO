import hashlib
import json
import logging
import secrets
from beanie import PydanticObjectId
from core.security import (
    create_access_token,
    verify_access_token,
    hash_password,
    verify_password,
    validate_password,
)
from db.CRUD import create_user, is_email_taken, is_username_taken
from core.config import settings
from fastapi import APIRouter, Request, Response, HTTPException, Depends, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.concurrency import run_in_threadpool
from core import rate_limit
from services.account_service import delete_account
from services.email_service import email_enabled, send_email
from google.oauth2 import id_token
from google.auth.transport import requests as google_requests
from models.Model import User, UserCreate, UserResponse, Provider
from pydantic import BaseModel, EmailStr, Field
from db import setup_redis


class GoogleAuthRequest(BaseModel):
    credential: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    password: str = Field(max_length=200)


class DeleteAccountRequest(BaseModel):
    # Password accounts confirm with it; Google accounts type their username.
    password: str | None = Field(default=None, max_length=200)
    username: str | None = Field(default=None, max_length=200)


logger = logging.getLogger(__name__)
RESET_PREFIX = "auth:reset:"
RESET_TTL_SECONDS = 30 * 60

auth_router = APIRouter(prefix="/auth", tags=["auth"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login", auto_error=False)
CURRENT_USER_CACHE_TTL_SECONDS = 120
CURRENT_USER_CACHE_PREFIX = "auth:get_current_user:"


def set_auth_cookie(response: Response, token: str) -> None:
    """Set auth cookie with consistent security attributes."""
    response.set_cookie(
        key="access_token",
        value=token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="none",
        max_age=60 * 60 * 24,
        path="/",
    )


async def invalidate_user_auth_cache(user_id: str | PydanticObjectId) -> None:
    redis_client = setup_redis.redis_client
    if redis_client is None:
        return
    try:
        await redis_client.delete(f"{CURRENT_USER_CACHE_PREFIX}{user_id}")
    except Exception:
        pass


def _issue_token(user: User) -> str:
    return create_access_token(
        data={"sub": str(user.id), "tv": user.token_version})


# Dependency
async def get_current_user(
    request: Request,
    token: str | None = Depends(oauth2_scheme),
) -> User:
    """
    FastAPI dependency – resolves the JWT to a User document.
    Checks the `access_token` cookie first, then the Authorization header.
    Raises HTTP 401 if no valid token is found.
    """
    credentials_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    # Try cookie first, then Bearer header
    jwt_token = request.cookies.get("access_token") or token
    if not jwt_token:
        raise credentials_exc
    payload = verify_access_token(jwt_token)
    user_id: str | None = payload.get("sub")
    if not user_id:
        raise credentials_exc

    cache_key = f"{CURRENT_USER_CACHE_PREFIX}{user_id}"
    redis_client = setup_redis.redis_client
    if redis_client is not None:
        try:
            cached_user_raw = await redis_client.get(cache_key)
            if cached_user_raw:
                cached_user_data = json.loads(cached_user_raw)
                cached_user = User.model_validate(cached_user_data)
                if not cached_user.is_active:
                    raise credentials_exc
                if payload.get("tv", 0) != cached_user.token_version:
                    raise credentials_exc
                await redis_client.expire(
                    cache_key,
                    CURRENT_USER_CACHE_TTL_SECONDS,
                )
                return cached_user
        except Exception:
            # Ignore cache failures and continue with DB lookup.
            pass

    user = await User.get(PydanticObjectId(user_id))
    if user is None or not user.is_active:
        raise credentials_exc
    # Tokens issued before an account change (e.g. Google linking) are rejected.
    if payload.get("tv", 0) != user.token_version:
        raise credentials_exc

    if redis_client is not None:
        try:
            await redis_client.set(
                cache_key,
                user.model_dump_json(by_alias=True),
                ex=CURRENT_USER_CACHE_TTL_SECONDS,
            )
        except Exception:
            # Ignore cache write failures so auth flow remains available.
            pass

    return user


@auth_router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(body: UserCreate, response: Response):
    """
    Create a new user account.

    - Rejects duplicate email or username (HTTP 409).
    - Stores an Argon2 hash of the password – plain text is never persisted.
    """
    # perform availability checks early so we can return a clear 409 before
    # doing expensive password hashing or touching the database further.
    if await is_email_taken(body.email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )
    if await is_username_taken(body.username):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username already taken",
        )

    try:
        validate_password(body.password)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    # hashed password after validation checks
    hashed_password = await run_in_threadpool(hash_password, body.password)
    try:
        user: User = await create_user(body.username, body.email, hashed_password)
    except ValueError as e:
        # create_user still raises on duplicates incase of race conditions;
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(e)
        )
    # Set the cookie or return the token as needed
    token = _issue_token(user)
    # Cookie delivery (browser clients)
    set_auth_cookie(response, token)
    # Header delivery (API / mobile clients)
    return {"access_token": token, "token_type": "bearer"}


@auth_router.post("/login")
async def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    response: Response = None,
):
    """
    Authenticate with email + password (OAuth2 compliant)

    Accepts application/x-www-form-urlencoded data with:
    - username: user's email address
    - password: user's password

    Returns a signed JWT as both:
    - a JSON body ```{"access_token": "...", "token_type": "bearer"}```
      (for API / mobile clients), and
    - an httponly cookie (for browser clients).
    """
    # OAuth2 spec uses 'username' field, but we use it for email
    email = form_data.username.lower().strip()
    account_key = f"login:{email}"
    client_key = f"{account_key}:{rate_limit.client_address(request)}"
    # Count the attempt before verifying it; a successful login resets the count.
    # The tight limit is per caller, so a stranger cannot lock the owner out;
    # the higher per-account limit still caps guessing from many addresses.
    await rate_limit.hit(client_key, limit=10, window_seconds=15 * 60)
    await rate_limit.hit(account_key, limit=50, window_seconds=15 * 60)
    user = await User.find_one(User.email == email)
    if user is None or user.hashed_password is None or not await run_in_threadpool(
        verify_password,
        form_data.password,
        user.hashed_password.get_secret_value(),
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN,
                            detail="Account is disabled")

    await rate_limit.reset(client_key)
    await rate_limit.reset(account_key)
    await invalidate_user_auth_cache(user.id)
    token = _issue_token(user)

    # Cookie delivery (browser clients)
    set_auth_cookie(response, token)
    # Header delivery (API / mobile clients)
    return {"access_token": token, "token_type": "bearer"}


@auth_router.post("/logout")
async def logout(response: Response):
    """Clear the auth cookie (browser logout)."""
    response.delete_cookie(
        key="access_token",
        path="/",
        secure=settings.COOKIE_SECURE,
        samesite="none",
    )
    return {"message": "Logged out successfully"}


@auth_router.post("/google")
async def google_auth(body: GoogleAuthRequest, response: Response):
    """
    Authenticate via Google Sign-In.

    - Verifies the Google ID token.
    - If the email already exists, merges with the existing account
      (updates provider to 'google').
    - If new email, creates a new user (no password, provider='google').
    - Sets JWT cookie for session.
    """
    try:
        payload = await run_in_threadpool(
            id_token.verify_oauth2_token,
            body.credential,
            google_requests.Request(),
            settings.GOOGLE_CLIENT_ID,
        )
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google token",
        )

    email = payload.get("email")
    name = payload.get("name", "")
    if not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google account has no email",
        )

    if payload.get("email_verified") is not True:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google email is not verified",
        )

    # Check if user already exists with this email. Stored emails are lowercase,
    # except some created by earlier Google sign-ins, so try both forms.
    user = await User.find_one(User.email == email.lower())
    if user is None and email != email.lower():
        user = await User.find_one(User.email == email)

    if user:
        # Merge: update provider to google if it was local-only
        if user.provider == Provider.local:
            user.provider = Provider.google
            user.hashed_password = None  # clear local password since Google is now the provider
            user.token_version += 1  # sign out sessions opened with that password
            await user.save()
            await invalidate_user_auth_cache(user.id)
    else:
        # New user from Google — generate a unique username
        base_username = name.replace(" ", "_").lower() or "user"
        username = base_username
        # ensure the username is not already taken; append random suffix until it is
        # unique (using the same helper as the availability route).
        while await is_username_taken(username):
            username = f"{base_username}_{secrets.token_hex(3)}"

        user = User(
            username=username,
            email=email.lower(),
            provider=Provider.google,
            hashed_password=None,
        )
        await user.insert()

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled",
        )

    token = _issue_token(user)
    set_auth_cookie(response, token)
    return {"access_token": token, "token_type": "bearer"}


@auth_router.get("/me", response_model=UserResponse)
async def me(user: User = Depends(get_current_user)):
    """Return the currently authenticated user."""
    return user


def _reset_key(token: str) -> str:
    # Only a hash is stored, so reading Redis does not reveal usable links.
    return RESET_PREFIX + hashlib.sha256(token.encode()).hexdigest()


@auth_router.get("/features")
async def auth_features():
    return {"password_reset": email_enabled()}


@auth_router.post("/forgot-password")
async def forgot_password(body: ForgotPasswordRequest):
    """Email a single-use link. The reply never reveals whether the account exists."""
    if not email_enabled():
        raise HTTPException(status_code=503, detail="Password reset is not available.")
    email = body.email.lower().strip()
    await rate_limit.hit(f"reset:{email}", limit=3, window_seconds=60 * 60)

    user = await User.find_one(User.email == email)
    if user and user.is_active and user.hashed_password:
        token = secrets.token_urlsafe(32)
        await setup_redis.redis_client.set(
            _reset_key(token), str(user.id), ex=RESET_TTL_SECONDS)
        link = f"{settings.FRONTEND_URL.strip().rstrip('/')}/reset-password?token={token}"
        try:
            await send_email(
                user.email,
                "Reset your StyleO password",
                "Use this link within 30 minutes to choose a new password:\n\n"
                f"{link}\n\nIf you did not ask for this, ignore this email.",
            )
        except Exception:
            logger.exception("Could not send password reset email")
    return {"message": "If that account exists, a reset link is on its way."}


@auth_router.post("/reset-password")
async def reset_password(body: ResetPasswordRequest, request: Request):
    try:
        validate_password(body.password)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    # getdel makes the link single-use even if two requests race.
    user_id = await setup_redis.redis_client.getdel(_reset_key(body.token))
    user = await User.get(PydanticObjectId(user_id.decode())) if user_id else None
    if user is None:
        raise HTTPException(status_code=400, detail="This link is invalid or has expired.")

    user.hashed_password = await run_in_threadpool(hash_password, body.password)
    user.token_version += 1  # sign out every existing session
    await user.save()
    await invalidate_user_auth_cache(user.id)
    # Clear both login limits so the new password works straight away.
    account_key = f"login:{user.email}"
    await rate_limit.reset(account_key)
    await rate_limit.reset(f"{account_key}:{rate_limit.client_address(request)}")
    return {"message": "Password updated. You can now sign in."}


@auth_router.delete("/account")
async def delete_my_account(
    body: DeleteAccountRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
):
    """Permanently delete the signed-in account and all of its data."""
    await rate_limit.hit(f"delete:{current_user.id}", limit=5, window_seconds=15 * 60)
    # The cached user has its password masked, so read it from the database.
    user = await User.get(current_user.id)

    if user.hashed_password:
        confirmed = bool(body.password) and await run_in_threadpool(
            verify_password, body.password, user.hashed_password.get_secret_value())
        if not confirmed:
            raise HTTPException(status_code=400, detail="Incorrect password.")
    elif (body.username or "").strip().lower() != user.username.lower():
        raise HTTPException(status_code=400, detail="The username does not match.")

    await delete_account(user)
    await invalidate_user_auth_cache(user.id)
    response.delete_cookie(
        key="access_token", path="/",
        secure=settings.COOKIE_SECURE, samesite="none")
    return {"message": "Account deleted"}
