import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { fakeFeed, fakePlayback, fakeRecentEdits } from '../../testing';
import { articleKey } from '../models/article';
import { Place, PossiblePlace } from '../models/place';
import { ConfirmedPlacesService } from './confirmed-places-service';
import { CoordinatesService } from './coordinates-service';
import { TrailService } from './trail-service';

const BATCH_WINDOW_MS = 2_000;

const place = (id: string, title = id): Place => ({
  id,
  language: 'en',
  title,
  longitude: 0,
  latitude: 0,
});

const batumi: PossiblePlace = { id: 'Q25475', language: 'ka', title: 'ბათუმი' };

describe('ConfirmedPlacesService', () => {
  let service: ConfirmedPlacesService;
  let http: HttpTestingController;
  let recent: ReturnType<typeof fakeRecentEdits>;
  const found = signal<ReadonlyMap<string, PossiblePlace>>(new Map());

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    found.set(new Map());
    recent = fakeRecentEdits();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClientTesting(),
        recent.provider,
        fakePlayback().provider,
        fakeFeed().provider,
        { provide: CoordinatesService, useValue: { placeByArticle: found } },
      ],
    });
    service = TestBed.inject(ConfirmedPlacesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const find = (...places: PossiblePlace[]) => {
    found.update((known) => new Map([...known, ...places.map((p) => [articleKey(p), p] as const)]));
    TestBed.tick();
  };
  const checksAfter = (ms: number) => {
    vi.advanceTimersByTime(ms);
    return http.match(({ url }) => url === 'https://www.wikidata.org/w/api.php');
  };
  type Check = ReturnType<typeof checksAfter>[number];
  const idsIn = (check: Check) => check.request.params.get('titles')?.split('|');
  /** Replies that these items are on Earth, and that the others have no coordinates. */
  const answer = (check: Check, ...located: string[]) =>
    check.flush({
      query: {
        pages: idsIn(check)!.map((title) => ({
          title,
          ...(located.includes(title) && { coordinates: [{ lat: 1, lon: 1, globe: 'earth' }] }),
        })),
      },
    });
  const confirmed = () => [...service.placeByArticle().values()].map(({ title }) => title);

  it('shows a place only once Wikidata has coordinates for it too', () => {
    find(place('Q994', 'Tbilisi'), place('Q53227', 'Panasonic'));
    const [check] = checksAfter(BATCH_WINDOW_MS);
    expect(idsIn(check)).toEqual(['Q994', 'Q53227']);
    expect(confirmed()).toEqual([]);

    answer(check, 'Q994');
    expect(confirmed()).toEqual(['Tbilisi']);
  });

  it('takes the location from Wikidata only if the article gives none', () => {
    find(batumi, place('Q994', 'Tbilisi'));
    const [check] = checksAfter(BATCH_WINDOW_MS);
    answer(check, 'Q25475', 'Q994');

    expect([...service.placeByArticle().values()]).toEqual([
      { ...batumi, longitude: 1, latitude: 1 },
      place('Q994', 'Tbilisi'),
    ]);
  });

  it('keeps such a place the same object when others are found, so that the map stays still', () => {
    find(batumi);
    const [first] = checksAfter(BATCH_WINDOW_MS);
    answer(first, 'Q25475');
    const before = service.placeByArticle().get(articleKey(batumi));

    find(place('Q994', 'Tbilisi'));
    const [second] = checksAfter(BATCH_WINDOW_MS);
    answer(second, 'Q994');
    expect(confirmed()).toHaveLength(2);
    expect(service.placeByArticle().get(articleKey(batumi))).toBe(before);
  });

  it('leaves out a place without any location, also if Wikidata cannot be asked', () => {
    const person: PossiblePlace = { id: 'Q937', language: 'ka', title: 'ალბერტ აინშტაინი' };
    find(person);
    const [check] = checksAfter(BATCH_WINDOW_MS);
    answer(check);
    expect(confirmed()).toEqual([]);

    find(batumi);
    checksAfter(BATCH_WINDOW_MS)[0].flush('', { status: 500, statusText: 'Server Error' });
    checksAfter(0)[0].flush('', { status: 500, statusText: 'Server Error' });
    expect(confirmed()).toEqual([]);
  });

  it('asks about each item once, even for articles in several languages', () => {
    find(place('Q994', 'Tbilisi'), { ...place('Q994', 'Tiflis'), language: 'de' });
    const [check] = checksAfter(BATCH_WINDOW_MS);
    expect(idsIn(check)).toEqual(['Q994']);
    answer(check, 'Q994');

    find({ ...place('Q994', 'Tiflis'), language: 'tr' });
    expect(checksAfter(BATCH_WINDOW_MS)).toEqual([]);
    expect(confirmed()).toHaveLength(3);
  });

  it('sends 50 at once without waiting, and the rest shortly after', () => {
    find(...Array.from({ length: 60 }, (_, i) => place(`Q${i + 1}`)));
    const [full, ...others] = checksAfter(0);
    expect(idsIn(full)).toHaveLength(50);
    expect(others).toEqual([]);

    const [rest] = checksAfter(BATCH_WINDOW_MS);
    expect(idsIn(rest)).toHaveLength(10);
    answer(full);
    answer(rest, 'Q55');
    expect(confirmed()).toEqual(['Q55']);
  });

  it('leaves out places without a Wikidata entry, and does not ask about them', () => {
    find(place('en:New village', 'New village'));
    expect(checksAfter(BATCH_WINDOW_MS)).toEqual([]);
    expect(confirmed()).toEqual([]);
  });

  it('tries again once, then shows the places unchecked', () => {
    find(place('Q994', 'Tbilisi'));
    const [first] = checksAfter(BATCH_WINDOW_MS);
    first.flush('', { status: 500, statusText: 'Server Error' });
    expect(confirmed()).toEqual([]);

    const [second] = checksAfter(0);
    second.flush('', { status: 500, statusText: 'Server Error' });
    expect(confirmed()).toEqual(['Tbilisi']);

    find(place('Q25475', 'Batumi'));
    const [next] = checksAfter(BATCH_WINDOW_MS);
    answer(next, 'Q25475');
    expect(confirmed()).toEqual(['Tbilisi', 'Batumi']);
  });

  it('keeps a company off the map and out of trails', () => {
    const trails = TestBed.inject(TrailService);
    const stops = [place('Q1', 'Porto'), place('Q2', 'Lisbon'), place('Q3', 'Panasonic')];
    recent.edits.set(
      stops.map(({ language, title }, i) => ({
        id: `en:${i}`,
        editor: 'A',
        language,
        title,
        url: '',
        time: new Date(Date.UTC(2026, 11, 23, 10, i)),
      })),
    );
    find(...stops);
    const [check] = checksAfter(BATCH_WINDOW_MS);
    answer(check, 'Q1', 'Q2');

    expect(trails.places().map(({ title }) => title)).toEqual(['Porto', 'Lisbon']);
    expect(trails.trails()).toEqual([]);
  });
});
