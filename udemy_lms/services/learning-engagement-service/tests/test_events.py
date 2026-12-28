import asyncio

import pytest

from app.core import events
from app.core.events import _extract_event

DATA = {"order_id": "1", "user_id": "u", "course_ids": ["c"]}


def test_reads_the_data_part_of_the_envelope():
    envelope = {"event_type": "OrderPaid", "occurred_at": "now", "order_id": "old", "data": DATA}
    assert _extract_event("order.paid", envelope) == ("OrderPaid", DATA)


@pytest.mark.parametrize("data", [None, "text", ["list"]])
def test_uses_the_whole_payload_when_data_is_not_an_object(data):
    payload = {"event_type": "OrderPaid", **DATA, "data": data}
    assert _extract_event("order.paid", payload) == ("OrderPaid", payload)


@pytest.mark.parametrize("event_type", [{}, {"event_type": None}, {"event_type": ""}])
def test_uses_the_routing_key_when_the_type_is_missing(event_type):
    assert _extract_event("order.paid", {**event_type, "data": DATA}) == ("order.paid", DATA)


def test_flat_payload():
    assert _extract_event("order.paid", DATA) == ("order.paid", DATA)


@pytest.mark.parametrize(
    ("handler", "args"),
    [
        (events.process_order_paid_payload, ("order.refunded", {"data": DATA})),
        (events.process_order_paid_payload, ("order.paid", {"data": {"user_id": "u"}})),
        (events.process_order_refunded_payload, ({"data": {**DATA, "revoked_course_ids": []}},)),
    ],
)
def test_events_with_nothing_to_do_leave_the_database_alone(monkeypatch, handler, args):
    def no_database():
        raise AssertionError("the database was opened")

    monkeypatch.setattr(events, "AsyncSessionLocal", no_database)
    asyncio.run(handler(*args))
