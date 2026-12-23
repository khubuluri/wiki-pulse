import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fakeFeed, fakeRecentEdits } from '../../testing';
import { LANGUAGES, LanguageCode } from '../models/language';
import { CoordinatesService } from './coordinates-service';

const BATCH_WINDOW_MS = 15_000;

const EMPTY_RESPONSE = { query: { pages: [] } };
const page = (title: string, wikidataId?: string) => ({
  title,
  coordinates: [{ lat: 41.7, lon: 44.8, globe: 'earth' }],
  ...(wikidataId && { pageprops: { wikibase_item: wikidataId } }),
});

describe('CoordinatesService', () => {
  let service: CoordinatesService;
  let http: HttpTestingController;
  let source: ReturnType<typeof fakeFeed>;
  let recent: ReturnType<typeof fakeRecentEdits>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    recent = fakeRecentEdits();
    source = fakeFeed();
    TestBed.configureTestingModule({
      providers: [provideHttpClientTesting(), recent.provider, source.provider],
    });
    service = TestBed.inject(CoordinatesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const places = () => [...service.placeByArticle().values()];
  const lookupsAfter = (ms: number) => {
    vi.advanceTimersByTime(ms);
    return http.match(() => true);
  };
  const nextLookup = () => {
    const [lookup, ...others] = lookupsAfter(BATCH_WINDOW_MS);
    expect(lookup).toBeDefined();
    expect(others).toEqual([]);
    return lookup;
  };
  const titlesIn = (lookup: ReturnType<typeof nextLookup>) =>
    lookup.request.params.get('titles')?.split('|');

  describe('batching', () => {
    it('sends nothing when there are no new titles', () => {
      expect(lookupsAfter(60_000)).toEqual([]);
    });

    it('looks up new titles together, and each article once', () => {
      source.sendEdit('Tbilisi');
      source.sendEdit('Batumi');
      source.sendEdit('Tbilisi');
      const lookup = nextLookup();
      expect(titlesIn(lookup)).toEqual(['Tbilisi', 'Batumi']);
      lookup.flush(EMPTY_RESPONSE);

      source.sendEdit('Tbilisi');
      expect(lookupsAfter(60_000)).toEqual([]);
    });

    it('sends at most 50 titles in one request', () => {
      for (let i = 1; i <= 60; i++) source.sendEdit(`Article ${i}`);

      const lookups = lookupsAfter(BATCH_WINDOW_MS);
      expect(lookups.map((lookup) => titlesIn(lookup)?.length)).toEqual([50, 10]);
    });

    it('gives titles 15 seconds to collect, starting with the first', () => {
      vi.advanceTimersByTime(7_000);
      source.sendEdit('Tbilisi');
      expect(lookupsAfter(BATCH_WINDOW_MS - 1)).toEqual([]);
      source.sendEdit('Batumi');
      expect(lookupsAfter(1).map(titlesIn)).toEqual([['Tbilisi', 'Batumi']]);
    });

    it("asks each language's own Wikipedia, even for the same title", () => {
      source.sendEdit('Paris', 'en');
      source.sendEdit('Paris', 'fr');

      const lookups = lookupsAfter(BATCH_WINDOW_MS);
      expect(lookups.map(({ request }) => request.url)).toEqual([
        'https://en.wikipedia.org/w/api.php',
        'https://fr.wikipedia.org/w/api.php',
      ]);
      expect(lookups.map(titlesIn)).toEqual([['Paris'], ['Paris']]);
    });
  });

  describe('places', () => {
    it('knows that articles in two languages are about one place', () => {
      source.sendEdit('Tbilisi', 'en');
      source.sendEdit('თბილისი', 'ka');
      const [english, georgian] = lookupsAfter(BATCH_WINDOW_MS);
      english.flush({ query: { pages: [page('Tbilisi', 'Q994')] } });
      georgian.flush({ query: { pages: [page('თბილისი', 'Q994')] } });

      expect([...service.placeByArticle().keys()]).toEqual(['en:Tbilisi', 'ka:თბილისი']);
      expect(places().map(({ id }) => id)).toEqual(['Q994', 'Q994']);
    });

    it('includes loaded places, and does not look up loaded articles again', () => {
      source.sendEdit('Tbilisi');
      source.sendEdit('Albert Einstein');
      source.sendEdit('Batumi');
      const tbilisi = {
        id: 'Q994',
        language: 'en',
        title: 'Tbilisi',
        longitude: 44.8,
        latitude: 41.7,
      } as const;
      recent.places.set([tbilisi]);
      recent.articleKeys.set(new Set(['en:Tbilisi', 'en:Albert Einstein']));

      const lookup = nextLookup();
      expect(titlesIn(lookup)).toEqual(['Batumi']);
      lookup.flush(EMPTY_RESPONSE);
      expect(places()).toEqual([tbilisi]);
    });

    it('keeps same-named places in two languages apart when they are not matched', () => {
      source.sendEdit('Springfield', 'en');
      source.sendEdit('Springfield', 'de');
      const lookups = lookupsAfter(BATCH_WINDOW_MS);
      lookups.forEach((lookup) => lookup.flush({ query: { pages: [page('Springfield')] } }));

      expect(places().map(({ id }) => id)).toEqual(['en:Springfield', 'de:Springfield']);
    });
  });

  describe('limits', () => {
    /** Edits a new article in every language at this interval, and counts the lookups. */
    const requestsInOneMinute = (interval: number) => {
      const languages = Object.keys(LANGUAGES) as LanguageCode[];
      let requests = 0;
      for (let time = 0; time < 60_000; time += interval) {
        for (const language of languages) source.sendEdit(`Article ${article++}`, language);
        // Only three are sent at once, so answering some makes room for the next.
        for (let sent = lookupsAfter(interval); sent.length > 0; sent = lookupsAfter(0)) {
          requests += sent.length;
          sent.forEach((lookup) => lookup.flush(EMPTY_RESPONSE));
        }
      }
      return requests;
    };
    let article = 0;

    it('never sends more than 60 requests a minute, however many edits arrive', () => {
      requestsInOneMinute(250); // The first minute starts slowly, while titles collect.
      expect(requestsInOneMinute(250)).toBe(60);
    });

    it('leaves room for other requests while every language is busy', () => {
      requestsInOneMinute(1_000);
      const requests = requestsInOneMinute(1_000);
      expect(requests).toBeGreaterThan(30);
      expect(requests).toBeLessThanOrEqual(45);
    });

    it('tries a failed lookup again after 30 seconds', () => {
      source.sendEdit('Tbilisi');
      nextLookup().flush('Broken', { status: 500, statusText: 'Server Error' });
      expect(lookupsAfter(29_999)).toEqual([]);

      const [again] = lookupsAfter(1);
      expect(titlesIn(again)).toEqual(['Tbilisi']);
      again.flush({ query: { pages: [page('Tbilisi', 'Q994')] } });
      expect(places()).toHaveLength(1);
    });

    it('gives up after three failures, until the article is edited again', () => {
      source.sendEdit('Tbilisi');
      let [lookup] = lookupsAfter(BATCH_WINDOW_MS);
      for (let failures = 1; failures <= 3; failures++) {
        lookup.flush('Broken', { status: 500, statusText: 'Server Error' });
        [lookup] = lookupsAfter(30_000);
      }
      expect(lookup).toBeUndefined();

      source.sendEdit('Tbilisi');
      const retry = nextLookup();
      expect(titlesIn(retry)).toEqual(['Tbilisi']);
      retry.flush(EMPTY_RESPONSE);
    });
  });
});
