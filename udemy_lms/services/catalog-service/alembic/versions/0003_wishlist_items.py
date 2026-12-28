"""create wishlist_items table

Revision ID: 0003_wishlist_items
Revises: 0002_category_requests
Create Date: 2026-12-25 00:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0003_wishlist_items"
down_revision: Union[str, None] = "0002_category_requests"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "wishlist_items",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "course_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("courses.id", ondelete="CASCADE"),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_wishlist_items_course_id", "wishlist_items", ["course_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_wishlist_items_course_id", table_name="wishlist_items")
    op.drop_table("wishlist_items")
