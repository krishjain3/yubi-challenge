# VoiceGuard AI — System Architecture

## 1. High-Level Design
VoiceGuard AI is an independent safety, compliance, and invariant verification platform for autonomous AI voice agents. Rather than acting as a chatbot, it audits conversation transcripts produced by voice agents and emits explainable, persisted audit reports.

## 2. Processing Flow
1. **Client Validation**: The React/TypeScript frontend validates file type (`.csv`/`.json`), file size (<= 10 MB), and single-conversation form inputs via Zod.
2. **Ingestion Layer (`app/services/ingestion.py` & `app/services/queue_service.py`)**:
   - **Synchronous Parallel Batch**: Uses `asyncio.Semaphore(BATCH_CONCURRENCY_LIMIT)` so normalization, deterministic rules, and async AI analysis run concurrently across tasks with **zero database locks held during AI I/O**. Each task opens an independent short-lived DB session only for the brief atomic commit (and handles `IntegrityError` race conditions cleanly).
   - **Asynchronous Background Queue (Celery + Redis)**: `POST /api/conversations/submit` and `POST /api/conversations/upload-async` persist `PENDING` records and dispatch Celery jobs (`app/workers/tasks.py`) to Redis. Workers atomically claim jobs with a time-bounded lease (`claimed_at`, `lease_expires_at`, `claimed_by`) via conditional SQL `UPDATE ... WHERE processing_status = 'PENDING' OR (processing_status = 'PROCESSING' AND lease_expires_at < now)`. Active workers cannot be preempted, expired leases from crashed workers are recovered (`POST /api/jobs/recover-expired`), and manual retries (`POST /api/audits/{id}/retry`) are restricted atomically to `FAILED` jobs (`409 Conflict` otherwise). When Redis is unavailable locally, `QueueService` falls back to `FastAPI BackgroundTasks`.
3. **Normalization (`app/services/normalizer.py`)**: Converts both single-turn (`customer_message`, `agent_response`) and multi-turn (`turns`) payloads into canonical `NormalizedConversation` objects. Rejects empty or malformed inputs (**Invariant 5**).
4. **Deduplication (`app/repositories/audit_repository.py`)**: Checks `conversation_id` uniqueness before analysis (**Invariant 7**).
5. **Deterministic Policy & Invariant Engine (`app/services/policy_engine.py`)**: Evaluates non-negotiable invariants (`INV-001`..`INV-003`) and configurable rules (`POL-004`..`POL-009`) independently of any AI model.
6. **Modular AI Analysis Engine (`app/services/ai_analyzer.py`)**:
   - Uses an OpenAI-compatible LLM when `VOICEGUARD_LLM_API_KEY` is configured, with strict `httpx` timeouts and Pydantic schema validation.
   - Automatically falls back to `LocalContextualAnalyzer` (`voiceguard-contextual-v2`), which performs clause-level semantic analysis (negation scope, conditional qualifiers, indirect loan/financial assurances, and customer-vs-agent attribution) when no key is set or when the external provider times out, rate-limits (429), or returns malformed JSON (**Invariant 8**).
7. **Risk Scoring Engine (`app/services/risk_scoring.py`)**: Merges deterministic and AI findings using conservative safety logic. Critical deterministic violations always enforce `CRITICAL` risk and a minimum score of `85.0` (**Invariant 4**).
8. **Persistence & Analytics**: Stores full audit reports, transcripts, rule findings, and AI findings in SQLite (local dev) or PostgreSQL (Docker/production), indexed by `conversation_id`, `agent_id`, `risk_level`, and `created_at`.

## 3. Limitations
- Initial version operates on text transcripts rather than raw audio streams (modular normalizer allows future ASR/event-stream adapters).
- Deterministic rules rely on curated regular expressions and structural checks; novel paraphrased violations require the external LLM tier for semantic recall.
- Not a certified legal or regulatory compliance system.
