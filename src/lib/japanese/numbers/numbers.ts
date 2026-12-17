
export const japaneseNumbers = {
    
    〇: { reading: "zero", value: 0 },
    零: { reading: "rei", value: 0 },
    一: { reading: "ichi", value: 1 },
    二: { reading: "ni", value: 2 },
    三: { reading: "san", value: 3 },
    四: { reading: "yon", altReading: "shi", value: 4 },
    五: { reading: "go", value: 5 },
    六: { reading: "roku", value: 6 },
    七: { reading: "nana", altReading: "shichi", value: 7 },
    八: { reading: "hachi", value: 8 },
    九: { reading: "kyuu", altReading: "ku", value: 9 },
    十: { reading: "juu", value: 10 },
    百: { reading: "hyaku", value: 100 },
    千: { reading: "sen", value: 1000 },
    万: { reading: "man", value: 10000 },
} as const


export const numberPadKeysKanji = [
    { char: "一", value: "一" },
    { char: "二", value: "二" },
    { char: "三", value: "三" },
    { char: "四", value: "四" },
    { char: "五", value: "五" },
    { char: "六", value: "六" },
    { char: "七", value: "七" },
    { char: "八", value: "八" },
    { char: "九", value: "九" },
    { char: "十", value: "十" },
    { char: "百", value: "百" },
    { char: "千", value: "千" },
    { char: "万", value: "万" },
    { char: "〇", value: "〇" },
] as const

export const numberPadKeysArabic = [
    { char: "1", value: "1" },
    { char: "2", value: "2" },
    { char: "3", value: "3" },
    { char: "4", value: "4" },
    { char: "5", value: "5" },
    { char: "6", value: "6" },
    { char: "7", value: "7" },
    { char: "8", value: "8" },
    { char: "9", value: "9" },
    { char: "0", value: "0" },
] as const


const digitMap = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"]
const unitMap = ["", "十", "百", "千", "万"]


export function arabicToJapanese(num: number): string {
    if (num === 0) return "〇"
    if (num < 0) return ""

    let result = ""
    const s = num.toString()
    const len = s.length

    for (let i = 0; i < len; i++) {
        const char = s[i]
        if (!char) continue
        const n = parseInt(char)
        const pos = len - i - 1 

        
        

        if (n === 0) continue

        
        

        
        const unit = unitMap[pos] || ""

        if (pos === 4) { 
            
            result += (digitMap[n] || "") + "万"
            continue
        }

        if (n === 1 && pos > 0) {
            result += unit
        } else {
            result += (digitMap[n] || "") + unit
        }
    }
    return result
}

const valueMap: Record<string, number> = {
    "〇": 0, "零": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5,
    "六": 6, "七": 7, "八": 8, "九": 9, "十": 10, "百": 100,
    "千": 1000, "万": 10000
}


export function japaneseToArabic(japanese: string): number {
    if (japanese === "〇" || japanese === "零") return 0
    if (!japanese) return -1

    let total = 0
    let section = 0
    let current = 0
    let lastUnit = Infinity
    let hasMan = false

    for (const char of japanese) {
        const val = valueMap[char]
        // Zero is a standalone numeral; inserting it into unit notation or
        // ignoring an unknown character must not turn a typo into an answer.
        if (val === undefined || val === 0) return -1

        if (val < 10) {
            if (current !== 0) return -1
            current = val
        } else {
            if (val === 10000) {
                if (hasMan) return -1
                total = (section + current || 1) * val
                hasMan = true
                section = 0
                lastUnit = Infinity
                current = 0
            } else {
                if (val >= lastUnit) return -1
                section += (current || 1) * val
                lastUnit = val
                current = 0
            }
        }
    }
    return total + section + current
}


const onesKana = ["", "いち", "に", "さん", "よん", "ご", "ろく", "なな", "はち", "きゅう"]
const onesRomaji = ["", "ichi", "ni", "san", "yon", "go", "roku", "nana", "hachi", "kyuu"]

const tensKana = ["", "じゅう", "にじゅう", "さんじゅう", "よんじゅう", "ごじゅう", "ろくじゅう", "ななじゅう", "はちじゅう", "きゅうじゅう"]
const tensRomaji = ["", "juu", "nijuu", "sanjuu", "yonjuu", "gojuu", "rokujuu", "nanajuu", "hachijuu", "kyuujuu"]

const hundredsKana = ["", "ひゃく", "にひゃく", "さんびゃく", "よんひゃく", "ごひゃく", "ろっぴゃく", "ななひゃく", "はっぴゃく", "きゅうひゃく"]
const hundredsRomaji = ["", "hyaku", "nihyaku", "sanbyaku", "yonhyaku", "gohyaku", "roppyaku", "nanahyaku", "happyaku", "kyuuhyaku"]

const thousandsKana = ["", "せん", "にせん", "さんぜん", "よんせん", "ごせん", "ろくせん", "ななせん", "はっせん", "きゅうせん"]
const thousandsRomaji = ["", "sen", "nisen", "sanzen", "yonsen", "gosen", "rokusen", "nanasen", "hassen", "kyuusen"]

function readUnderTenThousand(num: number): { kanaParts: string[]; romajiParts: string[] } {
    const kanaParts: string[] = []
    const romajiParts: string[] = []

    const thousands = Math.floor(num / 1000) % 10
    const hundreds = Math.floor(num / 100) % 10
    const tens = Math.floor(num / 10) % 10
    const ones = num % 10

    if (thousands > 0) {
        kanaParts.push(thousandsKana[thousands]!)
        romajiParts.push(thousandsRomaji[thousands]!)
    }
    if (hundreds > 0) {
        kanaParts.push(hundredsKana[hundreds]!)
        romajiParts.push(hundredsRomaji[hundreds]!)
    }
    if (tens > 0) {
        kanaParts.push(tensKana[tens]!)
        romajiParts.push(tensRomaji[tens]!)
    }
    if (ones > 0) {
        kanaParts.push(onesKana[ones]!)
        romajiParts.push(onesRomaji[ones]!)
    }

    return { kanaParts, romajiParts }
}

export function arabicToReading(num: number): { kana: string; romaji: string } {
    if (!Number.isFinite(num) || num < 0) return { kana: "", romaji: "" }
    const n = Math.floor(num)
    if (n === 0) return { kana: "ぜろ", romaji: "zero" }

    const kanaParts: string[] = []
    const romajiParts: string[] = []

    const man = Math.floor(n / 10000)
    const rest = n % 10000

    if (man > 0) {
        const manReading = readUnderTenThousand(man)
        kanaParts.push(`${manReading.kanaParts.join("")}まん`)
        romajiParts.push(`${manReading.romajiParts.join(" ")}man`)
    }

    if (rest > 0) {
        const restReading = readUnderTenThousand(rest)
        kanaParts.push(...restReading.kanaParts)
        romajiParts.push(...restReading.romajiParts)
    }

    return {
        kana: kanaParts.join(""),
        romaji: romajiParts.join(" "),
    }
}

export function generateRandomNumber(min: number, max: number, random: () => number = Math.random): number {
    return Math.floor(random() * (max - min + 1)) + min
}



export type Difficulty = import("@/types/japanese").NumberDifficulty

export const difficultyRanges: Record<Difficulty, { min: number; max: number; label: string }> = {
    easy: { min: 1, max: 10, label: "1-10" },
    medium: { min: 1, max: 99, label: "1-99" },
    hard: { min: 1, max: 999, label: "1-999" },
    expert: { min: 1, max: 99999, label: "1-99999" },
}
