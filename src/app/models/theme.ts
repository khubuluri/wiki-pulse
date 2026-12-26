import { Kind } from './kind';

/** What the places of a trail have in common. */
export interface Theme {
  /** Missing if the places are too different. */
  readonly kind?: Kind;
  /** One country, or two that hold every place between them. Empty if there are more. */
  readonly countries: readonly string[];
  /** Whether the kind and the countries are true of every place, or only of most. */
  readonly isWhole: boolean;
  /** How many countries the places are in, as far as we know. */
  readonly countryCount: number;
}
