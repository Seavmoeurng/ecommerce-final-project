"""KHQR checkout: show a code for a pending order, then confirm it once the code is paid."""

import asyncio
import logging
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, require_student
from app.core.config import get_settings
from app.core.exceptions import ProblemException
from app.core.khqr import build_khqr, fetch_bakong_transaction, khqr_md5, transaction_matches
from app.db.session import AsyncSessionLocal, get_db
from app.models.order import KhqrPayment, Order, OrderStatus
from app.routers.orders import finalize_order_paid, load_order, load_own_order
from app.schemas.order import (
    KhqrCheckResponse,
    KhqrResponse,
    OrderResponse,
    PaymentCompletionResponse,
)

router = APIRouter(prefix="/api/v1/orders", tags=["KHQR"])

# Not a real Bakong account, so a banking app cannot send money to a simulated code.
SIMULATED_ACCOUNT_ID = "simulated@demo"

SETTLE_INTERVAL_SECONDS = 30
# Keep looking for a while after a code expires: Bakong can confirm a payment late.
SETTLE_GRACE = timedelta(minutes=15)

logger = logging.getLogger(__name__)


def _conflict(detail: str) -> ProblemException:
    return ProblemException(
        status_code=status.HTTP_409_CONFLICT, title="Conflict", detail=detail
    )


async def _codes_for(db: AsyncSession, order: Order, *, simulated: bool) -> list[KhqrPayment]:
    """Newest first."""
    stmt = (
        select(KhqrPayment)
        .where(KhqrPayment.order_id == order.id, KhqrPayment.is_simulated == simulated)
        .order_by(KhqrPayment.created_at.desc())
    )
    return list((await db.execute(stmt)).scalars().all())


async def _is_paid_at_bakong(code: KhqrPayment, order: Order) -> bool:
    settings = get_settings()
    transaction = await fetch_bakong_transaction(
        api_url=settings.bakong_api_url, token=settings.bakong_api_token, md5=code.md5
    )
    return transaction is not None and transaction_matches(
        transaction,
        account_id=settings.bakong_account_id,
        amount=order.total_amount,
        currency=order.currency,
    )


async def settle_open_codes(db: AsyncSession) -> None:
    """Complete live orders whose student paid and then closed the page before it was confirmed."""
    stmt = (
        select(KhqrPayment)
        .join(Order, Order.id == KhqrPayment.order_id)
        .where(
            Order.status == OrderStatus.PEND,
            KhqrPayment.is_simulated.is_(False),
            KhqrPayment.expires_at > datetime.now(UTC) - SETTLE_GRACE,
        )
        .limit(50)
    )
    for code in (await db.execute(stmt)).scalars().all():
        order = await load_order(db, code.order_id)
        if order is None or order.status != OrderStatus.PEND:
            continue
        if await _is_paid_at_bakong(code, order):
            await finalize_order_paid(db, order, provider_id=f"khqr_{code.md5}")


async def settle_loop() -> None:
    while True:
        await asyncio.sleep(SETTLE_INTERVAL_SECONDS)
        try:
            async with AsyncSessionLocal() as db:
                await settle_open_codes(db)
        except Exception as exc:  # noqa: BLE001 - try again on the next round
            logger.warning("Checking open KHQR payments failed: %s", exc)


@router.post(
    "/{order_id}/khqr", response_model=KhqrResponse, status_code=status.HTTP_201_CREATED
)
async def create_khqr(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> KhqrResponse:
    settings = get_settings()
    mode = settings.active_khqr_mode
    if mode == "off":
        raise ProblemException(
            status_code=status.HTTP_403_FORBIDDEN,
            title="Forbidden",
            detail="KHQR payment is not available.",
        )
    order = await load_own_order(db, order_id, current_user)
    if order.status != OrderStatus.PEND:
        raise _conflict("This order is no longer waiting for payment.")
    if order.total_amount <= 0:
        raise _conflict("A free order does not need a KHQR payment.")

    now = datetime.now(UTC)
    expires_at = now + timedelta(minutes=settings.khqr_expiry_minutes)
    payload = build_khqr(
        account_id=settings.bakong_account_id if mode == "live" else SIMULATED_ACCOUNT_ID,
        merchant_name=settings.khqr_merchant_name,
        merchant_city=settings.khqr_merchant_city,
        amount=order.total_amount,
        currency=order.currency,
        bill_number=f"UDM-{order.id.hex[:12].upper()}",
        created_at=now,
        expires_at=expires_at,
    )
    code = KhqrPayment(
        order_id=order.id,
        md5=khqr_md5(payload),
        payload=payload,
        is_simulated=mode == "simulated",
        expires_at=expires_at,
    )
    db.add(code)
    await db.commit()

    return KhqrResponse(
        order_id=order.id,
        payload=payload,
        md5=code.md5,
        amount=order.total_amount,
        currency=order.currency,
        merchant_name=settings.khqr_merchant_name,
        is_simulated=code.is_simulated,
        expires_at=expires_at,
    )


@router.post("/{order_id}/khqr/check", response_model=KhqrCheckResponse)
async def check_khqr(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> KhqrCheckResponse:
    order = await load_own_order(db, order_id, current_user)
    if order.status == OrderStatus.PAID:
        return KhqrCheckResponse(status="PAID", order=OrderResponse.model_validate(order))
    if order.status != OrderStatus.PEND:
        raise _conflict("This order is no longer waiting for payment.")

    settings = get_settings()
    mode = settings.active_khqr_mode
    codes = await _codes_for(db, order, simulated=mode != "live")
    if not codes:
        raise _conflict("Create a KHQR code for this order first.")

    if mode == "live":
        # Older codes count too: the student may have paid one just before it was replaced.
        for code in codes[:3]:
            if await _is_paid_at_bakong(code, order):
                paid, _ = await finalize_order_paid(db, order, provider_id=f"khqr_{code.md5}")
                return KhqrCheckResponse(status="PAID", order=OrderResponse.model_validate(paid))

    expired = codes[0].expires_at <= datetime.now(UTC)
    return KhqrCheckResponse(status="EXPIRED" if expired else "PENDING")


@router.post("/{order_id}/khqr/simulate", response_model=PaymentCompletionResponse)
async def simulate_khqr_payment(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> PaymentCompletionResponse:
    """Stands in for the banking app in a demo. Works only while KHQR is simulated."""
    if get_settings().active_khqr_mode != "simulated":
        raise ProblemException(
            status_code=status.HTTP_403_FORBIDDEN,
            title="Forbidden",
            detail="Simulated KHQR payments are disabled.",
        )
    order = await load_own_order(db, order_id, current_user)
    codes = await _codes_for(db, order, simulated=True)
    if not codes:
        raise _conflict("Create a KHQR code for this order first.")
    if order.status == OrderStatus.PEND and codes[0].expires_at <= datetime.now(UTC):
        raise _conflict("This KHQR code has expired. Create a new one.")

    paid, transitioned = await finalize_order_paid(
        db, order, provider_id=f"khqr_sim_{codes[0].md5}"
    )
    return PaymentCompletionResponse(
        order=OrderResponse.model_validate(paid),
        message="Simulated KHQR payment received." if transitioned else "Order was already paid.",
    )
