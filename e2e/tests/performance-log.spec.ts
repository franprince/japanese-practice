import { test, expect } from "@playwright/test"

test.describe("POST /api/log-performance", () => {
    test("preserves validated client page url instead of overwriting with route pathname", async ({ request }) => {
        const response = await request.post("/api/log-performance", {
            headers: { "x-forwarded-for": "198.51.100.10" },
            data: {
                type: "long-task",
                duration: 82.5,
                name: "self",
                url: "/words",
            },
        })

        expect(response.status()).toBe(200)
        expect(await response.json()).toEqual({
            success: true,
            url: "/words",
        })
    })

    test("falls back to Referer pathname when url is omitted", async ({ request }) => {
        const response = await request.post("/api/log-performance", {
            headers: {
                "x-forwarded-for": "198.51.100.11",
                referer: "http://127.0.0.1:3100/kanji?level=n5",
            },
            data: {
                type: "inp",
                value: 180,
                eventType: "click",
            },
        })

        expect(response.status()).toBe(200)
        expect(await response.json()).toEqual({
            success: true,
            url: "/kanji",
        })
    })

    test("rejects invalid schemas, unknown properties, and external urls with 400", async ({ request }) => {
        const unknownType = await request.post("/api/log-performance", {
            headers: { "x-forwarded-for": "198.51.100.12" },
            data: { type: "invalid-metric", duration: 60 },
        })
        expect(unknownType.status()).toBe(400)

        const extraField = await request.post("/api/log-performance", {
            headers: { "x-forwarded-for": "198.51.100.12" },
            data: { type: "long-task", duration: 60, injected: "disallowed" },
        })
        expect(extraField.status()).toBe(400)

        const externalUrl = await request.post("/api/log-performance", {
            headers: { "x-forwarded-for": "198.51.100.12" },
            data: { type: "long-task", duration: 60, url: "https://evil.example/page" },
        })
        expect(externalUrl.status()).toBe(400)
    })

    test("rejects payloads exceeding 4096 bytes with 413", async ({ request }) => {
        const response = await request.post("/api/log-performance", {
            headers: {
                "x-forwarded-for": "198.51.100.13",
                "content-type": "application/json",
            },
            data: JSON.stringify({
                type: "long-task",
                duration: 75,
                name: "x".repeat(5000),
            }),
        })

        expect(response.status()).toBe(413)
    })

    test("throttles excessive requests from a single client IP with 429", async ({ request }) => {
        for (let attempt = 0; attempt < 30; attempt += 1) {
            const okResponse = await request.post("/api/log-performance", {
                headers: { "x-forwarded-for": "198.51.100.99" },
                data: { type: "long-task", duration: 65, url: "/numbers" },
            })
            expect(okResponse.status()).toBe(200)
        }

        const throttled = await request.post("/api/log-performance", {
            headers: { "x-forwarded-for": "198.51.100.99" },
            data: { type: "long-task", duration: 65, url: "/numbers" },
        })
        expect(throttled.status()).toBe(429)
    })
})
