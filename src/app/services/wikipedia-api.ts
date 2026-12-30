import { HttpErrorResponse } from '@angular/common/http';
import { articleKey, articleUrl } from '../models/article';
import { LANGUAGES_WITHOUT_COORDINATES, LanguageCode } from '../models/language';
import { Location, PossiblePlace } from '../models/place';
import { WikiEdit } from '../models/wiki-edit';
import { privateEditorId } from './private-editors';

/** Wikipedia's advice for when it does not say how long to wait is at least five seconds. */
const DEFAULT_WAIT_MS = 5_000;

export interface ApiResponse {
  readonly error?: { readonly code: string };
}

export interface CoordinatesResponse extends ApiResponse {
  readonly query?: {
    readonly pages?: readonly {
      readonly title: string;
      readonly coordinates?: readonly {
        readonly lat: number;
        readonly lon: number;
        readonly globe: string;
        readonly primary?: boolean;
      }[];
      readonly pageprops?: { readonly wikibase_item?: string };
    }[];
  };
}

export interface RecentChangesResponse extends CoordinatesResponse {
  /** Wikipedia's own time when it answered. */
  readonly curtimestamp?: string;
  /** What to add to the same request to get the next page. */
  readonly continue?: Record<string, string>;
  readonly query?: CoordinatesResponse['query'] & {
    readonly recentchanges?: readonly {
      readonly title: string;
      readonly revid: number;
      readonly timestamp: string;
      /** A username, missing if hidden. Read only by `toEdits`, which swaps it for a random ID. */
      readonly user?: string;
    }[];
  };
}

/** Wikipedia reports some failures inside a successful response. */
export class WikipediaApiError extends Error {
  constructor(readonly code: string) {
    super(`Wikipedia API error: ${code}`);
  }
}

export function toPlaces(response: CoordinatesResponse, language: LanguageCode): PossiblePlace[] {
  return (response.query?.pages ?? []).flatMap(({ title, coordinates, pageprops }) => {
    const location = coordinates?.find(isOnEarth);
    const item = pageprops?.wikibase_item;
    if (!location) {
      return item && LANGUAGES_WITHOUT_COORDINATES.has(language)
        ? [{ id: item, language, title }]
        : [];
    }

    const id = item ?? articleKey({ language, title });
    return [{ id, language, title, longitude: location.lon, latitude: location.lat }];
  });
}

/**
 * Where the pages are that have coordinates, by title. On Wikidata, a title is an ID such as Q994.
 * A country also has those of its outermost points there, so the main ones come first.
 */
export function toLocations(response: CoordinatesResponse): Map<string, Location> {
  return new Map(
    (response.query?.pages ?? []).flatMap(({ title, coordinates }) => {
      const onEarth = coordinates?.filter(isOnEarth) ?? [];
      const main = onEarth.find(({ primary }) => primary) ?? onEarth[0];
      return main ? [[title, { longitude: main.lon, latitude: main.lat }] as const] : [];
    }),
  );
}

/** Craters on Mars and the Moon have coordinates too. */
function isOnEarth({ globe }: { readonly globe: string }): boolean {
  return globe === 'earth';
}

export function toEdits(response: RecentChangesResponse, language: LanguageCode): WikiEdit[] {
  return (response.query?.recentchanges ?? []).map(({ title, revid, timestamp, user }) => ({
    id: `${language}:${revid}`,
    editor: user ? privateEditorId(user) : null,
    language,
    title,
    url: articleUrl({ language, title }),
    time: new Date(timestamp),
  }));
}

/** How long to stop for in milliseconds, or `null` if the error is not about rate limits. */
export function rateLimitWait(error: unknown): number | null {
  if (error instanceof WikipediaApiError) {
    return error.code === 'ratelimited' ? DEFAULT_WAIT_MS : null;
  }
  if (!(error instanceof HttpErrorResponse) || ![429, 503].includes(error.status)) {
    return null;
  }

  // Retry-After is either a number of seconds or a date.
  const retryAfter = error.headers.get('Retry-After');
  if (!retryAfter) return DEFAULT_WAIT_MS;
  const seconds = Number(retryAfter);
  const wait = Number.isNaN(seconds) ? Date.parse(retryAfter) - Date.now() : seconds * 1000;
  return Number.isNaN(wait) ? DEFAULT_WAIT_MS : Math.max(wait, 0);
}
