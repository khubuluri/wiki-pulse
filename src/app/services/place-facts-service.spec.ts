import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Trail } from '../models/trail';
import { PlaceFactsService } from './place-facts-service';
import { TrailService } from './trail-service';

const BATCH_WINDOW_MS = 2_000;
const RETRY_MS = 30_000;
const CHURCH = 'Q16970';

const trail = (...ids: string[]): Trail => ({
  editor: ids[0],
  stops: ids.map((id) => ({
    place: { id, language: 'en', title: id, longitude: 0, latitude: 0 },
    time: new Date(0),
  })),
});

describe('PlaceFactsService', () => {
  let service: PlaceFactsService;
  let http: HttpTestingController;
  const trails = signal<readonly Trail[]>([]);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    trails.set([]);
    TestBed.configureTestingModule({
      providers: [provideHttpClientTesting(), { provide: TrailService, useValue: { trails } }],
    });
    service = TestBed.inject(PlaceFactsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const show = (...shown: Trail[]) => {
    trails.set(shown);
    TestBed.tick();
  };
  const queriesAfter = (ms: number) => {
    vi.advanceTimersByTime(ms);
    return http.match(({ url }) => url.endsWith('/sparql'));
  };
  type Query = ReturnType<typeof queriesAfter>[number];
  const idsIn = ({ request }: Query) =>
    request.params
      .get('query')!
      .match(/\?item { (.*?) }/)![1]
      .replaceAll('wd:', '')
      .split(' ');
  /** Replies that every place in the query is a church in Finland. */
  const answer = (query: Query) =>
    query.flush({
      results: {
        bindings: idsIn(query).flatMap((id) => [
          { item: { value: `/${id}` }, kind: { value: `/${CHURCH}` } },
          { item: { value: `/${id}` }, country: { value: 'FI' } },
        ]),
      },
    });
  const fail = (query: Query) => query.flush('', { status: 500, statusText: 'Server Error' });
  const known = () => [...service.factsById().keys()];

  it('asks about the places of several trails at once, each only once', () => {
    show(trail('Q1', 'Q2', 'Q3'));
    show(trail('Q1', 'Q2', 'Q3'), trail('Q3', 'Q4', 'Q5'));
    const queries = queriesAfter(BATCH_WINDOW_MS);
    expect(queries.map(idsIn)).toEqual([['Q1', 'Q2', 'Q3', 'Q4', 'Q5']]);
    expect(known()).toEqual([]);

    answer(queries[0]);
    expect(known()).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
    const facts = service.factsById().get('Q4');
    expect(facts?.kinds.map(({ one }) => one)).toEqual(['church']);
    expect(facts?.countries).toEqual(['FI']);
  });

  it('asks only about the new place when a trail grows, and keeps the rest', () => {
    show(trail('Q1', 'Q2', 'Q3'));
    answer(queriesAfter(BATCH_WINDOW_MS)[0]);
    show(trail('Q1', 'Q2', 'Q3', 'Q4'));
    const [query] = queriesAfter(BATCH_WINDOW_MS);
    expect(idsIn(query)).toEqual(['Q4']);

    answer(query);
    expect(known()).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
  });

  it('sends 50 at once without waiting, and the rest shortly after', () => {
    show(trail(...Array.from({ length: 60 }, (_, i) => `Q${i + 1}`)));
    const full = queriesAfter(0);
    expect(full.map((query) => idsIn(query).length)).toEqual([50]);
    const rest = queriesAfter(BATCH_WINDOW_MS);
    expect(rest.map((query) => idsIn(query).length)).toEqual([10]);
    [...full, ...rest].forEach(answer);
    expect(known()).toHaveLength(60);
  });

  it('does not ask about places without a Wikidata entry', () => {
    show(trail('en:New village', 'Q2', 'Q3'));
    const [query] = queriesAfter(BATCH_WINDOW_MS);
    expect(idsIn(query)).toEqual(['Q2', 'Q3']);
    answer(query);
  });

  it('tries twice more, then again when a trail changes', () => {
    show(trail('Q1', 'Q2', 'Q3'));
    fail(queriesAfter(BATCH_WINDOW_MS)[0]);
    // Unknown for now, so that trails can already be described.
    expect(service.factsById().get('Q1')).toEqual({ kinds: [], countries: [], parts: [] });
    expect(queriesAfter(RETRY_MS - 1)).toEqual([]);
    fail(queriesAfter(1)[0]);
    fail(queriesAfter(RETRY_MS)[0]);
    expect(queriesAfter(RETRY_MS * 2)).toEqual([]);

    show(trail('Q1', 'Q2', 'Q3', 'Q4'));
    const [query] = queriesAfter(BATCH_WINDOW_MS);
    expect(idsIn(query)).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
    answer(query);
    expect(known()).toHaveLength(4);
    expect(service.factsById().get('Q1')?.countries).toEqual(['FI']);
  });

  it('replaces unknown places when a second try works', () => {
    show(trail('Q1', 'Q2', 'Q3'));
    fail(queriesAfter(BATCH_WINDOW_MS)[0]);
    answer(queriesAfter(RETRY_MS)[0]);
    expect(service.factsById().get('Q1')?.countries).toEqual(['FI']);
  });
});
