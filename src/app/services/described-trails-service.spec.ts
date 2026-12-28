import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { KINDS } from '../models/kind';
import { PlaceFacts } from '../models/place-facts';
import { Trail } from '../models/trail';
import { DescribedTrailsService } from './described-trails-service';
import { PlaceFactsService } from './place-facts-service';
import { trailColor } from './trail-colors';
import { TrailService } from './trail-service';

/** One place for each minute given. Their IDs are the editor and a number, such as "a0". */
const trail = (editor: string, ...minutes: number[]): Trail => ({
  editor,
  stops: minutes.map((minute, i) => ({
    place: { id: `${editor}${i}`, language: 'en', title: '', latitude: 0, longitude: 0 },
    time: new Date(minute * 60_000),
  })),
});
const facts = (kind: string, ...countries: string[]): PlaceFacts => ({
  kinds: KINDS.filter(({ one }) => one === kind),
  countries,
  parts: [],
});

describe('DescribedTrailsService', () => {
  const lit = signal<readonly Trail[]>([]);
  const factsById = signal<ReadonlyMap<string, PlaceFacts>>(new Map());
  let service: DescribedTrailsService;

  beforeEach(() => {
    lit.set([]);
    factsById.set(new Map());
    TestBed.configureTestingModule({
      providers: [
        { provide: TrailService, useValue: { trails: lit } },
        { provide: PlaceFactsService, useValue: { factsById } },
      ],
    });
    service = TestBed.inject(DescribedTrailsService);
  });

  const learn = (known: Record<string, PlaceFacts>) =>
    factsById.update((before) => new Map([...before, ...Object.entries(known)]));
  /** Makes every place of an editor the same. */
  const learnAll = (editor: string, what: PlaceFacts) =>
    learn(Object.fromEntries([0, 1, 2, 3].map((i) => [`${editor}${i}`, what])));
  const subjects = () => service.trails().map(({ text }) => text.subject);

  it('describes a trail once three of its places are known, and counts only those', () => {
    const river = facts('river', 'LT');
    lit.set([trail('a', 0, 1, 3, 9)]);
    learn({ a0: river, a1: river });
    expect(service.trails()).toEqual([]);

    learn({ a2: river });
    const [described] = service.trails();
    expect(described.text.subject).toBe('Rivers in Lithuania');
    expect(described.text.detail).toBe('3 places in 3 minutes');
    expect(described.color).toBe(trailColor('a'));

    learn({ a3: facts('river', 'BY') });
    expect(service.trails()[0].text.subject).toBe('Rivers, mostly in Lithuania');
    expect(service.trails()[0].text.detail).toBe('4 places in 9 minutes');
  });

  it('puts the trails that say most first', () => {
    lit.set(['a', 'b', 'c', 'd', 'e'].map((editor) => trail(editor, 0, 1, 2)));
    learnAll('a', facts(''));
    learnAll('b', facts('', 'PL'));
    learnAll('c', facts('building', 'PL'));
    learnAll('d', facts('church'));
    learnAll('e', facts('church', 'PL'));
    expect(subjects()).toEqual([
      'Churches in Poland',
      'Buildings in Poland',
      'Churches',
      'Places in Poland',
      'Various places',
    ]);
  });

  it('puts newer trails first, but does not move a trail when it grows', () => {
    ['a', 'b'].forEach((editor) => learnAll(editor, facts('church', 'PL')));
    const editors = () => service.trails().map(({ editor }) => editor);
    lit.set([trail('a', 0, 1, 2), trail('b', 5, 6, 7)]);
    expect(editors()).toEqual(['b', 'a']);

    lit.set([trail('a', 0, 1, 2, 9), trail('b', 5, 6, 7)]);
    expect(editors()).toEqual(['b', 'a']);
  });
});
