"""Builds Bakong KHQR payment codes and asks Bakong whether one was paid.

The layout follows the National Bank of Cambodia's own SDK (npm package bakong-khqr): an EMV QR
string of tag + two-digit length + value, closed by a CRC-16 checksum. A code with an amount must
also carry its creation and expiry time in tag 99.
"""

import hashlib
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any

import httpx
from fastapi import status

from app.core.exceptions import ProblemException

CURRENCY_CODES = {"USD": "840", "KHR": "116"}
MAX_ACCOUNT_ID = 32
MAX_MERCHANT_NAME = 25
MAX_MERCHANT_CITY = 15
MAX_BILL_NUMBER = 25


def _tag(tag: str, value: str) -> str:
    return f"{tag}{len(value):02d}{value}"


def _crc16(text: str) -> str:
    crc = 0xFFFF
    for byte in text.encode("utf-8"):
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) if crc & 0x8000 else crc << 1
            crc &= 0xFFFF
    return f"{crc:04X}"


def build_khqr(
    *,
    account_id: str,
    merchant_name: str,
    merchant_city: str,
    amount: Decimal,
    currency: str,
    bill_number: str,
    created_at: datetime,
    expires_at: datetime,
) -> str:
    if "@" not in account_id or len(account_id) > MAX_ACCOUNT_ID:
        raise ValueError("The Bakong account ID must look like name@bank (32 characters or fewer).")
    if amount <= 0:
        raise ValueError("A KHQR code needs an amount above zero.")

    # Whole amounts are written without decimals, the way the official SDK does it.
    amount_text = str(int(amount)) if amount == amount.to_integral_value() else f"{amount:.2f}"

    def millis(moment: datetime) -> str:
        return str(int(moment.timestamp() * 1000))

    body = "".join(
        [
            _tag("00", "01"),
            _tag("01", "12"),  # 12 = a single-use code with a fixed amount
            _tag("29", _tag("00", account_id)),
            _tag("52", "5999"),
            _tag("53", CURRENCY_CODES[currency]),
            _tag("54", amount_text),
            _tag("58", "KH"),
            _tag("59", merchant_name[:MAX_MERCHANT_NAME]),
            _tag("60", merchant_city[:MAX_MERCHANT_CITY]),
            _tag("62", _tag("01", bill_number[:MAX_BILL_NUMBER])),
            _tag("99", _tag("00", millis(created_at)) + _tag("01", millis(expires_at))),
            "6304",
        ]
    )
    return body + _crc16(body)


def khqr_md5(payload: str) -> str:
    """Bakong looks a payment up by the MD5 of the QR text. It is an identifier, not a secret."""
    return hashlib.md5(payload.encode("utf-8"), usedforsecurity=False).hexdigest()


def transaction_matches(
    data: dict[str, Any], *, account_id: str, amount: Decimal, currency: str
) -> bool:
    try:
        paid_amount = Decimal(str(data.get("amount")))
    except InvalidOperation:
        return False
    return (
        str(data.get("toAccountId", "")).lower() == account_id.lower()
        and str(data.get("currency", "")).upper() == currency
        and paid_amount == amount
    )


async def fetch_bakong_transaction(*, api_url: str, token: str, md5: str) -> dict[str, Any] | None:
    """Return the Bakong transaction for this code, or None while it is unpaid."""
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"{api_url.rstrip('/')}/v1/check_transaction_by_md5",
                json={"md5": md5},
                headers={"Authorization": f"Bearer {token}"},
            )
    except httpx.HTTPError as exc:
        raise ProblemException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            title="Service Unavailable",
            detail="Bakong could not be reached to check this payment.",
        ) from exc

    if resp.status_code == 401:
        raise ProblemException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            title="Bad Gateway",
            detail="Bakong rejected the API token. Renew BAKONG_API_TOKEN.",
        )
    if resp.status_code == 404:
        return None
    if resp.status_code != 200:
        raise ProblemException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            title="Bad Gateway",
            detail=f"Bakong returned unexpected status {resp.status_code}.",
        )
    try:
        body = resp.json()
    except ValueError:
        body = None
    if not isinstance(body, dict) or body.get("responseCode") != 0:
        return None
    data = body.get("data")
    return data if isinstance(data, dict) else None
