import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from app.core.pricing import compute_cart_pricing
from app.models.order import Coupon

FIRST, SECOND = str(uuid.uuid4()), str(uuid.uuid4())


def item(course_id: str, price: str) -> dict:
    return {"course_id": course_id, "course_title": "Course", "unit_price": price}


def coupon(pct: int, *, referral: bool = False, course_id: str | None = None) -> Coupon:
    return Coupon(
        code="CODE",
        discount_pct=pct,
        is_instructor_referral=referral,
        course_id=uuid.UUID(course_id) if course_id else None,
        expires_at=datetime.now(UTC) + timedelta(days=1),
    )


def test_no_coupon_is_an_organic_sale():
    cart = compute_cart_pricing([item(FIRST, "69.99"), item(SECOND, "30.01")], None)
    assert (cart.subtotal, cart.discount_total, cart.total) == (
        Decimal("100.00"),
        Decimal("0.00"),
        Decimal("100.00"),
    )
    assert cart.coupon_code is None
    assert [i.instructor_share_pct for i in cart.items] == [Decimal("37.00")] * 2


def test_platform_coupon_keeps_the_organic_share():
    cart = compute_cart_pricing([item(FIRST, "80.00")], coupon(50))
    assert (cart.discount_total, cart.total) == (Decimal("40.00"), Decimal("40.00"))
    assert cart.items[0].instructor_share_pct == Decimal("37.00")
    assert cart.coupon_code == "CODE"


def test_referral_coupon_gives_the_instructor_97_percent():
    cart = compute_cart_pricing([item(FIRST, "99.99")], coupon(30, referral=True))
    assert cart.total == Decimal("69.99")
    assert cart.items[0].instructor_share_pct == Decimal("97.00")


def test_course_coupon_changes_only_that_course():
    cart = compute_cart_pricing(
        [item(FIRST, "50.00"), item(SECOND, "50.00")],
        coupon(20, referral=True, course_id=FIRST),
    )
    first, second = cart.items
    assert (first.final_price, first.instructor_share_pct) == (Decimal("40.00"), Decimal("97.00"))
    assert (second.final_price, second.instructor_share_pct) == (Decimal("50.00"), Decimal("37.00"))
    assert second.coupon_code is None


def test_coupon_for_a_course_not_in_the_cart_is_not_used():
    cart = compute_cart_pricing([item(FIRST, "50.00")], coupon(20, course_id=SECOND))
    assert (cart.total, cart.coupon_code) == (Decimal("50.00"), None)


def test_discount_rounds_half_up():
    cart = compute_cart_pricing([item(FIRST, "0.25")], coupon(50))
    assert (cart.discount_total, cart.total) == (Decimal("0.13"), Decimal("0.12"))


def test_full_discount_and_empty_cart_cost_nothing():
    assert compute_cart_pricing([item(FIRST, "49.99")], coupon(100)).total == Decimal("0.00")
    assert compute_cart_pricing([], None).total == Decimal("0.00")
