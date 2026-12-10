"""
Base de datos del sistema de webinars.

- Local: SQLite en disco (DB_PROVIDER=sqlite), cero configuración.
- Server: Postgres con esquema propio (DB_PROVIDER=postgres, DB_SCHEMA=webinars).

Es la misma convención que ATV Ops, de donde sale este módulo: una base, un esquema por
sistema. Acá el esquema es propio y no comparte nada con Ops.
"""

from pathlib import Path
import sqlite3

from decouple import config
from pony.orm import Database

db = Database()

_BACKEND_ROOT = Path(__file__).resolve().parent.parent

DB_PROVIDER = (config("DB_PROVIDER", default="sqlite") or "sqlite").lower().strip()
ES_POSTGRES = DB_PROVIDER in {"postgres", "postgresql"}
DB_SCHEMA = (config("DB_SCHEMA", default="webinars") or "webinars").strip()
DB_FILENAME_DEFAULT = "data/webinars.db"


def _bind_sqlite() -> None:
    filename = config("DB_FILENAME", default=DB_FILENAME_DEFAULT)
    if filename in {":memory:", ":sharedmemory:"}:
        db.bind(provider="sqlite", filename=filename, create_db=True)
        return

    path = Path(filename)
    if not path.is_absolute():
        path = _BACKEND_ROOT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    sqlite3.connect(path).close()

    db.bind(provider="sqlite", filename=str(path), create_db=True)


def _postgres_kwargs() -> dict:
    """Credenciales Postgres. Acepta DB_PASS o DB_PASSWORD."""
    kw = dict(
        user=config("DB_USER"),
        password=config("DB_PASS", default="") or config("DB_PASSWORD"),
        host=config("DB_HOST", default="localhost"),
        port=config("DB_PORT", default="5432", cast=int),
        database=config("DB_NAME"),
    )
    sslmode = (config("DB_SSLMODE", default="") or "").strip()
    if sslmode:
        kw["sslmode"] = sslmode
    return kw


def _ensure_schema() -> None:
    """El esquema tiene que existir antes de que Pony cree las tablas adentro."""
    import psycopg2

    kw = _postgres_kwargs()
    conn = psycopg2.connect(
        user=kw["user"],
        password=kw["password"],
        host=kw["host"],
        port=kw["port"],
        dbname=kw["database"],
        **({"sslmode": kw["sslmode"]} if "sslmode" in kw else {}),
    )
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(f'CREATE SCHEMA IF NOT EXISTS "{DB_SCHEMA}"')
    finally:
        conn.close()


def _bind_postgres() -> None:
    _ensure_schema()
    db.bind(provider="postgres", **_postgres_kwargs())


def init_db() -> None:
    import src.models  # noqa: F401 — registra entidades en `db`

    # Pony se ata una sola vez por proceso: una segunda llamada (los tests) no hace nada.
    if db.provider is not None:
        return

    if ES_POSTGRES:
        _bind_postgres()
    else:
        _bind_sqlite()

    if db.entities:
        db.generate_mapping(create_tables=True)
