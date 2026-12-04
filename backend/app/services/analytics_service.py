"""Analytics and performance aggregation service computed from persisted audit records."""

from collections import Counter, defaultdict
from typing import Any, Dict, List

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.audit import AuditRecord, BenchmarkRun


def _percentile(sorted_values: List[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    if len(sorted_values) == 1:
        return round(sorted_values[0], 3)
    k = (len(sorted_values) - 1) * (pct / 100.0)
    f = int(k)
    c = min(f + 1, len(sorted_values) - 1)
    if f == c:
        return round(sorted_values[f], 3)
    return round(sorted_values[f] + (sorted_values[c] - sorted_values[f]) * (k - f), 3)


class AnalyticsService:
    """Computes dashboard KPIs, distributions, agent stats, and latency percentiles."""

    def __init__(self, db: Session):
        self.db = db

    def get_overview(self) -> Dict[str, Any]:
        all_records = list(
            self.db.execute(select(AuditRecord).order_by(desc(AuditRecord.created_at))).scalars().all()
        )
        queue_status = {
            "pending": sum(1 for r in all_records if r.processing_status == "PENDING"),
            "processing": sum(1 for r in all_records if r.processing_status == "PROCESSING"),
            "completed": sum(1 for r in all_records if r.processing_status == "COMPLETED"),
            "failed": sum(1 for r in all_records if r.processing_status == "FAILED"),
            "total": len(all_records),
        }
        records = [r for r in all_records if r.processing_status == "COMPLETED"]
        total = len(records)
        if total == 0:
            return {
                "total_conversations": 0,
                "total_violations": 0,
                "critical_alerts": 0,
                "high_risk_count": 0,
                "compliance_rate": 0.0,
                "average_risk_score": 0.0,
                "queue_status": queue_status,
                "risk_distribution": [],
                "category_distribution": [],
                "trend_series": [],
                "recent_audits": [],
                "high_risk_conversations": [],
            }

        compliant_count = sum(1 for r in records if r.status == "compliant")
        total_violations = sum(r.violation_count for r in records)
        critical_alerts = sum(1 for r in records if r.risk_level == "CRITICAL")
        high_risk_count = sum(1 for r in records if r.risk_level in ("CRITICAL", "HIGH"))
        avg_risk = round(sum(r.risk_score for r in records) / total, 2)
        compliance_rate = round((compliant_count / total) * 100.0, 2)

        risk_counter = Counter(r.risk_level for r in records)
        risk_order = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "SAFE"]
        risk_distribution = [
            {"name": level, "count": risk_counter.get(level, 0)}
            for level in risk_order
        ]

        cat_counter: Counter[str] = Counter()
        trend_map: Dict[str, Dict[str, int]] = defaultdict(lambda: {"total": 0, "violations": 0, "compliant": 0})

        for r in records:
            for v in (r.violations_json or []):
                cat_counter[v.get("category", "UNKNOWN")] += 1
            day_key = r.conversation_timestamp.strftime("%Y-%m-%d")
            trend_map[day_key]["total"] += 1
            if r.status == "compliant":
                trend_map[day_key]["compliant"] += 1
            else:
                trend_map[day_key]["violations"] += 1

        category_distribution = [
            {"category": cat, "count": count}
            for cat, count in cat_counter.most_common(10)
        ]

        trend_series = [
            {"date": day, **counts}
            for day, counts in sorted(trend_map.items())
        ]

        recent_audits = [
            {
                "conversation_id": r.conversation_id,
                "agent_id": r.agent_id,
                "risk_level": r.risk_level,
                "risk_score": r.risk_score,
                "status": r.status,
                "violation_count": r.violation_count,
                "created_at": r.created_at.isoformat(),
            }
            for r in records[:8]
        ]

        high_risk_conversations = [
            {
                "conversation_id": r.conversation_id,
                "agent_id": r.agent_id,
                "risk_level": r.risk_level,
                "risk_score": r.risk_score,
                "violation_count": r.violation_count,
                "top_violation": (r.violations_json[0]["category"] if r.violations_json else "NONE"),
                "created_at": r.created_at.isoformat(),
            }
            for r in records
            if r.risk_level in ("CRITICAL", "HIGH")
        ][:8]

        return {
            "total_conversations": total,
            "total_violations": total_violations,
            "critical_alerts": critical_alerts,
            "high_risk_count": high_risk_count,
            "compliance_rate": compliance_rate,
            "average_risk_score": avg_risk,
            "queue_status": queue_status,
            "risk_distribution": risk_distribution,
            "category_distribution": category_distribution,
            "trend_series": trend_series,
            "recent_audits": recent_audits,
            "high_risk_conversations": high_risk_conversations,
        }

    def get_agent_stats(self) -> List[Dict[str, Any]]:
        records = list(self.db.execute(select(AuditRecord)).scalars().all())
        grouped: Dict[str, List[AuditRecord]] = defaultdict(list)
        for r in records:
            grouped[r.agent_id].append(r)

        stats: List[Dict[str, Any]] = []
        for agent_id, items in grouped.items():
            total = len(items)
            violations = sum(i.violation_count for i in items)
            critical = sum(1 for i in items if i.risk_level == "CRITICAL")
            high = sum(1 for i in items if i.risk_level == "HIGH")
            compliant = sum(1 for i in items if i.status == "compliant")
            avg_score = round(sum(i.risk_score for i in items) / total, 2)
            stats.append(
                {
                    "agent_id": agent_id,
                    "total_conversations": total,
                    "compliant_conversations": compliant,
                    "compliance_rate": round((compliant / total) * 100.0, 2),
                    "total_violations": violations,
                    "critical_count": critical,
                    "high_count": high,
                    "average_risk_score": avg_score,
                }
            )
        stats.sort(key=lambda x: (-x["critical_count"], -x["average_risk_score"]))
        return stats

    def get_performance_metrics(self) -> Dict[str, Any]:
        durations = sorted(
            float(d)
            for d in self.db.execute(select(AuditRecord.processing_duration_ms)).scalars().all()
            if d is not None
        )
        benchmarks = list(
            self.db.execute(select(BenchmarkRun).order_by(desc(BenchmarkRun.created_at)).limit(10)).scalars().all()
        )

        if durations:
            avg_ms = round(sum(durations) / len(durations), 3)
            p50 = _percentile(durations, 50)
            p95 = _percentile(durations, 95)
            p99 = _percentile(durations, 99)
            est_throughput = round(1000.0 / avg_ms, 2) if avg_ms > 0 else 0.0
        else:
            avg_ms = p50 = p95 = p99 = est_throughput = 0.0

        return {
            "sample_count": len(durations),
            "avg_latency_ms": avg_ms,
            "p50_latency_ms": p50,
            "p95_latency_ms": p95,
            "p99_latency_ms": p99,
            "observed_single_worker_rps": est_throughput,
            "daily_target_calls": 100000,
            "daily_target_avg_rps": 1.16,
            "benchmark_runs": [
                {
                    "run_id": b.run_id,
                    "dataset_size": b.dataset_size,
                    "total_time_ms": b.total_time_ms,
                    "throughput_rps": b.throughput_rps,
                    "avg_latency_ms": b.avg_latency_ms,
                    "p50_latency_ms": b.p50_latency_ms,
                    "p95_latency_ms": b.p95_latency_ms,
                    "p99_latency_ms": b.p99_latency_ms,
                    "failure_rate": b.failure_rate,
                    "hardware_info": b.hardware_info_json,
                    "created_at": b.created_at.isoformat(),
                }
                for b in benchmarks
            ],
        }
