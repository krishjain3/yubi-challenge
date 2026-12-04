# VoiceGuard AI — Performance & Scalability

## Workload Context
- Target scale: **100,000 daily calls** ≈ **1.16 conversations/second** average (higher during peak business hours, e.g., 5–15 req/sec).

## Empirical Benchmarks (`benchmarks/benchmark.py`)
Run:
```bash
backend/.venv/Scripts/python.exe benchmarks/benchmark.py 500
```
Measured on Windows 11 (AMD64, 8 vCPUs, Python 3.14.6, SQLite, deterministic rules + local contextual fallback):
- **Sequential (500 synthetic conversations)**:
  - Total Execution Time: **5,279.02 ms**
  - Throughput: **94.71 req/sec**
  - Latency: Avg **10.55 ms** | p50 **8.606 ms** | p95 **13.744 ms** | p99 **21.388 ms**
  - Failure Rate: **0.0%**
- **Parallel Batch (200 synthetic conversations, `BATCH_CONCURRENCY_LIMIT=10`)**:
  - Total Execution Time: **1,971.65 ms**
  - Throughput: **101.44 req/sec** (200/200 processed, 0 failed)

## Current Queue & Concurrency Architecture
- **Non-Blocking Async Ingestion**: `POST /api/conversations/submit` and `POST /api/conversations/upload-async` persist `PENDING` records and enqueue Celery jobs to **Redis**, returning `202 Accepted` immediately.
- **Stateless Celery Workers & Crash Recovery**: Multiple worker processes consume jobs with `worker_prefetch_multiplier=1`, `task_acks_late=True`, and atomic SQL lease claiming (`WHERE processing_status = 'PENDING' OR (processing_status = 'PROCESSING' AND lease_expires_at < now)`). Active workers retain ownership while their lease is valid, crashed workers' expired leases are recoverable, and stale completions are rejected via `claimed_by == claim_token`.
- **Lock-Free AI Analysis**: Synchronous batch processing (`IngestionService`) runs normalization, deterministic rules, and async AI calls concurrently without holding database locks during LLM HTTP I/O.

## Measured Limitations & Bottlenecks at 10x Workload
- **Measured vs. LLM Latency**: The 94–101 req/sec measurements reflect the local deterministic + contextual fallback pipeline. When an external LLM API is enabled, per-conversation latency is dominated by LLM network round-trips (typically 400–1,500 ms), requiring horizontal scaling of Celery worker replicas and bounded concurrency.
- **SQLite Write Serialization**: SQLite serializes concurrent writes; Docker/production configuration uses **PostgreSQL 16** with connection pooling (`DB_POOL_SIZE`, `DB_MAX_OVERFLOW`) and indexed columns (`conversation_id`, `agent_id`, `risk_level`, `processing_status`, `created_at`).
- **Future Scaling Improvements**: Dead-letter queue (DLQ) monitoring, rate-limit-aware LLM token-bucket throttling across workers, and read-replica routing for heavy analytics queries.
