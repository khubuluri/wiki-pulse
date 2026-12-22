import { LanguageCode } from './language';

/** An article is identified by its language and title together: titles repeat across languages. */
export interface Article {
  readonly language: LanguageCode;
  readonly title: string;
}

export function articleKey({ language, title }: Article): string {
  return `${language}:${title}`;
}
