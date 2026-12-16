export type Theme = "notebook" | "daylight" | "lavender" | "mint" | "notebook-dark" | "notebook-indigo" | "midnight" | "sakura" | "ocean" | "forest" | "sunset"

export interface GamePageLayoutProps {
    title: string
    /** Japanese name shown above the title, e.g. ローマ字の練習 */
    kicker?: string
    subtitle: string
    children: React.ReactNode
    controls?: React.ReactNode
    topbarContent?: React.ReactNode
    stats?: React.ReactNode
    footer?: React.ReactNode
    showEnterHint?: boolean
    remainingLabel?: string | null
    progress?: React.ReactNode
    configuration?: React.ReactNode
    settingsTrigger?: React.ReactNode
}
