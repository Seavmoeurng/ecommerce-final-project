import json
import uuid
from datetime import UTC, datetime
from decimal import Decimal

import stripe
from fastapi import APIRouter, Depends, Request, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import CurrentUser, get_current_user, require_student
from app.core.catalog_client import fetch_course
from app.core.config import get_settings
from app.core.events import enqueue_outbox_event, outbox_relay
from app.core.exceptions import ProblemException
from app.core.pricing import compute_cart_pricing, resolve_coupon
from app.core.redis_client import clear_cart, get_cart
from app.db.session import get_db
from app.models.order import Order, OrderItem, OrderStatus
from app.schemas.order import (
    CheckoutRequest,
    CheckoutResponse,
    OrderResponse,
    PaymentCompletionResponse,
    PaymentConfigResponse,
    WebhookResponse,
)

router = APIRouter(prefix="/api/v1", tags=["Orders & Payments"])

PAID_EVENT_TYPES = {"checkout.session.completed", "checkout.session.async_payment_succeeded"}
PAID_CHECKOUT_STATUSES = {"paid", "no_payment_required"}


async def load_order(db: AsyncSession, order_id: uuid.UUID) -> Order | None:
    stmt = (
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id)
        .execution_options(populate_existing=True)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def load_own_order(
    db: AsyncSession, order_id: uuid.UUID, current_user: CurrentUser
) -> Order:
    order = await load_order(db, order_id)
    if order is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Order {order_id} was not found.",
        )
    if order.user_id != current_user.id:
        raise ProblemException(
            status_code=status.HTTP_403_FORBIDDEN,
            title="Forbidden",
            detail="You do not own this order.",
        )
    return order


async def finalize_order_paid(
    db: AsyncSession,
    order: Order,
    provider_id: str | None,
) -> tuple[Order, bool]:
    if order.status == OrderStatus.PAID:
        return order, False

    if order.status != OrderStatus.PEND:
        raise ProblemException(
            status_code=status.HTTP_409_CONFLICT,
            title="Conflict",
            detail=f"Order {order.id} cannot transition from {order.status.value} to PAID.",
        )

    # Two confirmations can arrive together (a webhook and a status check). Only the one that
    # really moves the order out of PEND may announce it.
    changed = await db.execute(
        update(Order)
        .where(Order.id == order.id, Order.status == OrderStatus.PEND)
        .values(
            status=OrderStatus.PAID,
            paid_at=datetime.now(UTC),
            payment_provider_id=provider_id or order.payment_provider_id,
        )
        .execution_options(synchronize_session=False)
    )
    transitioned = changed.rowcount == 1
    if transitioned:
        enqueue_outbox_event(
            db,
            "OrderPaid",
            "order.paid",
            {
                "order_id": str(order.id),
                "user_id": str(order.user_id),
                "course_ids": [str(item.course_id) for item in order.items],
                "total_amount": float(order.total_amount),
                "currency": order.currency,
            },
        )
    await db.commit()
    if transitioned:
        outbox_relay.wake()

    refreshed = await load_order(db, order.id)
    assert refreshed is not None
    if transitioned:
        await clear_cart(str(refreshed.user_id))
    return refreshed, transitioned


def _create_stripe_session(
    *,
    secret_key: str,
    order_id: str,
    user_id: str,
    frontend_url: str,
    items: list[OrderItem],
    currency: str,
) -> tuple[str, str]:
    stripe.api_key = secret_key
    line_items = [
        {
            "price_data": {
                "currency": currency.lower(),
                "product_data": {"name": item.course_title},
                "unit_amount": int((item.unit_price * Decimal("100")).to_integral_value()),
            },
            "quantity": 1,
        }
        for item in items
    ]
    session = stripe.checkout.Session.create(
        mode="payment",
        line_items=line_items,
        client_reference_id=order_id,
        metadata={"order_id": order_id, "user_id": user_id},
        success_url=f"{frontend_url.rstrip('/')}/checkout/success?order_id={order_id}",
        cancel_url=f"{frontend_url.rstrip('/')}/cart",
    )
    return str(session.id), str(session.url)


