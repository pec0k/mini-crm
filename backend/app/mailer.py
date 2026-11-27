import logging

logger = logging.getLogger("minicrm.mail")


def send_password_reset(email: str, link: str) -> None:
    """Заглушка отправки письма: пишет ссылку в лог. В реальном проекте здесь SMTP или почтовый API.

    Внимание: в логе оказывается рабочая ссылка сброса, поэтому такой режим подходит только для демо.
    """
    logger.info("[MAIL STUB] Сброс пароля для %s: %s", email, link)
