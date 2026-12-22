"""Stateless Streamable HTTP MCP server for Study Tracker.

Compatible with:
- claude.ai Custom Remote Connectors (paste https://<backend>/mcp/<token>)
- Claude Desktop / Claude Code / Cursor (URL + Authorization: Bearer <token> or token in path)

Implements MCP Streamable HTTP (2025-03-26 / 2025-06-18 / 2024-11-05) over
JSON-RPC 2.0 with read-only access scoped strictly to the authenticated user.
"""

from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.auth import bearer_scheme, resolve_mcp_user
from app.crud.topic_note import get_note_counts, get_notes
from app.database import get_db
from app.models.subject import Subject
from app.models.topic import Topic
from app.models.topic_note import TopicNote
from app.models.user import User

router = APIRouter(tags=["mcp"])

SUPPORTED_PROTOCOL_VERSIONS = {"2025-06-18", "2025-03-26", "2024-11-05"}
DEFAULT_PROTOCOL_VERSION = "2025-03-26"
MAX_IMAGES_PER_CALL = 6

DATA_URL_RE = re.compile(
    r"^data:(image/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$"
)

SERVER_INFO = {
    "name": "study-tracker",
    "version": "1.0.0",
}

SERVER_INSTRUCTIONS = (
    "This MCP server provides read-only access to the user's personal Study Tracker: "
    "subjects, topics with mastery percentages (0-100%), study notes (Markdown), and "
    "attached screenshots. When the user asks you to explain a topic, quiz them, or "
    "adapt to their level, call list_subjects or get_subject_knowledge first so you "
    "understand what they already mastered and build directly on their existing mental models."
)

READ_ONLY_ANNOTATIONS = {
    "readOnlyHint": True,
    "destructiveHint": False,
    "idempotentHint": True,
    "openWorldHint": False,
}

TOOLS: list[dict[str, Any]] = [
    {
        "name": "list_subjects",
        "description": (
            "List all subjects and topics in the user's Study Tracker along with mastery "
            "percentages (0-100%) and note counts. Call this first to discover subject/topic "
            "names and IDs."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
        "annotations": READ_ONLY_ANNOTATIONS,
    },
    {
        "name": "get_subject_knowledge",
        "description": (
            "Retrieve all topics, mastery levels, and study notes for a subject (e.g. "
            "'Cyber security'). Ideal for understanding the user's current level on a subject "
            "before explaining something new. Supports excluding specific topics by name."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "subject_name": {
                    "type": "string",
                    "description": (
                        "Subject name or partial case-insensitive match (e.g. 'cyber', "
                        "'Cyber security', 'ML')."
                    ),
                },
                "subject_id": {
                    "type": "integer",
                    "description": "Exact subject ID from list_subjects (optional if subject_name is given).",
                },
                "exclude_topics": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": (
                        "Optional list of topic name substrings to skip (case-insensitive), "
                        "e.g. ['wanna cry']."
                    ),
                },
                "include_images": {
                    "type": "boolean",
                    "description": (
                        "Whether to attach screenshots as MCP image blocks (default false to "
                        "keep responses compact; set true if you need to read text inside screenshots)."
                    ),
                    "default": False,
                },
            },
            "additionalProperties": False,
        },
        "annotations": READ_ONLY_ANNOTATIONS,
    },
    {
        "name": "get_topic_notes",
        "description": (
            "Get all study notes and attached screenshots for a single topic (matched by "
            "topic_id or case-insensitive topic_name). Screenshots are returned as image blocks "
            "by default so you can inspect diagrams and screenshot text."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "topic_id": {
                    "type": "integer",
                    "description": "Exact topic ID from list_subjects.",
                },
                "topic_name": {
                    "type": "string",
                    "description": "Topic name or partial case-insensitive match (e.g. 'TCP', 'портирование').",
                },
                "include_images": {
                    "type": "boolean",
                    "description": "Include attached screenshots as image blocks (default true, up to 6 images).",
                    "default": True,
                },
            },
            "additionalProperties": False,
        },
        "annotations": READ_ONLY_ANNOTATIONS,
    },
    {
        "name": "search_notes",
        "description": (
            "Search across all of the user's study notes by keyword (case-insensitive) to "
            "check whether the user has already studied a specific concept (e.g. 'NAT', "
            "'ARP', 'VPN', 'ACL', 'XSS')."
        ),
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Keyword or phrase to search in note text and topic names.",
                },
            },
            "required": ["query"],
            "additionalProperties": False,
        },
        "annotations": READ_ONLY_ANNOTATIONS,
    },
]


def _jsonrpc_result(req_id: Any, result: Any) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def _jsonrpc_error(req_id: Any, code: int, message: str) -> dict[str, Any]:
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": code, "message": message},
    }