@router.get("/orders/payment-config", response_model=PaymentConfigResponse)
async def get_payment_config() -> PaymentConfigResponse:
    settings = get_settings()
    return PaymentConfigResponse(
        sandbox_enabled=settings.payment_sandbox_mode,
        stripe_enabled=settings.has_live_stripe_key,
        khqr_mode=settings.active_khqr_mode,
    )


@router.post("/orders/checkout", response_model=CheckoutResponse, status_code=status.HTTP_201_CREATED)
async def checkout(
    payload: CheckoutRequest | None = None,
    current_user: CurrentUser = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> CheckoutResponse:
    user_id_str = str(current_user.id)
    cart_data = await get_cart(user_id_str)
    raw_items = cart_data.get("items") or []
    if not raw_items:
        raise ProblemException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            title="Unprocessable Entity",
            detail="Cannot checkout with an empty cart.",
        )

    # Re-fetch authoritative course pricing and publication state from catalog-service.
    verified_items: list[dict] = []
    for entry in raw_items:
        cid = uuid.UUID(str(entry["course_id"]))
        course = await fetch_course(cid)
        if course.get("status") != "PUB":
            raise ProblemException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                title="Unprocessable Entity",
                detail=f"Course '{course.get('title', cid)}' is no longer published.",
            )
        verified_items.append(
            {
                "course_id": str(course["id"]),
                "course_title": str(course["title"]),
                "unit_price": str(course["price"]),
                "thumbnail_url": course.get("thumbnail_url"),
            }
        )

    coupon = None
    requested_code = payload.coupon_code if (payload and payload.coupon_code) else None
    if requested_code:
        coupon = await resolve_coupon(db, requested_code, strict=True)
    elif cart_data.get("coupon_code"):
        coupon = await resolve_coupon(db, str(cart_data["coupon_code"]), strict=False)

    computed = compute_cart_pricing(verified_items, coupon)

    order = Order(
        user_id=current_user.id,
        total_amount=computed.total,
        currency=computed.currency,
        status=OrderStatus.PEND,
    )
    db.add(order)
    await db.flush()

    created_items: list[OrderItem] = []
    for item in computed.items:
        order_item = OrderItem(
            order_id=order.id,
            course_id=uuid.UUID(item.course_id),
            course_title=item.course_title,
            unit_price=item.final_price,
            coupon_code=item.coupon_code,
            instructor_share_pct=item.instructor_share_pct,
        )
        db.add(order_item)
        created_items.append(order_item)

    settings = get_settings()
    stripe_checkout_url: str | None = None
    if settings.has_live_stripe_key and computed.total > Decimal("0.00"):
        try:
            session_id, session_url = await run_in_threadpool(
                _create_stripe_session,
                secret_key=settings.stripe_secret_key,
                order_id=str(order.id),
                user_id=user_id_str,
                frontend_url=settings.frontend_url,
                items=created_items,
                currency=computed.currency,
            )
            order.payment_provider_id = session_id
            stripe_checkout_url = session_url
        except Exception:
            stripe_checkout_url = None

    await db.commit()
    loaded = await load_order(db, order.id)
    assert loaded is not None

    return CheckoutResponse(
        order=OrderResponse.model_validate(loaded),
        stripe_checkout_url=stripe_checkout_url,
        mock_checkout_url=(
            f"/api/v1/orders/{loaded.id}/mock-pay"
            if settings.payment_sandbox_mode or loaded.total_amount == 0
            else None
        ),
    )


