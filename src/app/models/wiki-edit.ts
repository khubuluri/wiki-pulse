import { Article } from './article';

export interface WikiEdit extends Article {
  readonly id: string;
  /** A random ID that stands in for the editor. Never a username. */
  readonly editor: string;
  readonly url: string;
  readonly time: Date;
}
