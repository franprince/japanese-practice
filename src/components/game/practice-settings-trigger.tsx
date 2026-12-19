"use client"

import { memo } from "react"
import { Settings2 } from "lucide-react"
import { useI18n } from "@/lib/i18n"
import { Button } from "@/components/ui/button"

export const PracticeSettingsTrigger = memo(function PracticeSettingsTrigger({ onClick, onPreload }: { onClick: () => void; onPreload?: () => void }) {
  const { t } = useI18n()
  return <Button
    variant="outline"
    className="ink-button h-11 w-11 shrink-0 gap-2 rounded-xl px-0 sm:w-auto sm:px-3.5"
    onClick={onClick}
    onPointerEnter={onPreload}
    onPointerDown={onPreload}
    onFocus={onPreload}
    data-testid="settings-trigger"
  >
    <Settings2 className="size-4" aria-hidden="true" />
    <span className="sr-only sm:not-sr-only">{t("practice.settings")}</span>
  </Button>
})
