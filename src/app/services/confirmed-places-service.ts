import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Observable, bufferTime, catchError, filter, map, mergeMap, of, retry, scan } from 'rxjs';
import { Location, Place, PossiblePlace } from '../models/place';
import { CoordinatesService } from './coordinates-service';
import { CoordinatesResponse, toLocations } from './wikipedia-api';
import { WikipediaClient } from './wikipedia-client';

/** How long places wait, so that one request covers many of them. A full request goes at once. */
const BATCH_WINDOW_MS = 2_000;
const MAX_IDS_PER_REQUEST = 50;

type Confirmed = ReadonlyMap<string, Location | undefined>;

/**
 * Keeps only places that have coordinates in Wikidata too. Articles about companies and people
 * often have the coordinates of an address, but their Wikidata entries do not. For articles that do
 * not give any, those of Wikidata are used.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmedPlacesService {
  private readonly wikipedia = inject(WikipediaClient);
  private readonly found = inject(CoordinatesService).placeByArticle;
  private readonly asked = new Set<string>();
  /** The places that got their location here. Always the same objects, or the map would redraw. */
  private readonly located = new Map<string, Place>();

  /** By ID. Without a location if the check failed. */
  private readonly confirmed = toSignal(
    toObservable(this.found).pipe(
      mergeMap((places) => this.newIds(places)),
      bufferTime(BATCH_WINDOW_MS, null, MAX_IDS_PER_REQUEST),
      filter((ids) => ids.length > 0),
      mergeMap((ids) => this.confirm(ids)),
      scan((all: Confirmed, found) => new Map([...all, ...found]), new Map() as Confirmed),
    ),
    { initialValue: new Map() as Confirmed },
  );

  /** The confirmed place each article is about, by article key. */
  readonly placeByArticle = computed<ReadonlyMap<string, Place>>(() => {
    const confirmed = this.confirmed();
    return new Map(
      [...this.found()].flatMap(([key, place]) => {
        if (!confirmed.has(place.id)) return [];
        if ('longitude' in place) return [[key, place] as const];
        const location = confirmed.get(place.id);
        if (!location) return [];
        const located = this.located.get(key) ?? { ...place, ...location };
        this.located.set(key, located);
        return [[key, located] as const];
      }),
    );
  });

  private newIds(places: ReadonlyMap<string, PossiblePlace>): string[] {
    const ids = new Set([...places.values()].map(({ id }) => id));
    // Places without a Wikidata entry have an article key instead, and cannot be confirmed.
    const fresh = [...ids].filter((id) => /^Q\d+$/.test(id) && !this.asked.has(id));
    fresh.forEach((id) => this.asked.add(id));
    return fresh;
  }

  private confirm(ids: readonly string[]): Observable<Confirmed> {
    const params = {
      action: 'query',
      prop: 'coordinates',
      coprimary: 'all',
      colimit: 'max',
      titles: ids.join('|'),
    };

    return this.wikipedia.get<CoordinatesResponse>('www.wikidata.org', params).pipe(
      retry(1),
      map(toLocations),
      catchError((error: unknown) => {
        // A few wrong dots are better than an empty map.
        console.error('Wikidata check failed, so these places are shown unchecked', error);
        return of(new Map(ids.map((id) => [id, undefined] as const)));
      }),
    );
  }
}
