import { describe, expect, it } from "bun:test"
import nextConfig from "../../../next.config.mjs"

const setNodeEnv = (value: string | undefined) => {
    const env = process.env as Record<string, string | undefined>
    if (value === undefined) delete env.NODE_ENV
    else env.NODE_ENV = value
}

describe("next.config.mjs security headers", () => {
    it("disables the X-Powered-By header", () => {
        expect(nextConfig.poweredByHeader).toBe(false)
    })

    it("configures baseline security headers on all routes while preserving static cache rules", async () => {
        const originalEnv = process.env.NODE_ENV
        setNodeEnv("production")
        try {
            expect(nextConfig.headers).toBeDefined()
            const rules = await nextConfig.headers!()
            const catchAll = rules.find(rule => rule.source === "/(.*)")
            expect(catchAll).toBeDefined()

            const headerMap = new Map(catchAll!.headers.map(h => [h.key, h.value]))
            expect(headerMap.get("X-Frame-Options")).toBe("DENY")
            expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff")
            expect(headerMap.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin")
            expect(headerMap.get("Permissions-Policy")).toBe(
                "camera=(), microphone=(), geolocation=(), interest-cohort=()",
            )

            const csp = headerMap.get("Content-Security-Policy") ?? ""
            expect(csp).toContain("default-src 'self'")
            expect(csp).toContain("frame-ancestors 'none'")
            expect(csp).toContain("base-uri 'self'")
            expect(csp).toContain("form-action 'self'")
            expect(csp).toContain("object-src 'none'")
            expect(csp).toContain("worker-src 'self' blob:")
            expect(csp).toContain(
                "img-src 'self' data: blob: https://i.scdn.co https://*.scdn.co https://*.spotifycdn.com",
            )
            expect(csp).toContain(
                "connect-src 'self' https://open.spotify.com https://va.vercel-scripts.com",
            )
            expect(csp).toContain("script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com")
            expect(csp).not.toContain("'unsafe-eval'")
            expect(csp).toContain("style-src 'self' 'unsafe-inline'")

            const sources = rules.map(rule => rule.source)
            expect(sources).toContain("/wordsets/:asset((?:en|es)(?:-mobile)?-[a-f0-9]{64}\\.json)")
            expect(sources).toContain("/wordsets/manifest.json")
            expect(sources).toContain("/kanji-n:level([1-5]).json")
        } finally {
            setNodeEnv(originalEnv)
        }
    })

    it("allows unsafe-eval in script-src only in development mode", async () => {
        const originalEnv = process.env.NODE_ENV
        setNodeEnv("development")
        try {
            expect(nextConfig.headers).toBeDefined()
            const rules = await nextConfig.headers!()
            const catchAll = rules.find(rule => rule.source === "/(.*)")
            const csp = catchAll?.headers.find(h => h.key === "Content-Security-Policy")?.value ?? ""
            expect(csp).toContain(
                "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://va.vercel-scripts.com",
            )
        } finally {
            setNodeEnv(originalEnv)
        }
    })
})
