# VoiceGuard AI — API Reference

Base URL: `http://localhost:8000` (or via Vite/Nginx `/api` proxy)

## Health
- `GET /api/health` — Returns service status, database connectivity, and active AI mode (`external_llm` or `local_contextual_fallback`).

## Conversation Ingestion & Analysis
- `POST /api/conversations/analyze` — Synchronously analyze and persist a single conversation JSON payload. Returns `422` on malformed/empty input.
- `POST /api/conversations/batch` — Synchronously analyze up to 2,000 conversations (`{"conversations": [...]}`) with bounded parallel concurrency.
- `POST /api/conversations/upload` — Synchronous multipart file upload for `.csv` or `.json` transcript files (max 10 MB).
- `POST /api/conversations/submit` — Asynchronously validate, save a `PENDING` record, and dispatch a single conversation via Redis Streams (with local `ThreadPoolTaskExecutor` fallback) (`202 Accepted`).
- `POST /api/conversations/upload-async` — Asynchronously validate and queue a `.csv` or `.json` file for non-blocking background processing (`202 Accepted`), returning `total_received`, `queued_count`, `duplicate_count`, `failed_count`, `jobs`, and `errors`.
- `POST /api/conversations/load-sample` — Idempotently loads the synthetic 16-conversation demonstration dataset.

## Background Job Status & Retries
- `GET /api/jobs/status` — Returns aggregated counts (`pending`, `processing`, `completed`, `failed`, `total`).
- `GET /api/audits/{conversation_id}/status` — Returns `{conversation_id, job_id, processing_status, retry_count, manual_retry_count, claimed_at, lease_expires_at, error_message, risk_level, updated_at}`.
- `POST /api/audits/{conversation_id}/retry` — Atomically re-queues a `FAILED` conversation (`409 Conflict` if `PROCESSING`, `PENDING`, or `COMPLETED`; `400 Bad Request` if `MAX_MANUAL_RETRIES` reached).
- `POST /api/jobs/recover-expired` — Resets `PROCESSING` jobs with expired leases back to `PENDING` and re-dispatches them.

## Audit Reports & Violations
- `GET /api/audits` — Paginated audit reports (`page`, `page_size`, `search`, `risk_level`, `status`, `processing_status`, `agent_id`, `category`).
- `GET /api/audits/{conversation_id}` — Full audit report including transcript, violations, deterministic rule findings, AI findings, and timing metadata.
- `GET /api/audits/export?format=csv|json` — Download filtered audit reports as CSV or JSON.
- `GET /api/violations` — Flattened violation search with `severity`, `category`, and `search` filters.

## Policies & Invariants
- `GET /api/policies` — List all deterministic invariant and policy rules.
- `PATCH /api/policies/{rule_id}` — Toggle or update non-critical policies. Attempting to disable a critical invariant (`is_critical=true`) returns `403 Forbidden`.

## Analytics & Performance
- `GET /api/analytics/overview` — Aggregated KPIs, trend series, risk distribution, category distribution, recent audits, and high-risk alerts.
- `GET /api/agents` — Per-agent compliance rates, violation counts, and average risk scores.
- `GET /api/analytics/performance` — Actual measured latency percentiles (`p50`, `p95`, `p99`), observed single-worker RPS, and recorded benchmark runs.
