import { createHash } from "node:crypto"
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import {
  buildMobileWordset,
  encodeCompactWordset,
  validateWordset,
  validateManifest,
  type WordsetAssetMetadata,
  type WordsetManifest,
  type WordsetMetadata,
} from "../src/lib/japanese/wordsets/build"

/** Publish deterministic compact-v2 full and mobile delivery payloads. Never remove older immutable assets in place. */
export async function publishWordsets(
  publicDir: string,
  sourceDir: string = publicDir,
): Promise<WordsetManifest> {
  const output = path.join(publicDir, "wordsets")
  const datasets = {} as WordsetManifest["datasets"]
  // Validate both sources before publishing anything.
  const assets = await Promise.all((["en", "es"] as const).map(async language => {
    const sourceBytes = await readFile(path.join(sourceDir, `wordset-${language}.json`))
    const data = validateWordset(JSON.parse(sourceBytes.toString("utf8")))

    const fullBytes = Buffer.from(JSON.stringify(encodeCompactWordset(data)), "utf8")
    const fullChecksum = createHash("sha256").update(fullBytes).digest("hex")

    const mobileData = buildMobileWordset(data)
    const mobileBytes = Buffer.from(JSON.stringify(encodeCompactWordset(mobileData)), "utf8")
    const mobileChecksum = createHash("sha256").update(mobileBytes).digest("hex")

    const mobile: WordsetAssetMetadata = {
      version: mobileData.version,
      bytes: mobileBytes.length,
      checksum: mobileChecksum,
      url: `/wordsets/${language}-mobile-${mobileChecksum}.json`,
    }
    const metadata: WordsetMetadata = {
      language,
      version: data.version,
      bytes: fullBytes.length,
      checksum: fullChecksum,
      url: `/wordsets/${language}-${fullChecksum}.json`,
      mobile,
    }
    return { fullBytes, mobileBytes, metadata }
  }))
  await mkdir(output, { recursive: true })
  for (const { fullBytes, mobileBytes, metadata } of assets) {
    await writeFile(path.join(output, path.basename(metadata.url)), fullBytes)
    if (metadata.mobile) {
      await writeFile(path.join(output, path.basename(metadata.mobile.url)), mobileBytes)
    }
    datasets[metadata.language] = metadata
  }
  const manifest = validateManifest({ schemaVersion: 1, datasets })
  const temporary = path.join(output, "manifest.json.tmp")
  await writeFile(temporary, JSON.stringify(manifest) + "\n")
  await rename(temporary, path.join(output, "manifest.json"))
  return manifest
}

if (import.meta.main) {
  await publishWordsets(
    path.join(process.cwd(), "public"),
    path.join(process.cwd(), "data"),
  )
  console.log("Published static wordsets and manifest")
}
