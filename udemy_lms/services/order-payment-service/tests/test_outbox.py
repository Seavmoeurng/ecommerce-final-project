import asyncio
import logging

from app.core.events import MAX_ATTEMPTS, enqueue_outbox_event, relay_batch


class FakeDb:
    """Holds rows in memory. relay_batch only selects, then commits."""

    def __init__(self):
        self.rows, self.commits = [], 0

    def add(self, row):
        row.attempts = row.attempts or 0
        self.rows.append(row)

    async def execute(self, _):
        return self

    def scalars(self):
        return self

    def all(self):
        return [r for r in self.rows if r.published_at is None and r.attempts < MAX_ATTEMPTS]

    async def commit(self):
        self.commits += 1


class FakePublisher:
    def __init__(self, *, fails=(), connected=True):
        self.fails, self.connected, self.sent = set(fails), connected, []

    def is_connected(self):
        return self.connected

    async def publish(self, event):
        if not self.connected or event.event_type in self.fails:
            raise RuntimeError("not confirmed")
        self.sent.append(event.event_type)


def filled(*events: tuple[str, str]) -> FakeDb:
    db = FakeDb()
    for event_type, order_id in events:
        enqueue_outbox_event(db, event_type, "key", {"order_id": order_id})
    return db


def test_envelope_has_the_shape_consumers_read():
    db = FakeDb()
    event = enqueue_outbox_event(db, "OrderPaid", "order.paid", {"order_id": "1"})
    assert db.rows == [event] and db.commits == 0
    assert event.routing_key == "order.paid"
    assert event.payload.pop("occurred_at")
    assert event.payload == {"event_type": "OrderPaid", "order_id": "1", "data": {"order_id": "1"}}


def test_confirmed_events_are_marked_and_not_sent_again():
    db, publisher = filled(("A", "1"), ("B", "2")), FakePublisher()
    assert asyncio.run(relay_batch(db, publisher)) == 2
    assert asyncio.run(relay_batch(db, publisher)) == 0
    assert publisher.sent == ["A", "B"]


def test_a_broker_outage_does_not_use_up_attempts():
    db = filled(("A", "1"), ("B", "2"))
    for _ in range(MAX_ATTEMPTS + 5):
        asyncio.run(relay_batch(db, FakePublisher(connected=False)))
    assert [r.attempts for r in db.rows] == [0, 0]
    assert asyncio.run(relay_batch(db, FakePublisher())) == 2


def test_a_failed_event_holds_back_only_its_own_order():
    db, publisher = filled(("Bad", "1"), ("Later", "1"), ("Other", "2")), FakePublisher(fails=["Bad"])
    asyncio.run(relay_batch(db, publisher))
    assert publisher.sent == ["Other"]
    assert db.rows[0].attempts == 1 and "not confirmed" in db.rows[0].last_error
    assert db.rows[1].attempts == 0


def test_giving_up_is_logged(caplog):
    db, publisher = filled(("Bad", "1")), FakePublisher(fails=["Bad"])
    with caplog.at_level(logging.ERROR):
        for _ in range(MAX_ATTEMPTS + 3):
            asyncio.run(relay_batch(db, publisher))
    assert db.rows[0].attempts == MAX_ATTEMPTS and db.rows[0].published_at is None
    assert len(caplog.records) == 1
