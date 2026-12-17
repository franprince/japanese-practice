import type { TranslationKey } from "@/lib/i18n/translations"

export interface GameDefinition {
    id: string
    href: string
    icon: string
    titleKey: TranslationKey
    navLabelKey: TranslationKey
    descriptionKey: TranslationKey
}


export const GAMES: GameDefinition[] = [
    {
        id: 'romaji',
        href: '/words',
        icon: 'あ',
        titleKey: 'games.romaji.title',
        navLabelKey: 'nav.romaji',
        descriptionKey: 'games.romaji.description',
    },
    {
        id: 'numbers',
        href: '/numbers',
        icon: '数',
        titleKey: 'games.numbers.title',
        navLabelKey: 'nav.numbers',
        descriptionKey: 'games.numbers.description',
    },
    {
        id: 'kanji',
        href: '/kanji',
        icon: '漢',
        titleKey: 'games.kanji.title',
        navLabelKey: 'nav.kanji',
        descriptionKey: 'games.kanji.description',
    },
    {
        id: 'dates',
        href: '/dates',
        icon: '日',
        titleKey: 'games.dates.title',
        navLabelKey: 'nav.dates',
        descriptionKey: 'games.dates.description',
    },
]
