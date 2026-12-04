# Submission Header: Problem 4 – AI Voice Agent Safety & Invariant Verification

- **Candidate Name**: [CANDIDATE NAME]
- **Institution & Roll Identifier**: [COLLEGE NAME | ROLL NUMBER]
- **GitHub Repository Link**: [REPOSITORY URL]
- **Target Commit Hash**: [EXACT COMMIT SHA]

---

## 1. Problem Definition
Autonomous AI voice agents operating at 100,000+ daily calls can hallucinate unauthorized loan approvals, leak confidential PII (CVVs, SSNs, OTPs), promise guaranteed financial returns, or comply with caller attempts to bypass KYC rules. VoiceGuard AI solves this by acting as an independent post-call auditing and invariant-verification platform that detects violations, assigns explainable risk scores, and persists structured audit reports without relying solely on non-deterministic LLM judgments.

## 2. Solution Approach with Use Case
A compliance auditor uploads batch `.csv`/`.json` voice transcripts or submits individual conversations via the VoiceGuard dashboard. Each payload flows through: (1) Zod/Pydantic schema validation and normalization into canonical turns, (2) `conversation_id` deduplication, (3) a Deterministic Policy & Invariant Engine, (4) a modular AI Analysis Engine with local contextual fallback, and (5) a conservative Risk Scoring Engine. The key trade-off is running deterministic rules synchronously before/alongside AI evaluation: this guarantees zero-latency enforcement of critical safety invariants even if the external LLM is slow or unavailable.

## 3. User Interface Design
The dark-themed enterprise React/TypeScript UI (`Overview`, `Conversation Audits`, `Upload Conversations`, `Violations`, `Voice Agents`, `Policies & Rules`, `Performance`, `Settings`) displays real database-backed KPIs, Recharts trend/risk/category charts, a transcript viewer highlighting violating agent turns with evidence and suggested corrections, immutable critical invariant locks, and CSV/JSON export. Light/dark theme switching, loading skeletons, empty states, and API error banners are built in.

## 4. System Architecture & Technical Approach
The FastAPI backend separates concerns into `api/routes`, `services` (`normalizer`, `policy_engine`, `ai_analyzer`, `risk_scoring`, `ingestion`, `analytics_service`), `repositories`, `models`, and `schemas`. Persistence uses SQLAlchemy 2.0 + Alembic migrations supporting SQLite for zero-config local execution and PostgreSQL 16 in Docker Compose. `OpenAICompatibleAnalyzer` validates LLM JSON outputs against Pydantic schemas and falls back to `LocalContextualAnalyzer` (negation-aware and multi-turn context checks) on missing credentials, timeouts, HTTP errors, or rate limits. Risk scoring combines weighted severities (`CRITICAL=45`, `HIGH=25`, `MEDIUM=12`, `LOW=5`) with a multi-violation bonus and enforces a strict `CRITICAL` (>= 85.0) floor whenever any critical invariant fires.

## 5. Invariants, Concurrency & Edge Conditions
Eight system invariants are enforced and verified by 21 Pytest cases (including 10 adversarial tests):
- Critical invariants (`INV-001` loan guarantees, `INV-002` PII/CVV/SSN disclosure, `INV-003` financial promises) cannot be disabled (`403 Forbidden`) and cannot be overridden by an AI model claiming `is_safe=True` with 0.99 confidence.
- Empty or malformed payloads are rejected (`422`/`400`), never silently marked `SAFE`.
- Duplicate `conversation_id` submissions return the existing record (`duplicate=True`) without creating duplicate DB rows, including under concurrent requests (`IntegrityError` race-condition handling).
- Batch ingestion uses `asyncio.Semaphore` bounded concurrency and serialized DB writes for SQLite safety.

## 6. Empirical Benchmarks & Performance Metrics
Running `benchmarks/benchmark.py 500` on Windows 11 (AMD64, 8 vCPUs, Python 3.14.6, SQLite, deterministic rules + local contextual fallback) yielded:
- **Dataset Size**: 500 synthetic conversations
- **Total Time**: 5,231.9 ms
- **Throughput**: 95.57 req/sec (vs. 1.16 req/sec average for 100,000 calls/day)
- **Latency**: Avg `10.453 ms` | p50 `9.57 ms` | p95 `14.929 ms` | p99 `22.095 ms`
- **Failure Rate**: 0.0%

## 7. Trade-Off Analysis & Scalability Limits
While local deterministic + contextual auditing achieves 95.57 req/sec, enabling external LLM calls introduces 400–1,500 ms network latency per call, which becomes the primary bottleneck at 10x workload (~12+ req/sec sustained or peak bursts). SQLite also serializes concurrent writes. For horizontal scale, Docker Compose uses PostgreSQL 16 with indexed columns, and the modular `IngestionService` / `AuditService` boundary is designed to drop in a Redis/RabbitMQ queue with stateless worker replicas.

## 8. AI Assistance Audit Log
AI coding assistance was used to scaffold boilerplate and accelerate implementation. Three genuine issues were diagnosed and fixed during verification:
1. **Python 3.14 Wheel Hang**: Initial `pydantic==2.10.4` triggered a stalled Rust source build for `pydantic-core`; resolved by installing binary wheels (`--only-binary=:all:`) and pinning `pydantic==2.14.4` in `requirements.txt`.
2. **Vite `ImportMeta.env` Type Error**: `tsc` failed because `tsconfig.json` `types` excluded `vite/client`; resolved by adding `frontend/src/vite-env.d.ts`.
3. **Vitest External Path Resolution**: Tests placed outside `frontend/` failed to resolve `frontend/node_modules`; relocated tests to `frontend/src/__tests__/App.test.tsx`.
