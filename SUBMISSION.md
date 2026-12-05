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
The **Java 21 + Spring Boot 3.4** backend separates concerns into `controller`, `ingestion`, `rules`, `ai`, `risk`, `audit`, `queue`, `worker`, `scheduler`, `analytics`, `repository`, `entity`, `dto`, and `exception`. Persistence uses Spring Data JPA + Hibernate + Flyway (`V1__initial_schema.sql`) supporting H2 (PostgreSQL mode) locally and PostgreSQL 16 + Redis 7 Streams in Docker Compose. `LlmConversationAnalyzer` (Java `HttpClient`) validates LLM JSON and falls back to `LocalContextualAnalyzer` (clause-level pattern/negation/contrastive heuristics) on missing credentials, timeouts, HTTP errors, or rate limits. Risk scoring combines weighted severities (`CRITICAL=45`, `HIGH=25`, `MEDIUM=12`, `LOW=5`) and enforces a `CRITICAL` (>= 85.0) floor whenever any critical invariant fires.

## 5. Invariants, Concurrency & Edge Conditions
Critical invariants (`INV-001`..`INV-003`) cannot be disabled (`403 Forbidden`) or overridden by an AI model claiming `is_safe=True`. Empty/malformed payloads are rejected (`422`/`400`), never marked `SAFE`. Duplicate `conversation_id` submissions return `duplicate=True` without duplicate DB rows. Batch ingestion runs parallel tasks via `CompletableFuture` + `Semaphore` without holding DB locks during AI I/O. Background workers claim jobs atomically using time-bounded SQL leases (`claimed_at`, `lease_expires_at`, `claimed_by`) so active workers cannot lose ownership, crashed workers' expired leases are recovered by `LeaseRecoveryScheduler`, and manual retries are atomically restricted to `FAILED` jobs (`409 Conflict` otherwise).

## 6. Empirical Benchmarks & Performance Metrics
Running `benchmarks/benchmark.py 500` on Windows 11 (AMD64, 8 vCPUs, Python 3.14.6, SQLite, deterministic rules + local contextual fallback) yielded:
- **Sequential (500 synthetic conversations)**: 5,279.02 ms total | **94.71 req/sec** | Avg `10.55 ms` | p50 `8.606 ms` | p95 `13.744 ms` | p99 `21.388 ms` | `0.0%` failures.
- **Parallel Batch (200 synthetic conversations, concurrency=10)**: 1,971.65 ms total | **101.44 req/sec** | `200/200` processed, `0` failed.

## 7. Trade-Off Analysis & Scalability Limits
While local deterministic + contextual auditing achieves 95.57 req/sec, enabling external LLM calls introduces 400–1,500 ms network latency per call, which becomes the primary bottleneck at 10x workload (~12+ req/sec sustained or peak bursts). SQLite also serializes concurrent writes. For horizontal scale, Docker Compose uses PostgreSQL 16 with indexed columns, and the modular `IngestionService` / `AuditService` boundary is designed to drop in a Redis/RabbitMQ queue with stateless worker replicas.

## 8. AI Assistance Audit Log
AI coding assistance was used to scaffold boilerplate and accelerate implementation. Three genuine issues were diagnosed and fixed during verification:
1. **Python 3.14 Wheel Hang**: Initial `pydantic==2.10.4` triggered a stalled Rust source build for `pydantic-core`; resolved by installing binary wheels (`--only-binary=:all:`) and pinning `pydantic==2.14.4` in `requirements.txt`.
2. **Vite `ImportMeta.env` Type Error**: `tsc` failed because `tsconfig.json` `types` excluded `vite/client`; resolved by adding `frontend/src/vite-env.d.ts`.
3. **Vitest External Path Resolution**: Tests placed outside `frontend/` failed to resolve `frontend/node_modules`; relocated tests to `frontend/src/__tests__/App.test.tsx`.
