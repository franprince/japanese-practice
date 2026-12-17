import { afterEach, describe, expect, it } from "bun:test"
import { recordConfirmation } from "../policy"

function withMockStorage(mock: Partial<Storage>, fn: () => void) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
  Object.defineProperty(globalThis, "localStorage", {
    value: mock,
    configurable: true,
    writable: true,
  })
  try {
    fn()
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original)
  }
}

afterEach(() => {
  localStorage.clear()
})

describe("recordConfirmation", () => {
  it("writes '1' when confirmed and removes the key when cleared", () => {
    recordConfirmation("es", true)
    expect(localStorage.getItem("wordset-confirmed-es")).toBe("1")

    recordConfirmation("es", false)
    expect(localStorage.getItem("wordset-confirmed-es")).toBeNull()
  })

  it("does not throw when localStorage.setItem throws", () => {
    let called = false
    withMockStorage(
      {
        setItem: () => {
          called = true
          throw new DOMException("Storage disabled", "SecurityError")
        },
      },
      () => {
        expect(() => recordConfirmation("en", true)).not.toThrow()
      },
    )
    expect(called).toBe(true)
  })

  it("does not throw when localStorage.removeItem throws", () => {
    let called = false
    withMockStorage(
      {
        removeItem: () => {
          called = true
          throw new DOMException("Storage disabled", "SecurityError")
        },
      },
      () => {
        expect(() => recordConfirmation("en", false)).not.toThrow()
      },
    )
    expect(called).toBe(true)
  })
})
