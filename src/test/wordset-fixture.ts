import { createHash } from "node:crypto"
import type { WordsetManifest } from "@/lib/japanese/wordsets/build"

export const fixtureChecksum = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex")
export function fixtureManifest(data: { version: number }, mobileData?: { version: number }): WordsetManifest {
  const checksum = fixtureChecksum(data)
  const bytes = Buffer.byteLength(JSON.stringify(data))
  const mobile = mobileData ? (language: "en" | "es") => {
    const mobileChecksum = fixtureChecksum(mobileData)
    return {
      version: mobileData.version,
      bytes: Buffer.byteLength(JSON.stringify(mobileData)),
      checksum: mobileChecksum,
      url: `/wordsets/${language}-mobile-${mobileChecksum}.json`,
    }
  } : undefined
  const entry = (language: "en" | "es") => ({
    language,
    version: data.version,
    bytes,
    checksum,
    url: `/wordsets/${language}-${checksum}.json`,
    ...(mobile ? { mobile: mobile(language) } : {}),
  })
  return { schemaVersion: 1, datasets: { en: entry("en"), es: entry("es") } }
}
