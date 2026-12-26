import { Kind } from './kind';

/** What Wikidata says about a place. Either list can be empty. */
export interface PlaceFacts {
  /** The kind that says most comes first. */
  readonly kinds: readonly Kind[];
  /** Two-letter codes, such as PT. A river can be in several countries. */
  readonly countries: readonly string[];
}
