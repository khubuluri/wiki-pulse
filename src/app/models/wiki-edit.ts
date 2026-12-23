import { Article } from './article';

export interface WikiEdit extends Article {
  /** The language and Wikipedia's revision number, so the same edit has one ID wherever it comes from. */
  readonly id: string;
  /** A random ID that stands in for the editor, or `null` if Wikipedia hides who it was. */
  readonly editor: string | null;
  readonly url: string;
  readonly time: Date;
}
