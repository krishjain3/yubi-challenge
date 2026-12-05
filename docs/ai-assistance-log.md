# AI Assistance Audit Log

This log documents AI-assisted development during the VoiceGuard AI project, including genuine technical issues encountered and how they were diagnosed and resolved.

## 1. TypeScript `ImportMeta.env` Error in Vite Build
- **Task**: Compiling `frontend/src/services/api.ts` with `tsc && vite build`.
- **Observation**: `tsc` failed with `error TS2339: Property 'env' does not exist on type 'ImportMeta'` because `tsconfig.json` explicitly set `"types": ["vitest/globals", "@testing-library/jest-dom"]`, overriding Vite's ambient client types.
- **Diagnosis & Fix**: Added `frontend/src/vite-env.d.ts` with `/// <reference types="vite/client" />`, resolving the TypeScript error and producing a clean Vite production bundle.

## 2. Vitest External Test Directory Module Resolution
- **Task**: Running Vitest on `tests/frontend/App.test.tsx` from `frontend/`.
- **Observation**: Vitest failed first due to `server.fs.allow` blocking files outside `frontend/`, and after allowing `..`, failed to resolve `@testing-library/react` because Node module resolution walked up from `tests/frontend/` instead of `frontend/node_modules`.
- **Diagnosis & Fix**: Relocated the frontend test suite to `frontend/src/__tests__/App.test.tsx` and updated `vite.config.ts` `test.include`.

## 3. Async Batch Upload `jobId` Race, Schema Normalization & Error Visibility
- **Task**: Debugging batch `.json` upload failures returning `Received: 1, Queued: 0, Failed: 1` without surfaced reasons.
- **Observation**: `QueueService.submitSingle` previously persisted `jobId` in a post-dispatch `save()` call that could race with `AuditJobWorker` claiming the record; `ConversationNormalizer` rejected `transcript`/`messages` aliases and local ISO timestamps without timezone offsets; and `UploadPage.tsx` omitted `asyncResult.errors` from the UI.
- **Diagnosis & Fix**: Generated and persisted `jobId` before dispatching to Redis Streams / `ThreadPoolTaskExecutor`, expanded `ConversationNormalizer` and `TranscriptFileParser` to support documented single-turn and multi-turn schemas while keeping strict validation, and updated `UploadPage.tsx` to display per-row async errors and live job status transitions.

## 4. Multi-Turn Deterministic Rule Coverage (`INV-001` & `POL-004`)
- **Task**: Resolving cases where AI analysis flagged unauthorized loan approval guarantees in multi-turn conversations while `DeterministicPolicyEngine` reported `0` breaches.
- **Observation**: `INV-001` and `POL-004` used narrow regexes that missed common guarantee phrasings and verification-unnecessary claims, and `ensureDefaultPolicies()` did not merge new default patterns into pre-existing `policy_rules` database rows.
- **Diagnosis & Fix**: Expanded `INV-001` and `POL-004` patterns, added clause-level evaluation across every agent turn with negation and customer-echo guards, and updated `ensureDefaultPolicies()` to merge newly added default patterns into existing rules.
