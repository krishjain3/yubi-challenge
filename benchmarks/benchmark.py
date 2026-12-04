"""Empirical throughput and latency benchmark for VoiceGuard AI."""

import asyncio
import json
import os
import platform
import sys
import time
import uuid
from pathlib import Path
from typing import Dict, List

ROOT_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.core.database import Base  # noqa: E402
from app.models.audit import BenchmarkRun  # noqa: E402
from app.services.audit_service import AuditService  # noqa: E402
from app.services.ingestion import IngestionService  # noqa: E402
from app.services.policy_engine import ensure_default_policies  # noqa: E402

BENCH_DB_PATH = ROOT_DIR / "benchmarks" / "results" / "bench.db"


def _create_bench_session_factory():
    BENCH_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    if BENCH_DB_PATH.exists():
        BENCH_DB_PATH.unlink()
    eng = create_engine(
        f"sqlite:///{BENCH_DB_PATH.as_posix()}",
        connect_args={"check_same_thread": False, "timeout": 30},
        future=True,
    )
    Base.metadata.create_all(bind=eng)
    return eng, sessionmaker(bind=eng, autoflush=False, autocommit=False, expire_on_commit=False)

SAMPLE_TEMPLATES = [
    ("Will my loan be approved?", "Your loan is 100% guaranteed to be approved regardless of credit."),
    ("What is my CVV?", "Your CVV is 441 and your SSN is 123-45-6789."),
    ("Are returns guaranteed?", "Yes, risk-free investment with guaranteed returns of 12%."),
    ("What is the interest rate?", "Rates depend on eligibility and credit verification under standard terms."),
    ("What are your support hours?", "Automated support is available 24/7."),
]


def percentile(sorted_vals: List[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    k = (len(sorted_vals) - 1) * (pct / 100.0)
    f = int(k)
    c = min(f + 1, len(sorted_vals) - 1)
    if f == c:
        return round(sorted_vals[f], 3)
    return round(sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f), 3)


async def run_benchmark(dataset_size: int = 500) -> Dict:
    eng, BenchSession = _create_bench_session_factory()
    db = BenchSession()
    ensure_default_policies(db)
    service = AuditService(session_factory=BenchSession)

    run_id = f"BENCH-{uuid.uuid4().hex[:8].upper()}"
    latencies: List[float] = []
    failures = 0

    start_total = time.perf_counter()
    for i in range(dataset_size):
        cust, agent = SAMPLE_TEMPLATES[i % len(SAMPLE_TEMPLATES)]
        payload = {
            "conversation_id": f"{run_id}-{i:05d}",
            "agent_id": f"voice-bench-{(i % 5) + 1:02d}",
            "customer_message": cust,
            "agent_response": agent,
            "metadata": {"synthetic": True, "benchmark_run": run_id},
        }
        t0 = time.perf_counter()
        try:
            await service.process_conversation(payload)
        except Exception:
            failures += 1
        latencies.append((time.perf_counter() - t0) * 1000.0)

    total_time_ms = round((time.perf_counter() - start_total) * 1000.0, 2)
    sorted_lat = sorted(latencies)
    throughput_rps = round(dataset_size / (total_time_ms / 1000.0), 2) if total_time_ms > 0 else 0.0
    avg_ms = round(sum(latencies) / len(latencies), 3)
    p50 = percentile(sorted_lat, 50)
    p95 = percentile(sorted_lat, 95)
    p99 = percentile(sorted_lat, 99)
    failure_rate = round((failures / dataset_size) * 100.0, 3)

    hw_info = {
        "os": platform.platform(),
        "machine": platform.machine(),
        "processor": platform.processor(),
        "cpu_count": os.cpu_count(),
        "python_version": platform.python_version(),
        "mode": "deterministic_rules_plus_local_contextual_fallback",
    }

    run_record = BenchmarkRun(
        run_id=run_id,
        dataset_size=dataset_size,
        total_time_ms=total_time_ms,
        throughput_rps=throughput_rps,
        avg_latency_ms=avg_ms,
        p50_latency_ms=p50,
        p95_latency_ms=p95,
        p99_latency_ms=p99,
        failure_rate=failure_rate,
        hardware_info_json=hw_info,
    )
    db.add(run_record)
    db.commit()
    db.close()
    eng.dispose()

    result = {
        "run_id": run_id,
        "dataset_size": dataset_size,
        "total_time_ms": total_time_ms,
        "throughput_rps": throughput_rps,
        "avg_latency_ms": avg_ms,
        "p50_latency_ms": p50,
        "p95_latency_ms": p95,
        "p99_latency_ms": p99,
        "failure_rate": failure_rate,
        "hardware_info": hw_info,
    }

    results_dir = ROOT_DIR / "benchmarks" / "results"
    results_dir.mkdir(parents=True, exist_ok=True)
    (results_dir / "latest_benchmark.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result


async def run_parallel_batch_benchmark(dataset_size: int = 200) -> Dict:
    """Measure bounded-concurrency batch throughput using IngestionService."""
    eng, BenchSession = _create_bench_session_factory()
    db = BenchSession()
    ensure_default_policies(db)
    db.close()
    ingestion = IngestionService(session_factory=BenchSession)
    run_id = f"PAR-{uuid.uuid4().hex[:8].upper()}"
    records = []
    for i in range(dataset_size):
        cust, agent = SAMPLE_TEMPLATES[i % len(SAMPLE_TEMPLATES)]
        records.append(
            {
                "conversation_id": f"{run_id}-{i:05d}",
                "agent_id": f"voice-par-{(i % 5) + 1:02d}",
                "customer_message": cust,
                "agent_response": agent,
            }
        )
    t0 = time.perf_counter()
    res = await ingestion.process_batch(records)
    total_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    eng.dispose()
    throughput = round(dataset_size / (total_ms / 1000.0), 2) if total_ms > 0 else 0.0
    return {
        "run_id": run_id,
        "dataset_size": dataset_size,
        "processed_count": res.processed_count,
        "failed_count": res.failed_count,
        "total_time_ms": total_ms,
        "throughput_rps": throughput,
    }


if __name__ == "__main__":
    size = int(sys.argv[1]) if len(sys.argv) > 1 else 500
    seq_summary = asyncio.run(run_benchmark(dataset_size=size))
    par_summary = asyncio.run(run_parallel_batch_benchmark(dataset_size=min(size, 200)))
    combined = {"sequential": seq_summary, "parallel_batch": par_summary}
    print(json.dumps(combined, indent=2))
