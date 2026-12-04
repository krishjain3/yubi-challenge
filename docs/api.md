# VoiceGuard AI — API Reference

Base URL: `http://localhost:8000` (or via Vite/Nginx `/api` proxy)

## Health
- `GET /api/health` — Returns service status, database connectivity, and active AI mode (`external_llm` or `local_contextual_fallback`).

## Conversation Ingestion & Analysis
- `POST /api/conversations/analyze` — Analyze and persist a single single-turn or multi-turn conversation JSON payload. Returns `422` on malformed/empty input.
- `POST /api/conversations/batch` — Analyze up to 2,000 conversations (`{"conversations": [...]}`) with bounded concurrency.
- `POST /api/conversations/upload` — Multipart file upload for `.csv` or `.json` transcript files (max 10 MB).
- `POST /api/conversations/load-sample` — Idempotently loads the synthetic 16-conversation demonstration dataset.

## Audit Reports & Violations
- `GET /api/audits` — Paginated audit reports (`page`, `page_size`, `search`, `risk_level`, `status`, `agent_id`, `category`).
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
