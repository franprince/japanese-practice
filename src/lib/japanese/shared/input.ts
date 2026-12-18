
import type { JapaneseWord } from "@/types/japanese"


const HEPBURN_APOSTROPHE_RE = /['’‘ʼ]/g

export function katakanaToHiragana(text: string): string {
    if (!text) return ""
    return text.replace(/[\u30A1-\u30F6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60))
}

function normalizeRomajiCore(text: string): string {
    if (!text) return ""
    let norm = text
        .normalize("NFKC")
        .toLowerCase()
        .replace(HEPBURN_APOSTROPHE_RE, "")
        .trim()

    const replacements: Record<string, string> = {
        
        "sha": "sha", "shu": "shu", "sho": "sho",
        "cha": "cha", "chu": "chu", "cho": "cho",
        "sya": "sha", "syu": "shu", "syo": "sho",
        "tya": "cha", "tyu": "chu", "tyo": "cho",
        "zya": "ja", "zyu": "ju", "zyo": "jo",

        
        "si": "shi",
        "ti": "chi",
        "tu": "tsu",
        "hu": "fu",
        "zi": "ji",
        "di": "ji", 
        
    }

    
    

    let result = ""
    let i = 0
    while (i < norm.length) {
        let matched = false
        
        const tri = norm.slice(i, i + 3)
        if (replacements[tri]) {
            result += replacements[tri]
            i += 3
            matched = true
            continue
        }

        
        const bi = norm.slice(i, i + 2)
        if (replacements[bi]) {
            result += replacements[bi]
            i += 2
            matched = true
            continue
        }

        if (!matched) {
            result += norm[i]
            i++
        }
    }
    norm = result

    return norm
}


export function normalizeRomaji(text: string): string {
    return normalizeRomajiCore(text).replace(/nn/g, "n")
}


export function toMacronForm(text: string): string {
    if (!text) return ""
    return text.toLowerCase()
        .replace(/aa/g, "ā")
        .replace(/ii/g, "ī")
        .replace(/uu/g, "ū")
        .replace(/ee/g, "ē")
        .replace(/oo/g, "ō")
        .replace(/ou/g, "ō")
}

export function normalizeJapaneseInput(text: string): string {
    if (!text) return ""
    const folded = katakanaToHiragana(
        text
            .normalize("NFKC")
            .toLowerCase()
            .replace(HEPBURN_APOSTROPHE_RE, "")
            .replace(/\s+/g, "")
    )
    return toMacronForm(normalizeRomajiCore(folded))
}

export function matchesJapaneseReading(input: string, expected: string): boolean {
    if (!input || !expected) return false
    const normInput = normalizeJapaneseInput(input)
    const normExpected = normalizeJapaneseInput(expected)
    if (normInput === normExpected) return true
    if (!normExpected.includes("nn") && normInput.replace(/nn/g, "n") === normExpected) return true
    return false
}

export function validateAnswer(input: string, word: JapaneseWord, context: "vocabulary" | "kana" = "vocabulary"): boolean {
    if (!input || !word) return false

    const rawInput = input.toLowerCase().trim()
    const rawAnswer = word.romaji.toLowerCase().trim()

    if (rawInput === rawAnswer) return true

    const normInput = normalizeRomajiCore(rawInput)
    const normAnswer = normalizeRomajiCore(rawAnswer)

    if (normInput === normAnswer) return true

    // Forgive an accidental extra "n" after ん (e.g. "shinnkansen" for
    // "shinkansen"), but only when the correct answer doesn't itself rely
    // on a genuine doubled "nn" (e.g. "anna" for あんな) — collapsing
    // unconditionally here would accept "ana" as correct for あんな.
    if (!normAnswer.includes("nn")) {
        const collapsedInput = normInput.replace(/nn/g, "n")
        if (collapsedInput === normAnswer) return true
    }

    const macronInput = toMacronForm(normInput)
    const macronAnswer = toMacronForm(normAnswer)

    if (macronInput === macronAnswer) return true

    if (context === "vocabulary") {
        // These greetings retain their conventional reading despite the kana は.
        // A suffix alone cannot identify a particle in a word or random kana.
        const greetingReadings: Record<string, readonly string[]> = {
            "こんにちは": ["konnichiha", "konnichiwa"],
            "こんばんは": ["konbanha", "konbanwa"],
        }
        const particleReadings: Record<string, readonly string[]> = {
            "は": ["ha", "wa"], "へ": ["he", "e"], "を": ["wo", "o"],
        }
        const readings = greetingReadings[word.kana] ?? (!word.kanji ? particleReadings[word.kana] : undefined)
        if (readings?.includes(macronAnswer) && readings.includes(macronInput)) return true
    }

    return false
}
