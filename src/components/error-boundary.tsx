"use client"

import { Component, Fragment, type ErrorInfo, type ReactNode } from "react"
import { ErrorStateCard } from "@/components/error-state-card"

export interface ErrorBoundaryFallbackProps {
  error: Error
  reset: () => void
}

export interface ErrorBoundaryProps {
  children: ReactNode
  fallback?: ReactNode | ((props: ErrorBoundaryFallbackProps) => ReactNode)
  onError?: (error: Error, errorInfo: ErrorInfo) => void
  onReset?: () => void
}

interface ErrorBoundaryState {
  error: Error | null
  resetKey: number
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    error: null,
    resetKey: 0,
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error }
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo)
    this.props.onError?.(error, errorInfo)
  }

  reset = () => {
    this.props.onReset?.()
    this.setState((prev) => ({
      error: null,
      resetKey: prev.resetKey + 1,
    }))
  }

  override render() {
    const { error, resetKey } = this.state
    if (error) {
      const { fallback } = this.props
      if (typeof fallback === "function") {
        return fallback({ error, reset: this.reset })
      }
      if (fallback !== undefined) {
        return fallback
      }
      return (
        <ErrorStateCard
          isError
          kickerJa="エラー"
          kicker="Something went wrong"
          title="Something interrupted your practice."
          description="Your saved progress is safe. Try reloading this screen or return home to pick another exercise."
          retryLabel="Try again"
          onRetry={this.reset}
          homeLabel="Back to home"
          homeHref="/"
        />
      )
    }

    return <Fragment key={resetKey}>{this.props.children}</Fragment>
  }
}
