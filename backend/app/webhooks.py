"""Исходящий вебхук на смену стадии сделки: JSON + подпись HMAC-SHA256 в заголовке X-CRM-Signature."""

import hashlib
import hmac
import ipaddress
import json
import logging
import socket
from urllib.parse import urlparse

import httpx

from .config import get_settings

logger = logging.getLogger("minicrm.webhook")


def validate_webhook_url(url: str) -> None:
    """Защита от SSRF: только http(s), адрес не должен быть внутренним (localhost, 10.x, 169.254.x и т. п.)."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Нужен адрес вида http(s)://хост/путь")
    if get_settings().allow_private_webhooks:
        return
    try:
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as e:
        raise ValueError("Не удалось определить адрес хоста") from e
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global or ip.is_multicast:
            raise ValueError("Адреса во внутренней сети запрещены")


def sign(secret: str, body: bytes) -> str:
    return "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def _client() -> httpx.Client:
    return httpx.Client(timeout=5, follow_redirects=False)


def deliver(url: str, secret: str, payload: dict) -> bool:
    """Отправка с двумя попытками. Вызывается из фоновой задачи, ошибки только пишутся в лог."""
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    headers = {
        "Content-Type": "application/json",
        "X-CRM-Event": str(payload.get("event")),
        "X-CRM-Signature": sign(secret, body),
    }
    for attempt in (1, 2):
        try:
            validate_webhook_url(url)
            with _client() as c:
                r = c.post(url, content=body, headers=headers)
            if r.status_code < 300:
                return True
            logger.warning("webhook %s: статус %s (попытка %s)", url, r.status_code, attempt)
        except Exception as e:  # noqa: BLE001 - сетевые и прочие сбои не должны ронять запрос
            logger.warning("webhook %s: %s (попытка %s)", url, e, attempt)
    return False
