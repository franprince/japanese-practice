import { afterEach, describe, expect, it } from "bun:test"
import { render, waitFor } from "@testing-library/react"
import type { toast } from "sonner"
import { I18nProvider } from "@/lib/i18n"
import type { WordsetEvent, WordSets } from "@/lib/japanese/wordsets"
import { useWordsetUpdate } from "../use-wordset-update"

afterEach(() => localStorage.clear())

interface ToastCall {
  title: string
  description?: string
  actionLabel?: string
  onAction?: () => void
}

interface PromiseToastCall {
  loading: string
  success: string
  error: string
}

function createMockNotify() {
  const toasts: ToastCall[] = []
  const promises: PromiseToastCall[] = []
  const fn = ((title: string, options?: { description?: string; action?: { label: string; onClick: () => void } }) => {
    toasts.push({
      title,
      description: options?.description,
      actionLabel: options?.action?.label,
      onAction: options?.action?.onClick,
    })
    return "toast-id"
  }) as unknown as typeof toast
  fn.promise = ((_promise: unknown, opts: PromiseToastCall) => {
    promises.push(opts)
    return "promise-id"
  }) as unknown as typeof toast.promise
  return { notify: fn, toasts, promises }
}

describe("useWordsetUpdate", () => {
  it("shows localized Spanish toasts and never claims automatic refresh after download", () => {
    let emit: ((event: WordsetEvent) => void) | undefined
    const { notify, toasts, promises } = createMockNotify()

    function Harness() {
      useWordsetUpdate({
        subscribe: (listener) => {
          emit = listener
          return () => { emit = undefined }
        },
        update: async () => ({ hiragana: [], katakana: [] } as unknown as WordSets),
        notify,
      })
      return null
    }

    render(
      <I18nProvider initialLang="es">
        <Harness />
      </I18nProvider>
    )

    emit?.({ type: "update-available", lang: "es" })
    expect(toasts).toHaveLength(1)
    expect(toasts[0]?.title).toBe("Actualización disponible")
    expect(toasts[0]?.description).toBe("Hay una nueva versión del diccionario disponible.")
    expect(toasts[0]?.actionLabel).toBe("Descargar")

    toasts[0]?.onAction?.()
    expect(promises).toHaveLength(1)
    expect(promises[0]?.loading).toBe("Descargando actualización...")
    expect(promises[0]?.success).toBe("Descarga completada. Haz clic en Actualizar para aplicar.")
    expect(promises[0]?.success).not.toContain("Refreshing...")
    expect(promises[0]?.error).toBe("Error al descargar la actualización")

    emit?.({ type: "updated", lang: "es" })
    expect(toasts).toHaveLength(2)
    expect(toasts[1]?.title).toBe("Nuevo contenido listo")
    expect(toasts[1]?.description).toBe("Actualiza para aplicar los cambios.")
    expect(toasts[1]?.actionLabel).toBe("Actualizar")
  })

  it("uses localized English post-download copy that invites manual refresh", async () => {
    let emit: ((event: WordsetEvent) => void) | undefined
    const { notify, toasts, promises } = createMockNotify()

    function Harness() {
      useWordsetUpdate({
        subscribe: (listener) => {
          emit = listener
          return () => { emit = undefined }
        },
        update: async () => ({ hiragana: [], katakana: [] } as unknown as WordSets),
        notify,
      })
      return null
    }

    render(
      <I18nProvider initialLang="en">
        <Harness />
      </I18nProvider>
    )

    emit?.({ type: "update-available", lang: "en" })
    toasts[0]?.onAction?.()
    await waitFor(() => expect(promises).toHaveLength(1))
    expect(promises[0]?.success).not.toContain("Refreshing...")
    expect(promises[0]?.success).toContain("Refresh")
  })

  it("defers loading sonner until update events and waits for toaster readiness before showing the first toast", async () => {
    let emit: ((event: WordsetEvent) => void) | undefined
    const { notify, toasts } = createMockNotify()
    let loadCount = 0
    let resolveToasterReady!: () => void
    const toasterReady = new Promise<void>((resolve) => {
      resolveToasterReady = resolve
    })
    let toastRequestedCount = 0

    function Harness() {
      useWordsetUpdate({
        subscribe: (listener) => {
          emit = listener
          return () => { emit = undefined }
        },
        update: async () => ({ hiragana: [], katakana: [] } as unknown as WordSets),
        loadToast: async () => {
          loadCount += 1
          return notify
        },
        onToastRequested: () => {
          toastRequestedCount += 1
          return toasterReady
        },
      })
      return null
    }

    render(
      <I18nProvider initialLang="en">
        <Harness />
      </I18nProvider>
    )

    emit?.({ type: "diagnostic", lang: "en", detail: "check" } as unknown as WordsetEvent)
    expect(loadCount).toBe(0)
    expect(toastRequestedCount).toBe(0)

    emit?.({ type: "update-available", lang: "en" })
    emit?.({ type: "updated", lang: "en" })
    expect(loadCount).toBe(1)
    expect(toastRequestedCount).toBe(2)
    expect(toasts).toHaveLength(0)

    resolveToasterReady()
    await waitFor(() => expect(toasts).toHaveLength(2))
    expect(toasts[0]?.title).toBe("Update Available")
    expect(toasts[1]?.title).toBe("New content ready")
  })

  it("applies a background starter-to-full tier upgrade without a refresh toast", () => {
    let emit: ((event: WordsetEvent) => void) | undefined
    const { notify, toasts, promises } = createMockNotify()

    function Harness() {
      useWordsetUpdate({
        subscribe: (listener) => {
          emit = listener
          return () => { emit = undefined }
        },
        notify,
      })
      return null
    }

    render(
      <I18nProvider initialLang="en">
        <Harness />
      </I18nProvider>
    )

    emit?.({ type: "tier-upgraded", lang: "en" })
    expect(toasts).toHaveLength(0)
    expect(promises).toHaveLength(0)
  })
})
