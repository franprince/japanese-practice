import { memo } from 'react'
import { Dialog, DialogContent, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog'
import { useReaderI18n as useI18n } from '../i18n'
import { KanjiDetails } from './KanjiDetails'

export { KanjiDetails } from './KanjiDetails'

/** Bottom sheet for narrow screens; wide screens show KanjiDetails in the page's side panel. */
export const KanjiSheet = memo(function KanjiSheet({
  open,
  char,
  dictVersion = 0,
  onClose,
  onKanji,
}: {
  open?: boolean
  char?: string
  dictVersion?: number
  onClose: () => void
  onKanji: (c: string) => void
}) {
  const { t } = useI18n()
  const isOpen = open ?? Boolean(char)

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose()
      }}
    >
      <DialogPortal>
        <DialogOverlay className="backdrop-blur-[2px]" />
        <DialogContent
          aria-describedby={undefined}
          className="inset-x-0 bottom-0 flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-[20px] shadow-2xl"
        >
          <DialogTitle className="sr-only">{char ? t('reader.kanji.label', { char }) : t('reader.kanji')}</DialogTitle>
          {char && (
            <div className="overflow-y-auto px-5 py-5">
              <KanjiDetails char={char} dictVersion={dictVersion} onKanji={onKanji} onClose={onClose} />
            </div>
          )}
        </DialogContent>
      </DialogPortal>
    </Dialog>
  )
})
