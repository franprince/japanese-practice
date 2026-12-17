"use client"

import { useEffect } from "react"
import { DefaultErrorStateCard } from "@/components/error-state-card"

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return <DefaultErrorStateCard showHeader onRetry={reset} />
}
