"use client"

import { useEffect } from "react"
import {
  isValidRelativePathname,
  MAX_PERFORMANCE_TEXT_LENGTH,
  type PerformanceLogPayload,
} from "@/lib/core/performance-log"

const PERFORMANCE_LOG_ENDPOINT = "/api/log-performance"
const LONG_TASK_THRESHOLD_MS = 50
const DEFAULT_MAX_REPORTS_PER_SESSION = 8
const DEFAULT_REPORT_COOLDOWN_MS = 5_000

export interface PerformanceMonitorProps {
  enabled?: boolean
  maxReports?: number
  cooldownMs?: number
}

function sendPerformancePayload(payload: PerformanceLogPayload): void {
  const serialized = JSON.stringify(payload)

  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    const blob = new Blob([serialized], { type: "application/json" })
    const queued = navigator.sendBeacon(PERFORMANCE_LOG_ENDPOINT, blob)
    if (queued) return
  }

  fetch(PERFORMANCE_LOG_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: serialized,
    keepalive: true,
  }).catch(() => {})
}

export function PerformanceMonitor({
  enabled = process.env.NODE_ENV === "production",
  maxReports = DEFAULT_MAX_REPORTS_PER_SESSION,
  cooldownMs = DEFAULT_REPORT_COOLDOWN_MS,
}: PerformanceMonitorProps = {}) {
  useEffect(() => {
    if (typeof window === "undefined" || !("PerformanceObserver" in window)) {
      return
    }

    const supportedTypes = PerformanceObserver.supportedEntryTypes
    if (Array.isArray(supportedTypes) && !supportedTypes.includes("longtask")) {
      return
    }

    let reportCount = 0
    let lastReportedAt = -Infinity

    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.entryType !== "longtask" || entry.duration <= LONG_TASK_THRESHOLD_MS) {
            continue
          }

          if (!enabled) {
            continue
          }

          const now = Date.now()
          if (now - lastReportedAt < cooldownMs) {
            continue
          }

          lastReportedAt = now
          reportCount += 1

          const currentPathname = window.location.pathname
          const payload: PerformanceLogPayload = {
            type: "long-task",
            duration: Math.round(entry.duration * 100) / 100,
            name: entry.name.slice(0, MAX_PERFORMANCE_TEXT_LENGTH),
            url: isValidRelativePathname(currentPathname) ? currentPathname : "/",
          }
          sendPerformancePayload(payload)

          if (reportCount >= maxReports) {
            observer.disconnect()
            break
          }
        }
      })

      observer.observe({ entryTypes: ["longtask"] })

      return () => observer.disconnect()
    } catch (error) {
      console.error("Failed to setup PerformanceObserver:", error)
      return undefined
    }
  }, [cooldownMs, enabled, maxReports])

  return null
}
