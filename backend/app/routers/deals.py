from datetime import UTC, datetime
from decimal import Decimal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from .. import webhooks
from ..database import get_db
from ..deps import current_user
from ..models import Comment, Deal, Stage, Task, User
from ..schemas import (
    CommentCreate,
    CommentOut,
    DealCreate,
    DealOut,
    DealUpdate,
    Page,
    StageChange,
    TaskCreate,
    TaskOut,
    TaskUpdate,
)
from ..services import place_deal
from ..textnorm import like_pattern
from .clients import get_owned as get_owned_client

router = APIRouter(prefix="/api/deals", tags=["deals"])


def to_out(deal: Deal) -> DealOut:
    return DealOut(
        id=deal.id,
        title=deal.title,
        amount=deal.amount,
        stage=deal.stage,
        position=deal.position,
        client_id=deal.client_id,
        client_name=deal.client.name,
        created_at=deal.created_at,
        updated_at=deal.updated_at,
    )


def get_owned(db: Session, user: User, deal_id: int) -> Deal:
    deal = db.get(Deal, deal_id)
    if deal is None or deal.owner_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Сделка не найдена")
    return deal


@router.get("", response_model=Page[DealOut])
def list_deals(
    stage: Stage | None = None,
    client_id: int | None = None,
    q: str | None = None,
    min_amount: Decimal | None = Query(None, ge=0),
    max_amount: Decimal | None = Query(None, ge=0),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    stmt = select(Deal).where(Deal.owner_id == user.id)
    if stage:
        stmt = stmt.where(Deal.stage == stage)
    if client_id:
        stmt = stmt.where(Deal.client_id == client_id)
    if q:
        stmt = stmt.where(Deal.search.like(like_pattern(q), escape="\\"))
    if min_amount is not None:
        stmt = stmt.where(Deal.amount >= min_amount)
    if max_amount is not None:
        stmt = stmt.where(Deal.amount <= max_amount)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.options(joinedload(Deal.client))
        .order_by(Deal.position, Deal.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return Page(items=[to_out(d) for d in rows], total=total, page=page, page_size=page_size)


@router.post("", response_model=DealOut, status_code=status.HTTP_201_CREATED)
def create_deal(data: DealCreate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    get_owned_client(db, user, data.client_id)
    last = db.scalar(select(func.max(Deal.position)).where(Deal.owner_id == user.id, Deal.stage == data.stage))
    deal = Deal(**data.model_dump(), owner_id=user.id, position=0 if last is None else last + 1)
    db.add(deal)
    db.commit()
    return to_out(deal)


@router.get("/{deal_id}", response_model=DealOut)
def read_deal(deal_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return to_out(get_owned(db, user, deal_id))


@router.patch("/{deal_id}", response_model=DealOut)
def update_deal(deal_id: int, data: DealUpdate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    deal = get_owned(db, user, deal_id)
    changes = data.model_dump(exclude_unset=True)
    if changes.get("client_id") is not None:
        get_owned_client(db, user, changes["client_id"])
    for k, v in changes.items():
        if v is not None:  # null не сбрасывает обязательные поля
            setattr(deal, k, v)
    db.commit()
    db.refresh(deal)
    return to_out(deal)


@router.patch("/{deal_id}/stage", response_model=DealOut)
def change_stage(
    deal_id: int,
    data: StageChange,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Перемещает сделку между колонками и/или внутри колонки (поле position).

    При смене стадии, если у пользователя настроен вебхук, уходит событие `deal.stage_changed`.
    """
    deal = get_owned(db, user, deal_id)
    old = place_deal(db, deal, data.stage, data.position)
    db.commit()
    db.refresh(deal)
    if old != deal.stage and user.webhook_url and user.webhook_secret:
        payload = {
            "event": "deal.stage_changed",
            "timestamp": datetime.now(UTC).isoformat(),
            "from_stage": old.value,
            "to_stage": deal.stage.value,
            "deal": {
                "id": deal.id,
                "title": deal.title,
                "amount": str(deal.amount),
                "client_id": deal.client_id,
                "client_name": deal.client.name,
            },
        }
        background.add_task(webhooks.deliver, user.webhook_url, user.webhook_secret, payload)
    return to_out(deal)


@router.delete("/{deal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_deal(deal_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    db.delete(get_owned(db, user, deal_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- tasks
@router.get("/{deal_id}/tasks", response_model=list[TaskOut])
def list_tasks(deal_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    get_owned(db, user, deal_id)
    return db.scalars(select(Task).where(Task.deal_id == deal_id).order_by(Task.id)).all()


@router.post("/{deal_id}/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(deal_id: int, data: TaskCreate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    get_owned(db, user, deal_id)
    task = Task(deal_id=deal_id, **data.model_dump())
    db.add(task)
    db.commit()
    return task


@router.patch("/{deal_id}/tasks/{task_id}", response_model=TaskOut)
def update_task(
    deal_id: int, task_id: int, data: TaskUpdate, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    get_owned(db, user, deal_id)
    task = db.get(Task, task_id)
    if task is None or task.deal_id != deal_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Задача не найдена")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(task, k, v)
    db.commit()
    return task


@router.delete("/{deal_id}/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(deal_id: int, task_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    get_owned(db, user, deal_id)
    task = db.get(Task, task_id)
    if task is None or task.deal_id != deal_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Задача не найдена")
    db.delete(task)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- comments
@router.get("/{deal_id}/comments", response_model=list[CommentOut])
def list_comments(deal_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    get_owned(db, user, deal_id)
    return db.scalars(select(Comment).where(Comment.deal_id == deal_id).order_by(Comment.id)).all()


@router.post("/{deal_id}/comments", response_model=CommentOut, status_code=status.HTTP_201_CREATED)
def create_comment(
    deal_id: int, data: CommentCreate, db: Session = Depends(get_db), user: User = Depends(current_user)
):
    get_owned(db, user, deal_id)
    comment = Comment(deal_id=deal_id, author_id=user.id, text=data.text)
    db.add(comment)
    db.commit()
    return comment
