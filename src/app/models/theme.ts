import { Kind } from './kind';

/** What the places of a trail have in common. "Whole" means every place, and otherwise it is most. */
export interface Theme {
  /** Missing if the places are too different. */
  readonly kind?: Kind;
  readonly isKindWhole: boolean;
  /** One country, or two that hold every place between them. Empty if there are more. */
  readonly countries: readonly string[];
  readonly isCountryWhole: boolean;
  /** How many countries the places are in, as far as we know. */
  readonly countryCount: number;
}
