import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer

from app.models.order import OrderStatus, RefundStatus

MoneyFloat = Annotated[
    Decimal,
    PlainSerializer(lambda v: float(v), return_type=float, when_used="json"),
]


class CartItemResponse(BaseModel):
    course_id: uuid.UUID
    course_title: str
    original_price: MoneyFloat
    discount_amount: MoneyFloat
    final_price: MoneyFloat
    coupon_code: str | None = None
    instructor_share_pct: MoneyFloat
    thumbnail_url: str | None = None


class CartResponse(BaseModel):
    items: list[CartItemResponse]
    subtotal: MoneyFloat
    discount_total: MoneyFloat
    total: MoneyFloat
    coupon_code: str | None = None
    currency: str = "USD"


class AddCartItemRequest(BaseModel):
    course_id: uuid.UUID


class ValidateCouponRequest(BaseModel):
    code: str = Field(min_length=1, max_length=64)


class CouponValidateResponse(BaseModel):
    valid: bool
    code: str
    discount_pct: int
    is_instructor_referral: bool
    instructor_share_pct: MoneyFloat
    course_id: uuid.UUID | None = None
    cart: CartResponse


class CheckoutRequest(BaseModel):
    coupon_code: str | None = Field(default=None, max_length=64)


class OrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    order_id: uuid.UUID
    course_id: uuid.UUID
    course_title: str
    unit_price: MoneyFloat
    coupon_code: str | None = None
    instructor_share_pct: MoneyFloat


class RefundSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    status: RefundStatus
    reason: str
    admin_note: str | None = None
    created_at: datetime
    reviewed_at: datetime | None = None


class OrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    total_amount: MoneyFloat
    currency: str
    payment_provider_id: str | None = None
    status: OrderStatus
    created_at: datetime
    paid_at: datetime | None = None
    refund_deadline: datetime | None = None
    can_request_refund: bool = False
    refund: RefundSummary | None = None
    items: list[OrderItemResponse] = Field(default_factory=list)


class CheckoutResponse(BaseModel):
    order: OrderResponse
    stripe_checkout_url: str | None = None
    mock_checkout_url: str | None = None


class PaymentCompletionResponse(BaseModel):
    order: OrderResponse
    message: str


class PaymentConfigResponse(BaseModel):
    sandbox_enabled: bool
    stripe_enabled: bool
    khqr_mode: Literal["off", "simulated", "live"]


class KhqrResponse(BaseModel):
    order_id: uuid.UUID
    payload: str
    md5: str
    amount: MoneyFloat
    currency: str
    merchant_name: str
    is_simulated: bool
    expires_at: datetime


class KhqrCheckResponse(BaseModel):
    status: Literal["PENDING", "PAID", "EXPIRED"]
    order: OrderResponse | None = None


class RefundCreateRequest(BaseModel):
    reason: str = Field(min_length=10, max_length=1000)


class RefundReviewRequest(BaseModel):
    action: Literal["APPROVE", "REJECT"]
    admin_note: str | None = Field(default=None, max_length=1000)


class AdminRefundItem(RefundSummary):
    user_id: uuid.UUID
    user_email: str
    order: OrderResponse


class WebhookResponse(BaseModel):
    order: OrderResponse | None = None
    message: str


class AdminDashboardResponse(BaseModel):
    gmv: MoneyFloat
    total_paid_orders: int
    total_items_sold: int
    instructor_payout_total: MoneyFloat
    platform_net_revenue: MoneyFloat
    total_refunded: MoneyFloat
    currency: str = "USD"
    recent_orders: list[OrderResponse] = Field(default_factory=list)
