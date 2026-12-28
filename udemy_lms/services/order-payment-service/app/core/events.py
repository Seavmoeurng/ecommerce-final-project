"""Domain events, delivered through a transactional outbox.

An event is saved in the same transaction as the change it announces. A background relay then
sends it to RabbitMQ, so a broker outage delays events but never loses them. Delivery is at least
once: consumers must accept the same event twice.
"""

import asyncio
import json
import logging
from datetime import UTC, datetime
from typing import Any

import aio_pika
from aio_pika import DeliveryMode, ExchangeType, Message
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.session import AsyncSessionLocal
from app.models.order import OutboxEvent

logger = logging.getLogger(__name__)

EXCHANGE_NAME = "udemy.events"
CONNECT_TIMEOUT_SECONDS = 5
PUBLISH_TIMEOUT_SECONDS = 5

RELAY_INTERVAL_SECONDS = 1.5
RELAY_BATCH_SIZE = 50
MAX_ATTEMPTS = 20


def enqueue_outbox_event(
    db: AsyncSession, event_type: str, routing_key: str, data: dict[str, Any]
) -> OutboxEvent:
    """Add the event to the caller's transaction. It is sent only if that transaction commits."""
    event = OutboxEvent(
        event_type=event_type,
        routing_key=routing_key,
        payload={
            "event_type": event_type,
            "occurred_at": datetime.now(UTC).isoformat(),
            **data,
            "data": data,
        },
    )
    db.add(event)
    return event


class OrderEventPublisher:
    def __init__(self) -> None:
        self._connection: aio_pika.abc.AbstractRobustConnection | None = None
        self._exchange: aio_pika.abc.AbstractExchange | None = None

    async def connect(self) -> None:
        settings = get_settings()
        if not settings.rabbitmq_url:
            return
        connection: aio_pika.abc.AbstractRobustConnection | None = None
        try:
            connection = await aio_pika.connect_robust(
                settings.rabbitmq_url, timeout=CONNECT_TIMEOUT_SECONDS
            )
            # Confirms: publish() returns only once the broker has the message.
            # on_return_raises: a message that reaches no queue is a failure, not a success.
            channel = await connection.channel(publisher_confirms=True, on_return_raises=True)
            self._exchange = await channel.declare_exchange(
                EXCHANGE_NAME, ExchangeType.TOPIC, durable=True
            )
            self._connection = connection
            logger.info("Connected to RabbitMQ exchange '%s'", EXCHANGE_NAME)
        except Exception as exc:
            logger.warning("RabbitMQ connection deferred: %s", exc)
            if connection is not None:
                await connection.close()
            self._connection = None
            self._exchange = None

    def is_connected(self) -> bool:
        return bool(
            self._connection
            and not self._connection.is_closed
            and self._connection.connected.is_set()
            and self._exchange is not None
        )

    async def ensure_connected(self) -> bool:
        # An existing connection reconnects by itself; opening a second one would leak the first.
        if self._connection is None or self._connection.is_closed:
            await self.connect()
        return self.is_connected()

    async def publish(self, event: OutboxEvent) -> None:
        """Raise unless the broker confirms the message."""
        if self._exchange is None:
            raise ConnectionError("RabbitMQ is not connected.")
        message = Message(
            body=json.dumps(event.payload).encode("utf-8"),
            content_type="application/json",
            delivery_mode=DeliveryMode.PERSISTENT,
            message_id=str(event.id),
        )
        async with asyncio.timeout(PUBLISH_TIMEOUT_SECONDS):
            await self._exchange.publish(message, routing_key=event.routing_key)

    async def close(self) -> None:
        if self._connection and not self._connection.is_closed:
            await self._connection.close()
        self._connection = None
        self._exchange = None


order_event_publisher = OrderEventPublisher()


async def relay_batch(db: AsyncSession, publisher: OrderEventPublisher) -> int:
    """Send waiting events, oldest first. Returns how many the broker confirmed."""
    events = (
        (
            await db.execute(
                select(OutboxEvent)
                .where(OutboxEvent.published_at.is_(None), OutboxEvent.attempts < MAX_ATTEMPTS)
                .order_by(OutboxEvent.created_at)
                .limit(RELAY_BATCH_SIZE)
                .with_for_update(skip_locked=True)
            )
        )
        .scalars()
        .all()
    )
    sent = 0
    held_orders: set[str] = set()
    for event in events:
        order_id = event.payload.get("order_id")
        if order_id in held_orders:
            continue  # a refund must not overtake the payment of the same order
        try:
            await publisher.publish(event)
        except Exception as exc:  # noqa: BLE001 - recorded on the row and tried again
            event.last_error = f"{type(exc).__name__}: {exc}"[:1000]
            if not publisher.is_connected():
                # The broker is down, which says nothing about this event. Counting it would
                # give up on every waiting event about 30 seconds into an outage.
                break
            event.attempts += 1
            if order_id:
                held_orders.add(order_id)
            if event.attempts >= MAX_ATTEMPTS:
                logger.error(
                    "Outbox event %s (%s) gave up after %d attempts: %s",
                    event.id,
                    event.event_type,
                    event.attempts,
                    event.last_error,
                )
        else:
            event.published_at = datetime.now(UTC)
            event.last_error = None
            sent += 1
    await db.commit()
    return sent


class OutboxRelay:
    def __init__(self) -> None:
        self._wake = asyncio.Event()

    def wake(self) -> None:
        """Send now instead of at the next round. Call it after the commit."""
        self._wake.set()

    async def run(self) -> None:
        while True:
            try:
                async with asyncio.timeout(RELAY_INTERVAL_SECONDS):
                    await self._wake.wait()
            except TimeoutError:
                pass
            self._wake.clear()
            try:
                if await order_event_publisher.ensure_connected():
                    async with AsyncSessionLocal() as db:
                        await relay_batch(db, order_event_publisher)
            except Exception as exc:  # noqa: BLE001 - the loop must survive, e.g. a database restart
                logger.warning("Outbox relay round failed: %s", exc)


outbox_relay = OutboxRelay()
