import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { WikipediaApiError, rateLimitWait, toPlaces } from './wikipedia-api';

describe('toPlaces', () => {
  it('keeps only articles with a location on Earth', () => {
    const places = toPlaces(
      {
        query: {
          pages: [
            {
              title: 'Tbilisi',
              coordinates: [{ lat: 41.7, lon: 44.8, globe: 'earth' }],
              pageprops: { wikibase_item: 'Q994' },
            },
            { title: 'Gale (crater)', coordinates: [{ lat: -5.4, lon: 137.8, globe: 'mars' }] },
            { title: 'Albert Einstein', pageprops: { wikibase_item: 'Q937' } },
          ],
        },
      },
      'en',
    );

    expect(places).toEqual([
      { id: 'Q994', language: 'en', title: 'Tbilisi', longitude: 44.8, latitude: 41.7 },
    ]);
  });

  it('treats an error inside a successful response as a failure', () => {
    expect(() => toPlaces({ error: { code: 'ratelimited' } }, 'en')).toThrow(WikipediaApiError);
  });
});

describe('rateLimitWait', () => {
  const failure = (status: number, retryAfter?: string) =>
    new HttpErrorResponse({
      status,
      headers: new HttpHeaders(retryAfter ? { 'Retry-After': retryAfter } : {}),
    });

  afterEach(() => vi.useRealTimers());

  it('reads Retry-After as seconds', () => {
    expect(rateLimitWait(failure(429, '45'))).toBe(45_000);
    expect(rateLimitWait(failure(503, '7'))).toBe(7_000);
  });

  it('reads Retry-After as a date', () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T15:00:00Z') });
    expect(rateLimitWait(failure(429, 'Tue, 22 Dec 2026 15:00:30 GMT'))).toBe(30_000);
  });

  it('waits five seconds when Wikipedia does not say how long', () => {
    expect(rateLimitWait(failure(429))).toBe(5_000);
    expect(rateLimitWait(failure(429, 'soon'))).toBe(5_000);
    expect(rateLimitWait(new WikipediaApiError('ratelimited'))).toBe(5_000);
  });

  it('ignores other failures', () => {
    expect(rateLimitWait(failure(500))).toBeNull();
    expect(rateLimitWait(new WikipediaApiError('badvalue'))).toBeNull();
    expect(rateLimitWait(new Error('timed out'))).toBeNull();
  });
});