@router.post("/orders/{order_id}/mock-pay", response_model=PaymentCompletionResponse)
async def mock_pay_order(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaymentCompletionResponse:
    order = await load_order(db, order_id)
    if order is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Order {order_id} was not found.",
        )

    if order.user_id != current_user.id and current_user.role != "ADMIN":
        raise ProblemException(
            status_code=status.HTTP_403_FORBIDDEN,
            title="Forbidden",
            detail="You do not own this order.",
        )

    # Free orders need no payment, so they can be completed even with the sandbox off.
    if not get_settings().payment_sandbox_mode and order.total_amount > 0:
        raise ProblemException(
            status_code=status.HTTP_403_FORBIDDEN,
            title="Forbidden",
            detail="Sandbox payments are disabled. Choose another payment method.",
        )

    paid_order, transitioned = await finalize_order_paid(
        db, order, provider_id=order.payment_provider_id or f"mock_pi_{order.id}"
    )
    msg = "Payment completed in sandbox mode." if transitioned else "Order was already paid."
    return PaymentCompletionResponse(
        order=OrderResponse.model_validate(paid_order),
        message=msg,
    )


@router.post("/webhooks/payment", response_model=WebhookResponse)
async def payment_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> WebhookResponse:
    settings = get_settings()
    raw_body = await request.body()
    sig_header = request.headers.get("Stripe-Signature")

    if settings.has_live_webhook_secret:
        # Once Stripe is configured, unsigned events are never accepted, sandbox or not.
        try:
            event = stripe.Webhook.construct_event(
                payload=raw_body,
                sig_header=sig_header or "",
                secret=settings.stripe_webhook_secret,
            )
            payload = dict(event)
        except Exception as exc:
            raise ProblemException(
                status_code=status.HTTP_400_BAD_REQUEST,
                title="Bad Request",
                detail=f"Invalid Stripe webhook signature: {exc}",
            ) from exc
    elif settings.payment_sandbox_mode:
        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except Exception as exc:
            raise ProblemException(
                status_code=status.HTTP_400_BAD_REQUEST,
                title="Bad Request",
                detail="Invalid webhook JSON payload.",
            ) from exc
    else:
        raise ProblemException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            title="Unauthorized",
            detail="Payment webhooks are not configured.",
        )

    data_obj = payload.get("data", {}).get("object", {}) if isinstance(payload.get("data"), dict) else {}
    metadata = data_obj.get("metadata", {}) if isinstance(data_obj.get("metadata"), dict) else {}

    # Stripe also reports expired, failed and unpaid sessions. Acknowledge those with a 200
    # so Stripe stops retrying, but never mark the order paid. Only the plain sandbox payload
    # ({"order_id": ...}) has no event type.
    event_type = payload.get("type")
    if event_type is not None or settings.has_live_webhook_secret:
        payment_done = data_obj.get("payment_status") in PAID_CHECKOUT_STATUSES
        if event_type not in PAID_EVENT_TYPES or not payment_done:
            return WebhookResponse(message=f"Event '{event_type}' does not confirm a payment; ignored.")

    raw_order_id = (
        payload.get("order_id")
        or metadata.get("order_id")
        or data_obj.get("client_reference_id")
    )
    if not raw_order_id:
        raise ProblemException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            title="Unprocessable Entity",
            detail="Webhook payload must include order_id.",
        )

    try:
        order_id = uuid.UUID(str(raw_order_id))
    except ValueError as exc:
        raise ProblemException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            title="Unprocessable Entity",
            detail="order_id must be a valid UUID.",
        ) from exc

    order = await load_order(db, order_id)
    if order is None:
        raise ProblemException(
            status_code=status.HTTP_404_NOT_FOUND,
            title="Not Found",
            detail=f"Order {order_id} was not found.",
        )

    provider_id = (
        payload.get("payment_provider_id")
        or data_obj.get("payment_intent")
        or data_obj.get("id")
        or f"webhook_{order.id}"
    )

    paid_order, transitioned = await finalize_order_paid(db, order, provider_id=str(provider_id))
    msg = "Payment webhook processed." if transitioned else "Order was already paid."
    return WebhookResponse(
        order=OrderResponse.model_validate(paid_order),
        message=msg,
    )


@router.get("/orders", response_model=list[OrderResponse])
async def list_my_orders(
    current_user: CurrentUser = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> list[OrderResponse]:
    stmt = (
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.user_id == current_user.id)
        .order_by(Order.created_at.desc())
    )
    orders = list((await db.execute(stmt)).scalars().all())
    return [OrderResponse.model_validate(o) for o in orders]
