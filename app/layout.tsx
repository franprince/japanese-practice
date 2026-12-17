import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter, Inter_Tight } from "next/font/google";
import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { I18nProvider } from "@/lib/i18n"
import { getRequestLanguage, loadServerCoreMessages } from "@/lib/i18n/server"
import { ThemeProvider } from "@/lib/theme"
import { DEFAULT_THEME, THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme/constants"
import { LiveAnnouncerProvider } from "@/components/ui/live-region"
import { JsonLd } from "@/components/seo/json-ld"
import {
  DEFAULT_TITLE,
  HOME_DESCRIPTION,
  NOTEBOOK,
  SITE_NAME,
  SITE_URL,
} from "@/lib/seo"

import "./globals.css";

// Core Latin UI typefaces. Notebook CJK typefaces (Klee One, Zen Kaku Gothic New, Shippori Mincho)
// are self-hosted under /fonts/ and loaded asynchronously by ThemeProvider for notebook themes only.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const interTight = Inter_Tight({ weight: ["300", "400", "500", "600", "700"], subsets: ["latin"], display: "swap", variable: "--font-inter-tight" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: "%s | Nihongo Renshū",
  },
  description: HOME_DESCRIPTION,
  keywords: [
    "Japanese practice",
    "learn Japanese",
    "kana practice",
    "hiragana quiz",
    "katakana quiz",
    "kanji practice",
    "Japanese numbers",
    "Japanese dates",
    "furigana reader",
    "romaji to kana",
    "JLPT study",
    "nihongo renshuu",
    "日本語",
    "練習",
    "ひらがな",
    "カタカナ",
    "漢字",
  ],
  authors: [{ name: "Fran", url: "mailto:hey@franprince.dev" }],
  creator: "Fran",
  applicationName: SITE_NAME,
  category: "education",
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: DEFAULT_TITLE,
    description: HOME_DESCRIPTION,
    // images come from app/opengraph-image.tsx, whose URL carries a content hash for cache busting
  },
  twitter: {
    card: "summary_large_image",
    title: "Nihongo Renshū | 日本語 練習",
    description: HOME_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  alternates: {
    canonical: "/",
  },
};

export const viewport: Viewport = {
  themeColor: NOTEBOOK.paper,
};

import { Footer } from "@/components/layouts/footer"
import { SkipLink } from "@/components/layouts/skip-link"

export default async function RootLayout({ children }: { children: ReactNode }) {
  const initialLang = await getRequestLanguage()
  const initialMessages = await loadServerCoreMessages(initialLang)

  return (
    <html lang={initialLang} data-theme={DEFAULT_THEME} className={`${inter.variable} ${interTight.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-background text-foreground antialiased flex flex-col">
        <ThemeProvider>
          <I18nProvider initialLang={initialLang} initialMessages={initialMessages}>
            <LiveAnnouncerProvider>
              <SkipLink />
              <JsonLd />
              <Analytics />
              <SpeedInsights />
              <div className="flex-1 flex flex-col">
                {children}
              </div>
              <Footer />
            </LiveAnnouncerProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
