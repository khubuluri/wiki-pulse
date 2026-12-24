import { HttpErrorResponse } from '@angular/common/http';
import { articleKey } from '../models/article';
import { LanguageCode } from '../models/language';
import { Place } from '../models/place';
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

export function toPlaces(response: CoordinatesResponse, language: LanguageCode): Place[] {
  return (response.query?.pages ?? []).flatMap(({ title, coordinates, pageprops }) => {
    const location = coordinates?.find(isOnEarth);
    if (!location) return [];

    const id = pageprops?.wikibase_item ?? articleKey({ language, title });
    return [{ id, language, title, longitude: location.lon, latitude: location.lat }];
  });
}

/** The titles of the pages that have coordinates. On Wikidata, a title is an ID such as Q994. */
export function toLocatedTitles(response: CoordinatesResponse): string[] {
  return (response.query?.pages ?? [])
    .filter(({ coordinates }) => coordinates?.some(isOnEarth))
    .map(({ title }) => title);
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
    url: `https://${language}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`,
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
