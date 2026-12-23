import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FakeEventSource, fakeRecentEdits, recentChange } from '../../testing';
import { TrailService } from './trail-service';

/** Long enough for new titles to be sent to Wikipedia. */
const LOOKUP_MS = 11_250;

describe('TrailService', () => {
  let service: TrailService;
  let http: HttpTestingController;
  let source: FakeEventSource;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    TestBed.configureTestingModule({
      providers: [provideHttpClientTesting(), fakeRecentEdits().provider],
    });
    service = TestBed.inject(TrailService);
    http = TestBed.inject(HttpTestingController);
    source = FakeEventSource.last;
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Answers the waiting lookup: these titles are places, any others are not. */
  const findPlaces = (...places: { title: string; wikidataId: string }[]) => {
    vi.advanceTimersByTime(LOOKUP_MS);
    http
      .expectOne(() => true)
      .flush({
        query: {
          pages: places.map(({ title, wikidataId }) => ({
            title,
            coordinates: [{ lat: 41.7, lon: 44.8, globe: 'earth' }],
            pageprops: { wikibase_item: wikidataId },
          })),
        },
      });
  };
  const titles = () =>
    service.groups().map(({ stops }) => stops.map(({ place }) => place.title).sort());

  it('joins edits with their places once those are found, and leaves out the rest', () => {
    source.sendEdit('Tbilisi');
    source.sendEdit('Batumi');
    source.sendEdit('Albert Einstein');
    expect(service.placedEdits()).toEqual([]);

    findPlaces({ title: 'Tbilisi', wikidataId: 'Q994' }, { title: 'Batumi', wikidataId: 'Q25475' });

    expect(service.placedEdits()).toHaveLength(2);
    expect(titles()).toEqual([['Batumi', 'Tbilisi']]);
    expect(service.trails()).toEqual([]);
  });

  it('leaves out edits with a hidden editor', () => {
    source.sendEdit('Tbilisi');
    source.send(recentChange({ title: 'Tbilisi', user: undefined, revision: { new: 99 } }));
    findPlaces({ title: 'Tbilisi', wikidataId: 'Q994' });

    expect(service.placedEdits()).toHaveLength(1);
  });

  it('includes a second editor of a known article without another lookup', () => {
    source.sendEdit('Tbilisi', 'en', 'A');
    findPlaces({ title: 'Tbilisi', wikidataId: 'Q994' });

    source.sendEdit('Tbilisi', 'en', 'B');
    vi.advanceTimersByTime(LOOKUP_MS);

    expect(titles()).toEqual([['Tbilisi'], ['Tbilisi']]);
  });

  it('knows that articles in two languages are about one place', () => {
    source.sendEdit('Tbilisi');
    findPlaces({ title: 'Tbilisi', wikidataId: 'Q994' });
    source.sendEdit('Tiflis', 'de');
    findPlaces({ title: 'Tiflis', wikidataId: 'Q994' });

    expect(service.placedEdits()).toHaveLength(2);
    expect(titles()).toHaveLength(1);
    expect(titles()[0]).toHaveLength(1);
  });
});
