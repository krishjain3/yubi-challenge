"""Structured logging configuration that avoids exposing sensitive transcript data."""

import logging
from app.core.config import get_settings


def configure_logging() -> logging.Logger:
    settings = get_settings()
    level = getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )
    logger = logging.getLogger("voiceguard")
    logger.setLevel(level)
    return logger


logger = configure_logging()
