import { Injectable, computed, inject } from '@angular/core';
import { DescribedTrail } from '../models/described-trail';
import { Theme } from '../models/theme';
import { Trail } from '../models/trail';
import { PlaceFactsService } from './place-facts-service';
import { describeTrail } from './sentences';
import { findTheme } from './themes';
import { trailColor } from './trail-colors';
import { TrailService } from './trail-service';
import { MIN_PLACES } from './trails';

/** Puts the lit trails into words, those that say most first. */
@Injectable({ providedIn: 'root' })
export class DescribedTrailsService {
  private readonly lit = inject(TrailService).trails;
  private readonly factsById = inject(PlaceFactsService).factsById;

  readonly trails = computed<readonly DescribedTrail[]>(() =>
    this.lit()
      .flatMap((trail) => this.describe(trail) ?? [])
      .sort((a, b) => a.rank - b.rank || b.startedAt.getTime() - a.startedAt.getTime()),
  );

  /** Places that are still being looked up do not count yet. */
  private describe({ editor, stops }: Trail): DescribedTrail | null {
    const known = stops.filter(({ place }) => this.factsById().has(place.id));
    if (known.length < MIN_PLACES) return null;

    const theme = findTheme(known.flatMap(({ place }) => this.factsById().get(place.id) ?? []));
    const duration = known[known.length - 1].time.getTime() - known[0].time.getTime();
    return {
      editor,
      color: trailColor(editor),
      text: describeTrail(theme, known.length, duration),
      rank: rankOf(theme),
      // Unlike the newest place, this stays the same, so a growing trail does not move.
      startedAt: stops[0].time,
    };
  }
}

function rankOf({ kind, countries }: Theme): number {
  if (kind && !kind.isVague && countries.length > 0) return 0;
  if (kind) return 1;
  return countries.length > 0 ? 2 : 3;
}
