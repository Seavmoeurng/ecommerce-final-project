"""Checks KHQR payment, refunds and recommendations through the API Gateway.

Runs against the default simulated KHQR mode, so no real money moves. Uses the seeded courses
and registers its own students.
"""

from __future__ import annotations

import hashlib
import sys
import time
import uuid
from typing import Any

import httpx

from e2e_microservices_test import BASE_URL, api_headers, assert_status, log, poll_until

REASON = "The course is not what I expected."


def crc16(text: str) -> str:
    """CRC-16/CCITT-FALSE, the checksum at the end of every KHQR code."""
    crc = 0xFFFF
    for byte in text.encode():
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021 if crc & 0x8000 else crc << 1) & 0xFFFF
    return f"{crc:04X}"


def main() -> int:
    tag = uuid.uuid4().hex[:8]
    with httpx.Client(timeout=30.0) as api:

        def call(
            method: str, path: str, expected: int, token: str | None = None, json: Any = None
        ) -> Any:
            resp = api.request(method, f"{BASE_URL}{path}", headers=api_headers(token), json=json)
            assert_status(resp, expected, f"{method} {path}")
            return resp.json() if resp.content else None

        def register(name: str) -> str:
            body = {
                "email": f"features-{name}-{tag}@example.com",
                "password": "Features123!",
                "full_name": f"Features {name}",
                "role": "STUDENT",
            }
            return call("POST", "/auth/register", 201, json=body)["access_token"]

        def checkout(token: str, *course_ids: str) -> dict[str, Any]:
            for course_id in course_ids:
                call("POST", "/cart/items", 201, token, {"course_id": course_id})
            return call("POST", "/orders/checkout", 201, token, {})["order"]

        def pay(token: str, *course_ids: str) -> dict[str, Any]:
            order_id = checkout(token, *course_ids)["id"]
            call("POST", f"/orders/{order_id}/khqr", 201, token)
            return call("POST", f"/orders/{order_id}/khqr/simulate", 200, token)["order"]

        def my_order(token: str, order_id: str) -> dict[str, Any]:
            return next(o for o in call("GET", "/orders", 200, token) if o["id"] == order_id)

        def can_learn(token: str, course_id: str) -> bool:
            path = f"{BASE_URL}/courses/{course_id}/learn"
            return api.get(path, headers=api_headers(token)).status_code == 200

        def wait_until_enrolled(token: str, *course_ids: str) -> None:
            for cid in course_ids:
                poll_until(f"enrollment in {cid}", lambda c=cid: can_learn(token, c), timeout=30.0)

        body = {"email": "admin@udemy-clone.local", "password": "Admin123!"}
        admin = call("POST", "/auth/login", 200, json=body)["access_token"]
        buyer, other = register("buyer"), register("other")
        courses = call("GET", "/courses?limit=50", 200)["items"]
        first, second, third = [c for c in courses if c["price"] > 0][:3]

        # KHQR payment -------------------------------------------------------------------
        assert call("GET", "/orders/payment-config", 200, buyer)["khqr_mode"] == "simulated"
        order = checkout(buyer, first["id"], second["id"])
        order_id = order["id"]
        call("POST", f"/orders/{order_id}/khqr/check", 409, buyer)  # no code yet
        call("POST", f"/orders/{order_id}/khqr", 401)
        call("POST", f"/orders/{order_id}/khqr", 403, other)
        code = call("POST", f"/orders/{order_id}/khqr", 201, buyer)
        payload = code["payload"]
        assert payload[-4:] == crc16(payload[:-4]), payload
        assert code["md5"] == hashlib.md5(payload.encode()).hexdigest(), code
        assert code["is_simulated"] and code["amount"] == order["total_amount"], code
        checked = call("POST", f"/orders/{order_id}/khqr/check", 200, buyer)
        assert checked["status"] == "PENDING", checked
        call("POST", f"/orders/{order_id}/refund", 409, buyer, {"reason": REASON})  # not paid
        call("POST", f"/orders/{order_id}/khqr/simulate", 403, other)
        call("POST", f"/orders/{order_id}/khqr/simulate", 200, buyer)
        checked = call("POST", f"/orders/{order_id}/khqr/check", 200, buyer)
        assert checked["status"] == "PAID" and checked["order"]["status"] == "PAID", checked
        call("POST", f"/orders/{order_id}/khqr", 409, buyer)  # already paid
        wait_until_enrolled(buyer, first["id"], second["id"])
        log("KHQR", "The code is valid, only its owner can pay it, and paying unlocks the courses.")

        # Recommendations ----------------------------------------------------------------
        def recommended() -> list[dict[str, Any]]:
            return call("GET", "/recommendations", 200, buyer)

        owned = {first["id"], second["id"]}
        items = recommended()
        assert items and not owned & {i["course"]["id"] for i in items}, items
        assert any(i["reason"] == "PURCHASE" and i["based_on_title"] for i in items), items
        related = call("GET", f"/courses/{first['id']}/related", 200)
        assert related and first["id"] not in {i["course"]["id"] for i in related}, related
        call("GET", f"/courses/{uuid.uuid4()}/related", 404)
        log("RECOMMENDATIONS", "Based on purchases, and never a course the student already owns.")

        # Refund rejected: access stays --------------------------------------------------
        kept = pay(other, third["id"])["id"]
        wait_until_enrolled(other, third["id"])
        call("POST", f"/orders/{kept}/refund", 422, other, {"reason": "short"})
        call("POST", f"/orders/{kept}/refund", 422, other, {"reason": " " * 20})
        call("POST", f"/orders/{kept}/refund", 403, buyer, {"reason": REASON})
        refund = call("POST", f"/orders/{kept}/refund", 201, other, {"reason": REASON})["refund"]
        assert refund["status"] == "PENDING", refund
        call("POST", f"/orders/{kept}/refund", 409, other, {"reason": REASON})
        review = f"/admin/refunds/{refund['id']}"
        call("GET", "/admin/refunds", 403, other)
        call("PATCH", review, 403, other, {"action": "APPROVE"})
        call("PATCH", review, 422, admin, {"action": "REJECT"})  # a reason is required
        body = {"action": "REJECT", "admin_note": "Most of the course was watched."}
        call("PATCH", review, 200, admin, body)
        call("PATCH", review, 409, admin, {"action": "APPROVE"})
        rejected = my_order(other, kept)
        assert rejected["status"] == "PAID", rejected
        assert rejected["refund"]["admin_note"] == body["admin_note"], rejected
        assert can_learn(other, third["id"])
        log("REFUND REJECTED", "The student sees the reason and keeps the course.")

        # Refund approved: access goes ------------------------------------------------
        def students(course: dict[str, Any]) -> int:
            return call("GET", f"/courses/{course['slug']}", 200)["total_students"]

        before = call("GET", "/admin/dashboard", 200, admin)
        seen = students(first)
        refund = call("POST", f"/orders/{order_id}/refund", 201, buyer, {"reason": REASON})
        waiting = call("GET", "/admin/refunds?status=PENDING", 200, admin)
        assert refund["refund"]["id"] in {r["id"] for r in waiting}, waiting
        call("PATCH", f"/admin/refunds/{refund['refund']['id']}", 200, admin, {"action": "APPROVE"})
        assert my_order(buyer, order_id)["status"] == "REFUND"
        for course in (first, second):
            poll_until(
                f"access to {course['title']} removed",
                lambda c=course: not can_learn(buyer, c["id"]),
                timeout=30.0,
            )
        poll_until("student count lowered", lambda: students(first) == seen - 1, timeout=30.0)
        after = call("GET", "/admin/dashboard", 200, admin)
        total = order["total_amount"]
        assert abs(after["total_refunded"] - before["total_refunded"] - total) < 0.01, after
        assert abs(before["gmv"] - after["gmv"] - total) < 0.01, after
        call("POST", f"/orders/{order_id}/khqr/simulate", 409, buyer)  # cannot be paid again
        log("REFUND APPROVED", "Access, student count and revenue are taken back.")

        pay(buyer, first["id"])
        wait_until_enrolled(buyer, first["id"])
        log("BUY AGAIN", "A refunded course can be bought again.")

    print("[SUCCESS] KHQR, refunds and recommendations verified.", flush=True)
    return 0


if __name__ == "__main__":
    started = time.monotonic()
    try:
        code = main()
    except Exception as exc:  # noqa: BLE001 - report any failure and exit non-zero
        print(f"[FAILED] {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
        code = 1
    print(f"Finished in {time.monotonic() - started:.0f}s", flush=True)
    sys.exit(code)
