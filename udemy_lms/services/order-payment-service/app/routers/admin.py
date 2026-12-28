from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import CurrentUser, require_admin
from app.core.pricing import quantize_money
from app.db.session import get_db
from app.models.order import Order, OrderStatus
from app.schemas.order import AdminDashboardResponse, OrderResponse

router = APIRouter(prefix="/api/v1/admin", tags=["Admin Dashboard"])


@router.get("/dashboard", response_model=AdminDashboardResponse)
async def get_admin_dashboard(
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminDashboardResponse:
    stmt = (
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.status == OrderStatus.PAID)
        .order_by(Order.created_at.desc())
    )
    paid_orders = list((await db.execute(stmt)).scalars().all())

    gmv = Decimal("0.00")
    instructor_payout_total = Decimal("0.00")
    total_items_sold = 0

    for order in paid_orders:
        gmv += order.total_amount
        for item in order.items:
            total_items_sold += 1
            share = quantize_money(
                item.unit_price * item.instructor_share_pct / Decimal("100")
            )
            instructor_payout_total += share

    total_refunded = await db.scalar(
        select(func.coalesce(func.sum(Order.total_amount), 0)).where(
            Order.status == OrderStatus.REFUND
        )
    )

    gmv = quantize_money(gmv)
    instructor_payout_total = quantize_money(instructor_payout_total)
    platform_net_revenue = quantize_money(gmv - instructor_payout_total)

    return AdminDashboardResponse(
        gmv=gmv,
        total_paid_orders=len(paid_orders),
        total_items_sold=total_items_sold,
        instructor_payout_total=instructor_payout_total,
        platform_net_revenue=platform_net_revenue,
        total_refunded=quantize_money(Decimal(total_refunded or 0)),
        currency="USD",
        recent_orders=[OrderResponse.model_validate(o) for o in paid_orders[:20]],
    )
