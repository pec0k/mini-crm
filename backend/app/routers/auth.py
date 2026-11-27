from datetime import UTC, datetime, timedelta
from functools import lru_cache

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .. import mailer
from ..config import get_settings
from ..database import get_db
from ..deps import current_user
from ..models import PasswordResetToken, RefreshToken, User
from ..ratelimit import RateLimiter
from ..schemas import Detail, ForgotPassword, ResetPassword, Token, UserCreate, UserLogin, UserOut
from ..security import (
    as_utc,
    create_access_token,
    hash_password,
    hash_token,
    new_opaque_token,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

COOKIE = "refresh_token"
COOKIE_PATH = "/api/auth"

_s = get_settings()
login_by_account = RateLimiter(_s.login_max_attempts, _s.login_window_seconds)  # ключ: ip + email
login_by_ip = RateLimiter(_s.login_max_attempts * 6, _s.login_window_seconds)  # ключ: ip
forgot_by_ip = RateLimiter(_s.login_max_attempts, _s.login_window_seconds)


def reset_limiters() -> None:
    for lim in (login_by_account, login_by_ip, forgot_by_ip):
        lim.clear()


@lru_cache
def _dummy_hash() -> str:
    return hash_password("dummy-password-for-timing")


def client_ip(request: Request) -> str:
    if get_settings().trust_proxy:
        fwd = request.headers.get("x-forwarded-for")
        if fwd:
            return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _too_many(wait: int) -> HTTPException:
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        "Слишком много попыток. Попробуйте позже.",
        headers={"Retry-After": str(wait)},
    )


def _issue_refresh(db: Session, response: Response, user_id: int) -> None:
    s = get_settings()
    raw = new_opaque_token()
    db.add(
        RefreshToken(
            user_id=user_id,
            token_hash=hash_token(raw),
            expires_at=datetime.now(UTC) + timedelta(days=s.refresh_token_days),
        )
    )
    response.set_cookie(
        COOKIE,
        raw,
        max_age=s.refresh_token_days * 86400,
        httponly=True,
        secure=s.cookie_secure,
        samesite="strict",
        path=COOKIE_PATH,
    )


def _clear_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE, path=COOKIE_PATH, httponly=True, samesite="strict")


def _revoke_all(db: Session, user_id: int) -> None:
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )


def _token(user_id: int) -> Token:
    return Token(access_token=create_access_token(user_id), expires_in=get_settings().access_token_minutes * 60)


@router.post(
    "/register", response_model=UserOut, status_code=status.HTTP_201_CREATED, responses={409: {"model": Detail}}
)
def register(data: UserCreate, db: Session = Depends(get_db)):
    """Создаёт аккаунт. Email приводится к нижнему регистру."""
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email уже зарегистрирован")
    user = User(email=email, name=data.name, password_hash=hash_password(data.password))
    db.add(user)
    db.commit()
    return user


@router.post("/login", response_model=Token, responses={401: {"model": Detail}, 429: {"model": Detail}})
def login(data: UserLogin, request: Request, response: Response, db: Session = Depends(get_db)):
    """Вход. Возвращает короткоживущий access-токен; refresh-токен ставится в HttpOnly-cookie.

    После нескольких неудачных попыток с одного IP на один email вход блокируется (429 + Retry-After).
    """
    ip = client_ip(request)
    email = data.email.lower()
    key = f"{ip}|{email}"
    wait = max(login_by_account.retry_after(key), login_by_ip.retry_after(ip))
    if wait:
        raise _too_many(wait)
    user = db.scalar(select(User).where(User.email == email))
    # проверка хэша выполняется и для несуществующего email, чтобы не выдавать его временем ответа
    ok = verify_password(data.password, user.password_hash if user else _dummy_hash())
    if user is None or not ok:
        login_by_account.hit(key)
        login_by_ip.hit(ip)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверный email или пароль")
    login_by_account.reset(key)
    _issue_refresh(db, response, user.id)
    db.commit()
    return _token(user.id)


@router.post("/refresh", response_model=Token, responses={401: {"model": Detail}})
def refresh(
    response: Response,
    db: Session = Depends(get_db),
    refresh_token: str | None = Cookie(default=None),
):
    """Меняет refresh-cookie на новый (ротация) и выдаёт новый access-токен.

    Повторное использование уже погашенного refresh-токена считается кражей: отзываются все сессии пользователя.
    """
    expired = HTTPException(status.HTTP_401_UNAUTHORIZED, "Сессия истекла", headers=_delete_cookie_header())
    if not refresh_token:
        raise expired
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(refresh_token)))
    if row is None:
        raise expired
    if row.revoked_at is not None:
        _revoke_all(db, row.user_id)
        db.commit()
        raise expired
    if as_utc(row.expires_at) < datetime.now(UTC):
        raise expired
    row.revoked_at = datetime.now(UTC)
    _issue_refresh(db, response, row.user_id)
    db.commit()
    return _token(row.user_id)


def _delete_cookie_header() -> dict[str, str]:
    return {"Set-Cookie": f"{COOKIE}=; Max-Age=0; Path={COOKIE_PATH}; HttpOnly; SameSite=strict"}


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response, db: Session = Depends(get_db), refresh_token: str | None = Cookie(default=None)):
    """Отзывает текущий refresh-токен и очищает cookie."""
    if refresh_token:
        row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(refresh_token)))
        if row and row.revoked_at is None:
            row.revoked_at = datetime.now(UTC)
            db.commit()
    _clear_cookie(response)


@router.get("/me", response_model=UserOut, responses={401: {"model": Detail}})
def me(user: User = Depends(current_user)):
    return user


@router.post(
    "/forgot-password", status_code=status.HTTP_202_ACCEPTED, response_model=Detail, responses={429: {"model": Detail}}
)
def forgot_password(data: ForgotPassword, request: Request, db: Session = Depends(get_db)):
    """Запрашивает ссылку сброса пароля. Ответ всегда одинаковый, чтобы нельзя было узнать, есть ли email.

    Письмо в проекте заглушка: ссылка пишется в лог сервера (логгер minicrm.mail).
    """
    ip = client_ip(request)
    wait = forgot_by_ip.retry_after(ip)
    if wait:
        raise _too_many(wait)
    forgot_by_ip.hit(ip)
    s = get_settings()
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if user:
        raw = new_opaque_token()
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_token(raw),
                expires_at=datetime.now(UTC) + timedelta(minutes=s.reset_token_minutes),
            )
        )
        db.commit()
        mailer.send_password_reset(user.email, f"{s.app_url}/?reset_token={raw}")
    return Detail(detail="Если такой email зарегистрирован, мы отправили ссылку для сброса пароля")


@router.post("/reset-password", status_code=status.HTTP_204_NO_CONTENT, responses={400: {"model": Detail}})
def reset_password(data: ResetPassword, db: Session = Depends(get_db)):
    """Меняет пароль по одноразовой ссылке. Токен живёт ограниченное время и работает один раз."""
    row = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == hash_token(data.token)))
    bad = HTTPException(status.HTTP_400_BAD_REQUEST, "Ссылка недействительна или устарела")
    if row is None or row.used_at is not None or as_utc(row.expires_at) < datetime.now(UTC):
        raise bad
    user = db.get(User, row.user_id)
    user.password_hash = hash_password(data.password)
    now = datetime.now(UTC)
    db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
        .values(used_at=now)
    )
    _revoke_all(db, user.id)  # старые сессии больше недействительны
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
