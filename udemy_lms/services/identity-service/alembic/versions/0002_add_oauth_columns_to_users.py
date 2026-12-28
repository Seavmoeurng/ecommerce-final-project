"""add oauth columns to users

Revision ID: 0002_add_oauth_columns_to_users
Revises: 0001_create_users_table
Create Date: 2026-12-10 00:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002_add_oauth_columns_to_users"
down_revision: Union[str, None] = "0001_create_users_table"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

auth_provider_enum = postgresql.ENUM(
    "LOCAL",
    "GOOGLE",
    "FACEBOOK",
    name="auth_provider",
    create_type=False,
)


def upgrade() -> None:
    auth_provider_enum.create(op.get_bind(), checkfirst=True)

    op.alter_column(
        "users",
        "password_hash",
        existing_type=sa.String(length=255),
        nullable=True,
    )
    op.alter_column(
        "users",
        "avatar_url",
        existing_type=sa.String(length=512),
        type_=sa.String(length=1024),
        existing_nullable=True,
    )
    op.add_column(
        "users",
        sa.Column(
            "auth_provider",
            auth_provider_enum,
            nullable=False,
            server_default="LOCAL",
        ),
    )
    op.add_column(
        "users",
        sa.Column("provider_user_id", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column(
            "email_verified",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )

    op.create_index(
        "ix_users_provider_user_id",
        "users",
        ["provider_user_id"],
        unique=False,
    )
    op.create_index(
        "uq_users_auth_provider_provider_user_id",
        "users",
        ["auth_provider", "provider_user_id"],
        unique=True,
        postgresql_where=sa.text("provider_user_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_users_auth_provider_provider_user_id", table_name="users")
    op.drop_index("ix_users_provider_user_id", table_name="users")
    op.drop_column("users", "email_verified")
    op.drop_column("users", "provider_user_id")
    op.drop_column("users", "auth_provider")
    op.execute("UPDATE users SET password_hash = '' WHERE password_hash IS NULL")
    op.alter_column(
        "users",
        "avatar_url",
        existing_type=sa.String(length=1024),
        type_=sa.String(length=512),
        existing_nullable=True,
    )
    op.alter_column(
        "users",
        "password_hash",
        existing_type=sa.String(length=255),
        nullable=False,
    )
    auth_provider_enum.drop(op.get_bind(), checkfirst=True)
