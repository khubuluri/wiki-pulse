import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { LANGUAGES } from '../models/language';
import { RecentEditsService } from './recent-edits-service';

const NOW = new Date('2026-12-23T12:00:00Z');
const BROKEN = { status: 500, statusText: 'Server Error' };

describe('RecentEditsService', () => {
  let service: RecentEditsService;
  let http: HttpTestingController;
  let firstAnswerAt$: Observable<Date | null>;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
    service = TestBed.inject(RecentEditsService);
    http = TestBed.inject(HttpTestingController);
    firstAnswerAt$ = service.loadRecent();
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const languageOf = ({ request }: TestRequest) => new URL(request.url).hostname.split('.')[0];
  const reply = (title: string, revid: number) => ({
    query: {
      recentchanges: [{ title, revid, timestamp: '2026-12-23T11:50:00Z', user: 'A' }],
      pages: [{ title, coordinates: [{ lat: 41.7, lon: 44.8, globe: 'earth' }] }],
    },
  });
  /** Answers every request, including those that follow from the answers. */
  const answerAll = (answer: (request: TestRequest) => void) => {
    const answered: TestRequest[] = [];
    for (let sent = http.match(() => true); sent.length > 0; sent = http.match(() => true)) {
      sent.forEach(answer);
      answered.push(...sent);
    }
    return answered;
  };
  const ids = () => service.edits().map(({ id }) => id);

  it('asks each language once for the edits and places of the last 20 minutes', () => {
    const requests = answerAll((request) => request.flush(reply('Tbilisi', 1)));

    expect(requests.map(languageOf)).toEqual(Object.keys(LANGUAGES));
    for (const { request } of requests) {
      expect(request.params.get('rcend')).toBe('2026-12-23T11:40:00.000Z');
      expect(request.params.get('grcend')).toBe('2026-12-23T11:40:00.000Z');
    }
    expect(service.edits()).toHaveLength(11);
    expect(service.places()).toHaveLength(11);
    expect(service.articleKeys()).toContain('ka:Tbilisi');
  });

  it('follows further pages, and combines them', () => {
    const next = { rccontinue: '123', continue: '-||' };
    const requests = answerAll((request) => {
      if (languageOf(request) !== 'en') return request.flush({});
      const isSecondPage = request.request.params.has('rccontinue');
      request.flush(isSecondPage ? reply('Batumi', 1) : { ...reply('Tbilisi', 2), continue: next });
    });

    const english = requests.filter((request) => languageOf(request) === 'en');
    expect(english).toHaveLength(2);
    expect(english[1].request.params.get('rccontinue')).toBe('123');
    expect(english[1].request.params.get('list')).toBe('recentchanges');
    expect(ids()).toEqual(['en:2', 'en:1']);
    expect(service.places().map(({ title }) => title)).toEqual(['Tbilisi', 'Batumi']);
  });

  it('stops after five pages', () => {
    const requests = answerAll((request) =>
      request.flush(languageOf(request) === 'en' ? { continue: { rccontinue: 'more' } } : {}),
    );
    expect(requests.filter((request) => languageOf(request) === 'en')).toHaveLength(5);
  });

  it('waits before it tries a failed language again, then carries on without it', () => {
    const answerFrench = () =>
      answerAll((request) =>
        languageOf(request) === 'fr'
          ? request.flush('', BROKEN)
          : request.flush(reply('Tbilisi', 1)),
      ).map(languageOf);

    expect(answerFrench()).toHaveLength(11);
    vi.advanceTimersByTime(999);
    expect(answerFrench()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(answerFrench()).toEqual(['fr']);
    vi.advanceTimersByTime(2_999);
    expect(answerFrench()).toEqual([]);
    expect(console.error).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(answerFrench()).toEqual(['fr']);
    expect(console.error).toHaveBeenCalledExactlyOnceWith('Could not load recent edits in French');

    vi.advanceTimersByTime(60_000);
    expect(answerFrench()).toEqual([]);
    expect(service.edits()).toHaveLength(10);
    expect(ids()).not.toContain('fr:1');
  });

  it('loads every language after a short failure of the connection', () => {
    const next = vi.fn();
    firstAnswerAt$.subscribe(next);
    const lose = () => answerAll((request) => request.error(new ProgressEvent('error')));
    lose();
    vi.advanceTimersByTime(1_000);
    lose();
    vi.advanceTimersByTime(3_000);
    answerAll((request) =>
      request.flush({ ...reply('Tbilisi', 1), curtimestamp: '2026-12-23T12:00:04Z' }),
    );

    expect(service.edits()).toHaveLength(11);
    expect(next).toHaveBeenCalledExactlyOnceWith(new Date('2026-12-23T12:00:04Z'));
    expect(console.error).not.toHaveBeenCalled();
  });

  it('says when Wikipedia first answered, even to those who ask later', () => {
    const times: (Date | null)[] = [];
    firstAnswerAt$.subscribe((time) => times.push(time));
    let second = 0;
    answerAll((request) => {
      expect(request.request.params.get('curtimestamp')).toBe('1');
      request.flush({ curtimestamp: `2026-12-23T12:00:0${second++ % 10}Z` });
    });
    firstAnswerAt$.subscribe((time) => times.push(time));

    expect(times).toEqual([NOW, NOW]);
  });

  it('gives no such time when every language fails', () => {
    const next = vi.fn();
    const complete = vi.fn();
    firstAnswerAt$.subscribe({ next, complete });
    for (const wait of [0, 1_000, 3_000]) {
      vi.advanceTimersByTime(wait);
      answerAll((request) => request.flush('', BROKEN));
    }

    expect(next).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledOnce();
  });

  it('loads the last 20 minutes again after an interruption, and keeps the rest', () => {
    answerAll((request) => request.flush(reply('Tbilisi', 1)));
    vi.setSystemTime(new Date('2026-12-23T13:00:00Z'));
    service.loadRecent();
    const requests = answerAll((request) => request.flush(reply('Batumi', 2)));

    expect(requests).toHaveLength(11);
    expect(requests[0].request.params.get('rcend')).toBe('2026-12-23T12:40:00.000Z');
    expect(service.edits()).toHaveLength(22);
  });

  it('forgets edits, but not what it knows about their articles', () => {
    answerAll((request) => request.flush(reply('Tbilisi', 1)));
    service.forget(new Set(ids().slice(1)));

    expect(ids()).toEqual(['en:1']);
    expect(service.places()).toHaveLength(11);
    expect(service.articleKeys()).toContain('ka:Tbilisi');
  });

  it('can load the 20 minutes before the first ones', () => {
    answerAll((request) => request.flush({}));
    vi.setSystemTime(new Date('2026-12-23T13:00:00Z'));
    service.loadEarlier();
    const requests = answerAll((request) => request.flush(reply('Tbilisi', 1)));

    expect(requests).toHaveLength(11);
    for (const { request } of requests) {
      for (const prefix of ['rc', 'grc']) {
        expect(request.params.get(`${prefix}start`)).toBe('2026-12-23T11:40:00.000Z');
        expect(request.params.get(`${prefix}end`)).toBe('2026-12-23T11:20:00.000Z');
      }
    }
    expect(service.edits()).toHaveLength(11);
  });
});
