# Submission Header: Problem 4 – AI Voice Agent Safety & Invariant Verification

- Candidate Name: Krish Jain
- Institution & Roll Identifier: VIT BHOPAL UNIVERSITY | 23BAI10748
- GitHub Repository Link: https://github.com/krishjain3/yubi-challenge.git
- Target Commit Hash: d708c21da022719164fb37f24d630fe0a222ddb3

---

## 1. Problem Definition
Autonomous AI voice agents handling 100,000+ daily calls can hallucinate unauthorized loan approvals, expose confidential PII (CVVs, SSNs, OTPs, card/account numbers), promise guaranteed financial returns, or comply with caller KYC bypass attempts. Relying solely on non-deterministic LLM judges is unsafe. **VoxSentinel** provides independent post-call auditing and deterministic invariant enforcement with persisted, explainable risk reports.

## 2. Solution Approach with Use Case
A compliance auditor submits a single conversation or uploads `.csv`/`.json` transcripts via VoxSentinel:
1. Validate and normalize payloads (`ConversationNormalizer`, `TranscriptFileParser`).
2. Deduplicate by `conversation_id`.
3. Evaluate deterministic invariants and policies (`DeterministicPolicyEngine`).
4. Run AI analysis (`LlmConversationAnalyzer`) with automatic `LocalContextualAnalyzer` fallback.
5. Compute conservative risk scores (`RiskScoringEngine`).
6. Persist structured `audit_records` in PostgreSQL via Flyway.
7. Inspect turn-level evidence and metrics in the React dashboard.

**Trade-off**: Running deterministic rules before/alongside AI guarantees critical invariants never depend on LLM availability or latency.

## 3. User Interface Design
The React 18 + TypeScript + Vite UI provides a dark-obsidian/emerald landing page (`/`) and matching dashboard (`/dashboard`):
- **Overview (`/dashboard`)**: KPI cards, pipeline counts, recent audits/violations, agent activity, and trend chart.
- **Audits (`/audits`, `/audits/:conversationId`)**: Search, filters, CSV/JSON export, failed-job retry, and turn-by-turn violation evidence.
- **Upload (`/upload`)**: Drag-and-drop batch CSV/JSON upload with async job polling and Quick Audit form.
- **Governance & Ops**: `/violations`, `/agents`, `/policies` (locked critical invariants), `/performance`, and `/settings`.

## 4. System Architecture & Technical Approach
**VoxSentinel** uses **Java 21 + Spring Boot 3.4.3** (`controller`, `ingestion`, `rules`, `ai`, `risk`, `audit`, `queue`, `worker`, `scheduler`, `analytics`, `repository`, `entity`, `dto`, `exception`), **Spring Data JPA + Hibernate + Flyway** (`V1__initial_schema.sql`), **PostgreSQL 16** (Docker) / **H2** (local/test), **Redis 7 Streams** with `ThreadPoolTaskExecutor` fallback, and a **React + Nginx** frontend orchestrated via `docker-compose.yml` and `make run`.

`DeterministicPolicyEngine` executes independently of `LlmConversationAnalyzer` (Java `HttpClient`) and `LocalContextualAnalyzer` (`voiceguard-contextual-java-v2`), ensuring LLM errors, timeouts, or optimistic verdicts never suppress critical safety breaches.

## 5. Invariants, Concurrency & Edge Conditions
- **Rules**: Immutable critical invariants (`INV-001`..`INV-003`, `403 Forbidden` on disable) and configurable policies (`POL-004`..`POL-009`).
- **Scoring Floor**: Any critical invariant forces `CRITICAL` risk (`>= 85.0`); AI cannot override deterministic rules.
- **Validation & Dedup**: Malformed/empty inputs fail (`400`/`422`), never `SAFE`; duplicate `conversation_id`s return `duplicate=true`.
- **Concurrency & Recovery**: `IngestionService` runs parallel `CompletableFuture` + `Semaphore` batches without holding DB locks during AI I/O. `AuditJobWorker` uses atomic SQL leases (`claimed_at`, `lease_expires_at`, `claimed_by`), `LeaseRecoveryScheduler` recovers expired leases, and retries are restricted to `FAILED` jobs (`409` otherwise). Multi-turn clause splitting includes negation/echo guards.

## 6. Empirical Benchmarks & Performance Metrics
Target reference workload is 100,000 daily calls (~`1.16 req/sec` average). `GET /api/analytics/performance` computes actual persisted `processing_duration_ms` (`avg`, `p50`, `p95`, `p99`, `observed_single_worker_rps`) and `benchmark_runs` from PostgreSQL/H2.

Because Docker and a live PostgreSQL/Redis runtime are unavailable in this verification environment, no synthetic benchmark numbers are reported here. Run the benchmark in the Docker evaluation environment to capture: OS, CPU, RAM, sample size, worker concurrency, AI mode (`LocalContextualAnalyzer` vs. external LLM), `p50`/`p95`/`p99` latency, and throughput (`req/sec`).

## 7. Trade-Off Analysis & Scalability Limits
At **10x workload** (~11.6 req/sec average, higher peak bursts), key bottlenecks are:
- **External LLM latency/rate limits**: 400–1,500 ms HTTP calls and provider quotas.
- **Redis Streams & workers**: Consumer concurrency and queue depth under bursts.
- **PostgreSQL & analytics**: Write contention, HikariCP pool size (`15`), and full-table `COUNT`/aggregation queries.

**Implemented**: Bounded async ingestion, Redis Streams + `ThreadPoolTaskExecutor` fallback, atomic SQL leases, composite indexes.
**Future Improvements**: Horizontal stateless worker replicas, Redis consumer-group scaling, queue backpressure/rate-limiting, PostgreSQL read replicas, and bounded LLM response caching.

## 8. AI Assistance Audit Log
**Tools Used**: Antigravity (Gemini) coding assistant for scaffolding/debugging; `LlmConversationAnalyzer` supports OpenAI-compatible models (`gpt-4o-mini`) with `LocalContextualAnalyzer` fallback.

1. **Vite `ImportMeta.env` Error**: `tsc` failed due to `tsconfig.json` `types` overriding Vite types. Added `frontend/src/vite-env.d.ts`; verified via `npm run build`.
2. **Vitest Path Resolution**: External test path failed module resolution. Moved tests to `frontend/src/__tests__/App.test.tsx`; verified via `npm test`.
3. **Async `jobId` Race & Normalization**: Post-dispatch `save` raced with workers and normalizer rejected `transcript`/local timestamps. Pre-persisted `jobId`, expanded `ConversationNormalizer`, surfaced UI errors; verified via `ApiIntegrationTest` and `App.test.tsx`.
4. **Multi-Turn Rule Coverage**: Narrow regexes missed later turns. Added clause-level `INV-001`/`POL-004` evaluation with negation guards; verified via `AiAndRulesTest`.
