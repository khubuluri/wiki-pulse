import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FakeEventSource } from '../../testing';
import { LANGUAGES, LanguageCode } from '../models/language';
import { CoordinatesService } from './coordinates-service';

const BATCH_WINDOW_MS = 10_000;

const EMPTY_RESPONSE = { query: { pages: [] } };
const page = (title: string, wikidataId?: string) => ({
  title,
  coordinates: [{ lat: 41.7, lon: 44.8, globe: 'earth' }],
  ...(wikidataId && { pageprops: { wikibase_item: wikidataId } }),
});

describe('CoordinatesService', () => {
  let service: CoordinatesService;
  let http: HttpTestingController;
  let source: FakeEventSource;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
    service = TestBed.inject(CoordinatesService);
    http = TestBed.inject(HttpTestingController);
    source = FakeEventSource.last;
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const lookupsAfter = (ms: number) => {
    vi.advanceTimersByTime(ms);
    return http.match(() => true);
  };
  const nextLookup = () => {
    // The window has to pass, then the next tick sends the request.
    const [lookup, ...others] = lookupsAfter(BATCH_WINDOW_MS + 1_250);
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

    it('sends at most 50 titles and leaves the rest for a later lookup', () => {
      for (let i = 1; i <= 60; i++) source.sendEdit(`Article ${i}`);

      const first = nextLookup();
      expect(titlesIn(first)).toHaveLength(50);
      first.flush(EMPTY_RESPONSE);

      const second = nextLookup();
      expect(titlesIn(second)).toHaveLength(10);
      second.flush(EMPTY_RESPONSE);
    });

    it("asks each language's own Wikipedia, even for the same title", () => {
      source.sendEdit('Paris', 'en');
      source.sendEdit('Paris', 'fr');

      const english = nextLookup();
      expect(english.request.url).toBe('https://en.wikipedia.org/w/api.php');
      english.flush(EMPTY_RESPONSE);

      const [french] = lookupsAfter(1_250);
      expect(french.request.url).toBe('https://fr.wikipedia.org/w/api.php');
      expect(titlesIn(french)).toEqual(['Paris']);
      french.flush(EMPTY_RESPONSE);
    });
  });

  describe('places', () => {
    it('shows one place when two languages edit it', () => {
      source.sendEdit('Tbilisi', 'en');
      source.sendEdit('თბილისი', 'ka');
      nextLookup().flush({ query: { pages: [page('Tbilisi', 'Q994')] } });
      lookupsAfter(1_250)[0].flush({ query: { pages: [page('თბილისი', 'Q994')] } });

      expect(service.places()).toEqual([
        { id: 'Q994', language: 'en', title: 'Tbilisi', longitude: 44.8, latitude: 41.7 },
      ]);
    });

    it('keeps same-named places in two languages apart when they are not matched', () => {
      source.sendEdit('Springfield', 'en');
      source.sendEdit('Springfield', 'de');
      nextLookup().flush({ query: { pages: [page('Springfield')] } });
      lookupsAfter(1_250)[0].flush({ query: { pages: [page('Springfield')] } });

      expect(service.places().map(({ id }) => id)).toEqual(['en:Springfield', 'de:Springfield']);
    });
  });

  describe('limits', () => {
    it('stays under 60 requests a minute when every language is busy', () => {
      const languages = Object.keys(LANGUAGES) as LanguageCode[];
      let article = 0;
      const requestsInOneMinute = () => {
        let requests = 0;
        for (let step = 0; step < 240; step++) {
          for (const language of languages) source.sendEdit(`Article ${article++}`, language);
          const sent = lookupsAfter(250);
          requests += sent.length;
          sent.forEach((lookup) => lookup.flush(EMPTY_RESPONSE));
        }
        return requests;
      };

      requestsInOneMinute(); // The first minute starts slowly, while titles collect.
      const requests = requestsInOneMinute();
      expect(requests).toBeGreaterThan(40);
      expect(requests).toBeLessThan(60);
    });

    it('waits as long as Retry-After says, then asks for the same titles', () => {
      source.sendEdit('Tbilisi');
      nextLookup().flush('Too many requests', {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'Retry-After': '45' },
      });

      expect(lookupsAfter(44_000)).toEqual([]);
      const [retry] = lookupsAfter(2_250);
      expect(titlesIn(retry)).toEqual(['Tbilisi']);
      retry.flush(EMPTY_RESPONSE);
    });

    it('gives up on a slow lookup after 10 seconds and moves on', () => {
      source.sendEdit('Tbilisi', 'en');
      source.sendEdit('Paris', 'fr');
      const stuck = nextLookup();

      expect(lookupsAfter(8_000)).toEqual([]);
      expect(stuck.cancelled).toBe(false);
      const [next] = lookupsAfter(2_500);
      expect(stuck.cancelled).toBe(true);
      expect(next.request.url).toContain('fr.wikipedia.org');
      next.flush(EMPTY_RESPONSE);
    });

    it('keeps going after a failed lookup, and retries an article when it is edited again', () => {
      source.sendEdit('Tbilisi');
      nextLookup().flush('Broken', { status: 500, statusText: 'Server Error' });
      expect(lookupsAfter(60_000)).toEqual([]);

      source.sendEdit('Tbilisi');
      const retry = nextLookup();
      expect(titlesIn(retry)).toEqual(['Tbilisi']);
      retry.flush(EMPTY_RESPONSE);
    });
  });
});
