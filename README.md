# Mini CRM — канбан-доска сделок

**[Живое демо →](https://pec0k.github.io/mini-crm/)** (без сервера: данные хранятся в вашем браузере, вход автоматический)

Учебно-демонстрационный проект для портфолио: небольшая CRM с воронкой продаж. Это не продукт и не реальная система: данные в seed-скрипте вымышленные, пользователей и метрик нет.

*English (short):* a small portfolio CRM — FastAPI + SQLAlchemy 2 + Pydantic v2 backend with JWT auth, React 18 + TypeScript + Vite frontend with a drag-and-drop kanban board, clients list and a funnel report (pure SVG). 19 pytest and 14 Vitest tests, Docker, GitHub Actions CI. Demo/educational project, see "Ограничения" below.

## Что умеет

- Регистрация и вход (JWT, пароли хранятся как bcrypt-хэш).
- Клиенты: CRUD, поиск, пагинация.
- Сделки: CRUD, стадии `новая → переговоры → КП → выиграна / проиграна`, фильтры (стадия, клиент, текст, диапазон суммы), пагинация.
- Задачи и комментарии к сделке.
- Отчёт «воронка»: количество и сумма по стадиям, сумма в работе, сумма выигранных, доля выигранных среди закрытых.
- Фронтенд: канбан с перетаскиванием (HTML5 drag-and-drop), список клиентов, форма сделки, страница отчёта с SVG-графиками, адаптив под телефон.
- Данные каждого пользователя изолированы: чужие записи отдают 404.

## Архитектура

```
mini-crm/
├── backend/            FastAPI
│   ├── app/
│   │   ├── main.py         приложение, CORS, создание таблиц при старте
│   │   ├── config.py       настройки из переменных окружения (pydantic-settings)
│   │   ├── database.py     engine / сессия (SQLite или PostgreSQL)
│   │   ├── models.py       SQLAlchemy 2: User, Client, Deal, Task, Comment
│   │   ├── schemas.py      Pydantic v2: входные и выходные схемы
│   │   ├── security.py     bcrypt, JWT
│   │   ├── deps.py         зависимость current_user
│   │   └── routers/        auth, clients, deals (+ задачи, комментарии), reports
│   ├── tests/              pytest (19 тестов, БД в памяти)
│   └── seed.py             демо-данные
├── frontend/           React 18 + TypeScript + Vite
│   └── src/
│       ├── api.ts          типизированный API-клиент
│       ├── types.ts        типы, соответствующие схемам бэкенда
│       ├── lib.ts          чистая логика (группировка, перенос, форматы), покрыта Vitest
│       └── components/     Board, DealModal, Clients, Report, Login
├── docker-compose.yml
└── .github/workflows/ci.yml
```

API: `/api/auth/*`, `/api/clients`, `/api/deals` (+ `/{id}/stage`, `/{id}/tasks`, `/{id}/comments`), `/api/reports/funnel`, `/api/health`. Интерактивная документация: `http://localhost:8202/docs`.

## Запуск локально

Нужны Python 3.12 и Node 20+.

```bash
# бэкенд
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
cp ../.env.example ../.env     # и поменяйте SECRET_KEY
export $(grep -v '^#' ../.env | xargs)
python seed.py                 # демо: demo@example.com / demo12345
uvicorn app.main:app --port 8202

# фронтенд (второй терминал)
cd frontend
npm install
npm run dev                    # http://localhost:5173, запросы /api проксируются на 8202
```

### Docker

```bash
cp .env.example .env          # задайте SECRET_KEY
docker compose up --build     # фронт: http://localhost:8080, API: http://localhost:8202
docker compose exec backend python seed.py
```

PostgreSQL: `docker compose --profile postgres up`, `DATABASE_URL=postgresql://crm:crm@db:5432/crm`. Драйвер psycopg указан в requirements. На PostgreSQL я проект не прогонял (тесты идут на SQLite), так что это заявка на совместимость, а не проверенный факт.

## Тесты и проверки

```bash
cd backend && pytest -q && ruff check . && ruff format --check .
cd frontend && npx tsc --noEmit && npx vitest run && npm run build
```

То же самое запускает GitHub Actions (`.github/workflows/ci.yml`). На момент сдачи локально: pytest 19 passed, Vitest 14 passed, ruff и tsc без ошибок, сборка проходит.

## Решения

- **Без Alembic:** таблицы создаются через `create_all` при старте. Для демо проще, для продакшена нужны миграции.
- **JWT в `localStorage`** и вход по JSON, а не OAuth2-форме: меньше кода на клиенте. Минус: токен доступен скриптам страницы (XSS). Для реального продукта лучше httpOnly-cookie.
- **Деньги как `Decimal`/`Numeric(14,2)`;** в JSON сумма идёт строкой, чтобы не терять точность.
- **Перенос карточки оптимистичный:** карточка двигается сразу, при ошибке сервера откатывается.
- **На телефоне** HTML5 drag-and-drop не работает, поэтому в карточке есть выбор стадии.
- **Без библиотек состояния и роутера:** приложение маленькое, хватает `useState`.
- **Любой переход между стадиями разрешён** (в том числе из «выиграна» обратно). Бизнес-правил по воронке нет.

## Ограничения

- Нет миграций, ролей и команд: у каждого пользователя свои данные, делиться ими нельзя.
- Нет сброса пароля, подтверждения email, ограничения числа попыток входа, refresh-токенов.
- Поиск `ilike` в SQLite не учитывает регистр для кириллицы (в PostgreSQL работает как ожидается).
- Порядок карточек внутри колонки не сохраняется (сортировка по дате изменения).
- Нет интеграций с внешними CRM (amoCRM, Bitrix24 и т. п.), только собственный REST API.
- Фронтенд грузит до 200 сделок за раз, виртуализации и пагинации на доске нет.
- Автотесты фронтенда проверяют логику и API-клиент, но не сами React-компоненты и не перетаскивание.
- В `docker-compose.yml` порты и пароль PostgreSQL заданы для демо.
