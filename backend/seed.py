"""Демо-данные (полностью вымышленные). Запуск: python seed.py

Создаёт пользователя demo@example.com / demo12345 (если его ещё нет) и набор клиентов и сделок.
Повторный запуск ничего не дублирует.
"""

import random
from collections import Counter
from decimal import Decimal
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import select

from app.database import SessionLocal
from app.models import Client, Comment, Deal, Stage, Task, User
from app.security import hash_password

DEMO_EMAIL = "demo@example.com"
DEMO_PASSWORD = "demo12345"

CLIENTS = [
    ("Анна Лебедева", "ООО «Северный ветер»"),
    ("Максим Орлов", "ИП Орлов"),
    ("Елена Кузнецова", "Студия «Пиксель»"),
    ("Дмитрий Соколов", "ООО «ТехноМир»"),
    ("Ольга Миронова", "Кофейня «Зерно»"),
    ("Павел Громов", "ООО «Вектор»"),
    ("Ирина Белова", "Фитнес-клуб «Тонус»"),
    ("Сергей Волков", "ИП Волков"),
]
DEALS = [
    ("Лендинг для акции", 45000),
    ("Telegram-бот для записи", 80000),
    ("Интеграция CRM с сайтом", 120000),
    ("Личный кабинет клиента", 250000),
    ("Доработка интернет-магазина", 95000),
    ("Автоматизация отчётов", 60000),
    ("Мобильная вёрстка сайта", 35000),
    ("Парсер цен конкурентов", 55000),
    ("Админ-панель на React", 140000),
    ("API для мобильного приложения", 180000),
    ("Поддержка проекта (3 мес.)", 90000),
    ("Миграция на PostgreSQL", 70000),
]


def main() -> None:
    command.upgrade(Config(str(Path(__file__).parent / "alembic.ini")), "head")  # схема через миграции
    rnd = random.Random(42)
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == DEMO_EMAIL)):
            print("Демо-пользователь уже есть, пропускаю.")
            return
        user = User(email=DEMO_EMAIL, name="Демо-пользователь", password_hash=hash_password(DEMO_PASSWORD))
        db.add(user)
        db.flush()
        clients = [
            Client(owner_id=user.id, name=n, company=c, email=f"client{i}@example.com")
            for i, (n, c) in enumerate(CLIENTS, 1)
        ]
        db.add_all(clients)
        db.flush()
        stages = list(Stage)
        in_column: Counter[Stage] = Counter()
        for i, (title, amount) in enumerate(DEALS):
            stage = stages[rnd.randrange(len(stages))] if i >= len(stages) else stages[i]
            deal = Deal(
                owner_id=user.id,
                position=in_column[stage],
                client_id=clients[i % len(clients)].id,
                title=title,
                amount=Decimal(amount),
                stage=stage,
            )
            in_column[stage] += 1
            db.add(deal)
            db.flush()
            db.add(Task(deal_id=deal.id, title="Связаться с клиентом"))
            db.add(Comment(deal_id=deal.id, author_id=user.id, text="Первичный контакт, обсудили задачу."))
        db.commit()
    print(f"Готово. Вход: {DEMO_EMAIL} / {DEMO_PASSWORD}")


if __name__ == "__main__":
    main()
