# VoiceGuard AI — Testing Strategy & Suite Overview

## Backend Tests (`backend/src/test/java/com/voiceguard/`)
Run with JUnit 5 and Spring Boot Test (`@ActiveProfiles("test")`, using H2 in PostgreSQL compatibility mode and Flyway migrations):
```powershell
cd backend
.\mvnw.cmd test
```
On Unix/macOS:
```bash
cd backend && ./mvnw test
```

- **`AiAndRulesTest.java`**:
  - Loan approval guarantee detection (`LocalContextualAnalyzer`), negated statement guards, and mixed disclaimer/promise handling.
  - Customer vs. agent speaker attribution and multi-turn conflicting statements.
  - Multi-turn deterministic rule evaluation (`DeterministicPolicyEngine`) verifying `INV-001` and `POL-004` across later agent turns with preserved evidence, severity, and suggested corrections.
  - Critical deterministic rule non-override by an AI model returning `isSafe=true` (`RiskScoringEngine`).
  - Simulated LLM timeout (`TimeoutException`) fallback to `local_contextual_fallback` (`LlmConversationAnalyzer`).
  - Malformed/empty payload rejection (`ConversationValidationException`).

- **`ApiIntegrationTest.java`** (`MockMvc`):
  - Health (`GET /api/health`) and policy endpoints (`403 Forbidden` when disabling critical invariant `INV-001`, `200 OK` for configurable policies).
  - Synchronous single analysis (`POST /api/conversations/analyze`), malformed input (`422`), CSV upload (`POST /api/conversations/upload`), and async single submit (`POST /api/conversations/submit`).
  - Async batch upload (`POST /api/conversations/upload-async`) covering single-turn JSON, `turns`-array JSON, `transcript`-based JSON with local ISO timestamps, CSV uploads with valid/invalid rows, background worker completion (`PENDING` → `COMPLETED`), duplicate `conversation_id` handling, and malformed JSON (`400 Bad Request`).
  - Audit export (`GET /api/audits/export?format=csv`), overview/performance analytics, job status, agents, violations, and audit detail inspection (`GET /api/audits/{conversationId}`).

- **`ConcurrencyAndQueueTest.java`**:
  - Parallel batch analysis (`IngestionService`) executing concurrent AI calls via `CompletableFuture` + `Semaphore` without holding DB locks.
  - Atomic worker job claiming (`AuditJobWorker`) preventing two workers from processing the same `PENDING` conversation simultaneously.
  - Active lease protection, expired lease recovery (`QueueService.recoverExpiredJobs`), transient failure auto-retry and permanent `FAILED` marking, and invalid manual retry guards (`409 Conflict` when `PROCESSING`/`COMPLETED`).

## Frontend Tests (`frontend/src/__tests__/App.test.tsx`)
Run with Vitest, React Testing Library, and jsdom:
```bash
cd frontend && npm test -- --run
```
- `LandingPage`: Verifies full-screen hero headline, workflow steps, feature sections, and `/dashboard` CTAs.
- `OverviewPage`: Verifies empty state + synthetic dataset action, `Processing Pipeline` queue counts, and API error banner + retry behavior.
- `UploadPage`: Verifies Zod single-conversation form validation + submission and async batch upload counts (`Received`, `Queued`, `Failed`) with per-row error display.
- `AuditsPage`: Verifies `Retry` button visibility exclusively for `FAILED` jobs and retry API error handling.
