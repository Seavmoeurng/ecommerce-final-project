"""Refunds: a student asks within the refund window, an admin decides."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import CurrentUser, require_admin, require_student
from app.core.config import get_settings
from app.core.events import order_event_publisher
from app.core.exceptions import ProblemException
from app.db.session import get_db
from app.models.order import Order, OrderItem, OrderStatus, RefundRequest, RefundStatus
from app.routers.orders import load_order, load_own_order
from app.schemas.order import (
    AdminRefundItem,
    OrderResponse,
    RefundCreateRequest,
    RefundReviewRequest,
)

router = APIRouter(prefix="/api/v1", tags=["Refunds"])


# Everything AdminRefundItem reads, loaded up front.
WITH_ORDER = (
    selectinload(RefundRequest.order).selectinload(Order.items),
    selectinload(RefundRequest.order).selectinload(Order.refund),
)


def _conflict(detail: str) -> ProblemException:
    return ProblemException(
        status_code=status.HTTP_409_CONFLICT, title="Conflict", detail=detail
    )


@router.post(
    "/orders/{order_id}/refund",
    response_model=OrderResponse,
    status_code=status.HTTP_201_CREATED,
)
async def request_refund(
    order_id: uuid.UUID,
    payload: RefundCreateRequest,
    current_user: CurrentUser = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> OrderResponse:
    order = await load_own_order(db, order_id, current_user)
    if order.refund is not None:
        raise _conflict("A refund was already requested for this order.")
    if order.status != OrderStatus.PAID:
        raise _conflict("Only a paid order can be refunded.")
    if order.total_amount <= 0:
        raise _conflict("A free order has nothing to refund.")
    if not order.can_request_refund:
        raise _conflict(
            f"The {get_settings().refund_window_days}-day refund period for this order has ended."
        )
    reason = payload.reason.strip()
    if len(reason) < 10:
        raise ProblemException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            title="Unprocessable Entity",
            detail="Explain the reason in at least 10 characters.",
        )

    db.add(
        RefundRequest(
            order_id=order.id,
            user_id=current_user.id,
            user_email=current_user.email,
            reason=reason,
        )
    )
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise _conflict("A refund was already requested for this order.") from exc

    refreshed = await load_order(db, order_id)
    return OrderResponse.model_validate(refreshed)


@router.get("/admin/refunds", response_model=list[AdminRefundItem])
async def list_refunds(
    refund_status: RefundStatus | None = Query(default=None, alias="status"),
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> list[AdminRefundItem]:
    stmt = (
        select(RefundRequest)
        .options(*WITH_ORDER)
        .order_by(RefundRequest.created_at.desc())
        .limit(100)
    )
    if refund_status is not None:
        stmt = stmt.where(RefundRequest.status == refund_status)
    rows = (await db.execute(stmt)).scalars().all()
    return [AdminRefundItem.model_validate(row) for row in rows]


@router.patch("/admin/refunds/{refund_id}", response_model=AdminRefundItem)
async def review_refund(
    refund_id: uuid.UUID,
    payload: RefundReviewRequest,
    _: CurrentUser = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminRefundItem:
    note = (payload.admin_note or "").strip() or None
    if payload.action == "REJECT" and note is None:
        raise ProblemException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            title="Unprocessable Entity",
            detail="Tell the student why the refund is rejected.",
        )
    # Access is removed by an event, so do not approve while the event cannot be sent.
    if payload.action == "APPROVE" and not await order_event_publisher.ensure_connected():
        raise ProblemException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            title="Service Unavailable",
            detail="Refunds cannot be approved right now. Try again in a moment.",
        )

    # The row lock makes a second admin wait, then see the first decision.
    refund = (
        await db.execute(
            select(RefundRequest).where(RefundRequest.id == refund_id).with_for_update()
        )
    ).scalar_one_or_none()
    if refund is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Refund request {refund_id} was not found.",
        )
    if refund.status != RefundStatus.PENDING:
        raise _conflict("This refund request was already reviewed.")

    order = await load_order(db, refund.order_id)
    assert order is not None
    refund.admin_note = note
    refund.reviewed_at = datetime.now(UTC)

    if payload.action == "REJECT":
        refund.status = RefundStatus.REJECTED
        await db.commit()
    else:
        refund.status = RefundStatus.APPROVED
        order.status = OrderStatus.REFUND
        course_ids = {item.course_id for item in order.items}
        # A course bought again in another paid order stays unlocked.
        still_owned = set(
            (
                await db.execute(
                    select(OrderItem.course_id)
                    .join(Order, Order.id == OrderItem.order_id)
                    .where(
                        Order.user_id == order.user_id,
                        Order.id != order.id,
                        Order.status == OrderStatus.PAID,
                        OrderItem.course_id.in_(course_ids),
                    )
                )
            )
            .scalars()
            .all()
        )
        user_id = str(order.user_id)
        await db.commit()
        await order_event_publisher.publish_order_refunded(
            order_id=str(refund.order_id),
            user_id=user_id,
            course_ids=[str(cid) for cid in course_ids],
            revoked_course_ids=[str(cid) for cid in course_ids - still_owned],
        )

    row = (
        await db.execute(
            select(RefundRequest)
            .options(*WITH_ORDER)
            .where(RefundRequest.id == refund_id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one()
    return AdminRefundItem.model_validate(row)
