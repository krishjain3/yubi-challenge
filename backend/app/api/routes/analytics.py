"""Analytics, agent statistics, and performance benchmark endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.analytics_service import AnalyticsService

router = APIRouter(tags=["Analytics & Performance"])


@router.get("/api/analytics/overview")
def get_analytics_overview(db: Session = Depends(get_db)):
    return AnalyticsService(db).get_overview()


@router.get("/api/agents")
def get_agent_statistics(db: Session = Depends(get_db)):
    items = AnalyticsService(db).get_agent_stats()
    return {"items": items, "total": len(items)}


@router.get("/api/analytics/performance")
def get_performance_metrics(db: Session = Depends(get_db)):
    return AnalyticsService(db).get_performance_metrics()
