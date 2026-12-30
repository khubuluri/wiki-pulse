import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { recentChange } from '../../testing';
import { toHumanArticleEdit } from './recent-change';
import { WikipediaApiError, rateLimitWait, toEdits, toLocations, toPlaces } from './wikipedia-api';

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

  it('keeps Georgian articles without a location, if Wikidata can be asked about them', () => {
    const pages = [
      { title: 'ბათუმი', pageprops: { wikibase_item: 'Q25475' } },
      { title: 'ახალი სოფელი' },
    ];

    expect(toPlaces({ query: { pages } }, 'ka')).toEqual([
      { id: 'Q25475', language: 'ka', title: 'ბათუმი' },
    ]);
  });
});

describe('toLocations', () => {
  const at = (lat: number, lon: number, primary?: boolean, globe = 'earth') => ({
    lat,
    lon,
    globe,
    primary,
  });
  const locationOf = (...coordinates: ReturnType<typeof at>[]) =>
    toLocations({ query: { pages: [{ title: 'Q1', coordinates }] } }).get('Q1');

  it('prefers the main coordinates to those of an outermost point', () => {
    expect(locationOf(at(43.6, 40.2), at(42, 43.5, true))).toEqual({
      latitude: 42,
      longitude: 43.5,
    });
  });

  it('takes the first ones if none are marked as the main ones', () => {
    expect(locationOf(at(37.94, 27.34), at(37.95, 27.35))).toEqual({
      latitude: 37.94,
      longitude: 27.34,
    });
  });

  it('leaves out pages without a location on Earth', () => {
    expect(locationOf()).toBeUndefined();
    expect(locationOf(at(-5.4, 137.8, true, 'mars'))).toBeUndefined();
  });
});

describe('toEdits', () => {
  const change = { title: 'Gori, Georgia', revid: 42, timestamp: '2026-12-22T15:00:00Z' };
  const editsBy = (user?: string) =>
    toEdits({ query: { recentchanges: [{ ...change, user }] } }, 'en');

  it('gives an edit the same ID, link and time as the live feed does', () => {
    const live = toHumanArticleEdit(
      recentChange({
        title: 'Gori, Georgia',
        title_url: 'https://en.wikipedia.org/wiki/Gori%2C_Georgia',
        revision: { new: 42 },
        user: 'A',
      }),
    );
    expect(editsBy('A')).toEqual([live]);
  });

  it('never lets the username through, and copes with a hidden one', () => {
    expect(JSON.stringify(editsBy('Example username'))).not.toContain('Example username');
    expect(editsBy(undefined)[0].editor).toBeNull();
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
