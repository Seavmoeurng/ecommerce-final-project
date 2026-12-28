"""create category_requests table

Revision ID: 0002_category_requests
Revises: 0001_create_catalog_tables
Create Date: 2026-12-24 00:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002_category_requests"
down_revision: Union[str, None] = "0001_create_catalog_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

category_request_status_enum = postgresql.ENUM(
    "PENDING",
    "APPROVED",
    "REJECTED",
    name="category_request_status",
    create_type=False,
)


def upgrade() -> None:
    bind = op.get_bind()
    category_request_status_enum.create(bind, checkfirst=True)

    op.create_table(
        "category_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("instructor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column(
            "parent_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("categories.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reason", sa.String(length=500), nullable=False, server_default=""),
        sa.Column(
            "status",
            category_request_status_enum,
            nullable=False,
            server_default="PENDING",
        ),
        sa.Column("admin_note", sa.String(length=500), nullable=True),
        sa.Column(
            "created_category_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("categories.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index(
        "ix_category_requests_instructor_id",
        "category_requests",
        ["instructor_id"],
        unique=False,
    )
    op.create_index(
        "ix_category_requests_parent_id",
        "category_requests",
        ["parent_id"],
        unique=False,
    )
    op.create_index(
        "ix_category_requests_status",
        "category_requests",
        ["status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_category_requests_status", table_name="category_requests")
    op.drop_index("ix_category_requests_parent_id", table_name="category_requests")
    op.drop_index("ix_category_requests_instructor_id", table_name="category_requests")
    op.drop_table("category_requests")
    category_request_status_enum.drop(op.get_bind(), checkfirst=True)
