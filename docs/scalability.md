# VoiceGuard AI — Performance & Scalability

## Workload Context
- Target scale: **100,000 daily calls** ≈ **1.16 conversations/second** average (higher during peak business hours, e.g., 5–15 req/sec).

## Empirical Benchmark (`benchmarks/benchmark.py`)
Run:
```bash
backend/.venv/Scripts/python.exe benchmarks/benchmark.py 500
```
Measured on Windows 11 (AMD64, 8 vCPUs, Python 3.14.6, SQLite, deterministic rules + local contextual fallback):
- **Dataset Size**: 500 conversations
- **Total Execution Time**: 5,231.9 ms
- **Throughput**: 95.57 req/sec
- **Average Latency**: 10.453 ms
- **p50 Latency**: 9.57 ms
- **p95 Latency**: 14.929 ms
- **p99 Latency**: 22.095 ms
- **Failure Rate**: 0.0%

## Theoretical Scalability & Bottlenecks at 10x Workload
- **Measured vs. Theoretical**: The 95.57 req/sec measurement is for the local deterministic + contextual fallback pipeline. When external LLM calls are enabled, per-conversation latency is dominated by LLM network round-trips (typically 400–1,500 ms), requiring async worker pools.
- **SQLite Write Lock**: SQLite serializes writes; Docker/production configuration uses **PostgreSQL 16** with indexed columns (`conversation_id`, `agent_id`, `risk_level`, `created_at`).
- **Next Scaling Steps**: Decouple HTTP ingestion from analysis via Redis/RabbitMQ queues and stateless worker replicas, and run external LLM calls only on conversations that pass deterministic pre-screening or require semantic deep-audit.
