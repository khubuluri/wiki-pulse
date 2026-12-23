import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { fakeFeed, fakePlayback, fakeRecentEdits, recentChange } from '../../testing';
import { ConfirmedPlacesService } from './confirmed-places-service';
import { CoordinatesService } from './coordinates-service';
import { TrailService } from './trail-service';

/** Long enough for new titles to be sent to Wikipedia. */
const LOOKUP_MS = 15_000;

describe('TrailService', () => {
  let service: TrailService;
  let http: HttpTestingController;
  let source: ReturnType<typeof fakeFeed>;
  let recent: ReturnType<typeof fakeRecentEdits>;
  let playback: ReturnType<typeof fakePlayback>;

  beforeEach(() => {
    vi.useFakeTimers();
    recent = fakeRecentEdits();
    playback = fakePlayback();
    source = fakeFeed();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClientTesting(),
        recent.provider,
        playback.provider,
        source.provider,
        // Confirms every place. The check itself is tested with its own service.
        { provide: ConfirmedPlacesService, useExisting: CoordinatesService },
      ],
    });
    service = TestBed.inject(TrailService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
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

  describe('what is on the map', () => {
    const START = Date.parse('2026-12-23T10:00:00Z');
    /** Loads edits to places, each at this many minutes after the start. */
    const load = (
      ...edits: { at: number; id: string; title?: string; editor?: string | null }[]
    ) => {
      const articles = edits.map(({ id, title = id }) => ({ id, language: 'en', title }) as const);
      recent.places.set(articles.map((each) => ({ ...each, longitude: 0, latitude: 0 })));
      recent.edits.set(
        edits.map(({ at, editor = 'A' }, i) => ({
          ...articles[i],
          id: `en:${i}`,
          editor,
          url: '',
          time: new Date(START + at * 60_000),
        })),
      );
    };
    const placeIds = () => service.places().map(({ id }) => id);
    const trail = [
      { at: 0, id: 'Porto' },
      { at: 10, id: 'Lisbon' },
      { at: 20, id: 'Faro' },
    ];

    it('looks further back in a quiet hour, once, and keeps trails for 35 minutes', () => {
      const early = [0, 1, 2].map((at) => ({ at, id: `A${at}` }));
      const late = (at: number) => ({ at, id: 'Kyoto', editor: 'B' });
      playback.playhead.set(new Date(START));
      load(...early, late(37));
      TestBed.tick();
      expect(service.isQuiet()).toBe(false);
      expect(recent.earlierLoads()).toBe(0);

      playback.playhead.set(null);
      TestBed.tick();
      expect(service.isQuiet()).toBe(true);
      expect(service.trails()).toHaveLength(1);
      expect(placeIds()).toEqual(['A0', 'A1', 'A2', 'Kyoto']);

      load(...early, late(37.1));
      TestBed.tick();
      expect(service.trails()).toEqual([]);
      expect(recent.earlierLoads()).toBe(1);
    });

    it('is a quiet hour with 3 trails, but not with 4', () => {
      const trails = (count: number) =>
        Array.from({ length: count * 3 }, (_, i) => ({
          at: i / 10,
          id: `P${i}`,
          editor: `E${i % count}`,
        }));
      const old = [0, 1, 2].map((i) => ({ at: i - 30, id: `Old${i}`, editor: 'Old' }));
      playback.playhead.set(new Date(START));
      load(...old, ...trails(3));
      TestBed.tick();
      playback.playhead.set(null);
      TestBed.tick();
      expect(service.isQuiet()).toBe(true);
      expect(service.trails()).toHaveLength(4);

      // A fourth current trail ends it, for good.
      load(...old, ...trails(4));
      TestBed.tick();
      expect(service.isQuiet()).toBe(false);
      expect(service.trails()).toHaveLength(4);
      load(...old, ...trails(2));
      TestBed.tick();
      expect(service.isQuiet()).toBe(false);
      expect(recent.earlierLoads()).toBe(1);
    });

    it('does not look further back with four trails', () => {
      playback.playhead.set(new Date(START));
      load(...Array.from({ length: 12 }, (_, i) => ({ at: 0, id: `P${i}`, editor: `E${i % 4}` })));
      TestBed.tick();
      playback.playhead.set(null);
      TestBed.tick();
      expect(service.isQuiet()).toBe(false);
      expect(recent.earlierLoads()).toBe(0);
    });

    it('does not take a failed load for a quiet hour', () => {
      TestBed.tick();
      expect(service.isQuiet()).toBe(false);
      expect(recent.earlierLoads()).toBe(0);
    });

    it('keeps a whole trail until 15 minutes after its last new place', () => {
      load(...trail, { at: 35, id: 'Kyoto', editor: 'B' });
      expect(service.trails()).toHaveLength(1);
      expect(placeIds()).toEqual(['Porto', 'Lisbon', 'Faro', 'Kyoto']);

      load(...trail, { at: 35.1, id: 'Kyoto', editor: 'B' });
      expect(service.trails()).toEqual([]);
      expect(placeIds()).toEqual(['Kyoto']);
    });

    it('hides edits that have not been played yet', () => {
      load(...trail);
      playback.playhead.set(new Date(START + 10 * 60_000));
      expect(placeIds()).toEqual(['Porto', 'Lisbon']);
      expect(service.trails()).toEqual([]);

      playback.playhead.set(new Date(START + 20 * 60_000));
      expect(service.trails()).toHaveLength(1);
    });

    it("ignores the visitor's clock, which may be wrong", () => {
      vi.setSystemTime(new Date('2031-01-01T00:00:00Z'));
      load(...trail);
      expect(service.trails()).toHaveLength(1);
      expect(service.now()).toEqual(new Date(START + 20 * 60_000));
    });

    it('shows a place once, even when articles in two languages are about it', () => {
      load({ at: 0, id: 'Q994', title: 'Tbilisi' }, { at: 1, id: 'Q994', title: 'Tiflis' });
      expect(placeIds()).toEqual(['Q994']);
    });

    it('shows places edited by someone hidden, but never as a trail', () => {
      load(...trail.map((edit) => ({ ...edit, at: edit.at / 10, editor: null })));
      expect(placeIds()).toEqual(['Porto', 'Lisbon', 'Faro']);
      expect(service.trails()).toEqual([]);
    });
  });
});
