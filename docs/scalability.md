# VoiceGuard AI — Performance & Scalability

## Workload Context
- Target scale: **100,000 daily calls** ≈ **1.16 conversations/second** average (higher during peak business hours).

## Concurrency & Queue Architecture
- **Non-Blocking Async Ingestion**: `POST /api/conversations/submit` and `POST /api/conversations/upload-async` persist `PENDING` records and enqueue jobs to **Redis Streams** (`voiceguard:audit:stream`), with a configured local `ThreadPoolTaskExecutor` fallback when Redis is unavailable, returning `202 Accepted` immediately.
- **Atomic Lease Claiming & Crash Recovery**: `AuditJobWorker` claims jobs using a conditional SQL `UPDATE` (`WHERE processing_status = 'PENDING' OR (processing_status = 'PROCESSING' AND lease_expires_at < :now)`) with a unique `claimToken` and `JOB_LEASE_SECONDS` (default 90s). Active workers cannot lose ownership, expired leases from crashed workers are recovered by `LeaseRecoveryScheduler`, and stale completions are rejected via `claimed_by = :claimToken`.
- **Lock-Free AI Analysis**: `IngestionService` executes normalization, deterministic rules, and AI calls in parallel (`CompletableFuture` + `Semaphore`) without holding database transactions open during LLM HTTP I/O.
- **Database Pooling & Indexes**: HikariCP (`DB_POOL_SIZE=15`) over PostgreSQL 16 with composite indexes on `(risk_level, created_at)`, `(agent_id, risk_level)`, and `(processing_status, lease_expires_at)`.

## Bottlenecks & Future Improvements
- **External LLM Latency**: When `VOICEGUARD_LLM_API_KEY` is configured, per-call latency is governed by external LLM round-trips (typically 400–1,500 ms), requiring horizontal scaling of backend/worker instances.
- **Future Scaling**: Dead-letter stream alerting, distributed rate-limiting for external LLM providers, and PostgreSQL read replicas for heavy analytics queries.
