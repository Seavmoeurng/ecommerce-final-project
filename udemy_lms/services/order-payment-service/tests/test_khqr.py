from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from app.core.khqr import build_khqr, khqr_md5, transaction_matches

CREATED = datetime(2026, 12, 28, 9, 0, tzinfo=UTC)


def build(**changes) -> str:
    values = {
        "account_id": "shop@bank",
        "merchant_name": "Udemy LMS",
        "merchant_city": "Phnom Penh",
        "amount": Decimal("12.50"),
        "currency": "USD",
        "bill_number": "UDM-1",
        "created_at": CREATED,
        "expires_at": CREATED + timedelta(minutes=10),
    }
    return build_khqr(**(values | changes))


def parse(text: str) -> dict[str, str]:
    tags, i = {}, 0
    while i < len(text):
        size = int(text[i + 2 : i + 4])
        tags[text[i : i + 2]] = text[i + 4 : i + 4 + size]
        i += 4 + size
    assert i == len(text), "a length does not match its value"
    return tags


def crc16_ccitt(text: str) -> int:
    """Bit by bit, written separately from the code under test."""
    crc = 0xFFFF
    for byte in text.encode():
        for bit in range(7, -1, -1):
            top = (crc >> 15) & 1
            crc = (crc << 1) & 0xFFFF
            if top ^ ((byte >> bit) & 1):
                crc ^= 0x1021
    return crc


def test_crc_helper_against_the_published_check_value():
    assert crc16_ccitt("123456789") == 0x29B1


def test_fields():
    tags = parse(build())
    assert tags["00"] == "01"
    assert tags["01"] == "12"
    assert parse(tags["29"]) == {"00": "shop@bank"}
    assert (tags["53"], tags["54"], tags["58"]) == ("840", "12.50", "KH")
    assert (tags["59"], tags["60"]) == ("Udemy LMS", "Phnom Penh")
    assert parse(tags["62"]) == {"01": "UDM-1"}
    times = parse(tags["99"])
    assert int(times["00"]) == int(CREATED.timestamp() * 1000)
    assert int(times["01"]) - int(times["00"]) == 10 * 60 * 1000


@pytest.mark.parametrize("amount", ["12.50", "7", "0.01"])
def test_checksum_covers_everything_before_it(amount):
    code = build(amount=Decimal(amount))
    assert code[-8:-4] == "6304"
    assert code[-4:] == f"{crc16_ccitt(code[:-4]):04X}"


@pytest.mark.parametrize(
    ("amount", "text"),
    [("10", "10"), ("10.00", "10"), ("100", "100"), ("10.5", "10.50"), ("69.99", "69.99")],
)
def test_whole_amounts_have_no_decimals(amount, text):
    assert parse(build(amount=Decimal(amount)))["54"] == text


def test_riel():
    assert parse(build(currency="KHR", amount=Decimal("40000")))["53"] == "116"


def test_long_names_are_cut():
    tags = parse(build(merchant_name="N" * 40, merchant_city="C" * 40, bill_number="B" * 40))
    assert (len(tags["59"]), len(tags["60"]), len(parse(tags["62"])["01"])) == (25, 15, 25)


@pytest.mark.parametrize("account_id", ["", "no-at-sign", "a" * 30 + "@bank"])
def test_invalid_account_id(account_id):
    with pytest.raises(ValueError, match="account ID"):
        build(account_id=account_id)


@pytest.mark.parametrize("amount", ["0", "-1"])
def test_invalid_amount(amount):
    with pytest.raises(ValueError, match="above zero"):
        build(amount=Decimal(amount))


def test_md5_identifies_the_code():
    assert khqr_md5("abc") == "900150983cd24fb0d6963f7d28e17f72"


PAID = {"toAccountId": "shop@bank", "currency": "USD", "amount": 12.5}


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({}, True),
        ({"toAccountId": "SHOP@Bank"}, True),
        ({"currency": "usd"}, True),
        ({"amount": "12.50"}, True),
        ({"toAccountId": "other@bank"}, False),
        ({"toAccountId": None}, False),
        ({"currency": "KHR"}, False),
        ({"currency": None}, False),
        ({"amount": 12.49}, False),
        ({"amount": 12.51}, False),
        ({"amount": "twelve"}, False),
        ({"amount": None}, False),
        ({"amount": "NaN"}, False),
    ],
)
def test_transaction_matches(changes, expected):
    result = transaction_matches(
        PAID | changes, account_id="shop@bank", amount=Decimal("12.50"), currency="USD"
    )
    assert result is expected


def test_empty_transaction_does_not_match():
    assert not transaction_matches(
        {}, account_id="shop@bank", amount=Decimal("12.50"), currency="USD"
    )
