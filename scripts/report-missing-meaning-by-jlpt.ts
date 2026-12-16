import fs from "fs"
import path from "path"
import { createArgGetter, ensureUniquePath, selectJlptLevel, selectKanjisetDataset } from "./kanjiset-cli-helpers"

type KanjiEntry = {
  char: string
  jlpt: string | null
  meaning_en: string | null
  meaning_es: string | null
  reading?: string | null
  rank?: string
  id?: number
}

type CliArgs = {
  input?: string
  output?: string
  jlpt?: string
}

const parseArgs = (): CliArgs => {
  const get = createArgGetter()
  const jlpt = get("--jlpt")?.toLowerCase()
  return {
    jlpt,
    input: get("--input"),
    output: get("--output"),
  }
}

const main = async () => {
  const { jlpt, input: inputArg, output: outputArg } = parseArgs()
  const jlptChoice = await selectJlptLevel(jlpt, "Select JLPT level to scan:")

  const dataDir = path.join(process.cwd(), "data")
  const { datasetPath: input } = await selectKanjisetDataset({
    input: inputArg,
    promptMessage: "Select kanjiset dataset to scan:",
    dataDir,
  })

  
  const defaultOutput = path.join(process.cwd(), "data", "kanjiset-missing-es.json")
  const output = ensureUniquePath(outputArg ? path.resolve(outputArg) : defaultOutput)

  const raw = fs.readFileSync(input, "utf8")
  const entries: KanjiEntry[] = JSON.parse(raw)

  const suspects = entries.filter((k) => {
    if (k.jlpt?.toLowerCase() !== jlptChoice) return false
    const en = (k.meaning_en || "").trim()
    const es = (k.meaning_es || "").trim()
    if (!en) return false
    return !es || es.toLowerCase() === en.toLowerCase()
  })

  console.log(`JLPT (${jlptChoice}) entries needing Spanish review: ${suspects.length}`)
  suspects.forEach((k) => {
    console.log(
      `${k.char} | en: ${k.meaning_en ?? "—"} | es: ${k.meaning_es ?? "—"} | reading: ${k.reading ?? "—"} | rank: ${
        k.rank ?? "—"
      } | id: ${k.id ?? "—"}`,
    )
  })

  fs.writeFileSync(output, JSON.stringify(suspects, null, 2))
  console.log(`\nWritten JSON report to ${output}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
