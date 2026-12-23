import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Observable,
  buffer,
  catchError,
  exhaustMap,
  filter,
  groupBy,
  map,
  mergeMap,
  scan,
  timer,
} from 'rxjs';
import { Article, articleKey } from '../models/article';
import { LanguageCode } from '../models/language';
import { Place } from '../models/place';
import { EditFeedService } from './edit-feed-service';
import { RecentEditsService } from './recent-edits-service';
import { CoordinatesResponse, toPlaces } from './wikipedia-api';
import { WikipediaClient } from './wikipedia-client';

/** How long titles wait, so that one request covers many of them. */
const BATCH_WINDOW_MS = 10_000;
const MAX_TITLES_PER_REQUEST = 50;

/** Finds the places that edited articles are about. */
@Injectable({ providedIn: 'root' })
export class CoordinatesService {
  private readonly wikipedia = inject(WikipediaClient);
  private readonly recent = inject(RecentEditsService);
  private readonly seen = new Set<string>();

  private readonly lookedUp = toSignal(
    inject(EditFeedService).edits$.pipe(
      filter((edit) => this.isNew(edit)),
      groupBy(({ language }) => language, { element: ({ title }) => title }),
      mergeMap((titles$) =>
        titles$.pipe(
          // The first title starts the window. When it closes, the next title starts another.
          buffer(titles$.pipe(exhaustMap(() => timer(BATCH_WINDOW_MS)))),
          map((titles) => titles.filter((title) => this.isUnknown(titles$.key, title))),
          mergeMap(inBatches),
          mergeMap((titles) => this.lookUp(titles$.key, titles)),
        ),
      ),
      scan(addPlaces, new Map<string, Place>()),
    ),
    { initialValue: new Map<string, Place>() },
  );

  /** The place each article is about, by article key. Articles without a place are left out. */
  readonly placeByArticle = computed(() => addPlaces(this.lookedUp(), this.recent.places()));

  /** One entry per place, however many languages edit it. */
  readonly places = computed(() => uniquePlaces(this.placeByArticle()));

  private isNew(article: Article): boolean {
    const key = articleKey(article);
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    return true;
  }

  /** Checked after the wait, because the recent edits have usually loaded by then. */
  private isUnknown(language: LanguageCode, title: string): boolean {
    return !this.recent.articleKeys().has(articleKey({ language, title }));
  }

  private lookUp(language: LanguageCode, titles: readonly string[]): Observable<readonly Place[]> {
    const params = {
      action: 'query',
      prop: 'coordinates|pageprops',
      ppprop: 'wikibase_item',
      colimit: 'max',
      titles: titles.join('|'),
    };

    return this.wikipedia.get<CoordinatesResponse>(`${language}.wikipedia.org`, params).pipe(
      map((response) => toPlaces(response, language)),
      catchError((error: unknown) => {
        console.error(`Coordinate lookup failed for ${language}`, error);
        // Let these articles be looked up again the next time someone edits them.
        titles.forEach((title) => this.seen.delete(articleKey({ language, title })));
        return EMPTY;
      }),
    );
  }
}

function inBatches(titles: readonly string[]): string[][] {
  const batches: string[][] = [];
  for (let i = 0; i < titles.length; i += MAX_TITLES_PER_REQUEST) {
    batches.push(titles.slice(i, i + MAX_TITLES_PER_REQUEST));
  }
  return batches;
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
