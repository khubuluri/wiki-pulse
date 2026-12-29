import { Injectable, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Observable,
  bufferTime,
  catchError,
  filter,
  map,
  mergeMap,
  retry,
  scan,
  startWith,
  switchMap,
  timer,
} from 'rxjs';
import { PlaceFacts } from '../models/place-facts';
import { Trail } from '../models/trail';
import { TrailService } from './trail-service';
import { FactsResponse, factsQuery, toFacts } from './wikidata-query';
import { WikipediaClient } from './wikipedia-client';

/** How long places wait, so that one request covers many of them. A full request goes at once. */
const BATCH_WINDOW_MS = 2_000;
/** The query is part of the web address, which has a maximum length. */
const MAX_IDS_PER_REQUEST = 50;
const RETRY_MS = 30_000;
const UNKNOWN: PlaceFacts = { kinds: [], countries: [], parts: [] };

/** Finds out what the places in trails are, and where. Other places are never asked about. */
@Injectable({ providedIn: 'root' })
export class PlaceFactsService {
  private readonly wikipedia = inject(WikipediaClient);
  private readonly asked = new Set<string>();

  /** By place ID. A place is missing while it waits for an answer, and unknown if that fails. */
  readonly factsById = toSignal(
    toObservable(inject(TrailService).trails).pipe(
      mergeMap((trails) => this.newIds(trails)),
      bufferTime(BATCH_WINDOW_MS, null, MAX_IDS_PER_REQUEST),
      filter((ids) => ids.length > 0),
      mergeMap((ids) => this.lookUp(ids)),
      scan(
        (known: ReadonlyMap<string, PlaceFacts>, found) => new Map([...known, ...found]),
        new Map<string, PlaceFacts>(),
      ),
    ),
    { initialValue: new Map<string, PlaceFacts>() as ReadonlyMap<string, PlaceFacts> },
  );

  private newIds(trails: readonly Trail[]): string[] {
    const ids = new Set(trails.flatMap(({ stops }) => stops.map(({ place }) => place.id)));
    const fresh = [...ids].filter((id) => /^Q\d+$/.test(id) && !this.asked.has(id));
    fresh.forEach((id) => this.asked.add(id));
    return fresh;
  }

  private lookUp(ids: readonly string[]): Observable<ReturnType<typeof toFacts>> {
    const request = this.wikipedia
      .queryWikidata<FactsResponse>(factsQuery(ids))
      .pipe(map((response) => toFacts(response, ids)));

    return request.pipe(
      // After a failure, trails get a plain description for now, and two more tries.
      catchError(() =>
        timer(RETRY_MS).pipe(
          switchMap(() => request),
          retry(1),
          startWith(ids.map((id) => [id, UNKNOWN] as const)),
        ),
      ),
      catchError((error: unknown) => {
        console.error('Could not look up what places are', error);
        // Let them be looked up again when a trail changes.
        ids.forEach((id) => this.asked.delete(id));
        return EMPTY;
      }),
    );
  }
}
