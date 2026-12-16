import type { TranslationKey } from "@/lib/i18n/translations"

export interface GameDefinition {
    id: string
    href: string
    icon: string
    gradient: string
    titleKey: TranslationKey
    navLabelKey: TranslationKey
    descriptionKey: TranslationKey
}


export const GAMES: GameDefinition[] = [
    {
        id: 'romaji',
        href: '/words',
        icon: 'あ',
        gradient: 'bg-gradient-to-br from-primary/30 via-black to-black',
        titleKey: 'games.romaji.title',
        navLabelKey: 'nav.romaji',
        descriptionKey: 'games.romaji.description',
    },
    {
        id: 'numbers',
        href: '/numbers',
        icon: '数',
        gradient: 'bg-gradient-to-br from-accent/25 via-black to-black',
        titleKey: 'games.numbers.title',
        navLabelKey: 'nav.numbers',
        descriptionKey: 'games.numbers.description',
    },
    {
        id: 'kanji',
        href: '/kanji',
        icon: '漢',
        gradient: 'bg-gradient-to-br from-primary/25 via-black to-black',
        titleKey: 'games.kanji.title',
        navLabelKey: 'nav.kanji',
        descriptionKey: 'games.kanji.description',
    },
    {
        id: 'dates',
        href: '/dates',
        icon: '日',
        gradient: 'bg-gradient-to-br from-accent/20 via-black to-black',
        titleKey: 'games.dates.title',
        navLabelKey: 'nav.dates',
        descriptionKey: 'games.dates.description',
    },
]
