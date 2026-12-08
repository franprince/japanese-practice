import { NextResponse } from "next/server"
import {
  defaultPerformanceRateLimiter,
  extractClientRateLimitKey,
  MAX_PERFORMANCE_LOG_BYTES,
  PerformanceRateLimiter,
  readBoundedRequestBody,
  validatePerformanceLogPayload,
} from "@/lib/core/performance-log"

export function createPerformanceLogPostHandler(
  rateLimiter: PerformanceRateLimiter = defaultPerformanceRateLimiter,
) {
  return async function handlePerformanceLogPost(request: Request): Promise<NextResponse> {
    const clientKey = extractClientRateLimitKey(request.headers)
    const rateCheck = rateLimiter.check(clientKey)
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many requests" },
        {
          status: 429,
          headers: { "Retry-After": String(rateCheck.retryAfterSeconds) },
        },
      )
    }

    try {
      const bodyResult = await readBoundedRequestBody(request, MAX_PERFORMANCE_LOG_BYTES)
      if (!bodyResult.ok) {
        return NextResponse.json(
          { success: false, error: bodyResult.error },
          { status: bodyResult.status },
        )
      }

      let parsedPayload: unknown
      try {
        parsedPayload = JSON.parse(bodyResult.text)
      } catch {
        return NextResponse.json(
          { success: false, error: "Invalid JSON payload" },
          { status: 400 },
        )
      }

      const validation = validatePerformanceLogPayload(parsedPayload, {
        referer: request.headers.get("referer"),
        userAgent: request.headers.get("user-agent"),
      })
      if (!validation.ok) {
        return NextResponse.json(
          { success: false, error: validation.error },
          { status: 400 },
        )
      }

      const logEntry = validation.entry
      if (logEntry.type === "long-task" && logEntry.duration !== undefined && logEntry.duration > 50) {
        console.warn("Long Task detected:", logEntry)
      } else if (logEntry.type === "inp" && logEntry.value !== undefined && logEntry.value > 500) {
        console.warn("High INP detected:", logEntry)
      } else {
        console.log("Performance metric:", logEntry)
      }

      return NextResponse.json(
        { success: true, url: logEntry.url },
        { status: 200 },
      )
    } catch (error) {
      console.error("Failed to log performance metric:", error)
      return NextResponse.json(
        { success: false, error: "Internal server error" },
        { status: 500 },
      )
    }
  }
}

export const POST = createPerformanceLogPostHandler()
