/** The 10 Wikipedias with the most human edits (September to November 2026), plus Georgian. */
export const LANGUAGES = {
  en: 'English',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  ru: 'Russian',
  ja: 'Japanese',
  it: 'Italian',
  zh: 'Chinese',
  tr: 'Turkish',
  pl: 'Polish',
  ka: 'Georgian',
} as const;

export type LanguageCode = keyof typeof LANGUAGES;

/** Their articles show coordinates, but the API does not give them. Wikidata has them too. */
export const LANGUAGES_WITHOUT_COORDINATES: ReadonlySet<LanguageCode> = new Set(['ka']);

/** Turns a wiki name such as `enwiki` into its language, or `null` if we do not follow it. */
export function languageOfWiki(wiki: string | undefined): LanguageCode | null {
  const code = wiki?.match(/^(\w+)wiki$/)?.[1];
  return code && Object.hasOwn(LANGUAGES, code) ? (code as LanguageCode) : null;
}
