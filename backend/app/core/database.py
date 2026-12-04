"""SQLAlchemy database engine, thread-safe session management, and base model."""

from contextlib import contextmanager
from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Declarative base for SQLAlchemy ORM models."""


def _build_engine():
    settings = get_settings()
    if settings.DATABASE_URL.startswith("sqlite"):
        eng = create_engine(
            settings.DATABASE_URL,
            connect_args={"check_same_thread": False, "timeout": 30},
            pool_pre_ping=True,
            future=True,
        )

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
            cursor.execute("PRAGMA busy_timeout=5000")
            cursor.close()

        return eng

    return create_engine(
        settings.DATABASE_URL,
        pool_size=settings.DB_POOL_SIZE,
        max_overflow=settings.DB_MAX_OVERFLOW,
        pool_pre_ping=True,
        future=True,
    )


engine = _build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def session_scope(factory: sessionmaker = SessionLocal) -> Generator[Session, None, None]:
    """Provide a transactional scope around a series of operations."""
    session = factory()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def upgrade_sqlite_audit_schema(target_engine) -> None:
    """Safely add missing queue/lease columns and indexes to an existing SQLite DB."""
    from sqlalchemy import inspect, text

    if target_engine.dialect.name != "sqlite":
        return

    inspector = inspect(target_engine)
    if "audit_records" not in inspector.get_table_names():
        return

    existing_cols = {col["name"] for col in inspector.get_columns("audit_records")}
    alter_statements = []
    added_updated_at = False

    if "processing_status" not in existing_cols:
        alter_statements.append(
            "ALTER TABLE audit_records ADD COLUMN processing_status VARCHAR(24) NOT NULL DEFAULT 'COMPLETED'"
        )
    if "job_id" not in existing_cols:
        alter_statements.append("ALTER TABLE audit_records ADD COLUMN job_id VARCHAR(128)")
    if "retry_count" not in existing_cols:
        alter_statements.append(
            "ALTER TABLE audit_records ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0"
        )
    if "claimed_at" not in existing_cols:
        alter_statements.append("ALTER TABLE audit_records ADD COLUMN claimed_at DATETIME")
    if "lease_expires_at" not in existing_cols:
        alter_statements.append("ALTER TABLE audit_records ADD COLUMN lease_expires_at DATETIME")
    if "claimed_by" not in existing_cols:
        alter_statements.append("ALTER TABLE audit_records ADD COLUMN claimed_by VARCHAR(128)")
    if "manual_retry_count" not in existing_cols:
        alter_statements.append(
            "ALTER TABLE audit_records ADD COLUMN manual_retry_count INTEGER NOT NULL DEFAULT 0"
        )
    if "error_message" not in existing_cols:
        alter_statements.append("ALTER TABLE audit_records ADD COLUMN error_message TEXT")
    if "updated_at" not in existing_cols:
        alter_statements.append("ALTER TABLE audit_records ADD COLUMN updated_at DATETIME")
        added_updated_at = True

    with target_engine.begin() as conn:
        for stmt in alter_statements:
            conn.execute(text(stmt))
        if added_updated_at:
            conn.execute(
                text(
                    "UPDATE audit_records SET updated_at = COALESCE(created_at, CURRENT_TIMESTAMP) "
                    "WHERE updated_at IS NULL"
                )
            )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_audit_records_processing_status "
                "ON audit_records (processing_status)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_audit_records_job_id "
                "ON audit_records (job_id)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_audit_records_lease_expires_at "
                "ON audit_records (lease_expires_at)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_audit_proc_lease "
                "ON audit_records (processing_status, lease_expires_at)"
            )
        )


def init_db() -> None:
    """Create tables if they do not exist and ensure queue/lease columns exist on legacy SQLite DBs."""
    from app.models import audit  # noqa: F401

    Base.metadata.create_all(bind=engine)
    upgrade_sqlite_audit_schema(engine)
