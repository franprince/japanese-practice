/** @type {import('next').NextConfig} */
const nextConfig = {
    output: "standalone",
    poweredByHeader: false,
    experimental: {
        turbopackChunking: {
            minChunkSize: 10000,
        },
    },
    // kuromoji (the reader's tokenizer) imports Node's "path" and zlibjs in the browser; swap in small shims there.
    turbopack: {
        resolveAlias: {
            path: { browser: "./src/features/reader/lib/shims/path.ts" },
            "zlibjs/bin/gunzip.min.js": { browser: "./src/features/reader/lib/shims/gunzip.ts" },
        },
    },
    // The reader was renamed to the text analyzer; keep old links and search results working.
    async redirects() {
        return [{ source: "/reader", destination: "/analyzer", permanent: true }]
    },
    async headers() {
        const isDev = process.env.NODE_ENV === "development"
        const scriptSrc = [
            "'self'",
            "'unsafe-inline'",
            ...(isDev ? ["'unsafe-eval'"] : []),
            "https://va.vercel-scripts.com",
        ].join(" ")
        const contentSecurityPolicy = [
            "default-src 'self'",
            "frame-ancestors 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "object-src 'none'",
            "worker-src 'self' blob:",
            "img-src 'self' data: blob: https://i.scdn.co https://*.scdn.co https://*.spotifycdn.com",
            "connect-src 'self' https://open.spotify.com https://va.vercel-scripts.com",
            `script-src ${scriptSrc}`,
            "style-src 'self' 'unsafe-inline'",
        ].join("; ")

        return [
            {
                source: "/(.*)",
                headers: [
                    { key: "X-Frame-Options", value: "DENY" },
                    { key: "X-Content-Type-Options", value: "nosniff" },
                    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                    {
                        key: "Permissions-Policy",
                        value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
                    },
                    { key: "Content-Security-Policy", value: contentSecurityPolicy },
                ],
            },
            {
                source: "/wordsets/:asset((?:en|es)(?:-mobile)?-[a-f0-9]{64}\\.json)",
                headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
            },
            {
                source: "/wordsets/manifest.json",
                headers: [{ key: "Cache-Control", value: "no-cache" }],
            },
            {
                source: "/kanji-n:level([1-5]).json",
                headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
            },
            {
                source: "/reader/dict/:file(.*\\.dat\\.gz)",
                headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }],
            },
            {
                source: "/reader/data/:file(.*\\.json)",
                headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
            },
            {
                source: "/fonts/:version/:slug/:file",
                headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
            },
            {
                source: "/fonts/:version/notebook-cjk-core.css",
                headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
            },
            {
                source: "/fonts/:version/notebook-cjk-extended.css",
                headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
            },
        ]
    },
};

export default nextConfig;
