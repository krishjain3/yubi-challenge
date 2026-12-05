# VoiceGuard AI — System Architecture (Java 21 + Spring Boot)

## 1. Layered Architecture
VoiceGuard AI is structured as a modular Spring Boot 3.4 application (`com.voiceguard`) with constructor-based dependency injection and strict separation of concerns:
- **Controller Layer (`controller/`)**: Exposes REST APIs compatible with the React frontend (`/api/health`, `/api/conversations/*`, `/api/audits/*`, `/api/policies/*`, `/api/analytics/*`, `/api/jobs/*`).
- **Ingestion & Normalization (`ingestion/`)**: `TranscriptFileParser` (Apache Commons CSV + Jackson) and `ConversationNormalizer` validate single-turn and multi-turn payloads, rejecting malformed/empty records (**Invariant 5**). `IngestionService` runs parallel batch analysis via `CompletableFuture` + `Semaphore(batchConcurrencyLimit)` with **no DB locks held during AI I/O**.
- **Deterministic Policy Engine (`rules/`)**: `DeterministicPolicyEngine` enforces immutable critical invariants (`INV-001`..`INV-003`) and configurable rules (`POL-004`..`POL-009`) independently of any AI model.
- **Modular AI Layer (`ai/`)**: `ConversationAnalyzer` interface with `LlmConversationAnalyzer` (Java `HttpClient` calling OpenAI-compatible endpoints) and `LocalContextualAnalyzer` (clause-level pattern, negation, contrastive `but` splitting, and speaker attribution fallback).
- **Risk Scoring (`risk/`)**: `RiskScoringEngine` combines rule and AI findings conservatively, enforcing `CRITICAL` (`>= 85.0`) whenever a critical invariant fires (**Invariant 4**).
- **Queue, Worker & Lease Recovery (`queue/`, `worker/`, `scheduler/`)**:
  - `QueueService` persists `PENDING` records and publishes jobs to **Redis Streams** (`voiceguard:audit:stream`), falling back to `ThreadPoolTaskExecutor` if Redis is unavailable locally.
  - `RedisStreamConsumer` reads consumer group `voiceguard-workers` and dispatches to `AuditJobWorker`.
  - `AuditJobWorker` atomically claims `PENDING` jobs or recovers expired `PROCESSING` leases (`lease_expires_at < now`) via conditional SQL `UPDATE`, and guards completion with `claimed_by == claimToken`.
  - `LeaseRecoveryScheduler` (`@Scheduled`) periodically resets expired leases from crashed workers.
- **Persistence & Migrations (`entity/`, `repository/`, `db/migration/`)**: Spring Data JPA + Hibernate over PostgreSQL 16 (production/Docker) or H2 PostgreSQL-mode (dev/test), managed by Flyway (`V1__initial_schema.sql`).
