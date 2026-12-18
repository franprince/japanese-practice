import path from "node:path"
import { describe, expect, test } from "bun:test"
import { analyzeLiveRegions, checkLiveRegions } from "../../scripts/check-live-regions"

describe("Live-region static guard fixtures", () => {
  test("fails when a conditional role=alert wraps a native button", () => {
    const result = analyzeLiveRegions({
      files: {
        "src/components/example.tsx": `
          export function Example({ error, retry }: { error: boolean; retry: () => void }) {
            return (
              <div>
                {error && (
                  <div role="alert">
                    <p>Failed to load</p>
                    <button type="button" onClick={retry}>Retry</button>
                  </div>
                )}
              </div>
            )
          }
        `,
      },
    })
    expect(result).toContainEqual(
      expect.objectContaining({
        code: "live-region-wraps-interactive",
        severity: "error",
        file: "src/components/example.tsx",
      }),
    )
  })

  test("fails when an if-branch role=alert wraps a Button component or anchor link", () => {
    const result = analyzeLiveRegions({
      files: {
        "src/components/button-error.tsx": `
          export function ButtonError({ error, retry }: { error: boolean; retry: () => void }) {
            if (error) {
              return <div role="alert"><p>Oops</p><Button onClick={retry}>Retry</Button></div>
            }
            return null
          }
        `,
        "src/components/link-status.tsx": `
          export function LinkStatus({ active }: { active: boolean }) {
            return active ? <div role="status"><a href="https://example.com">Open</a></div> : null
          }
        `,
      },
    })
    const errors = result.filter(d => d.severity === "error")
    expect(errors).toHaveLength(2)
    expect(errors.map(d => d.file)).toEqual([
      "src/components/button-error.tsx",
      "src/components/link-status.tsx",
    ])
  })

  test("fails when a dynamic role={isError ? 'alert' : undefined} wraps interactive controls", () => {
    const result = analyzeLiveRegions({
      files: {
        "src/components/spotify-like.tsx": `
          export function Card({ isError, retry }: { isError: boolean; retry: () => void }) {
            return (
              <div role={isError ? "alert" : undefined}>
                <p>Status</p>
                <a href="https://open.spotify.com">Open</a>
                <button type="button" onClick={retry}>Retry</button>
              </div>
            )
          }
        `,
      },
    })
    expect(result).toContainEqual(
      expect.objectContaining({
        code: "live-region-wraps-interactive",
        severity: "error",
      }),
    )
  })

  test("warns on inline live regions outside src/components/ui/live-region.tsx without failing", () => {
    const result = analyzeLiveRegions({
      files: {
        "src/components/ui/live-region.tsx": `
          export function LiveAnnouncer() {
            return <div role="status" aria-live="polite" />
          }
        `,
        "src/components/inline-status.tsx": `
          export function InlineStatus() {
            return <p role="status">Loading...</p>
          }
        `,
        "src/components/inline-aria-live.tsx": `
          export function InlineAriaLive() {
            return <div aria-live="polite">Updated</div>
          }
        `,
      },
    })
    expect(result.filter(d => d.severity === "error")).toEqual([])
    expect(result.filter(d => d.severity === "warning").map(d => d.file)).toEqual([
      "src/components/inline-aria-live.tsx",
      "src/components/inline-status.tsx",
    ])
  })

  test("passes cleanly for components using root useAnnounce() with no inline live regions", () => {
    const result = analyzeLiveRegions({
      files: {
        "src/components/clean.tsx": `
          export function Clean({ error, retry }: { error: boolean; retry: () => void }) {
            if (error) {
              return (
                <div>
                  <p>Failed to load</p>
                  <button type="button" onClick={retry}>Retry</button>
                </div>
              )
            }
            return <p>Ready</p>
          }
        `,
      },
    })
    expect(result).toEqual([])
  })
})

test("real production codebase has zero conditional live regions wrapping interactive controls", () => {
  const repository = path.resolve(import.meta.dir, "../..")
  const errors = checkLiveRegions(repository).filter(d => d.severity === "error")
  expect(errors).toEqual([])
})
