# Remediate High-Priority Codebase Review Findings

Status: Approved for direct execution by user request (`fix/high-priority-review-findings` off `develop`).

## Problem Statement

Four high-priority issues were identified during the repository review on `develop`:

1. **~79.5 MB of Legacy/Unhashed Public Assets & Dead `/api/kanjiset` Route**:
   - `public/` tracks obsolete versioned copies (`public/wordset-en-v1.json`, `public/wordset-es-v1.json`, ~42.3 MB) alongside build-time source datasets (`public/wordset-en.json`, `public/wordset-es.json`, `public/kanjiset-v1.json`, ~37.2 MB). Because `Dockerfile` copies `/app/public` into the production runner image, ~79.5 MB of unhashed JSON is shipped and publicly exposed despite runtime wordsets being served from content-hashed `/wordsets/*` and Kanji from `/kanji-n1..n5.json`.
   - `app/api/kanjiset/route.ts` is an unused API endpoint scanning `public/` for `kanjiset-v*.json`.
   - `.dockerignore` lacks exclusions for `specs`, `Claude outputs`, `public/wordset-*-v*.json`, and `public/reader`.

2. **Unvalidated `/api/log-performance` Endpoint, URL Overwrite Bug, and Noisy `PerformanceMonitor`**:
   - `app/api/log-performance/route.ts` overwrites `data.url` with `request.nextUrl.pathname` (`"/api/log-performance"`), losing the actual page pathname where the metric occurred.
   - The endpoint parses unbounded request bodies without byte size limits, strict schema validation, property whitelisting, or per-client rate limiting.
   - `src/components/performance-monitor.tsx` observes both `"longtask"` and `"measure"`, omits `window.location.pathname`, and posts via `fetch` with no per-session cap or cooldown interval.

3. **Kanji IndexedDB Connection Leaks & Early Transaction Resolution**:
   - `readCache` and `writeCache` in `src/lib/japanese/kanji/data.ts` resolve on `req.onsuccess` rather than `tx.oncomplete`, omit `tx.onerror` and `tx.onabort` handlers, and never call `db.close()` after transactions finish or throw, leaking open `IDBDatabase` handles.

4. **Non-Deterministic `bun run typecheck` Against Stale `.next` Route Validators**:
   - `tsconfig.json` includes `.next/types/**/*.ts` and `.next/dev/types/**/*.ts`. Stale `validator.ts` files left behind from other branches break `tsc --noEmit` with `TS2307` missing-module errors unless cleaned and regenerated before typechecking.

## Goals & Acceptance Criteria

1. **Lean `public/` & Build Pipeline**:
   - Delete `app/api/kanjiset/route.ts` and remove `public/wordset-en-v1.json` and `public/wordset-es-v1.json`.
   - Move `wordset-en.json`, `wordset-es.json`, and `kanjiset-v1.json` from `public/` to `data/`.
   - Update `scripts/publish-wordsets.ts`, `scripts/build-wordset.ts`, `scripts/build-kanjiset.ts`, `scripts/split-kanjiset.ts`, `scripts/count-missing-prop.ts`, `docs/static-wordsets.md`, and unit tests (`static-delivery.test.ts`, `acquisition.test.ts`, `build-kanjiset.test.ts`) to read/write build-time source datasets from `data/`.
   - Update `.dockerignore` to exclude `specs`, `Claude outputs`, `public/wordset-*-v*.json`, and `public/reader`.
   - Production server returns `404` for `/api/kanjiset`, `/wordset-en.json`, `/wordset-es.json`, `/wordset-en-v1.json`, and `/wordset-es-v1.json`, while serving `/wordsets/manifest.json` and `/kanji-n5.json` with `200`.

2. **Remove Redundant Performance Telemetry**:
   - Delete `app/api/log-performance/route.ts`, `src/components/performance-monitor.tsx`, and its unmount from `app/layout.tsx` (`@vercel/speed-insights` and `@vercel/analytics` already handle production telemetry).
   - Verify `/api/log-performance` returns `404` in E2E.

3. **Durable, Leak-Free Kanji IndexedDB Cache**:
   - Settle Kanji IndexedDB transactions on `tx.oncomplete` (never resolving `writeKanjiCache` early on `req.onsuccess`), handling `req.onerror`, `tx.onerror`, `tx.onabort`, and synchronous `db.transaction` / request errors.
   - Guarantee `db.close()` in a `finally` block on every read hit, read miss, expired read, write completion, and error/abort path.
   - Verify in unit tests and Playwright E2E that `/kanji` caches level data in IndexedDB, closes connections, and does not block subsequent `indexedDB.open("kana-words", 4)` upgrades.

4. **Deterministic Typechecking**:
   - Update `"typecheck"` in `package.json` to clean `.next/types` and `.next/dev/types`, run `bun --bun next typegen`, and execute `tsc --noEmit`, keeping `next-env.d.ts` aligned with Next.js 16.3.8 output.

## Non-Goals

- Changing vocabulary or kanji dataset content, numeric dataset versions, or `DB_VERSION`.
- Adding external dependencies or third-party telemetry SDKs.
- Modifying untracked local user directories (`Claude outputs/`, `public/reader/`).
