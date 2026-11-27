import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from .. import webhooks
from ..database import get_db
from ..deps import current_user
from ..models import User
from ..schemas import Detail, WebhookIn, WebhookOut

router = APIRouter(prefix="/api/webhook", tags=["integrations"])


@router.get("", response_model=WebhookOut)
def get_webhook(user: User = Depends(current_user)):
    """Текущие настройки вебхука на смену стадии сделки."""
    return WebhookOut(url=user.webhook_url, secret=user.webhook_secret)


@router.put("", response_model=WebhookOut, responses={400: {"model": Detail}})
def set_webhook(data: WebhookIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Задаёт адрес вебхука (null — отключить). Тело запроса подписывается HMAC-SHA256 ключом `secret`.

    Принимаются только публичные http(s)-адреса (защита от SSRF).
    """
    if data.url:
        try:
            webhooks.validate_webhook_url(data.url)
        except ValueError as e:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from e
        if data.regenerate_secret or not user.webhook_secret:
            user.webhook_secret = secrets.token_hex(24)
    user.webhook_url = data.url or None
    db.commit()
    return WebhookOut(url=user.webhook_url, secret=user.webhook_secret)
