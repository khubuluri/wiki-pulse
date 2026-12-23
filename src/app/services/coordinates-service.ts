import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, catchError, exhaustMap, interval, map, scan, timeout } from 'rxjs';
import { Article, articleKey } from '../models/article';
import { LanguageCode } from '../models/language';
import { Place } from '../models/place';
import { EditFeedService } from './edit-feed-service';
import { CoordinatesResponse, rateLimitWait, toPlaces } from './wikipedia-api';

/** One request at most per tick, so never more than 48 a minute. */
const TICK_MS = 1_250;
/** How long titles wait, so that one request covers many of them. */
const BATCH_WINDOW_MS = 10_000;
const MAX_TITLES_PER_REQUEST = 50;
const TIME_LIMIT_MS = 10_000;

interface Batch {
  readonly language: LanguageCode;
  readonly titles: readonly string[];
}

/** Titles waiting to be looked up in one language's Wikipedia. */
interface Queue {
  readonly titles: Set<string>;
  waitingSince: number;
}

/** Finds the places that edited articles are about, asking one Wikipedia at a time. */
@Injectable({ providedIn: 'root' })
export class CoordinatesService {
  private readonly http = inject(HttpClient);

  private readonly seen = new Set<string>();
  private readonly queues = new Map<LanguageCode, Queue>();
  private pausedUntil = 0;

  /** The place each article is about, by article key. Articles without a place are left out. */
  readonly placeByArticle = toSignal(
    interval(TICK_MS).pipe(
      // Ticks that arrive during a request are skipped, so requests never overlap.
      exhaustMap(() => this.lookUpNextBatch()),
      scan(addPlaces, new Map<string, Place>()),
    ),
    { initialValue: new Map<string, Place>() },
  );

  /** One entry per place, however many languages edit it. */
  readonly places = computed(() => uniquePlaces(this.placeByArticle()));

  constructor() {
    inject(EditFeedService)
      .edits$.pipe(takeUntilDestroyed())
      .subscribe((edit) => {
        const key = articleKey(edit);
        if (!this.seen.has(key)) {
          this.seen.add(key);
          this.enqueue(edit);
        }
      });
  }

  private enqueue({ language, title }: Article): void {
    const queue = this.queues.get(language);
    if (queue) {
      queue.titles.add(title);
    } else {
      this.queues.set(language, { titles: new Set([title]), waitingSince: Date.now() });
    }
  }

  private lookUpNextBatch(): Observable<readonly Place[]> {
    const batch = Date.now() < this.pausedUntil ? null : this.takeBatch();
    return batch ? this.lookUp(batch) : EMPTY;
  }

  /** Takes titles from the language that has waited longest, once it has waited long enough. */
  private takeBatch(): Batch | null {
    const [longestWaiting] = [...this.queues].sort(
      ([, a], [, b]) => a.waitingSince - b.waitingSince,
    );
    if (!longestWaiting) return null;

    const [language, queue] = longestWaiting;
    if (Date.now() - queue.waitingSince < BATCH_WINDOW_MS) return null;

    const titles = [...queue.titles].slice(0, MAX_TITLES_PER_REQUEST);
    titles.forEach((title) => queue.titles.delete(title));
    if (queue.titles.size > 0) {
      queue.waitingSince = Date.now();
    } else {
      this.queues.delete(language);
    }
    return { language, titles };
  }

  private lookUp({ language, titles }: Batch): Observable<readonly Place[]> {
    const params = {
      action: 'query',
      prop: 'coordinates|pageprops',
      ppprop: 'wikibase_item',
      colimit: 'max',
      titles: titles.join('|'),
      format: 'json',
      formatversion: '2',
      origin: '*',
    };

    return this.http
      .get<CoordinatesResponse>(`https://${language}.wikipedia.org/w/api.php`, { params })
      .pipe(
        timeout(TIME_LIMIT_MS),
        map((response) => toPlaces(response, language)),
        catchError((error: unknown) => {
          this.recover({ language, titles }, error);
          return EMPTY;
        }),
      );
  }

  private recover({ language, titles }: Batch, error: unknown): void {
    const wait = rateLimitWait(error);
    if (wait !== null) {
      console.warn(`Wikipedia asked us to slow down. Pausing lookups for ${wait / 1000} seconds.`);
      this.pausedUntil = Date.now() + wait;
      titles.forEach((title) => this.enqueue({ language, title }));
      return;
    }

    console.error(`Coordinate lookup failed for ${language}`, error);
    // Let these articles be looked up again the next time someone edits them.
    titles.forEach((title) => this.seen.delete(articleKey({ language, title })));
  }
}

function addPlaces(
  known: ReadonlyMap<string, Place>,
  found: readonly Place[],
): ReadonlyMap<string, Place> {
  if (found.length === 0) return known;
  return new Map([...known, ...found.map((place) => [articleKey(place), place] as const)]);
}

function uniquePlaces(placeByArticle: ReadonlyMap<string, Place>): readonly Place[] {
  const byId = new Map<string, Place>();
  for (const place of placeByArticle.values()) {
    if (!byId.has(place.id)) byId.set(place.id, place);
  }
  return [...byId.values()];
}
