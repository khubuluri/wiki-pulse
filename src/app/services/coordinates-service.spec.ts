import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FakeEventSource } from '../../testing';
import { CoordinatesService } from './coordinates-service';

describe('CoordinatesService', () => {
  let service: CoordinatesService;
  let http: HttpTestingController;
  let source: FakeEventSource;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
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

  const nextLookup = () => {
    vi.advanceTimersByTime(10_000);
    return http.expectOne(({ url }) => url === 'https://en.wikipedia.org/w/api.php');
  };
  const titlesIn = (lookup: ReturnType<typeof nextLookup>) =>
    lookup.request.params.get('titles')?.split('|');

  it('looks up new titles together, and each title once', () => {
    source.sendEdit('Tbilisi', '1');
    source.sendEdit('Batumi', '2');
    source.sendEdit('Tbilisi', '3');
    const lookup = nextLookup();
    expect(titlesIn(lookup)).toEqual(['Tbilisi', 'Batumi']);
    lookup.flush({ query: { pages: [] } });

    source.sendEdit('Tbilisi', '4');
    vi.advanceTimersByTime(10_000);
    http.expectNone(() => true);
  });

  it('sends nothing when there are no new titles', () => {
    vi.advanceTimersByTime(30_000);
    http.expectNone(() => true);
  });

  it('sends at most 50 titles and leaves the rest for the next lookup', () => {
    for (let i = 1; i <= 60; i++) source.sendEdit(`Article ${i}`);

    const first = nextLookup();
    expect(titlesIn(first)).toHaveLength(50);
    first.flush({ query: { pages: [] } });

    const second = nextLookup();
    expect(titlesIn(second)).toHaveLength(10);
    second.flush({ query: { pages: [] } });
  });

  it('places only articles with coordinates on Earth', () => {
    source.sendEdit('Tbilisi');
    nextLookup().flush({
      query: {
        pages: [
          { title: 'Tbilisi', coordinates: [{ lat: 41.7, lon: 44.8, globe: 'earth' }] },
          { title: 'Gale (crater)', coordinates: [{ lat: -5.4, lon: 137.8, globe: 'mars' }] },
          { title: 'Albert Einstein' },
        ],
      },
    });

    expect(service.places()).toEqual([{ title: 'Tbilisi', longitude: 44.8, latitude: 41.7 }]);
  });

  it('keeps going after a failed lookup, and retries a title when it is edited again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    source.sendEdit('Tbilisi', '1');
    nextLookup().flush('Too many requests', { status: 429, statusText: 'Too Many Requests' });

    source.sendEdit('Tbilisi', '2');
    const retry = nextLookup();
    expect(titlesIn(retry)).toEqual(['Tbilisi']);
    retry.flush({ query: { pages: [] } });
  });
});
