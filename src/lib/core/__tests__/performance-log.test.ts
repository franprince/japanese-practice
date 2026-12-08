import { describe, expect, mock, test } from "bun:test"
import { createPerformanceLogPostHandler } from "../../../../app/api/log-performance/route"
import {
  extractClientRateLimitKey,
  MAX_PERFORMANCE_LOG_BYTES,
  PerformanceRateLimiter,
  readBoundedRequestBody,
  validatePerformanceLogPayload,
} from "../performance-log"

describe("validatePerformanceLogPayload", () => {
  test("preserves validated client pathname and constructs a sanitized log entry", () => {
    const result = validatePerformanceLogPayload(
      {
        type: "long-task",
        duration: 84.5,
        name: "self",
        url: "/words",
      },
      {
        referer: "http://127.0.0.1:3100/ignored",
        userAgent: "Mozilla/5.0 Test",
        now: 1700000000000,
      },
    )

    expect(result).toEqual({
      ok: true,
      entry: {
        type: "long-task",
        duration: 84.5,
        name: "self",
        url: "/words",
        userAgent: "Mozilla/5.0 Test",
        timestamp: 1700000000000,
      },
    })
  })

  test("falls back to the Referer header pathname when url is omitted", () => {
    const result = validatePerformanceLogPayload(
      {
        type: "inp",
        value: 220,
        eventType: "click",
        eventTarget: "button",
      },
      {
        referer: "http://127.0.0.1:3100/kanji?level=n5#top",
        userAgent: null,
        now: 1700000000001,
      },
    )

    expect(result).toEqual({
      ok: true,
      entry: {
        type: "inp",
        value: 220,
        eventType: "click",
        eventTarget: "button",
        url: "/kanji",
        userAgent: null,
        timestamp: 1700000000001,
      },
    })
  })

  test("falls back to root pathname when both url and Referer are absent", () => {
    const result = validatePerformanceLogPayload(
      { type: "interaction", duration: 40 },
      { now: 1700000000002 },
    )

    expect(result).toEqual({
      ok: true,
      entry: {
        type: "interaction",
        duration: 40,
        url: "/",
        userAgent: null,
        timestamp: 1700000000002,
      },
    })
  })

  test.each([
    ["null payload", null],
    ["array payload", []],
    ["unknown metric type", { type: "custom-metric", duration: 60 }],
    ["unexpected extra property", { type: "long-task", duration: 60, secret: "leaked" }],
    ["negative duration", { type: "long-task", duration: -1 }],
    ["excessive duration", { type: "long-task", duration: 600_001 }],
    ["non-numeric value", { type: "inp", value: "200" }],
    ["NaN duration", { type: "long-task", duration: Number.NaN }],
    ["absolute external url", { type: "long-task", duration: 60, url: "https://evil.example/path" }],
    ["protocol-relative url", { type: "long-task", duration: 60, url: "//evil.example/path" }],
    ["url with query string", { type: "long-task", duration: 60, url: "/words?token=secret" }],
    ["oversized name", { type: "long-task", duration: 60, name: "a".repeat(201) }],
    ["control character in eventTarget", { type: "interaction", eventTarget: "btn\nfake-log" }],
  ] as const)("rejects invalid payload: %s", (_label, payload) => {
    const result = validatePerformanceLogPayload(payload)
    expect(result.ok).toBe(false)
  })
})

describe("readBoundedRequestBody", () => {
  test("rejects oversized requests declared via Content-Length before reading stream", async () => {
    const unreadStream = new ReadableStream<Uint8Array>({
      pull() {
        throw new Error("Stream must not be read when Content-Length exceeds limit")
      },
    })
    const fakeServerRequest = {
      headers: new Headers({ "content-length": String(MAX_PERFORMANCE_LOG_BYTES + 1) }),
      body: unreadStream,
    } as unknown as Request

    const result = await readBoundedRequestBody(fakeServerRequest)
    expect(result).toEqual({
      ok: false,
      status: 413,
      error: "Payload too large",
    })
  })

  test("rejects streamed payloads exceeding the byte limit without Content-Length", async () => {
    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("x".repeat(2500)))
        controller.enqueue(encoder.encode("y".repeat(2000)))
        controller.close()
      },
    })
    const request = new Request("http://localhost/api/log-performance", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit)

    const result = await readBoundedRequestBody(request)
    expect(result).toEqual({
      ok: false,
      status: 413,
      error: "Payload too large",
    })
  })
})

