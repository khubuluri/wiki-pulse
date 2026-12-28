import { Place } from '../../models/place';
import { toCoordinates, toTimeAgo } from './note-words';

describe('the words of a note', () => {
  const at = (latitude: number, longitude: number) =>
    toCoordinates({ id: 'Q1', language: 'en', title: '', latitude, longitude } satisfies Place);

  it('give the position in degrees and minutes', () => {
    expect(at(41.8425, 44.7208)).toBe('41°51′ N, 44°43′ E');
    expect(at(-33.05, -71.6167)).toBe('33°03′ S, 71°37′ W');
    // Not 40°60′.
    expect(at(40.9999, 0)).toBe('41°00′ N, 0°00′ E');
  });

  it('say how long ago the edit was', () => {
    const ago = (seconds: number) => toTimeAgo(new Date(0), new Date(seconds * 1000));
    expect(ago(59)).toBe('just now');
    expect(ago(60)).toBe('a minute ago');
    expect(ago(150)).toBe('2 minutes ago');
    expect(ago(59 * 60)).toBe('59 minutes ago');
    expect(ago(60 * 60)).toBe('over an hour ago');
  });
});
