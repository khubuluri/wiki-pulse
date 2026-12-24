import { Place } from './place';

/** An edit to an article about a place. */
export interface PlacedEdit {
  /** A random ID that stands in for the editor. Never a username. */
  readonly editor: string;
  readonly place: Place;
  readonly time: Date;
}

/** Different places that one editor worked on, one soon after another. */
export interface Trail {
  /** Identifies the trail while it is shown: only an editor's newest one is. */
  readonly editor: string;
  /** In time order, each place once, with the time of its first edit. */
  readonly stops: readonly TrailStop[];
}

export type TrailStop = Omit<PlacedEdit, 'editor'>;
