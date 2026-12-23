import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Observable,
  Subject,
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

/** Loads the edits of the last 20 minutes, together with their places. */
@Injectable({ providedIn: 'root' })
export class RecentEditsService {
  private readonly wikipedia = inject(WikipediaClient);

  private readonly loads = new Subject<Observable<Loaded>>();
  private readonly loaded = toSignal(
    this.loads.pipe(
      mergeMap((pages$) => pages$),
      scan((all: readonly Loaded[], page) => [...all, page], []),
    ),
    { initialValue: [] },
  );

  /** Where the first load started. */
  private oldest?: Date;

  readonly edits = computed(() => this.loaded().flatMap(({ edits }) => edits));
  readonly places = computed(() => this.loaded().flatMap(({ places }) => places));
  /** Articles whose place, or lack of one, is already known. */
  readonly articleKeys = computed(() => new Set(this.edits().map(articleKey)));

  /**
   * Loads the last 20 minutes, on opening and after an interruption. Gives the time of Wikipedia's
   * first answer, by its own clock: the loaded edits are complete until then. Gives nothing if
   * every request fails.
   */
  loadRecent(): Observable<Date | null> {
    const start = minutesBefore(new Date(), LOAD_MINUTES);
    this.oldest ??= start;
    return this.load(start).pipe(
      take(1),
      map(({ answeredAt }) => answeredAt),
    );
  }

  /** Loads the 20 minutes before those loaded on opening, for when there is little to show. */
  loadEarlier(): void {
    if (this.oldest) this.load(minutesBefore(this.oldest, LOAD_MINUTES), this.oldest);
  }

  private load(start: Date, end?: Date): Observable<Loaded> {
    const pages$ = from(Object.keys(LANGUAGES) as LanguageCode[]).pipe(
      mergeMap((language) => this.loadLanguage(language, query(start, end))),
      shareReplay(),
    );
    this.loads.next(pages$);
    return pages$;
  }

  private loadLanguage(language: LanguageCode, params: Record<string, string>): Observable<Loaded> {
    const request = (next: Record<string, string> = {}) =>
      this.wikipedia
        .get<RecentChangesResponse>(`${language}.wikipedia.org`, { ...params, ...next })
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

function minutesBefore(time: Date, minutes: number): Date {
  return new Date(time.getTime() - minutes * 60_000);
}

/** Asks for the edits (`rc…`) and the coordinates of the same articles (`grc…`) in one request. */
function query(start: Date, end?: Date): Record<string, string> {
  // Wikipedia lists the newest edits first, so its "end" is our start.
  const rcend = start.toISOString();
  const rcstart = end?.toISOString();
  return {
    ...(rcstart && { rcstart, grcstart: rcstart }),
    action: 'query',
    curtimestamp: '1',
    list: 'recentchanges',
    rcprop: 'title|timestamp|user|ids',
    rcnamespace: '0',
    rcshow: '!bot',
    rctype: 'edit|new',
    rclimit: 'max',
    rcend,
    generator: 'recentchanges',
    grcnamespace: '0',
    grcshow: '!bot',
    grctype: 'edit|new',
    grclimit: 'max',
    grcend: rcend,
    prop: 'coordinates|pageprops',
    colimit: 'max',
    ppprop: 'wikibase_item',
  };
}
