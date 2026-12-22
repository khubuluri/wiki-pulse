import { Article } from './article';

/** The place an article is about. It is not where the editor is. */
export interface Place extends Article {
  /** The Wikidata ID, shared by every language's article about the place, or else the article key. */
  readonly id: string;
  readonly longitude: number;
  readonly latitude: number;
}
