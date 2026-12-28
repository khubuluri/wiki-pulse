import { Observable, Subject } from 'rxjs';
import { joinRequests } from './join-requests';

describe('joinRequests', () => {
  let sent: { name: string; response: Subject<string> }[];
  let ask: (host: string, subject: string) => Observable<string>;
  let results: string[];

  beforeEach(() => {
    vi.useFakeTimers();
    sent = [];
    results = [];
    ask = joinRequests((host: string, subjects) => {
      const response = new Subject<string>();
      sent.push({ name: `${host} ${subjects.join('|')}`, response });
      return response;
    });
  });
  afterEach(() => vi.useRealTimers());

  const subscribe = (host: string, subject: string) =>
    ask(host, subject).subscribe({
      next: (response) => results.push(`${subject}: ${response}`),
      error: (error: string) => results.push(`${subject}: ${error}`),
    });
  const namesSent = () => {
    vi.advanceTimersByTime(0);
    return sent.map(({ name }) => name);
  };

  it('sends what is asked at the same moment once for each host', () => {
    for (const subject of ['Hof', 'Ulm', 'Hof']) subscribe('de', subject);
    subscribe('en', 'Bath');
    expect(sent).toEqual([]);
    expect(namesSent()).toEqual(['de Hof|Ulm', 'en Bath']);

    sent[0].response.next('both');
    expect(results).toEqual(['Hof: both', 'Ulm: both', 'Hof: both']);
  });

  it('starts a new request for whoever comes later', () => {
    subscribe('de', 'Hof');
    namesSent();
    subscribe('de', 'Ulm');
    expect(namesSent()).toEqual(['de Hof', 'de Ulm']);
  });

  it('tells everyone about a failure', () => {
    subscribe('de', 'Hof');
    subscribe('de', 'Ulm');
    namesSent();
    sent[0].response.error('failed');
    expect(results).toEqual(['Hof: failed', 'Ulm: failed']);
  });

  it('sends nothing if nobody waits any more, and forgets what they asked for', () => {
    subscribe('de', 'Hof').unsubscribe();
    expect(namesSent()).toEqual([]);
    subscribe('de', 'Ulm');
    expect(namesSent()).toEqual(['de Ulm']);
  });

  it('cancels a request only when the last one stops waiting', () => {
    const [hof, ulm] = [subscribe('de', 'Hof'), subscribe('de', 'Ulm')];
    namesSent();
    hof.unsubscribe();
    expect(sent[0].response.observed).toBe(true);
    ulm.unsubscribe();
    expect(sent[0].response.observed).toBe(false);
  });
});
