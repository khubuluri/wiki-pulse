import { LanguageCode } from './language';

/** What the card shows about a place. */
export interface PlaceDetails {
  readonly title: string;
  /** A few English words from Wikidata, such as "village in France". */
  readonly description: string | null;
  /** The first sentences of the article. */
  readonly text: string | null;
  /** The language of the title and the text. Not English if there is no English article. */
  readonly language: LanguageCode;
  /** The article that the title and the text come from. */
  readonly url: string;
  /** `undefined` while it is still being looked up, and `null` if there is none. */
  readonly picture: Picture | null | undefined;
}

export interface Picture {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  /** The picture's own page. */
  readonly pageUrl: string;
  /** Such as "CC BY-SA 4.0". */
  readonly licence: string;
  /** As the author wants to be named, which can be a username. Only ever shown as the credit. */
  readonly author: string | null;
}
