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
  /** The places of each editor. */
  const titles = () => {
    const edits = service.placedEdits();
    return [...new Set(edits.map(({ editor }) => editor))].map((editor) => {
      const own = edits.filter((edit) => edit.editor === editor);
      return [...new Map(own.map(({ place }) => [place.id, place.title])).values()].sort();
    });
  };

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

  it('knows the newest edit of a place, and in which language it was', () => {
    const send = (title: string, wiki: string, second: number) =>
      source.send(
        recentChange({
          title,
          wiki,
          revision: { new: second },
          timestamp: Date.parse('2026-12-23T10:00:00Z') / 1000 + second,
        }),
      );
    send('Tiflis', 'dewiki', 20);
    findPlaces({ title: 'Tiflis', wikidataId: 'Q994' });
    send('Tbilisi', 'enwiki', 10);
    findPlaces({ title: 'Tbilisi', wikidataId: 'Q994' });

    expect(service.lastEdit('Q994')).toMatchObject({
      place: { language: 'de', title: 'Tiflis' },
      time: new Date('2026-12-23T10:00:20Z'),
    });
    expect(service.lastEdit('Q1')).toBeUndefined();
  });

  it('counts the edits of the last 20 minutes, also those without a place', () => {
    const start = Date.parse('2026-12-23T10:00:00Z');
    const sendAt = (minute: number) =>
      source.send(
        recentChange({
          title: `Article ${minute}`,
          revision: { new: minute + 1 },
          timestamp: start / 1000 + minute * 60,
        }),
      );
    expect(service.recentCount()).toBe(0);
    [0, 5, 20].forEach(sendAt);
    expect(service.recentCount()).toBe(3);
    sendAt(24);
    expect(service.recentCount()).toBe(3);
    sendAt(26);
    expect(service.recentCount()).toBe(3);

    // While the loaded edits play, the later ones are not counted yet.
    playback.playhead.set(new Date(start + 6 * 60_000));
    expect(service.recentCount()).toBe(2);
    playback.playhead.set(null);
    // Edits are looked up, but nothing here is a place.
    findPlaces();
    expect(service.recentCount()).toBe(3);
  });

  it('gives the map the same lists until something on them changes', () => {
    const send = (title: string, minute: number, revision: number, user = 'A') =>
      source.send(
        recentChange({
          title,
          user,
          revision: { new: revision },
          timestamp: Date.parse('2026-12-23T10:00:00Z') / 1000 + minute * 60,
        }),
      );
    ['Tbilisi', 'Batumi', 'Gori'].forEach((title, i) => send(title, i + 1, i + 1));
    send('Kutaisi', 1, 4, 'B');
    findPlaces(
      ...['Tbilisi', 'Batumi', 'Gori', 'Kutaisi'].map((title) => ({ title, wikidataId: title })),
    );
    const trails = service.trails();
    const places = service.places();
    expect(trails).toHaveLength(1);
    expect(places).toHaveLength(4);

    send('Albert Einstein', 4, 5, 'C');
    send('Tbilisi', 4, 6);
    expect(service.trails()).toBe(trails);
    expect(service.places()).toBe(places);

    // A place that is already on the map joins the trail.
    send('Kutaisi', 5, 7);
    expect(service.trails()[0].stops).toHaveLength(4);
    // An edit arrives late, and moves the start of the trail.
    send('Tbilisi', 0, 8);
    expect(service.trails()[0].stops[0].time).toEqual(new Date('2026-12-23T10:00:00Z'));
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
      const old = [0, 1, 2].map((i) => ({ at: i - 20, id: `Old${i}`, editor: 'Old' }));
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

    it('shows only the newest trail of an editor in a quiet hour', () => {
      load(...[0, 1, 2, 20, 21, 22].map((at) => ({ at, id: `P${at}` })));
      TestBed.tick();
      expect(service.isQuiet()).toBe(true);
      const stops = service.trails().map((shown) => shown.stops.map(({ place }) => place.id));
      expect(stops).toEqual([['P20', 'P21', 'P22']]);
      expect(placeIds()).toHaveLength(6);
    });

    it('forgets edits after 25 minutes, but never part of a trail', () => {
      // Without edits when the page opens, it is not a quiet hour.
      TestBed.tick();
      const long = [0, 10, 20, 30, 40].map((at) => ({ at, id: `P${at}` }));
      load(...long, { at: 14, id: 'Old', editor: 'B' }, { at: 15, id: 'Newer', editor: 'C' });
      TestBed.tick();

      expect(recent.edits().map(({ title }) => title)).toEqual([
        ...long.map(({ id }) => id),
        'Newer',
      ]);
      expect(service.trails()[0].stops).toHaveLength(5);
    });

    it('forgets edits after 45 minutes in a quiet hour', () => {
      load({ at: 0, id: 'Kyoto' });
      TestBed.tick();
      expect(service.isQuiet()).toBe(true);
      load(
        { at: 0, id: 'Old', editor: 'A' },
        { at: 1, id: 'Newer', editor: 'B' },
        { at: 46, id: 'Newest', editor: 'C' },
      );
      TestBed.tick();
      expect(recent.edits().map(({ title }) => title)).toEqual(['Newer', 'Newest']);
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

    describe('while somebody looks at it', () => {
      const stops = () => service.trails().map((shown) => shown.stops.map(({ place }) => place.id));
      const later = { at: 46, id: 'Kyoto', editor: 'B' };

      // Without edits when the page opens, it is not a quiet hour.
      beforeEach(() => TestBed.tick());

      it('keeps a trail, even when its edits are forgotten', () => {
        load(...trail);
        service.kept.set({ editor: 'A' });
        expect(stops()).toEqual([['Porto', 'Lisbon', 'Faro']]);
        load(...trail, later);
        TestBed.tick();
        expect(recent.edits().map(({ title }) => title)).toEqual(['Kyoto']);
        expect(stops()).toEqual([['Porto', 'Lisbon', 'Faro']]);
        expect(placeIds()).toContain('Porto');

        service.kept.set(undefined);
        expect(stops()).toEqual([]);
        expect(placeIds()).toEqual(['Kyoto']);
      });

      it('never takes a trail away early', () => {
        load(...trail);
        service.kept.set({ editor: 'A' });
        service.trails();
        service.kept.set(undefined);
        expect(stops()).toEqual([['Porto', 'Lisbon', 'Faro']]);
      });

      it('still lets the trail grow', () => {
        load(...trail);
        service.kept.set({ editor: 'A' });
        service.trails();
        load(...trail, { at: 30, id: 'Braga' });
        expect(stops()).toEqual([['Porto', 'Lisbon', 'Faro', 'Braga']]);
      });

      it('shows the next trail of the same editor only after that', () => {
        load(...trail);
        service.kept.set({ editor: 'A' });
        service.trails();
        load(...trail, ...[40, 41, 42].map((at) => ({ at, id: `P${at}` })));
        expect(stops()).toEqual([['Porto', 'Lisbon', 'Faro']]);
        service.kept.set(undefined);
        expect(stops()).toEqual([['P40', 'P41', 'P42']]);
      });

      it('keeps a single place', () => {
        load({ at: 0, id: 'Porto' });
        const [place] = service.places();
        service.kept.set({ place });
        load(later);
        TestBed.tick();
        expect(placeIds()).toEqual(['Porto', 'Kyoto']);
        service.kept.set(undefined);
        expect(placeIds()).toEqual(['Kyoto']);
      });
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

    it('counts a place as new for a minute after its last edit', () => {
      load({ at: 0, id: 'Porto' }, { at: 0.5, id: 'Faro' }, { at: 1.5, id: 'Kyoto' });
      const newOnes = () => service.places().filter((place) => service.isNew(place.id));
      expect(newOnes().map(({ id }) => id)).toEqual(['Faro', 'Kyoto']);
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
