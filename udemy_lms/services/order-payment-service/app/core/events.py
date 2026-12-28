import json
import logging
from datetime import UTC, datetime
from typing import Any

import aio_pika
from aio_pika import DeliveryMode, ExchangeType, Message

from app.core.config import get_settings

logger = logging.getLogger(__name__)

EXCHANGE_NAME = "udemy.events"


class OrderEventPublisher:
    def __init__(self) -> None:
        self._connection: aio_pika.abc.AbstractRobustConnection | None = None
        self._channel: aio_pika.abc.AbstractChannel | None = None
        self._exchange: aio_pika.abc.AbstractExchange | None = None

    async def connect(self) -> None:
        settings = get_settings()
        if not settings.rabbitmq_url:
            return
        try:
            self._connection = await aio_pika.connect_robust(settings.rabbitmq_url)
            self._channel = await self._connection.channel()
            self._exchange = await self._channel.declare_exchange(
                EXCHANGE_NAME, ExchangeType.TOPIC, durable=True
            )
            logger.info("Connected to RabbitMQ exchange '%s'", EXCHANGE_NAME)
        except Exception as exc:
            logger.warning("RabbitMQ connection deferred: %s", exc)
            self._connection = None
            self._channel = None
            self._exchange = None

    def is_connected(self) -> bool:
        return bool(
            self._connection
            and not self._connection.is_closed
            and self._exchange is not None
        )

    async def ensure_connected(self) -> bool:
        if not self.is_connected():
            await self.connect()
        return self.is_connected()

    async def publish_order_refunded(
        self, *, order_id: str, user_id: str, course_ids: list[str], revoked_course_ids: list[str]
    ) -> None:
        """course_ids: everything in the order. revoked_course_ids: courses the user no longer owns."""
        data = {
            "order_id": order_id,
            "user_id": user_id,
            "course_ids": course_ids,
            "revoked_course_ids": revoked_course_ids,
        }
        await self._publish("OrderRefunded", "order.refunded", data)

    async def publish_order_paid(
        self,
        *,
        order_id: str,
        user_id: str,
        course_ids: list[str],
        total_amount: float,
        currency: str = "USD",
    ) -> None:
        data = {
            "order_id": order_id,
            "user_id": user_id,
            "course_ids": course_ids,
            "total_amount": total_amount,
            "currency": currency,
        }
        await self._publish("OrderPaid", "order.paid", data)

    async def _publish(self, event_type: str, routing_key: str, data: dict[str, Any]) -> None:
        if not await self.ensure_connected() or self._exchange is None:
            logger.warning("Skipping %s publish; RabbitMQ unavailable", event_type)
            return

        payload = {
            "event_type": event_type,
            "occurred_at": datetime.now(UTC).isoformat(),
            **data,
            "data": data,
        }
        message = Message(
            body=json.dumps(payload).encode("utf-8"),
            content_type="application/json",
            delivery_mode=DeliveryMode.PERSISTENT,
        )
        await self._exchange.publish(message, routing_key=routing_key)

    async def close(self) -> None:
        if self._connection and not self._connection.is_closed:
            await self._connection.close()
        self._connection = None
        self._channel = None
        self._exchange = None


order_event_publisher = OrderEventPublisher()
