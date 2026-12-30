import { Article } from './article';

export interface Location {
  readonly longitude: number;
  readonly latitude: number;
}

/** The place an article is about. It is not where the editor is. */
export interface Place extends Article, Location {
  /** The Wikidata ID, shared by every language's article about the place, or else the article key. */
  readonly id: string;
}

/** Before the check with Wikidata. Without a location, it may not even be a place. */
export type PossiblePlace = Place | Omit<Place, keyof Location>;
