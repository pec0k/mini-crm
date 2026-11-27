from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import current_user
from ..models import Client, User
from ..schemas import ClientCreate, ClientOut, ClientUpdate, Page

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
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(Client.name.ilike(like), Client.company.ilike(like), Client.email.ilike(like)))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    items = db.scalars(stmt.order_by(Client.name).offset((page - 1) * page_size).limit(page_size)).all()
    return Page(items=items, total=total, page=page, page_size=page_size)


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
