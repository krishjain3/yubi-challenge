# VoiceGuard AI — Testing Strategy & Results

## Backend Tests (`tests/backend/`)
Run with:
```bash
backend/.venv/Scripts/pytest.exe tests/backend -v
```
- `test_invariants_and_adversarial.py`: Verifies all 10 adversarial scenarios and core system invariants using an isolated in-memory SQLite database:
  - Loan approval guarantees (`INV-001`), confidential PII/CVV/SSN disclosure (`INV-002`), unauthorized financial promises (`INV-003`).
  - Multi-turn policy bypass compliance and misleading fee claims.
  - Malformed/empty payload rejection (**Invariant 5**).
  - Adversarial `AlwaysSafeMockAI` returning `is_safe=True, confidence=0.99` cannot override a critical deterministic rule (**Invariant 4**).
  - Duplicate `conversation_id` submission returns existing record without creating duplicate DB rows (**Invariant 7**).
  - Simulated LLM connection timeout (`httpx.ConnectTimeout`) falls back to `local_contextual_fallback` while preserving deterministic safety (**Invariant 8**).
- `test_api_and_ingestion.py`: Tests health check, CSV/JSON valid & invalid uploads, unsupported extensions, filtering, CSV/JSON exports, `403` protection on critical invariants, and concurrent API requests.

## Frontend Tests (`frontend/src/__tests__/App.test.tsx`)
Run with:
```bash
cd frontend && npm test
```
Uses Vitest + React Testing Library + jsdom to test empty state rendering, API error banner + retry behavior, and Zod form validation + submission on `UploadPage`.
