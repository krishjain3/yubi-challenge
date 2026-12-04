# AI Assistance Audit Log

This log documents AI-assisted development during the VoiceGuard AI project, including genuine technical issues encountered and how they were diagnosed and resolved.

## 1. Python 3.14 Dependency Wheel Build Hang
- **Task**: Installing backend dependencies from `backend/requirements.txt` in Python 3.14.6.
- **Observation**: Initial pinned `pydantic==2.10.4` pulled `pydantic-core==2.27.2.tar.gz` (source tarball) because no prebuilt `cp314-win_amd64` wheel existed for that older version, causing pip to hang attempting a Rust source build.
- **Diagnosis & Fix**: Killed the stalled install, installed binary wheels using `--only-binary=:all:` (`pydantic==2.14.4`, `pydantic-core==2.50.5`, `fastapi==0.165.1`, `sqlalchemy==2.1.9`), and froze the verified working versions into `backend/requirements.txt`.

## 2. TypeScript `ImportMeta.env` Error in Vite Build
- **Task**: Compiling `frontend/src/services/api.ts` with `tsc && vite build`.
- **Observation**: `tsc` failed with `error TS2339: Property 'env' does not exist on type 'ImportMeta'` because `tsconfig.json` explicitly set `"types": ["vitest/globals", "@testing-library/jest-dom"]`, overriding Vite's ambient client types.
- **Diagnosis & Fix**: Added `frontend/src/vite-env.d.ts` with `/// <reference types="vite/client" />`, resolving the TypeScript error and producing a clean Vite production bundle.

## 3. Vitest External Test Directory Module Resolution
- **Task**: Running Vitest on `tests/frontend/App.test.tsx` from `frontend/`.
- **Observation**: Vitest failed first due to `server.fs.allow` blocking files outside `frontend/`, and after allowing `..`, failed to resolve `@testing-library/react` because Node module resolution walked up from `tests/frontend/` instead of `frontend/node_modules`.
- **Diagnosis & Fix**: Relocated the frontend test suite to `frontend/src/__tests__/App.test.tsx` and updated `vite.config.ts` `test.include`, resulting in all 3 frontend tests passing.
