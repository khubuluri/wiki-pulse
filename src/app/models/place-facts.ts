import { Kind } from './kind';

/** A state, a province or a similar part of a country. */
export interface CountryPart {
  /** The country's code comes first, such as DE-BY. */
  readonly code: string;
  readonly name: string;
  /** The code of the larger part it belongs to, if there is one. */
  readonly within?: string;
}

/** What Wikidata says about a place. Every list can be empty. */
export interface PlaceFacts {
  /** The kind that says most comes first. */
  readonly kinds: readonly Kind[];
  /** Two-letter codes, such as PT. A river can be in several countries. */
  readonly countries: readonly string[];
  readonly parts: readonly CountryPart[];
}
