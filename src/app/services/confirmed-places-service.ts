import { Injectable, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Observable, bufferTime, catchError, filter, map, mergeMap, of, retry, scan } from 'rxjs';
import { Place } from '../models/place';
import { CoordinatesService } from './coordinates-service';
import { CoordinatesResponse, toLocatedTitles } from './wikipedia-api';
import { WikipediaClient } from './wikipedia-client';

/** How long places wait, so that one request covers many of them. A full request goes at once. */
const BATCH_WINDOW_MS = 2_000;
const MAX_IDS_PER_REQUEST = 50;

/**
 * Keeps only places that have coordinates in Wikidata too. Articles about companies and people
 * often have the coordinates of an address, but their Wikidata entries do not.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmedPlacesService {
  private readonly wikipedia = inject(WikipediaClient);
  private readonly found = inject(CoordinatesService).placeByArticle;
  private readonly asked = new Set<string>();

  private readonly confirmedIds = toSignal(
    toObservable(this.found).pipe(
      mergeMap((places) => this.newIds(places)),
      bufferTime(BATCH_WINDOW_MS, null, MAX_IDS_PER_REQUEST),
      filter((ids) => ids.length > 0),
      mergeMap((ids) => this.confirm(ids)),
      scan((all: ReadonlySet<string>, ids) => new Set([...all, ...ids]), new Set<string>()),
    ),
    { initialValue: new Set<string>() },
  );

  /** The confirmed place each article is about, by article key. */
  readonly placeByArticle = computed<ReadonlyMap<string, Place>>(() => {
    const confirmed = this.confirmedIds();
    return new Map([...this.found()].filter(([, { id }]) => confirmed.has(id)));
  });

  private newIds(places: ReadonlyMap<string, Place>): string[] {
    const ids = new Set([...places.values()].map(({ id }) => id));
    // Places without a Wikidata entry have an article key instead, and cannot be confirmed.
    const fresh = [...ids].filter((id) => /^Q\d+$/.test(id) && !this.asked.has(id));
    fresh.forEach((id) => this.asked.add(id));
    return fresh;
  }

  private confirm(ids: readonly string[]): Observable<readonly string[]> {
    const params = {
      action: 'query',
      prop: 'coordinates',
      coprimary: 'all',
      colimit: 'max',
      titles: ids.join('|'),
    };

    return this.wikipedia.get<CoordinatesResponse>('www.wikidata.org', params).pipe(
      retry(1),
      map(toLocatedTitles),
      catchError((error: unknown) => {
        // A few wrong dots are better than an empty map.
        console.error('Wikidata check failed, so these places are shown unchecked', error);
        return of(ids);
      }),
    );
  }
}
