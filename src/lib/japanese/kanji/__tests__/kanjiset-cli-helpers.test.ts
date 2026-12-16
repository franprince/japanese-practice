import { describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import {
  createArgGetter,
  ensureUniquePath,
  getCliFlag,
  readVersions,
  selectJlptLevel,
  selectKanjisetDataset,
} from "../../../../../scripts/kanjiset-cli-helpers"

describe("kanjiset-cli-helpers", () => {
  test("readVersions lists and sorts kanjiset-v*.json in ascending numeric order", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kanjiset-versions-"))
    try {
      await Promise.all([
        writeFile(path.join(dir, "kanjiset-v10.json"), "[]"),
        writeFile(path.join(dir, "kanjiset-v2.json"), "[]"),
        writeFile(path.join(dir, "kanjiset-v1.json"), "[]"),
        writeFile(path.join(dir, "kanjiset.json"), "[]"),
        writeFile(path.join(dir, "other-v3.json"), "[]"),
      ])
      expect(readVersions(dir)).toEqual(["kanjiset-v1.json", "kanjiset-v2.json", "kanjiset-v10.json"])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("ensureUniquePath preserves non-existing paths and suffixes existing paths", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kanjiset-unique-"))
    try {
      const missing = path.join(dir, "report.json")
      expect(ensureUniquePath(missing)).toBe(missing)

      await writeFile(missing, "[]")
      const unique = ensureUniquePath(missing)
      expect(unique).not.toBe(missing)
      expect(path.dirname(unique)).toBe(dir)
      expect(path.basename(unique)).toMatch(/^report-copy-\d{4}-\d{2}-\d{2}T.+\.json$/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("getCliFlag and createArgGetter extract string flag values", () => {
    const argv = ["--input", "kanjiset-v2.json", "--jlpt", "jlpt-n1", "--trailing"]
    const get = createArgGetter(argv)
    expect(get("--input")).toBe("kanjiset-v2.json")
    expect(get("--jlpt")).toBe("jlpt-n1")
    expect(get("--missing")).toBeUndefined()
    expect(get("--trailing")).toBeUndefined()
    expect(getCliFlag("--input", argv)).toBe("kanjiset-v2.json")
  })

  test("selectKanjisetDataset uses explicit input or falls back to kanjiset.json when directory has no versions", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "kanjiset-select-"))
    try {
      const explicit = await selectKanjisetDataset({
        input: "custom.json",
        promptMessage: "Select dataset:",
        dataDir: dir,
      })
      expect(explicit).toEqual({
        chosenDataset: "custom.json",
        datasetPath: path.resolve(dir, "custom.json"),
      })

      const fallback = await selectKanjisetDataset({
        promptMessage: "Select dataset:",
        dataDir: dir,
      })
      expect(fallback).toEqual({
        chosenDataset: "kanjiset.json",
        datasetPath: path.resolve(dir, "kanjiset.json"),
      })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("selectJlptLevel returns normalized JLPT level when provided", async () => {
    expect(await selectJlptLevel("JLPT-N3", "Select JLPT level:")).toBe("jlpt-n3")
    expect(await selectJlptLevel("jlpt-n1", "Select JLPT level:")).toBe("jlpt-n1")
  })
})