describe("PerformanceRateLimiter", () => {
  test("enforces per-client window quota and resets after window expiry", () => {
    const limiter = new PerformanceRateLimiter({
      maxRequests: 2,
      windowMs: 60_000,
      maxClients: 4,
    })

    expect(limiter.check("203.0.113.10", 1_000)).toEqual({ allowed: true, retryAfterSeconds: 0 })
    expect(limiter.check("203.0.113.10", 2_000)).toEqual({ allowed: true, retryAfterSeconds: 0 })
    expect(limiter.check("203.0.113.10", 2_500)).toEqual({ allowed: false, retryAfterSeconds: 59 })
    expect(limiter.check("203.0.113.10", 61_001)).toEqual({ allowed: true, retryAfterSeconds: 0 })
  })

  test("caps tracked client map size by evicting expired and oldest entries", () => {
    const limiter = new PerformanceRateLimiter({
      maxRequests: 5,
      windowMs: 10_000,
      maxClients: 2,
    })

    limiter.check("198.51.100.1", 1_000)
    limiter.check("198.51.100.2", 2_000)
    limiter.check("198.51.100.3", 3_000)
    expect(limiter.size).toBe(2)

    limiter.check("198.51.100.4", 15_000)
    expect(limiter.size).toBe(1)
  })

  test("extracts first forwarded IP and falls back safely on malformed headers", () => {
    expect(
      extractClientRateLimitKey(new Headers({ "x-forwarded-for": "198.51.100.7, 10.0.0.1" })),
    ).toBe("198.51.100.7")
    expect(
      extractClientRateLimitKey(new Headers({ "x-real-ip": "203.0.113.9" })),
    ).toBe("203.0.113.9")
    expect(
      extractClientRateLimitKey(new Headers({ "x-forwarded-for": "invalid ip with spaces" })),
    ).toBe("anonymous")
  })
})

describe("POST /api/log-performance handler", () => {
  test("logs sanitized entry with preserved client url and returns 200", async () => {
    const warnSpy = mock(() => {})
    const originalWarn = console.warn
    console.warn = warnSpy

    try {
      const handler = createPerformanceLogPostHandler(new PerformanceRateLimiter())
      const request = new Request("http://localhost/api/log-performance", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": "UnitTestAgent/1.0",
        },
        body: JSON.stringify({
          type: "long-task",
          duration: 92,
          name: "self",
          url: "/dates",
        }),
      })

      const response = await handler(request)
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ success: true, url: "/dates" })
      expect(warnSpy).toHaveBeenCalledTimes(1)
      expect(warnSpy.mock.calls[0]).toMatchObject([
        "Long Task detected:",
        {
          type: "long-task",
          duration: 92,
          name: "self",
          url: "/dates",
          userAgent: "UnitTestAgent/1.0",
        },
      ])
    } finally {
      console.warn = originalWarn
    }
  })

  test("returns 400 for malformed JSON", async () => {
    const handler = createPerformanceLogPostHandler(new PerformanceRateLimiter())
    const response = await handler(
      new Request("http://localhost/api/log-performance", {
        method: "POST",
        body: "{bad-json",
      }),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      success: false,
      error: "Invalid JSON payload",
    })
  })

  test("returns 413 when body exceeds 4096 bytes", async () => {
    const handler = createPerformanceLogPostHandler(new PerformanceRateLimiter())
    const response = await handler(
      new Request("http://localhost/api/log-performance", {
        method: "POST",
        body: JSON.stringify({
          type: "long-task",
          duration: 80,
          name: "x".repeat(5000),
        }),
      }),
    )

    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({
      success: false,
      error: "Payload too large",
    })
  })

  test("returns 429 with Retry-After when client exceeds rate limit", async () => {
    const handler = createPerformanceLogPostHandler(
      new PerformanceRateLimiter({ maxRequests: 1, windowMs: 60_000 }),
    )
    const makeRequest = () =>
      new Request("http://localhost/api/log-performance", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.55" },
        body: JSON.stringify({ type: "long-task", duration: 75, url: "/numbers" }),
      })

    const first = await handler(makeRequest())
    expect(first.status).toBe(200)

    const second = await handler(makeRequest())
    expect(second.status).toBe(429)
    expect(Number(second.headers.get("retry-after"))).toBeGreaterThan(0)
  })
})
