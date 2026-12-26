import { TrailText } from './trail-text';

/** A lit trail in words. */
export interface DescribedTrail {
  /** Identifies the trail, as in `Trail`. */
  readonly editor: string;
  readonly color: string;
  readonly text: TrailText;
  /** How much the text says. 0 is a clear theme in one or two countries, and 3 is neither. */
  readonly rank: number;
  readonly startedAt: Date;
}
