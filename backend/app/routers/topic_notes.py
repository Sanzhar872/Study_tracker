from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import crud
from app.auth import get_current_user
from app.database import get_db
from app.models.user import User
from app.schemas.topic_note import TopicNoteCreate, TopicNoteRead, TopicNoteUpdate

router = APIRouter(tags=["topic-notes"])


@router.get("/topics/note-counts", response_model=dict[int, int])
def get_topic_note_counts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return crud.topic_note.get_note_counts(db, current_user.id)


@router.get("/topics/{topic_id}/notes", response_model=list[TopicNoteRead])
def list_topic_notes(
    topic_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if crud.topic.get_topic(db, topic_id, current_user.id) is None:
        raise HTTPException(status_code=404, detail="Topic not found")
    return crud.topic_note.get_notes(db, topic_id, current_user.id)


@router.post("/topics/{topic_id}/notes", response_model=TopicNoteRead, status_code=201)
def create_topic_note(
    topic_id: int,
    data: TopicNoteCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if crud.topic.get_topic(db, topic_id, current_user.id) is None:
        raise HTTPException(status_code=404, detail="Topic not found")
    return crud.topic_note.create_note(db, topic_id, data)


@router.patch("/topic-notes/{note_id}", response_model=TopicNoteRead)
def update_topic_note(
    note_id: int,
    data: TopicNoteUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = crud.topic_note.get_note(db, note_id, current_user.id)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found")
    if data.content is not None and not data.content and not note.image_data:
        raise HTTPException(status_code=400, detail="Note must contain text or an image")
    return crud.topic_note.update_note(db, note, data)


@router.delete("/topic-notes/{note_id}", status_code=204)
def delete_topic_note(
    note_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = crud.topic_note.get_note(db, note_id, current_user.id)
    if note is None:
        raise HTTPException(status_code=404, detail="Note not found")
    crud.topic_note.delete_note(db, note)
