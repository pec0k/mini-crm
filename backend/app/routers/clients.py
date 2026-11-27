from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..csvio import MAX_BYTES, CsvError, export_csv, parse_import
from ..database import get_db
from ..deps import current_user
from ..models import Client, User
from ..schemas import ClientCreate, ClientOut, ClientUpdate, Detail, ImportResult, Page
from ..textnorm import like_pattern

router = APIRouter(prefix="/api/clients", tags=["clients"])


def get_owned(db: Session, user: User, client_id: int) -> Client:
    client = db.get(Client, client_id)
    if client is None or client.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Клиент не найден")
    return client


@router.get("", response_model=Page[ClientOut])
def list_clients(
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    stmt = select(Client).where(Client.owner_id == user.id)
    if q:  # поиск по нормализованному полю: работает без учёта регистра и для кириллицы в SQLite и PostgreSQL
        stmt = stmt.where(Client.search.like(like_pattern(q), escape="\\"))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    items = db.scalars(stmt.order_by(Client.name).offset((page - 1) * page_size).limit(page_size)).all()
    return Page(items=items, total=total, page=page, page_size=page_size)


@router.get("/export.csv", response_class=Response, responses={200: {"content": {"text/csv": {}}}})
def export_clients(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Выгрузка всех клиентов в CSV (UTF-8 с BOM, колонки name,company,email,phone)."""
    rows = db.scalars(select(Client).where(Client.owner_id == user.id).order_by(Client.name, Client.id))
    body = "\ufeff" + export_csv(rows)
    return Response(
        body,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="clients.csv"'},
    )


@router.post("/import", response_model=ImportResult, responses={400: {"model": Detail}})
def import_clients(
    file: UploadFile = File(description="CSV, UTF-8, заголовок name,company,email,phone"),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Загрузка клиентов из CSV. Дубликаты по email пропускаются, некорректные строки попадают в отчёт."""
    raw = file.file.read(MAX_BYTES + 1)
    existing = {
        e.lower() for e in db.scalars(select(Client.email).where(Client.owner_id == user.id, Client.email.is_not(None)))
    }
    try:
        rows, result = parse_import(raw, existing)
    except CsvError as e:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from e
    db.add_all(Client(owner_id=user.id, **r) for r in rows)
    db.commit()
    return result


@router.post("", response_model=ClientOut, status_code=status.HTTP_201_CREATED)
def create_client(data: ClientCreate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    client = Client(**data.model_dump(), owner_id=user.id)
    db.add(client)
    db.commit()
    return client


@router.get("/{client_id}", response_model=ClientOut)
def read_client(client_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return get_owned(db, user, client_id)


@router.patch("/{client_id}", response_model=ClientOut)
def update_client(
    client_id: int, data: ClientUpdate, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    client = get_owned(db, user, client_id)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(client, k, v)
    db.commit()
    return client


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_client(client_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    db.delete(get_owned(db, user, client_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
