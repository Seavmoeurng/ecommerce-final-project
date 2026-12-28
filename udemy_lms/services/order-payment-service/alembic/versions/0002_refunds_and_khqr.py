"""add refund requests, KHQR payments and the payment date of an order

Revision ID: 0002_refunds_and_khqr
Revises: 0001_create_order_tables
Create Date: 2026-12-28 00:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002_refunds_and_khqr"
down_revision: Union[str, None] = "0001_create_order_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

refund_status_enum = postgresql.ENUM(
    "PENDING", "APPROVED", "REJECTED", name="refund_status", create_type=False
)


def upgrade() -> None:
    refund_status_enum.create(op.get_bind(), checkfirst=True)

    op.add_column("orders", sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True))
    # The real payment time of older orders was never stored; the order date is the closest value.
    op.execute("UPDATE orders SET paid_at = created_at WHERE status <> 'PEND'")

    op.create_table(
        "refund_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "order_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("orders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_email", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", refund_status_enum, nullable=False, server_default="PENDING"),
        sa.Column("admin_note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_refund_requests_order_id", "refund_requests", ["order_id"], unique=True)
    op.create_index("ix_refund_requests_user_id", "refund_requests", ["user_id"])
    op.create_index("ix_refund_requests_status", "refund_requests", ["status"])

    op.create_table(
        "khqr_payments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "order_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("orders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("md5", sa.String(length=32), nullable=False),
        sa.Column("payload", sa.String(length=512), nullable=False),
        sa.Column("is_simulated", sa.Boolean(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_khqr_payments_order_id", "khqr_payments", ["order_id"])
    op.create_index("ix_khqr_payments_md5", "khqr_payments", ["md5"], unique=True)


def downgrade() -> None:
    op.drop_table("khqr_payments")
    op.drop_table("refund_requests")
    op.drop_column("orders", "paid_at")
    refund_status_enum.drop(op.get_bind(), checkfirst=True)
