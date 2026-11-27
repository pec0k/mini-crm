from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import current_user
from ..models import STAGE_ORDER, Deal, Stage, User
from ..schemas import FunnelReport, FunnelRow

router = APIRouter(prefix="/api/reports", tags=["reports"])


@router.get("/funnel", response_model=FunnelReport)
def funnel(db: Session = Depends(get_db), user: User = Depends(current_user)):
    rows = db.execute(
        select(Deal.stage, func.count(Deal.id), func.coalesce(func.sum(Deal.amount), 0))
        .where(Deal.owner_id == user.id)
        .group_by(Deal.stage)
    ).all()
    agg = {r[0]: (r[1], Decimal(r[2])) for r in rows}
    stages = [
        FunnelRow(stage=s, count=agg.get(s, (0, Decimal(0)))[0], total_amount=agg.get(s, (0, Decimal(0)))[1])
        for s in STAGE_ORDER
    ]
    by = {r.stage: r for r in stages}
    won, lost = by[Stage.won], by[Stage.lost]
    closed = won.count + lost.count
    open_amount = sum((r.total_amount for r in stages if r.stage not in (Stage.won, Stage.lost)), Decimal(0))
    return FunnelReport(
        stages=stages,
        total_deals=sum(r.count for r in stages),
        open_amount=open_amount,
        won_amount=won.total_amount,
        win_rate=round(won.count / closed, 4) if closed else None,
    )
