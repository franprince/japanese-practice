import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test"
import { render } from "@testing-library/react"
import { PerformanceMonitor } from "../performance-monitor"

interface FakeEntry {
  entryType: string
  duration: number
  name: string
  startTime: number
}

type ObserverCallback = (list: { getEntries: () => FakeEntry[] }) => void

let latestCallback: ObserverCallback | null = null
let observedOptions: PerformanceObserverInit[] = []
let disconnectCalls = 0

class FakePerformanceObserver {
  static supportedEntryTypes = ["longtask", "measure"]

  private readonly callback: ObserverCallback

  constructor(callback: ObserverCallback) {
    this.callback = callback
    latestCallback = callback
  }

  observe(options: PerformanceObserverInit): void {
    observedOptions.push(options)
  }

  disconnect(): void {
    disconnectCalls += 1
  }
}

const originalObserver = globalThis.PerformanceObserver
const originalFetch = globalThis.fetch
const originalSendBeacon = navigator.sendBeacon
const originalDateNow = Date.now

beforeEach(() => {
  latestCallback = null
  observedOptions = []
  disconnectCalls = 0
  globalThis.PerformanceObserver = FakePerformanceObserver as unknown as typeof PerformanceObserver
  window.location.href = "http://localhost/words"
})

afterEach(() => {
  globalThis.PerformanceObserver = originalObserver
  globalThis.fetch = originalFetch
  Object.defineProperty(navigator, "sendBeacon", {
    configurable: true,
    writable: true,
    value: originalSendBeacon,
  })
  Date.now = originalDateNow
})

describe("PerformanceMonitor", () => {
  test("observes only longtask entries and posts current pathname via sendBeacon", async () => {
    const beaconCalls: Array<{ url: string; bodyText: string }> = []
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: (url: string, data?: BodyInit | null) => {
        const blob = data as Blob
        beaconCalls.push({ url, bodyText: "" })
        void blob.text().then(text => {
          beaconCalls[beaconCalls.length - 1]!.bodyText = text
        })
        return true
      },
    })

    const { unmount } = render(<PerformanceMonitor enabled cooldownMs={1000} maxReports={3} />)

    expect(observedOptions).toEqual([{ entryTypes: ["longtask"] }])

    latestCallback!({
      getEntries: () => [
        { entryType: "measure", duration: 120, name: "ignored-measure", startTime: 10 },
        { entryType: "longtask", duration: 40, name: "short-task", startTime: 20 },
        { entryType: "longtask", duration: 88.25, name: "self", startTime: 30 },
      ],
    })

    await new Promise(resolve => setTimeout(resolve, 10))
    expect(beaconCalls).toHaveLength(1)
    expect(beaconCalls[0]!.url).toBe("/api/log-performance")
    expect(JSON.parse(beaconCalls[0]!.bodyText)).toEqual({
      type: "long-task",
      duration: 88.25,
      name: "self",
      url: "/words",
    })

    unmount()
    expect(disconnectCalls).toBe(1)
  })

  test("falls back to keepalive fetch and enforces cooldown and per-session cap", () => {
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: undefined,
    })

    let currentTime = 10_000
    Date.now = () => currentTime

    const fetchMock = mock(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ success: true })),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    window.location.href = "http://localhost/kanji"
    render(<PerformanceMonitor enabled cooldownMs={5_000} maxReports={2} />)

    latestCallback!({
      getEntries: () => [{ entryType: "longtask", duration: 75, name: "self", startTime: 1 }],
    })
    currentTime = 12_000
    latestCallback!({
      getEntries: () => [{ entryType: "longtask", duration: 90, name: "burst", startTime: 2 }],
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    currentTime = 16_000
    latestCallback!({
      getEntries: () => [
        { entryType: "longtask", duration: 95, name: "second", startTime: 3 },
        { entryType: "longtask", duration: 110, name: "over-cap", startTime: 4 },
      ],
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(disconnectCalls).toBe(1)
    expect(fetchMock.mock.calls[0]).toEqual([
      "/api/log-performance",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "long-task",
          duration: 75,
          name: "self",
          url: "/kanji",
        }),
        keepalive: true,
      },
    ])
  })
})
