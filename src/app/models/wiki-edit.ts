import { Article } from './article';

export interface WikiEdit extends Article {
  readonly id: string;
  readonly url: string;
  readonly time: Date;
}
