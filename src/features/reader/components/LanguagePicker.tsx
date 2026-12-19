import { Languages } from 'lucide-react'
import { memo, useId, useMemo, useState } from 'react'
import type { Language as AppLanguage } from '@/lib/i18n'
import { useReaderI18n as useI18n } from '../i18n'
import { ENGLISH, filterIndexedLanguages, indexLanguages, nativeName, type Language } from '../lib/languages'

export type LanguageChoice = { mode: 'auto' } | { mode: 'en' } | { mode: 'custom'; lang: string }

const isEnglish = (code?: string) => !!code?.startsWith('EN')

/** Aligns the automatic translation target with the active app locale while keeping regional variants. */
function defaultTargetForLocale(appLang?: AppLanguage, detected?: string): string | undefined {
  if (appLang === 'es') return detected?.startsWith('ES') ? detected : 'ES'
  if (appLang === 'en') return detected?.startsWith('EN') ? detected : ENGLISH
  return detected
}

/** The language a choice translates into; undefined while the visitor's language is still being detected. */
export function targetOf(choice: LanguageChoice, detected?: string, appLang?: AppLanguage): string | undefined {
  if (choice.mode === 'en') return ENGLISH
  if (choice.mode === 'custom') return choice.lang
  return defaultTargetForLocale(appLang, detected)
}

const CHIP = 'inline-flex h-8 items-center rounded-lg px-2.5 text-sm font-medium transition'
const ON = 'bg-primary-soft text-primary-soft-foreground'
const OFF = 'text-muted-foreground hover:bg-secondary hover:text-foreground'

/** "*" after a non-English target: word meanings and kanji stay in English (see the card's footnote). */
const Star = () => <sup className="ml-0.5 text-primary">*</sup>

/**
 * [detected language] [English] [type to pick another]. The detected chip is
 * left out when it is English already; suggestions appear once typing starts.
 */
export const LanguagePicker = memo(function LanguagePicker({
  languages,
  detected,
  choice,
  onChoice,
}: {
  languages: Language[]
  detected?: string
  choice: LanguageChoice
  onChoice: (c: LanguageChoice) => void
}) {
  const { t, lang } = useI18n()
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  const indexedLanguages = useMemo(() => indexLanguages(languages), [languages])
  const results = useMemo(
    () => (editing ? filterIndexedLanguages(query, indexedLanguages) : []),
    [editing, query, indexedLanguages],
  )
  const autoTarget = defaultTargetForLocale(lang, detected)
  const englishOn = choice.mode === 'en' || (choice.mode === 'auto' && isEnglish(autoTarget))

  const pick = (l: Language) => {
    onChoice({ mode: 'custom', lang: l.code })
    setEditing(false)
    setQuery('')
  }

  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('reader.language.groupLabel')}>
      {autoTarget && !isEnglish(autoTarget) && (
        <button
          type="button"
          aria-pressed={choice.mode === 'auto'}
          onClick={() => onChoice({ mode: 'auto' })}
          className={`${CHIP} ${choice.mode === 'auto' ? ON : OFF}`}
        >
          {nativeName(autoTarget)}
          {choice.mode === 'auto' && <Star />}
        </button>
      )}
      <button type="button" aria-pressed={englishOn} onClick={() => onChoice({ mode: 'en' })} className={`${CHIP} ${englishOn ? ON : OFF}`}>
        {t('reader.language.english')}
      </button>
      <div className="relative">
        <Languages className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          role="combobox"
          aria-label={t('reader.language.other')}
          aria-autocomplete="list"
          aria-expanded={results.length > 0}
          aria-controls={results.length > 0 ? listId : undefined}
          aria-activedescendant={results.length ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={t("reader.otherPlaceholder")}
          value={editing ? query : choice.mode === 'custom' ? nativeName(choice.lang) : ''}
          onFocus={() => {
            setEditing(true)
            setQuery('')
            setActive(0)
          }}
          onBlur={() => setEditing(false)}
          onChange={(e) => {
            setEditing(true)
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              if (results.length) setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length)
            } else if (e.key === 'Enter' && results[active]) {
              e.preventDefault()
              pick(results[active])
            } else if (e.key === 'Escape') {
              setEditing(false)
              setQuery('')
            }
          }}
          className={`${CHIP} w-28 pl-7 placeholder:text-muted-foreground focus:w-44 focus:border-primary focus:bg-secondary focus:text-foreground focus:outline-none ${
            choice.mode === 'custom' && !editing
              ? ON
              : 'border border-border bg-background/60 text-muted-foreground hover:border-border hover:text-foreground'
          }`}
        />
        {choice.mode === 'custom' && !editing && !isEnglish(choice.lang) && (
          <span className="pointer-events-none absolute top-0.5 right-1.5">
            <Star />
          </span>
        )}
        {results.length > 0 && (
          <ul
            id={listId}
            role="listbox"
            aria-label={t('reader.language.options')}
            className="absolute top-full left-0 z-20 mt-1 max-h-72 w-60 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-lg"
          >
            {results.map((l, i) => {
              const own = nativeName(l.code)
              return (
                <li
                  key={l.code}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  // mousedown, not click: the input's blur would close the list first.
                  onMouseDown={(e) => {
                    e.preventDefault()
                    pick(l)
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-baseline justify-between gap-3 rounded-lg px-2.5 py-1.5 text-sm ${
                    i === active ? 'bg-primary-soft text-primary-soft-foreground' : ''
                  }`}
                >
                  <span>{own}</span>
                  {own.toLowerCase() !== l.name.toLowerCase() && <span className="truncate text-xs text-muted-foreground">{l.name}</span>}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
})
