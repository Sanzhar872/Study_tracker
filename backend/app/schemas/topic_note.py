import re
from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_validator, model_validator

DATA_IMAGE_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$")
MAX_IMAGE_DATA_LEN = 4_500_000  # ~3.3 MB decoded


class TopicNoteCreate(BaseModel):
    content: str = ""
    is_markdown: bool = False
    image_data: str | None = None

    @field_validator("content")
    @classmethod
    def clean_content(cls, v: str) -> str:
        return v.strip()

    @field_validator("image_data")
    @classmethod
    def validate_image(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        if len(v) > MAX_IMAGE_DATA_LEN:
            raise ValueError("image is too large (max ~3 MB)")
        if not DATA_IMAGE_RE.match(v):
            raise ValueError("image_data must be a valid base64 image data URL")
        return v

    @model_validator(mode="after")
    def require_content_or_image(self):
        if not self.content and not self.image_data:
            raise ValueError("note must contain text or an image")
        return self


class TopicNoteUpdate(BaseModel):
    content: str | None = None
    is_markdown: bool | None = None
    image_data: str | None = None

    @field_validator("content")
    @classmethod
    def clean_content(cls, v: str | None) -> str | None:
        if v is not None:
            return v.strip()
        return v

    @field_validator("image_data")
    @classmethod
    def validate_image(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        if len(v) > MAX_IMAGE_DATA_LEN:
            raise ValueError("image is too large (max ~3 MB)")
        if not DATA_IMAGE_RE.match(v):
            raise ValueError("image_data must be a valid base64 image data URL")
        return v


class TopicNoteRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    topic_id: int
    content: str
    is_markdown: bool
    image_data: str | None
    created_at: datetime