def _parse_data_url(data_url: str | None) -> dict[str, str] | None:
    if not data_url:
        return None
    m = DATA_URL_RE.match(data_url.strip())
    if not m:
        return None
    mime_type = m.group(1)
    if mime_type == "image/jpg":
        mime_type = "image/jpeg"
    b64_data = re.sub(r"\s+", "", m.group(2))
    return {"type": "image", "data": b64_data, "mimeType": mime_type}


def _mastery_label(mastery: int) -> str:
    if mastery >= 80:
        return "Освоено"
    if mastery >= 50:
        return "Уверенно"
    if mastery >= 20:
        return "В процессе"
    return "Начало"


def _format_note_block(idx: int, note: TopicNote) -> str:
    ts = note.created_at.strftime("%Y-%m-%d %H:%M") if note.created_at else ""
    flags: list[str] = []
    if note.is_markdown:
        flags.append("MD")
    if note.image_data:
        flags.append("прикреплён скриншот")
    meta = f" ({', '.join(flags)})" if flags else ""
    header = f"#### Заметка #{idx} [{ts}]{meta}"
    body = note.content.strip() if note.content and note.content.strip() else "_[Только скриншот без текста]_"
    return f"{header}\n{body}"


def _load_user_subjects(db: Session, user_id: int) -> list[Subject]:
    stmt = (
        select(Subject)
        .options(selectinload(Subject.topics))
        .where(Subject.user_id == user_id)
        .order_by(Subject.name.asc(), Subject.id.asc())
    )
    return list(db.scalars(stmt))


def _tool_list_subjects(db: Session, user: User) -> dict[str, Any]:
    subjects = _load_user_subjects(db, user.id)
    counts = get_note_counts(db, user.id)

    if not subjects:
        return {
            "content": [{"type": "text", "text": "В Study Tracker пока нет предметов."}],
            "isError": False,
        }

    lines = [f"# Предметы и темы пользователя ({len(subjects)} шт.)\n"]
    for subj in subjects:
        topics = sorted(subj.topics, key=lambda t: (t.id))
        lines.append(f"## {subj.name} (subject_id={subj.id}, тем: {len(topics)})")
        if not topics:
            lines.append("- _(тем пока нет)_")
        for topic in topics:
            cnt = counts.get(topic.id, 0)
            lines.append(
                f"- **{topic.name}** (topic_id={topic.id}) — "
                f"{_mastery_label(topic.mastery)} {topic.mastery}% · конспектов: {cnt}"
            )
        lines.append("")

    return {
        "content": [{"type": "text", "text": "\n".join(lines).strip()}],
        "isError": False,
    }


def _tool_get_subject_knowledge(
    db: Session, user: User, args: dict[str, Any]
) -> dict[str, Any]:
    subject_id = args.get("subject_id")
    subject_name = (args.get("subject_name") or "").strip()
    exclude_raw = args.get("exclude_topics") or []
    exclude_terms = [str(x).strip().lower() for x in exclude_raw if str(x).strip()]
    include_images = bool(args.get("include_images", False))

    subjects = _load_user_subjects(db, user.id)
    target: Subject | None = None

    if subject_id is not None:
        target = next((s for s in subjects if s.id == int(subject_id)), None)
    elif subject_name:
        needle = subject_name.lower()
        target = next((s for s in subjects if s.name.lower() == needle), None)
        if target is None:
            target = next((s for s in subjects if needle in s.name.lower()), None)
    elif len(subjects) == 1:
        target = subjects[0]

    if target is None:
        available = ", ".join(f"{s.name} (id={s.id})" for s in subjects) or "нет предметов"
        return {
            "content": [
                {
                    "type": "text",
                    "text": f"Предмет не найден. Доступные предметы: {available}.",
                }
            ],
            "isError": True,
        }

    topics = sorted(target.topics, key=lambda t: t.id)
    lines = [f"# Конспекты и уровень знаний по предмету: {target.name}\n"]
    image_blocks: list[dict[str, str]] = []
    skipped_images = 0

    for topic in topics:
        if any(term in topic.name.lower() for term in exclude_terms):
            continue
        notes = get_notes(db, topic.id, user.id)
        lines.append(
            f"### Тема: {topic.name} (topic_id={topic.id}, "
            f"{_mastery_label(topic.mastery)} {topic.mastery}%, заметок: {len(notes)})"
        )
        if not notes:
            lines.append("_(конспектов пока нет)_\n")
            continue
        for idx, note in enumerate(notes, start=1):
            lines.append(_format_note_block(idx, note))
            lines.append("")
            if include_images and note.image_data:
                if len(image_blocks) < MAX_IMAGES_PER_CALL:
                    img = _parse_data_url(note.image_data)
                    if img:
                        image_blocks.append(img)
                else:
                    skipped_images += 1

    if skipped_images:
        lines.append(
            f"_(Ещё {skipped_images} скриншот(ов) опущено из-за лимита {MAX_IMAGES_PER_CALL} картинок на ответ; "
            "вызовите get_topic_notes для конкретной темы, чтобы посмотреть их.)_"
        )

    content: list[dict[str, Any]] = [{"type": "text", "text": "\n".join(lines).strip()}]
    content.extend(image_blocks)
    return {"content": content, "isError": False}


