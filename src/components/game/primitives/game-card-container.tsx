"use client"
import type { ReactNode } from "react"
import { cn } from "@/lib/core"
export function GameCardContainer({ feedback, children, className }: { feedback: "correct" | "incorrect" | null; children: ReactNode; className?: string }) {
  return <div data-game-card="" data-feedback={feedback ?? undefined} className={cn("ink-card relative p-3.5 sm:p-5", feedback === "correct" && "border-success", feedback === "incorrect" && "border-destructive", className)}>{children}</div>
}
