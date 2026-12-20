"""Lightweight keep-alive ping to prevent Supabase free-tier databases from pausing.

Runs a small read query against the configured PostgreSQL database.
Intended to be executed every 3 days via GitHub Actions (.github/workflows/keep-supabase-alive.yml)
or manually/via cron:

    python backend/scripts/keep_supabase_alive.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import psycopg2


def load_database_url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip()
    if url:
        return url

    env_path = Path(__file__).resolve().parent.parent / ".env"
    if env_path.exists():
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            if key.strip() == "DATABASE_URL":
                return value.strip().strip('"').strip("'")

    return ""


def normalize_url(url: str) -> str:
    if url.startswith("postgres://"):
        return "postgresql://" + url[len("postgres://") :]
    return url


def main() -> int:
    database_url = normalize_url(load_database_url())
    if not database_url:
        print(
            "ERROR: DATABASE_URL is not set. Add it to GitHub Actions Secrets "
            "or backend/.env.",
            file=sys.stderr,
        )
        return 1

    connect_kwargs: dict[str, object] = {"connect_timeout": 15}
    if "supabase" in database_url.lower() and "sslmode=" not in database_url.lower():
        connect_kwargs["sslmode"] = "require"

    try:
        with psycopg2.connect(database_url, **connect_kwargs) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1, NOW();")
                _, server_now = cur.fetchone()
                try:
                    cur.execute("SELECT COUNT(*) FROM users;")
                    user_count = cur.fetchone()[0]
                    print(
                        f"OK: database alive at {server_now} (users={user_count})"
                    )
                except psycopg2.Error:
                    conn.rollback()
                    print(f"OK: database alive at {server_now}")
        return 0
    except Exception as exc:
        print(f"ERROR: keep-alive query failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
