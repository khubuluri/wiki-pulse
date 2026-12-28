import { Kind } from './kind';
import { Area } from './region';

/** What the places of a trail have in common. "Whole" means every place, and otherwise it is most. */
export interface Theme {
  /** Missing if the places are too different. */
  readonly kind?: Kind;
  readonly isKindWhole: boolean;
  /** The smallest one that fits. Missing if the places are too far apart, or unknown. */
  readonly area?: Area;
  readonly isAreaWhole: boolean;
  /** Whether the countries we know are on different continents, without an area that fits. */
  readonly isWorldwide: boolean;
}