def _tool_get_topic_notes(
    db: Session, user: User, args: dict[str, Any]
) -> dict[str, Any]:
    topic_id = args.get("topic_id")
    topic_name = (args.get("topic_name") or "").strip()
    include_images = bool(args.get("include_images", True))

    stmt = (
        select(Topic)
        .options(selectinload(Topic.subject))
        .join(Subject)
        .where(Subject.user_id == user.id)
        .order_by(Topic.id.asc())
    )
    topics = list(db.scalars(stmt))

    target: Topic | None = None
    if topic_id is not None:
        target = next((t for t in topics if t.id == int(topic_id)), None)
    elif topic_name:
        needle = topic_name.lower()
        target = next((t for t in topics if t.name.lower() == needle), None)
        if target is None:
            target = next((t for t in topics if needle in t.name.lower()), None)

    if target is None:
        available = ", ".join(f"{t.name} (id={t.id})" for t in topics) or "нет тем"
        return {
            "content": [
                {"type": "text", "text": f"Тема не найдена. Доступные темы: {available}."}
            ],
            "isError": True,
        }

    notes = get_notes(db, target.id, user.id)
    lines = [
        f"# Конспекты темы: {target.name}",
        f"Предмет: {target.subject.name} · Освоение: {_mastery_label(target.mastery)} {target.mastery}% · Заметок: {len(notes)}\n",
    ]
    image_blocks: list[dict[str, str]] = []
    skipped_images = 0

    if not notes:
        lines.append("_(В этой теме пока нет конспектов.)_")
    else:
        for idx, note in enumerate(notes, start=1):
            lines.append(_format_note_block(idx, note))
            lines.append("")
            if include_images and note.image_data:
                if len(image_blocks) < MAX_IMAGES_PER_CALL:
                    img = _parse_data_url(note.image_data)
                    if img:
                        image_blocks.append(img)
                else:
                    skipped_images += 1

    if skipped_images:
        lines.append(f"_(Показаны первые {MAX_IMAGES_PER_CALL} скриншотов из {MAX_IMAGES_PER_CALL + skipped_images}.)_")

    content: list[dict[str, Any]] = [{"type": "text", "text": "\n".join(lines).strip()}]
    content.extend(image_blocks)
    return {"content": content, "isError": False}


def _tool_search_notes(db: Session, user: User, args: dict[str, Any]) -> dict[str, Any]:
    query = str(args.get("query") or "").strip()
    if not query:
        return {
            "content": [{"type": "text", "text": "Параметр query не может быть пустым."}],
            "isError": True,
        }

    needle = query.lower()
    stmt = (
        select(TopicNote)
        .options(selectinload(TopicNote.topic).selectinload(Topic.subject))
        .join(Topic)
        .join(Subject)
        .where(Subject.user_id == user.id)
        .order_by(TopicNote.created_at.desc(), TopicNote.id.desc())
    )
    all_notes = list(db.scalars(stmt))

    matches = [
        n
        for n in all_notes
        if needle in (n.content or "").lower()
        or needle in n.topic.name.lower()
        or needle in n.topic.subject.name.lower()
    ]

    if not matches:
        return {
            "content": [{"type": "text", "text": f"По запросу «{query}» совпадений в конспектах не найдено."}],
            "isError": False,
        }

    lines = [f"# Результаты поиска по запросу «{query}» ({len(matches)} шт.)\n"]
    for idx, note in enumerate(matches[:20], start=1):
        lines.append(
            f"### {idx}. {note.topic.subject.name} → {note.topic.name} ({note.topic.mastery}%)"
        )
        lines.append(note.content.strip() if note.content.strip() else "_[Только скриншот]_")
        if note.image_data:
            lines.append("_(прикреплён скриншот — вызови get_topic_notes, чтобы увидеть его)_")
        lines.append("")

    return {
        "content": [{"type": "text", "text": "\n".join(lines).strip()}],
        "isError": False,
    }


