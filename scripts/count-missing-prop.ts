import fs from "fs"
import path from "path"
import readline from "readline"
import { createArgGetter, promptSelect, selectKanjisetDataset } from "./kanjiset-cli-helpers"

type CliArgs = {
  input?: string
  prop?: string
}

type KanjiEntry = Record<string, any>

const promptYesNo = async (message: string, defaultYes = false): Promise<boolean> => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const ask = (q: string) => new Promise<string>((res) => rl.question(q, res))
  const suffix = defaultYes ? " [Y/n] " : " [y/N] "
  const answer = (await ask(`${message}${suffix}`)).trim().toLowerCase()
  rl.close()
  if (!answer) return defaultYes
  if (["y", "yes", "s", "si", "sí"].includes(answer)) return true
  if (["n", "no"].includes(answer)) return false
  return defaultYes
}

const parseArgs = (): CliArgs => {
  const get = createArgGetter()
  return {
    input: get("--input"),
    prop: get("--prop"),
  }
}

const isMissing = (value: unknown): boolean => {
  if (value === null || value === undefined) return true
  if (typeof value === "string") return value.trim() === ""
  if (Array.isArray(value)) return value.length === 0
  return false
}

const main = async () => {
  const args = parseArgs()
  const dataDir = path.join(process.cwd(), "data")

  const { chosenDataset, datasetPath } = await selectKanjisetDataset({
    input: args.input,
    promptMessage: "Select kanjiset dataset to scan:",
    dataDir,
  })

  const raw = fs.readFileSync(datasetPath, "utf8")
  const entries: KanjiEntry[] = JSON.parse(raw)
  if (!Array.isArray(entries) || entries.length === 0) {
    console.error("Dataset is empty or invalid")
    process.exit(1)
  }

  const sampleKeys = Object.keys(entries[0] ?? {})
  const propOptions = Array.from(new Set(sampleKeys)).sort()
  const defaultPropIdx = args.prop ? propOptions.indexOf(args.prop) : propOptions.indexOf("meaning_es")
  const chosenProp =
    args.prop && propOptions.includes(args.prop)
      ? args.prop
      : await promptSelect("Select property to check for missing values:", propOptions, defaultPropIdx >= 0 ? defaultPropIdx : 0)

  const missing = entries.filter((entry) => isMissing(entry?.[chosenProp]))

  console.log(`Dataset: ${chosenDataset}`)
  console.log(`Property: ${chosenProp}`)
  console.log(`Total entries: ${entries.length}`)
  console.log(`Missing ${chosenProp}: ${missing.length} (${((missing.length / Math.max(entries.length, 1)) * 100).toFixed(2)}%)`)

  const preview = missing.slice(0, 10)
  if (preview.length) {
    console.log("\nFirst missing examples (up to 10):")
    preview.forEach((e) => {
      const char = e.char ?? "—"
      const meaningEn = e.meaning_en ?? e.meaning ?? "—"
      console.log(`char: ${char} | meaning_en: ${meaningEn} | ${chosenProp}: ${e?.[chosenProp] ?? "—"}`)
    })
  } else {
    console.log("No missing entries found for this property.")
    return
  }

  const wantRemove = await promptYesNo("Remove missing entries and write a new dataset?", false)
  if (!wantRemove) return

  const kept = entries.filter((entry) => !isMissing(entry?.[chosenProp]))
  const { dir, name, ext } = path.parse(datasetPath)
  const outputName = `${name}-no-missing-${chosenProp}${ext || ".json"}`
  const outputPath = path.join(dir, outputName)
  fs.writeFileSync(outputPath, JSON.stringify(kept, null, 2))

  console.log(`\nWrote dataset without missing ${chosenProp}: ${outputPath}`)
  console.log(`Entries kept: ${kept.length} (removed ${entries.length - kept.length})`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
