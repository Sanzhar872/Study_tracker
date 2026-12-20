"""add topic_notes table for study notes and screenshots

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006"
down_revision: Union[str, None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "topic_notes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "topic_id",
            sa.Integer(),
            sa.ForeignKey("topics.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("content", sa.Text(), nullable=False, server_default=""),
        sa.Column("is_markdown", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("image_data", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_topic_notes_topic_id", "topic_notes", ["topic_id"])


def downgrade() -> None:
    op.drop_index("ix_topic_notes_topic_id", table_name="topic_notes")
    op.drop_table("topic_notes")
