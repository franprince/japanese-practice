import { expect, afterEach } from 'bun:test'
import { cleanup } from '@testing-library/react'
import * as matchers from '@testing-library/jest-dom/matchers'
import en from '@/locales/en.json'
import readerEn from '@/locales/reader/en.json'
import { seedTranslationCacheForTests } from '@/lib/i18n/i18n'
import { seedReaderTranslationCacheForTests } from '@/features/reader/i18n'
import { clearKanjiMemoryCache } from '@/lib/japanese/kanji'
import { resetDbConnection } from '@/lib/core/db'


expect.extend(matchers)
seedTranslationCacheForTests('en', en)
seedReaderTranslationCacheForTests('en', readerEn)


afterEach(() => {
    cleanup()
    clearKanjiMemoryCache()
    resetDbConnection()
})


