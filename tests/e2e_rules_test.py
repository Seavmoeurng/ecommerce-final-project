"""Checks the platform's access and data rules through the API Gateway.

Covers course/section/lecture editing, quiz-gated completion, paid video links, payment
webhooks and the account wishlist. Uses the seeded accounts and creates its own course.
"""

from __future__ import annotations

import sys
import time
import uuid
from typing import Any

import httpx

from e2e_microservices_test import (
    BASE_URL,
    api_headers,
    assert_status,
    load_or_generate_sample_mp4,
    log,
    minio_request,
    pick_category_id,
    poll_until,
)


def main() -> int:
    tag = uuid.uuid4().hex[:8]
    with httpx.Client(timeout=30.0) as api:

        def call(
            method: str, path: str, expected: int, token: str | None = None, json: Any = None
        ) -> Any:
            resp = api.request(method, f"{BASE_URL}{path}", headers=api_headers(token), json=json)
            assert_status(resp, expected, f"{method} {path}")
            return resp.json() if resp.content else None

        def login(email: str, password: str) -> str:
            body = {"email": email, "password": password}
            return call("POST", "/auth/login", 200, json=body)["access_token"]

        def register(name: str, role: str) -> str:
            return call(
                "POST",
                "/auth/register",
                201,
                json={
                    "email": f"rules-{name}-{tag}@example.com",
                    "password": "Rules123!",
                    "full_name": f"Rules {name}",
                    "role": role,
                },
            )["access_token"]

        teacher = register("teacher", "INSTRUCTOR")
        other_teacher = register("other", "INSTRUCTOR")
        student = register("student", "STUDENT")
        admin = login("admin@udemy-clone.local", "Admin123!")

        # Course, section and lecture editing -----------------------------------------
        category_id = pick_category_id(call("GET", "/categories", 200))
        course = call(
            "POST",
            "/instructor/courses",
            201,
            teacher,
            {"title": f"Rules Course {tag}", "category_id": category_id, "price": 20},
        )
        cid = course["id"]
        course = call(
            "PATCH", f"/instructor/courses/{cid}", 200, teacher, {"subtitle": "Edited", "price": 10}
        )
        assert course["subtitle"] == "Edited" and course["price"] == 10, course

        def add_section(title: str) -> str:
            sections = call(
                "POST", f"/instructor/courses/{cid}/sections", 200, teacher, {"title": title}
            )
            return next(s["id"] for s in sections if s["title"] == title)

        def add_lecture(section_id: str, **body: Any) -> dict[str, Any]:
            return call("POST", f"/instructor/sections/{section_id}/lectures", 201, teacher, body)

        main_sec, spare_sec = add_section("Main"), add_section("Spare")
        renamed = call(
            "PATCH", f"/instructor/sections/{main_sec}", 200, teacher, {"title": "Renamed"}
        )
        assert renamed["title"] == "Renamed", renamed

        article = add_lecture(
            main_sec, title="Article", content_type="ART", article_content="old"
        )["id"]
        edited = call(
            "PATCH",
            f"/instructor/lectures/{article}",
            200,
            teacher,
            {"title": "New title", "article_content": "new"},
        )
        assert (edited["title"], edited["article_content"]) == ("New title", "new"), edited

        call("DELETE", f"/instructor/lectures/{article}", 403, other_teacher)
        call("PATCH", f"/instructor/sections/{main_sec}", 403, other_teacher, {"title": "x"})
        call("DELETE", f"/instructor/courses/{cid}", 403, other_teacher)

        spare_lecture = add_lecture(spare_sec, title="Spare", content_type="ART")["id"]
        call("DELETE", f"/instructor/lectures/{spare_lecture}", 204, teacher)
        call("DELETE", f"/instructor/sections/{spare_sec}", 204, teacher)
        detail = call("GET", f"/instructor/courses/{cid}", 200, teacher)
        assert [s["id"] for s in detail["sections"]] == [main_sec], detail["sections"]
        log("EDITING", "Owner can edit and delete; other instructors cannot.")

        # Quiz ownership ---------------------------------------------------------------
        quiz = add_lecture(main_sec, title="Quiz", content_type="QUIZ")["id"]
        questions = {
            "passing_score": 70,
            "questions_payload": [
                {"id": "q1", "question": "2+2?", "options": ["4", "5"], "correct_index": 0}
            ],
        }
        call("PUT", f"/lectures/{quiz}/quiz", 200, teacher, questions)
        call("PUT", f"/lectures/{quiz}/quiz", 403, other_teacher, questions)
        call("GET", f"/lectures/{quiz}/quiz/manage", 403, other_teacher)
        call("GET", f"/lectures/{quiz}/quiz/manage", 403, student)
        manage = call("GET", f"/lectures/{quiz}/quiz/manage", 200, teacher)
        assert manage["questions_payload"][0]["correct_index"] == 0, manage

        # One paid and one free-preview video ------------------------------------------
        clip = load_or_generate_sample_mp4()

        def upload_video(title: str, is_free: bool) -> str:
            presign = call("POST", "/media/presign-upload", 200, teacher, {})
            put = minio_request(
                api,
                "PUT",
                presign["upload_url"],
                content=clip,
                headers={"Content-Type": "video/mp4"},
            )
            assert put.status_code in (200, 204), put.text
            media_id = presign["media_id"]
            add_lecture(
                main_sec,
                title=title,
                content_type="VID",
                media_id=media_id,
                is_free_preview=is_free,
            )
            call("POST", f"/media/{media_id}/done", 202, teacher, {})
            return media_id

        paid, free = upload_video("Paid video", False), upload_video("Free video", True)
        for media_id in (paid, free):
            poll_until(
                f"transcode of {media_id}",
                lambda m=media_id: api.get(
                    f"{BASE_URL}/media/{m}/stream-url", headers=api_headers(teacher)
                ).status_code
                == 200,
                timeout=90.0,
                interval=2.0,
            )
        call("GET", f"/media/{free}/stream-url", 401)  # the course is not published yet

        call("POST", f"/instructor/courses/{cid}/submit", 200, teacher, {})
        call("PATCH", f"/admin/courses/{cid}/review", 200, admin, {"action": "APPROVE"})
        call("GET", f"/media/{free}/stream-url", 200)
        for route in (f"/media/{paid}/stream-url", f"/lectures/{paid}/stream-url"):
            call("GET", route, 401)
            call("GET", route, 403, student)
            call("GET", route, 403, other_teacher)
            call("GET", route, 200, admin)
        call("GET", f"/media/{uuid.uuid4()}/stream-url", 404, admin)
        log("VIDEO LINKS", "Free previews are public; paid videos need the owner or an admin.")

        # Wishlist ---------------------------------------------------------------------
        call("GET", "/wishlist", 401)
        for _ in range(2):  # adding twice is harmless
            call("PUT", f"/wishlist/{cid}", 204, student)
        assert [c["id"] for c in call("GET", "/wishlist", 200, student)] == [cid]
        assert call("GET", "/wishlist", 200, other_teacher) == []
        call("PUT", f"/wishlist/{uuid.uuid4()}", 404, student)
        call("DELETE", f"/wishlist/{cid}", 204, student)
        assert call("GET", "/wishlist", 200, student) == []
        log("WISHLIST", "Saved per account.")

        # Webhook events that do not confirm a payment ---------------------------------
        call("POST", "/cart/items", 201, student, {"course_id": cid})
        order_id = call("POST", "/orders/checkout", 201, student, {})["order"]["id"]

        def send_event(event_type: str, payment_status: str) -> Any:
            session = {"client_reference_id": order_id, "payment_status": payment_status}
            event = {"type": event_type, "data": {"object": session}}
            return call("POST", "/webhooks/payment", 200, json=event)["order"]

        assert send_event("checkout.session.expired", "unpaid") is None
        assert send_event("checkout.session.completed", "unpaid") is None
        assert call("GET", "/orders", 200, student)[0]["status"] == "PEND"
        assert send_event("checkout.session.completed", "paid")["status"] == "PAID"
        log("PAYMENTS", "Only a paid checkout session completes an order.")

        # Enrolled student: stream link, and completion only by passing the quiz ---------
        def enrolled() -> Any:
            resp = api.get(f"{BASE_URL}/courses/{cid}/learn", headers=api_headers(student))
            return resp.json() if resp.status_code == 200 else None

        learn = poll_until("enrollment", enrolled, timeout=30.0)
        lectures = [lec for sec in learn["sections"] for lec in sec["lectures"]]
        assert next(lec for lec in lectures if lec["media_id"] == paid)["stream_url"], lectures

        progress = f"/enrollments/{learn['enrollment_id']}/lectures"
        done = {"watched_seconds": 1, "is_completed": True}
        call("PUT", f"{progress}/{quiz}/progress", 409, student, done)
        failed = call("POST", f"/lectures/{quiz}/quiz/submit", 200, student, {"answers": {"q1": 1}})
        assert failed["passed"] is False, failed
        for lec in lectures:
            if lec["id"] != quiz:
                result = call("PUT", f"{progress}/{lec['id']}/progress", 200, student, done)
        assert result["progress_pct"] < 100 and result["certificate"] is None, result
        passed = call("POST", f"/lectures/{quiz}/quiz/submit", 200, student, {"answers": {"q1": 0}})
        assert passed["progress_pct"] == 100 and passed["certificate"], passed
        log("QUIZ", "The certificate is issued only after the quiz is passed.")

        # Deleting ---------------------------------------------------------------------
        def student_counted() -> bool:
            path = f"/instructor/courses/{cid}"
            return call("GET", path, 200, teacher)["total_students"] == 1

        poll_until("student count", student_counted, timeout=30.0)
        call("DELETE", f"/instructor/courses/{cid}", 409, teacher)
        call("DELETE", f"/instructor/sections/{main_sec}", 409, teacher)
        draft = call(
            "POST",
            "/instructor/courses",
            201,
            teacher,
            {"title": f"Draft {tag}", "category_id": category_id},
        )["id"]
        call("DELETE", f"/instructor/courses/{draft}", 204, teacher)
        call("GET", f"/instructor/courses/{draft}", 404, teacher)
        log("DELETING", "Courses with students are protected; others can be deleted.")

    print("[SUCCESS] All platform rules verified.", flush=True)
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
