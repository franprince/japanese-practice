import { getRequestLanguage, loadServerReaderMessages } from "@/lib/i18n/server"
import { ReaderPageClient } from "./reader-page-client"

export default async function ReaderPage() {
  const initialLang = await getRequestLanguage()
  const initialMessages = await loadServerReaderMessages(initialLang)
  return <ReaderPageClient initialLang={initialLang} initialMessages={initialMessages} />
}
