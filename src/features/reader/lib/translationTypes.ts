// Source indices are inclusive; a translated sentence may span several lyric lines.
export type TranslationGroup = { start: number; end: number; text: string }

export type TranslationErrorCode =
  | 'unconfigured'
  | 'invalid_input'
  | 'unsupported_language'
  | 'quota_exceeded'
  | 'rate_limited'
  | 'auth_failed'
  | 'timeout'
  | 'unreachable'
  | 'upstream_error'
  | 'empty_response'
