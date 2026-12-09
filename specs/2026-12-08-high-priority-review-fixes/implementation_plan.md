# Implementation Plan — High-Priority Review Fixes

## 1. Remove Legacy Public Assets & Dead `/api/kanjiset` Route

- **Files removed / moved**:
  - `git rm app/api/kanjiset/route.ts`
  - `git rm public/wordset-en-v1.json public/wordset-es-v1.json`
  - `git mv public/wordset-en.json data/wordset-en.json`
  - `git mv public/wordset-es.json data/wordset-es.json`
  - `git mv public/kanjiset-v1.json data/kanjiset-v1.json`
- **Files modified**:
  - `scripts/publish-wordsets.ts`: accept `(publicDir: string, sourceDir: string = publicDir)` and pass `(path.join(process.cwd(), "public"), path.join(process.cwd(), "data"))` when executed as CLI entrypoint.
  - `scripts/build-wordset.ts`: write `wordset-${WORDSET_LANG}.json` into `data/` instead of `public/`.
  - `scripts/build-kanjiset.ts`: read previous `kanjiset-v*.json` from `data/` and write new `kanjiset-v*.json` into `data/`.
  - `scripts/split-kanjiset.ts`: read `data/kanjiset-v1.json` and emit `public/kanji-n1..n5.json`.
  - `scripts/count-missing-prop.ts`: read `kanjiset-v*.json` from `data/`.
  - `.dockerignore`: add `specs`, `Claude outputs`, `public/wordset-*-v*.json`, and `public/reader`.
  - `docs/static-wordsets.md`: document `data/wordset-en.json` and `data/wordset-es.json` as build-time source payloads.
  - `src/lib/japanese/wordsets/__tests__/static-delivery.test.ts`: test separate `publicDir` and `sourceDir` directories and verify `publicDir` only receives hashed `wordsets/*` artifacts.
  - `src/lib/japanese/wordsets/__tests__/acquisition.test.ts`: read production datasets from `data/wordset-${lang}.json`.
  - `src/lib/japanese/kanji/__tests__/build-kanjiset.test.ts`: fixture reads/writes `data/kanjiset-v*.json`.
  - `e2e/tests/static-wordset-delivery.spec.ts`: verify `/api/kanjiset`, `/wordset-en.json`, `/wordset-es.json`, `/wordset-en-v1.json`, and `/wordset-es-v1.json` return `404` while `/wordsets/manifest.json` and `/kanji-n5.json` return `200`.

## 2. Harden `/api/log-performance` & `PerformanceMonitor`

- **Files created / modified**:
  - `src/lib/core/performance-log.ts`: strict interfaces (`PerformanceLogPayload`, `SanitizedPerformanceLog`), bounded body byte reader (`MAX_PERFORMANCE_LOG_BYTES = 4096`), payload validator & URL pathname resolver (`validatePerformanceLogPayload`, `resolveMetricPathname`), and bounded sliding/fixed-window rate limiter (`PerformanceRateLimiter`, 30 req / 60s, max 1000 tracked client keys with expired + oldest eviction).
  - `app/api/log-performance/route.ts`: enforce rate limiting (`429`), bounded body reading (`413`), JSON & schema validation (`400`), sanitized log emission preserving validated page pathname `url`, and `{ success: true, url }` (`200`).
  - `src/components/performance-monitor.tsx`: observe only `["longtask"]`, cap at 8 reports per page load with a 5000 ms cooldown, include `url: window.location.pathname`, and post via `navigator.sendBeacon` (JSON `Blob`) with `fetch(..., { keepalive: true })` fallback.
- **Tests added**:
  - `src/lib/core/__tests__/performance-log.test.ts`: unit tests covering valid payloads, URL preservation and `Referer`/`"/"` fallbacks, extra-property rejection, malformed JSON, oversized bodies (`413`), rate limiting and map eviction (`429`), and route `POST` handler responses (zero conditionals in tests).
  - `src/components/__tests__/performance-monitor.test.tsx`: React Testing Library tests verifying `"longtask"`-only observation, `window.location.pathname` payload inclusion, `sendBeacon` / `fetch` keepalive fallback, cooldown throttling, and per-session report cap.
  - `e2e/tests/performance-log.spec.ts`: Playwright E2E tests against production server verifying `200` + preserved `url`, `Referer` fallback, `400` on invalid schema/unknown fields, `413` on oversized payload, and `429` on rate-limit exhaustion.

## 3. Fix Kanji IndexedDB Connection Leaks & Early Transaction Resolution

- **Files modified**:
  - `src/lib/japanese/kanji/data.ts`: extract `runKanjiTransaction`, `readKanjiCache`, and `writeKanjiCache` so transactions resolve only on `tx.oncomplete`, reject on `req.onerror` / `tx.onerror` / `tx.onabort` / synchronous throws, and always call `db.close()` inside `finally`.
- **Tests added**:
  - `src/lib/japanese/kanji/__tests__/data.test.ts`: unit tests verifying `db.close()` on cache hit, cache miss, expired entry, `writeKanjiCache` waiting for `tx.oncomplete` rather than `req.onsuccess`, and `db.close()` on `req.onerror`, `tx.onerror`, `tx.onabort`, and synchronous `db.transaction` throws (zero conditionals in tests).
  - `e2e/tests/kanji.spec.ts`: E2E test verifying `/kanji` caches `kanji-level-n5` in IndexedDB across reloads without extra network fetches, closes all opened `IDBDatabase` handles, and allows an immediate unblocked `indexedDB.open("kana-words", 4)` upgrade probe.

## 4. Deterministic `bun run typecheck`

- **Files modified**:
  - `package.json`: update `"typecheck"` to `"rm -rf .next/types .next/dev/types && bun --bun next typegen && tsc --noEmit"`.
  - `next-env.d.ts`: align with `bun --bun next typegen` output so typegen produces zero working-tree diff.

## 5. Quality Gates & Atomic Commits

- Verify `bun run typecheck`, `bun run lint`, `bun run check:boundaries`, `bun run test:unit`, `bun run build`, and `bun run test:e2e` (`E2E_SKIP_BUILD=1` against freshly built production bundle).
- Create atomic Conventional Commits on `fix/high-priority-review-findings` without pushing or opening a PR.

## Validation Record

- `bun run typecheck`: passed (`rm -rf .next/types .next/dev/types && bun --bun next typegen && tsc --noEmit` — verified before build, with injected stale `.next/dev/types/validator.ts`, and after `bun run build`).
- `bun run lint`: passed (`0 errors, 5 pre-existing warnings, 0 new warnings`).
- `bun run check:boundaries`: passed (`Words feature boundaries pass.`).
- `bun run test:unit`: passed (`427 pass, 0 fail` across 38 files).
- `bun run build`: passed (`wordset:publish` + `next build` standalone production output).
- `E2E_SKIP_BUILD=1 bun run test:e2e`: passed (`78 passed` across the entire Playwright Chromium suite in 42.6s).
