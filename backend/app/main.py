"""FastAPI application entry point for VoiceGuard AI."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import analytics, audits, conversations, health, policies
from app.core.config import get_settings
from app.core.database import SessionLocal, init_db
from app.core.logging import logger
from app.services.policy_engine import ensure_default_policies


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        ensure_default_policies(db)
    finally:
        db.close()
    logger.info("VoiceGuard AI backend initialized.")
    yield


settings = get_settings()

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="AI Voice Agent Safety, Compliance & Invariant Verification Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_: Request, exc: Exception):
    logger.error("Unhandled server error: %s", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please check server logs."},
    )


app.include_router(health.router)
app.include_router(conversations.router)
app.include_router(audits.router)
app.include_router(policies.router)
app.include_router(analytics.router)
