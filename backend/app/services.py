from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Deal, Stage


def place_deal(db: Session, deal: Deal, stage: Stage, index: int | None = None) -> Stage:
    """Ставит сделку в колонку `stage` на позицию `index` (None — в конец) и пересчитывает позиции.

    index считается среди остальных карточек колонки (без самой сделки), значение за границами
    обрезается. Если колонка сменилась, позиции в старой колонке уплотняются. Возвращает прежнюю стадию.
    """
    old = deal.stage

    def column(st: Stage) -> list[Deal]:
        stmt = (
            select(Deal)
            .where(Deal.owner_id == deal.owner_id, Deal.stage == st, Deal.id != deal.id)
            .order_by(Deal.position, Deal.id)
        )
        return list(db.scalars(stmt))

    target = column(stage)
    at = len(target) if index is None else max(0, min(index, len(target)))
    target.insert(at, deal)
    deal.stage = stage
    for i, d in enumerate(target):
        d.position = i
    if old != stage:
        for i, d in enumerate(column(old)):
            d.position = i
    return old
