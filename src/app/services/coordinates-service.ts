import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, catchError, concatMap, filter, interval, map, scan } from 'rxjs';
import { Place } from '../models/place';
import { EditFeedService } from './edit-feed-service';

const API_URL = 'https://en.wikipedia.org/w/api.php';
const LOOKUP_INTERVAL_MS = 10_000;
const MAX_TITLES_PER_REQUEST = 50;

interface CoordinatesResponse {
  readonly query?: {
    readonly pages: readonly {
      readonly title: string;
      readonly coordinates?: readonly {
        readonly lat: number;
        readonly lon: number;
        readonly globe: string;
      }[];
    }[];
  };
}

/** Looks up where edited articles are, one batch at a time. */
@Injectable({ providedIn: 'root' })
export class CoordinatesService {
  private readonly http = inject(HttpClient);

  private readonly seen = new Set<string>();
  private readonly waiting = new Set<string>();

  readonly places = toSignal(
    interval(LOOKUP_INTERVAL_MS).pipe(
      map(() => this.takeBatch()),
      filter((titles) => titles.length > 0),
      concatMap((titles) => this.lookUp(titles)),
      scan((places: readonly Place[], found) => [...places, ...found], []),
    ),
    { initialValue: [] },
  );

  constructor() {
    inject(EditFeedService)
      .edits$.pipe(takeUntilDestroyed())
      .subscribe(({ title }) => {
        if (!this.seen.has(title)) {
          this.seen.add(title);
          this.waiting.add(title);
        }
      });
  }

  private takeBatch(): string[] {
    const titles = [...this.waiting].slice(0, MAX_TITLES_PER_REQUEST);
    titles.forEach((title) => this.waiting.delete(title));
    return titles;
  }

  private lookUp(titles: string[]): Observable<Place[]> {
    const params = {
      action: 'query',
      prop: 'coordinates',
      colimit: 'max',
      titles: titles.join('|'),
      format: 'json',
      formatversion: '2',
      origin: '*',
    };

    return this.http.get<CoordinatesResponse>(API_URL, { params }).pipe(
      map(toPlaces),
      catchError((error: unknown) => {
        console.error('Coordinate lookup failed', error);
        // Let these articles be looked up again the next time someone edits them.
        titles.forEach((title) => this.seen.delete(title));
        return EMPTY;
      }),
    );
  }
}

function toPlaces(response: CoordinatesResponse): Place[] {
  return (response.query?.pages ?? []).flatMap(({ title, coordinates }) => {
    // Craters on Mars and the Moon have coordinates too.
    const location = coordinates?.find(({ globe }) => globe === 'earth');
    return location ? [{ title, longitude: location.lon, latitude: location.lat }] : [];
  });
}
