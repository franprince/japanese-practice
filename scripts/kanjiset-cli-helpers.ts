import fs from "fs"
import path from "path"
import readline from "readline"

export const JLPT_LEVELS = ["jlpt-n5", "jlpt-n4", "jlpt-n3", "jlpt-n2", "jlpt-n1"] as const

export type SelectKanjisetDatasetOptions = {
  input?: string
  promptMessage: string
  dataDir: string
}

export type SelectedKanjisetDataset = {
  chosenDataset: string
  datasetPath: string
}

export const readVersions = (dir: string): string[] => {
  const files = fs.readdirSync(dir)
  return files
    .filter((f) => /^kanjiset-v\d+\.json$/i.test(f))
    .sort((a, b) => {
      const va = parseInt(a.match(/v(\d+)/i)?.[1] ?? "0", 10)
      const vb = parseInt(b.match(/v(\d+)/i)?.[1] ?? "0", 10)
      return va - vb
    })
}

export const promptSelect = async (message: string, options: string[], defaultIndex: number): Promise<string> => {
  if (options.length === 0) return ""
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const ask = (q: string) => new Promise<string>((res) => rl.question(q, res))
  const safeDefault = Math.max(0, Math.min(defaultIndex, options.length - 1))
  const list = options.map((o, i) => `${i + 1}) ${o}${i === safeDefault ? " (default)" : ""}`).join("\n")
  const answer = await ask(`${message}\n${list}\nChoose [${safeDefault + 1}]: `)
  rl.close()
  const idx = parseInt(answer.trim(), 10)
  if (!Number.isNaN(idx) && idx >= 1 && idx <= options.length) {
    const selected = options[idx - 1]
    if (selected !== undefined) return selected
  }
  const fallback: string = options[safeDefault] ?? options[0] ?? ""
  return fallback
}

export const ensureUniquePath = (target: string): string => {
  if (!fs.existsSync(target)) return target
  const { dir, name, ext } = path.parse(target)
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  return path.join(dir, `${name}-copy-${stamp}${ext}`)
}

export const getCliFlag = (flag: string, args: readonly string[] = process.argv.slice(2)): string | undefined => {
  const idx = args.indexOf(flag)
  const val = idx >= 0 ? args[idx + 1] : undefined
  return typeof val === "string" ? val : undefined
}

export const createArgGetter = (args: readonly string[] = process.argv.slice(2)) => {
  return (flag: string): string | undefined => getCliFlag(flag, args)
}

export const selectKanjisetDataset = async ({
  input,
  promptMessage,
  dataDir,
}: SelectKanjisetDatasetOptions): Promise<SelectedKanjisetDataset> => {
  const versions = readVersions(dataDir)
  const defaultIdx = versions.length > 0 ? versions.length - 1 : 0
  const chosenDataset =
    input ?? (versions.length > 0 ? await promptSelect(promptMessage, versions, defaultIdx) : "kanjiset.json")
  const datasetPath = path.resolve(dataDir, chosenDataset)
  return { chosenDataset, datasetPath }
}

export const selectJlptLevel = async (jlpt: string | undefined, promptMessage: string): Promise<string> => {
  const levels: string[] = [...JLPT_LEVELS]
  const normalized = jlpt?.toLowerCase()
  if (normalized && levels.includes(normalized)) {
    return normalized
  }
  const defaultJlptIdx = levels.indexOf("jlpt-n1")
  return promptSelect(promptMessage, levels, defaultJlptIdx >= 0 ? defaultJlptIdx : levels.length - 1)
}
