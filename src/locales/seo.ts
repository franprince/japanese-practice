// Server-only SEO descriptions used exclusively by src/lib/seo.ts and route metadata files.
export const SEO_LOCALES = {
  "en": {
    "seo.home.description": "Master Japanese with interactive quizzes: practice kana words, kanji readings, numbers, and dates. Track streaks, customize difficulty, and build fluency at your own pace.",
    "seo.words.description": "Practice reading and writing Japanese words in hiragana and katakana. Type each word in romaji, track your streak, and customize character groups and word length.",
    "seo.kanji.description": "Match kanji with their readings and meanings across JLPT levels N5 through N1. Practice on'yomi and kun'yomi with multiple-choice or typed answers.",
    "seo.numbers.description": "Practice writing Japanese numbers in kanji and reading kanji numbers as Arabic numerals, with flexible difficulty levels and keypad input.",
    "seo.dates.description": "Practice reading and writing Japanese dates. Learn days, months, weekdays, and full date readings with instant feedback and streak tracking.",
    "seo.reader.description": "Paste Japanese text, romaji or a Spotify song link and get furigana, romaji, a translation, a word-by-word breakdown and kanji details with stroke order."
  },
  "es": {
    "seo.home.description": "Domina el japonés con cuestionarios interactivos de palabras en kana, lecturas de kanji, números y fechas. Sigue tus rachas, ajusta la dificultad y avanza a tu ritmo.",
    "seo.words.description": "Practica la lectura y escritura de palabras japonesas en hiragana y katakana. Escribe cada palabra en rōmaji y personaliza los grupos y la longitud.",
    "seo.kanji.description": "Relaciona kanji con sus lecturas y significados desde JLPT N5 hasta N1. Practica on'yomi y kun'yomi con opciones o respuestas escritas.",
    "seo.numbers.description": "Practica la escritura de números japoneses en kanji y la lectura de kanji como cifras arábigas, con niveles de dificultad y teclado en pantalla.",
    "seo.dates.description": "Practica la lectura y escritura de fechas japonesas. Aprende días, meses, días de la semana y fechas completas con respuesta inmediata.",
    "seo.reader.description": "Pega texto en japonés, rōmaji o el enlace de una canción de Spotify y obtén furigana, rōmaji, una traducción, el desglose de cada palabra y los kanji con su orden de trazos."
  },
  "ja": {
    "seo.home.description": "かなの単語、漢字の読み方、数字、日付をインタラクティブなクイズで練習。難易度を調整し、連続正解を記録しながら自分のペースで日本語力を伸ばせます。",
    "seo.words.description": "ひらがなとカタカナの単語を読んで書く練習。ローマ字で答え、連続正解を記録しながら文字グループや単語の長さを調整できます。",
    "seo.kanji.description": "JLPT N5からN1までの漢字と読み方・意味を組み合わせる練習。音読みと訓読みを選択式または入力式で学べます。",
    "seo.numbers.description": "日本語の数字を漢字で書き、漢数字をアラビア数字で読む練習。難易度を調整し、キーパッドで入力できます。",
    "seo.dates.description": "日本語の日付を読んで書く練習。日、月、曜日、日付全体の読み方を即時フィードバック付きで学べます。",
    "seo.reader.description": "日本語の文章、ローマ字、Spotifyの曲のリンクを貼り付けて、ふりがな、ローマ字、翻訳、単語ごとの解説、書き順付きの漢字情報を表示します。"
  }
} as const

export type SeoDescriptionKey = keyof typeof SEO_LOCALES.en
