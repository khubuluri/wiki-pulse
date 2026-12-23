import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Observable,
  catchError,
  expand,
  from,
  map,
  mergeMap,
  retry,
  scan,
  shareReplay,
  take,
} from 'rxjs';
import { articleKey } from '../models/article';
import { LANGUAGES, LanguageCode } from '../models/language';
import { Place } from '../models/place';
import { WikiEdit } from '../models/wiki-edit';
import { RecentChangesResponse, toEdits, toPlaces } from './wikipedia-api';
import { WikipediaClient } from './wikipedia-client';

export const LOAD_MINUTES = 20;
/** 20 minutes of English takes two or three pages. This stops a wrong clock from loading hours. */
const MAX_PAGES = 5;

interface Loaded {
  readonly answeredAt: Date | null;
  readonly edits: readonly WikiEdit[];
  readonly places: readonly Place[];
}

/** Loads the edits from just before the page opened, together with their places. */
@Injectable({ providedIn: 'root' })
export class RecentEditsService {
  private readonly wikipedia = inject(WikipediaClient);

  private readonly pages$ = from(Object.keys(LANGUAGES) as LanguageCode[]).pipe(
    mergeMap((language) => this.load(language)),
    shareReplay(),
  );
  private readonly loaded = toSignal(
    this.pages$.pipe(scan((all: readonly Loaded[], page) => [...all, page], [])),
    { initialValue: [] },
  );

  /**
   * When Wikipedia gave its first answer, by its own clock. The loaded edits are complete until
   * then. Emits nothing if every request fails.
   */
  readonly firstAnswerAt$ = this.pages$.pipe(
    take(1),
    map(({ answeredAt }) => answeredAt),
  );

  readonly edits = computed(() => this.loaded().flatMap(({ edits }) => edits));
  readonly places = computed(() => this.loaded().flatMap(({ places }) => places));
  /** Articles whose place, or lack of one, is already known. */
  readonly articleKeys = computed(() => new Set(this.edits().map(articleKey)));

  private load(language: LanguageCode): Observable<Loaded> {
    const since = new Date(Date.now() - LOAD_MINUTES * 60_000).toISOString();
    const request = (next: Record<string, string> = {}) =>
      this.wikipedia
        .get<RecentChangesResponse>(`${language}.wikipedia.org`, { ...query(since), ...next })
        .pipe(retry(1));

    return request().pipe(
      expand((response, index) =>
        response.continue && index + 1 < MAX_PAGES ? request(response.continue) : EMPTY,
      ),
      map((response) => ({
        answeredAt: response.curtimestamp ? new Date(response.curtimestamp) : null,
        edits: toEdits(response, language),
        places: toPlaces(response, language),
      })),
      catchError(() => {
        // Without the error itself, because a broken reply could contain usernames.
        console.error(`Could not load recent edits in ${LANGUAGES[language]}`);
        return EMPTY;
      }),
    );
  }
}

/** Asks for the edits (`rc…`) and the coordinates of the same articles (`grc…`) in one request. */
function query(since: string): Record<string, string> {
  return {
    action: 'query',
    curtimestamp: '1',
    list: 'recentchanges',
    rcprop: 'title|timestamp|user|ids',
    rcnamespace: '0',
    rcshow: '!bot',
    rctype: 'edit|new',
    rclimit: 'max',
    rcend: since,
    generator: 'recentchanges',
    grcnamespace: '0',
    grcshow: '!bot',
    grctype: 'edit|new',
    grclimit: 'max',
    grcend: since,
    prop: 'coordinates|pageprops',
    colimit: 'max',
    ppprop: 'wikibase_item',
  };
}