def _dispatch_rpc(
    payload: Any, db: Session, user: User
) -> dict[str, Any] | None:
    if not isinstance(payload, dict) or payload.get("jsonrpc") != "2.0":
        return _jsonrpc_error(None, -32600, "Invalid Request")

    method = payload.get("method")
    req_id = payload.get("id")
    has_id = "id" in payload
    params = payload.get("params") or {}

    if not isinstance(method, str):
        return _jsonrpc_error(req_id, -32600, "Invalid Request: missing method")

    # JSON-RPC notifications (no id) require no response body (HTTP 202 Accepted)
    if not has_id or method.startswith("notifications/"):
        return None

    if method == "initialize":
        client_ver = params.get("protocolVersion") if isinstance(params, dict) else None
        negotiated = (
            client_ver
            if isinstance(client_ver, str) and client_ver in SUPPORTED_PROTOCOL_VERSIONS
            else DEFAULT_PROTOCOL_VERSION
        )
        return _jsonrpc_result(
            req_id,
            {
                "protocolVersion": negotiated,
                "capabilities": {
                    "tools": {"listChanged": False},
                },
                "serverInfo": SERVER_INFO,
                "instructions": SERVER_INSTRUCTIONS,
            },
        )

    if method == "ping":
        return _jsonrpc_result(req_id, {})

    if method == "tools/list":
        return _jsonrpc_result(req_id, {"tools": TOOLS})

    if method == "resources/list":
        return _jsonrpc_result(req_id, {"resources": []})

    if method == "resources/templates/list":
        return _jsonrpc_result(req_id, {"resourceTemplates": []})

    if method == "prompts/list":
        return _jsonrpc_result(req_id, {"prompts": []})

    if method == "tools/call":
        if not isinstance(params, dict):
            return _jsonrpc_error(req_id, -32602, "Invalid params")
        tool_name = params.get("name")
        arguments = params.get("arguments") or {}
        if not isinstance(arguments, dict):
            return _jsonrpc_error(req_id, -32602, "Tool arguments must be an object")

        if tool_name == "list_subjects":
            return _jsonrpc_result(req_id, _tool_list_subjects(db, user))
        if tool_name == "get_subject_knowledge":
            return _jsonrpc_result(req_id, _tool_get_subject_knowledge(db, user, arguments))
        if tool_name == "get_topic_notes":
            return _jsonrpc_result(req_id, _tool_get_topic_notes(db, user, arguments))
        if tool_name == "search_notes":
            return _jsonrpc_result(req_id, _tool_search_notes(db, user, arguments))

        return _jsonrpc_error(req_id, -32601, f"Unknown tool: {tool_name}")

    return _jsonrpc_error(req_id, -32601, f"Method not found: {method}")


async def _handle_mcp_post(request: Request, db: Session, user: User) -> Response:
    try:
        body = await request.json()
    except Exception:
        return JSONResponse(_jsonrpc_error(None, -32700, "Parse error"), status_code=400)

    if isinstance(body, list):
        if not body:
            return JSONResponse(
                _jsonrpc_error(None, -32600, "Invalid Request: empty batch"),
                status_code=400,
            )
        responses = []
        for item in body:
            res = _dispatch_rpc(item, db, user)
            if res is not None:
                responses.append(res)
        if not responses:
            return Response(status_code=202)
        return JSONResponse(responses, status_code=200)

    res = _dispatch_rpc(body, db, user)
    if res is None:
        return Response(status_code=202)
    return JSONResponse(res, status_code=200)


# ---------- Token-in-URL routes (ideal for claude.ai Custom Connectors) ----------


@router.post("/mcp/{token}")
async def mcp_post_with_path_token(
    token: str,
    request: Request,
    db: Session = Depends(get_db),
):
    user = resolve_mcp_user(token, db)
    return await _handle_mcp_post(request, db, user)


@router.get("/mcp/{token}")
def mcp_get_with_path_token(token: str, db: Session = Depends(get_db)):
    resolve_mcp_user(token, db)
    return Response(status_code=405, headers={"Allow": "POST, DELETE, OPTIONS"})


@router.delete("/mcp/{token}")
def mcp_delete_with_path_token(token: str, db: Session = Depends(get_db)):
    resolve_mcp_user(token, db)
    return Response(status_code=204)


# ---------- Bearer header routes (ideal for Claude Code / Desktop / Cursor) ----------


@router.post("/mcp")
async def mcp_post_with_bearer(
    request: Request,
    credentials=Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    if credentials is None:
        raise HTTPException(status_code=401, detail="Missing MCP Bearer token")
    user = resolve_mcp_user(credentials.credentials, db)
    return await _handle_mcp_post(request, db, user)


@router.get("/mcp")
def mcp_get_with_bearer():
    return Response(status_code=405, headers={"Allow": "POST, DELETE, OPTIONS"})


@router.delete("/mcp")
def mcp_delete_with_bearer():
    return Response(status_code=204)
