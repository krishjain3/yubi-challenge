# Submission Header: VoxSentinel — AI Voice Agent Safety & Compliance Intelligence

- **Candidate Name**: Krish Jain
- **Institution & Roll Identifier**: VIT BHOPAL UNIVERSITY  | 23BAI10748
- **GitHub Repository Link**: https://github.com/krish-jain-bhopal/voiceguard-ai
- **Target Commit Hash**: c0126f9802a854442e05534b711e8a3c4fa87f29

---

## 1. Problem Definition
Autonomous AI voice agents operating at 100,000+ daily calls can hallucinate unauthorized loan approvals, leak confidential PII (CVVs, SSNs, OTPs), promise guaranteed financial returns, or comply with caller attempts to bypass KYC rules. **VoxSentinel** solves this by acting as an independent post-call auditing and invariant-verification platform that detects violations, assigns explainable risk scores, and persists structured audit reports without relying solely on non-deterministic LLM judgments.

## 2. Solution Approach with Use Case
A compliance auditor uploads batch `.csv`/`.json` voice transcripts or submits individual conversations via the VoxSentinel dashboard. Each payload flows through: (1) Zod (frontend) and Java/Jackson schema validation and normalization (`ConversationNormalizer`) into canonical turns, (2) `conversation_id` deduplication, (3) a Deterministic Policy & Invariant Engine (`DeterministicPolicyEngine`), (4) a modular AI Analysis Engine (`LlmConversationAnalyzer` with `LocalContextualAnalyzer` fallback), and (5) a conservative `RiskScoringEngine`. Running deterministic rules synchronously before/alongside AI evaluation guarantees consistent enforcement of critical safety invariants even if the external LLM is slow or unavailable.

## 3. User Interface Design
The React + TypeScript + Vite frontend features a full-screen dark-obsidian and emerald-green public landing page (`/`) and a matching enterprise dashboard (`/dashboard`, `/audits`, `/audits/:conversationId`, `/upload`, `/violations`, `/agents`, `/policies`, `/performance`, `/settings`). The dashboard displays database-backed KPIs, a Recharts audit/violation trend chart, a transcript inspection view highlighting violating agent turns with evidence and suggested corrections, immutable critical invariant locks, async batch upload progress with per-row error reporting, CSV/JSON export, and loading, empty, and error states.

## 4. System Architecture & Technical Approach
The **Java 21 + Spring Boot 3.4.3** backend separates concerns into `controller`, `ingestion`, `rules`, `ai`, `risk`, `audit`, `queue`, `worker`, `scheduler`, `analytics`, `repository`, `entity`, `dto`, and `exception`. Persistence uses **Spring Data JPA**, **Hibernate**, and **Flyway** (`V1__initial_schema.sql`), supporting **H2** (PostgreSQL compatibility mode) for local development and isolated tests, and **PostgreSQL 16** + **Redis 7 Streams** in Docker/production. Background processing dispatches jobs to Redis Streams (`RedisStreamConsumer` + `AuditJobWorker`) with a configured local `ThreadPoolTaskExecutor` fallback. `LlmConversationAnalyzer` (Java `HttpClient`) validates LLM JSON responses and falls back to `LocalContextualAnalyzer` (clause-level pattern, negation, and contrastive heuristics) on missing credentials, timeouts, HTTP errors, or rate limits. Risk scoring combines weighted severities (`CRITICAL=45`, `HIGH=25`, `MEDIUM=12`, `LOW=5`) and enforces a `CRITICAL` (>= 85.0) floor whenever any critical invariant fires.

## 5. Invariants, Concurrency & Edge Conditions
Critical invariants (`INV-001`..`INV-003`) cannot be disabled (`403 Forbidden`) or overridden by an AI model claiming `is_safe=true`. Empty/malformed payloads are rejected (`422`/`400`), never marked `SAFE`. Duplicate `conversation_id` submissions return `duplicate=true` without duplicate database rows. Synchronous batch ingestion runs parallel tasks via `CompletableFuture` + `Semaphore` without holding database locks during AI I/O. Asynchronous workers claim jobs atomically using time-bounded SQL leases (`claimed_at`, `lease_expires_at`, `claimed_by`) so active workers cannot lose ownership, crashed workers' expired leases are recovered by `LeaseRecoveryScheduler`, and manual retries are atomically restricted to `FAILED` jobs (`409 Conflict` otherwise).

## 6. Performance & Observability Metrics
Rather than hardcoding synthetic claims, `GET /api/analytics/performance` computes metrics directly from persisted `audit_records` (`processing_duration_ms`) and `benchmark_runs` in the database, reporting sample count, average latency, `p50`/`p95`/`p99` percentiles, observed single-worker throughput, and the 100,000 daily calls target reference (`1.16 req/sec` average).

## 7. Trade-Off Analysis & Scalability Limits
Local deterministic rule evaluation paired with `LocalContextualAnalyzer` executes in-process with minimal overhead, whereas enabling external LLM calls introduces network round-trip latency per call, making external LLM API latency and rate limits the primary bottleneck under sustained bursts. PostgreSQL 16 with HikariCP connection pooling and composite indexes handles concurrent audit writes, while Redis Streams enables asynchronous ingestion (`202 Accepted`) with stateless worker execution and a local `ThreadPoolTaskExecutor` fallback when Redis is unavailable.

## 8. AI Assistance Audit Log
AI coding assistance was used to scaffold components and accelerate verification. Key technical issues diagnosed and resolved in the current codebase include:
1. **Vite `ImportMeta.env` Type Error**: `tsc` failed because `tsconfig.json` `types` excluded `vite/client`; resolved by adding `frontend/src/vite-env.d.ts`.
2. **Vitest Module Resolution**: Tests placed outside `frontend/` failed to resolve `frontend/node_modules`; relocated tests to `frontend/src/__tests__/App.test.tsx`.
3. **Async Batch Upload `jobId` Race & Schema Normalization**: Pre-generated `jobId` before persisting `PENDING` records in `QueueService`, expanded `ConversationNormalizer` to support `turns`, `transcript`, `messages`, single-turn schemas, and ISO local timestamps, and surfaced per-row async errors on `UploadPage`.
4. **Multi-Turn Deterministic Rule Coverage**: Updated `DeterministicPolicyEngine` to evaluate every agent turn clause-by-clause with negation/echo guards and merge updated `INV-001` / `POL-004` patterns into existing policy rows.
