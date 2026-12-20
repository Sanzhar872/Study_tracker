from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.subject import Subject
from app.models.topic import Topic
from app.models.topic_note import TopicNote
from app.schemas.topic_note import TopicNoteCreate, TopicNoteUpdate


def get_notes(db: Session, topic_id: int, user_id: int) -> list[TopicNote]:
    stmt = (
        select(TopicNote)
        .join(Topic)
        .join(Subject)
        .where(TopicNote.topic_id == topic_id, Subject.user_id == user_id)
        .order_by(TopicNote.created_at.asc(), TopicNote.id.asc())
    )
    return list(db.scalars(stmt))


def get_note_counts(db: Session, user_id: int) -> dict[int, int]:
    stmt = (
        select(TopicNote.topic_id, func.count(TopicNote.id))
        .join(Topic)
        .join(Subject)
        .where(Subject.user_id == user_id)
        .group_by(TopicNote.topic_id)
    )
    return {topic_id: count for topic_id, count in db.execute(stmt).all()}


def get_note(db: Session, note_id: int, user_id: int) -> TopicNote | None:
    stmt = (
        select(TopicNote)
        .join(Topic)
        .join(Subject)
        .where(TopicNote.id == note_id, Subject.user_id == user_id)
    )
    return db.scalar(stmt)


def create_note(db: Session, topic_id: int, data: TopicNoteCreate) -> TopicNote:
    note = TopicNote(
        topic_id=topic_id,
        content=data.content,
        is_markdown=data.is_markdown,
        image_data=data.image_data,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


def update_note(db: Session, note: TopicNote, data: TopicNoteUpdate) -> TopicNote:
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(note, field, value)
    db.commit()
    db.refresh(note)
    return note


def delete_note(db: Session, note: TopicNote) -> None:
    db.delete(note)
    db.commit()
