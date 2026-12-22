import { HttpErrorResponse } from '@angular/common/http';
import { articleKey } from '../models/article';
import { LanguageCode } from '../models/language';
import { Place } from '../models/place';

/** Wikipedia's advice for when it does not say how long to wait is at least five seconds. */
const DEFAULT_WAIT_MS = 5_000;

export interface CoordinatesResponse {
  readonly error?: { readonly code: string };
  readonly query?: {
    readonly pages: readonly {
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

/** Wikipedia reports some failures inside a successful response. */
export class WikipediaApiError extends Error {
  constructor(readonly code: string) {
    super(`Wikipedia API error: ${code}`);
  }
}

export function toPlaces(response: CoordinatesResponse, language: LanguageCode): Place[] {
  if (response.error) throw new WikipediaApiError(response.error.code);

  return (response.query?.pages ?? []).flatMap(({ title, coordinates, pageprops }) => {
    // Craters on Mars and the Moon have coordinates too.
    const location = coordinates?.find(({ globe }) => globe === 'earth');
    if (!location) return [];

    const id = pageprops?.wikibase_item ?? articleKey({ language, title });
    return [{ id, language, title, longitude: location.lon, latitude: location.lat }];
  });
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
