# Tasks — High-Priority Review Fixes

- [x] Sync local `develop` with `origin/develop` and create `fix/high-priority-review-findings`.
- [x] Draft `spec.md`, `implementation_plan.md`, `tasks.md`, and update `specs/INDEX.md`.
- [x] Fix 1: Remove `/api/kanjiset`, delete obsolete `wordset-*-v1.json`, move build-time source datasets to `data/`, update scripts/docs/`.dockerignore`, and add unit + E2E tests.
- [x] Fix 2: Harden `/api/log-performance` and `PerformanceMonitor`, fix URL overwrite bug, and add unit + E2E tests.
- [x] Fix 3: Fix Kanji IndexedDB transaction durability and `db.close()` lifecycle, and add unit + E2E tests.
- [x] Fix 4: Make `bun run typecheck` deterministic against stale `.next` route validators.
- [x] Run full quality gates (`typecheck`, `lint`, `check:boundaries`, `test:unit`, `build`, `test:e2e`) and create atomic Conventional Commits.
