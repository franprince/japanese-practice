import { afterEach, describe, expect, it } from "bun:test"
import {
  isBoolean,
  isPlainObject,
  isStringArray,
  isStringRecord,
  readJson,
  removeKey,
  writeJson,
  writeRaw,
} from "../safe-storage"

afterEach(() => {
  localStorage.clear()
})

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

describe("safe-storage", () => {
  describe("readJson", () => {
    it("returns parsed value when valid", () => {
      localStorage.setItem("test-obj", JSON.stringify({ a: "1", b: "2" }))
      expect(readJson("test-obj", {}, isStringRecord)).toEqual({ a: "1", b: "2" })
    })

    it("returns fallback when key is missing", () => {
      expect(readJson("missing-key", { default: true }, isPlainObject)).toEqual({ default: true })
    })

    it("rejects 'null', '{}', arrays where objects are expected, and malformed JSON without throwing", () => {
      const isFlagObject = (value: unknown): value is { enabled: boolean } =>
        isPlainObject(value) && typeof value.enabled === "boolean"
      const fallback = { enabled: true }

      for (const raw of ["null", "{}", "[]", '["enabled"]', "{bad-json", "123", '"hello"']) {
        localStorage.setItem("test-flags", raw)
        expect(readJson("test-flags", fallback, isFlagObject)).toEqual(fallback)
      }
    })

    it("always rejects JSON 'null' even if validator is permissive", () => {
      localStorage.setItem("test-null", "null")
      const permissive = (_value: unknown): _value is unknown => true
      expect(readJson("test-null", "fallback", permissive)).toBe("fallback")
    })

    it("removes corrupted key only when removeOnInvalid is true", () => {
      localStorage.setItem("corrupt-keep", "{not-json")
      expect(readJson("corrupt-keep", false, isBoolean)).toBe(false)
      expect(localStorage.getItem("corrupt-keep")).toBe("{not-json")

      localStorage.setItem("corrupt-drop", "{not-json")
      expect(readJson("corrupt-drop", false, isBoolean, { removeOnInvalid: true })).toBe(false)
      expect(localStorage.getItem("corrupt-drop")).toBeNull()

      localStorage.setItem("valid-keep", "true")
      expect(readJson("valid-keep", false, isBoolean, { removeOnInvalid: true })).toBe(true)
      expect(localStorage.getItem("valid-keep")).toBe("true")
    })

    it("returns fallback when localStorage.getItem throws", () => {
      let called = false
      withMockStorage(
        {
          getItem: () => {
            called = true
            throw new DOMException("Storage blocked", "SecurityError")
          },
        },
        () => {
          expect(readJson("blocked-key", ["a"], isStringArray)).toEqual(["a"])
        },
      )
      expect(called).toBe(true)
    })
  })

  describe("writeJson / writeRaw / removeKey", () => {
    it("writes and removes values normally", () => {
      expect(writeRaw("raw-key", "1")).toBe(true)
      expect(localStorage.getItem("raw-key")).toBe("1")

      expect(writeJson("json-key", { ok: true })).toBe(true)
      expect(localStorage.getItem("json-key")).toBe('{"ok":true}')

      expect(removeKey("raw-key")).toBe(true)
      expect(localStorage.getItem("raw-key")).toBeNull()
    })

    it("catches errors when setItem or removeItem throws", () => {
      let setCalls = 0
      let removeCalls = 0
      withMockStorage(
        {
          setItem: () => {
            setCalls++
            throw new DOMException("Quota exceeded", "QuotaExceededError")
          },
          removeItem: () => {
            removeCalls++
            throw new DOMException("Storage blocked", "SecurityError")
          },
        },
        () => {
          expect(() => writeRaw("k", "v")).not.toThrow()
          expect(writeRaw("k", "v")).toBe(false)
          expect(() => writeJson("k", { a: 1 })).not.toThrow()
          expect(writeJson("k", { a: 1 })).toBe(false)
          expect(() => removeKey("k")).not.toThrow()
          expect(removeKey("k")).toBe(false)
        },
      )
      expect(setCalls).toBe(4)
      expect(removeCalls).toBe(2)
    })
  })
})
