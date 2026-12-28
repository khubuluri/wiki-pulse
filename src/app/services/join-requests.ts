import { Observable, defer, finalize, share, switchMap, timer } from 'rxjs';

interface Group<T> {
  readonly subjects: Set<string>;
  readonly response$: Observable<T>;
}

/**
 * Joins what is asked at the same moment into one request for each host. Everyone who asked gets
 * the whole response, and has to find their own part in it.
 */
export function joinRequests<Host extends string, T>(
  send: (host: Host, subjects: readonly string[]) => Observable<T>,
): (host: Host, subject: string) => Observable<T> {
  /** Those that have not been sent yet. */
  const waiting = new Map<Host, Group<T>>();

  const createGroup = (host: Host): Group<T> => {
    const subjects = new Set<string>();
    const close = () => {
      if (waiting.get(host) === group) waiting.delete(host);
    };
    const response$ = timer(0).pipe(
      switchMap(() => {
        close();
        return send(host, [...subjects]);
      }),
      // Nobody may be interested any more before it is sent.
      finalize(close),
      share(),
    );
    const group = { subjects, response$ };
    waiting.set(host, group);
    return group;
  };

  return (host, subject) =>
    defer(() => {
      const { subjects, response$ } = waiting.get(host) ?? createGroup(host);
      subjects.add(subject);
      return response$;
    });
}
