import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { KINDS } from '../../models/kind';
import { PlaceFacts } from '../../models/place-facts';
import { Trail } from '../../models/trail';
import { PlaceFactsService } from '../../services/place-facts-service';
import { TrailService } from '../../services/trail-service';
import { TrailLog } from './trail-log';

const NOW = Date.parse('2026-12-23T12:00:00Z');

const group = (editor: string, ...minutesAgo: number[]): Trail => ({
  editor,
  stops: minutesAgo.map((minutes, i) => ({
    place: { id: `Q${i}`, language: 'en', title: `Place ${i}`, latitude: 41.7, longitude: 44.8 },
    time: new Date(NOW - minutes * 60_000),
  })),
});

describe('TrailLog', () => {
  let fixture: ComponentFixture<TrailLog>;
  const now = signal(new Date(NOW));
  const keepMs = signal(15 * 60_000);
  const groups = signal<readonly Trail[]>([]);
  const trails = signal<readonly Trail[]>([]);
  const factsById = signal<ReadonlyMap<string, PlaceFacts>>(new Map());

  beforeEach(() => {
    now.set(new Date(NOW));
    const trail = group('aaaa-1', 9, 8, 5);
    trails.set([trail]);
    factsById.set(new Map());
    groups.set([trail, group('bbbb-2', 4, 1), group('cccc-3', 16)]);
    const trailService = { groups, trails, placedEdits: signal([]), now, keepMs };
    TestBed.configureTestingModule({
      providers: [
        { provide: TrailService, useValue: trailService },
        { provide: PlaceFactsService, useValue: { factsById } },
      ],
    });
    fixture = TestBed.createComponent(TrailLog);
    fixture.detectChanges();
  });

  const textOf = (selector: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll(selector)].map((element) =>
      element.textContent?.replace(/\s+/g, ' ').trim(),
    );

  it('sorts editors by how many places they have, without the faded ones', () => {
    expect(textOf('h2')).toEqual(['Trails (1)', '2 of 3 places (1)', '1 of 3 places (0)']);
    expect(textOf('article')[0]).toContain('[41.70, 44.80]');
  });

  it('counts down until a trail disappears', () => {
    expect(textOf('h3')[0]).toBe('Editor aaaa disappears in 10:00');

    now.set(new Date(NOW + 60_000));
    fixture.detectChanges();
    expect(textOf('h3')[0]).toBe('Editor aaaa disappears in 09:00');

    trails.set([]);
    fixture.detectChanges();
    expect(textOf('h2')[0]).toBe('Trails (0)');
  });

  it('says what each place is and where, once that is known', () => {
    expect(textOf('article:first-of-type strong')).toEqual([]);

    const kinds = KINDS.filter(({ one }) => ['river', 'building'].includes(one));
    factsById.set(
      new Map([
        ['Q0', { kinds, countries: ['BY', 'LT'] }],
        ['Q1', { kinds: [], countries: [] }],
      ]),
    );
    fixture.detectChanges();
    expect(textOf('article:first-of-type strong').slice(0, 2)).toEqual([
      'river · Belarus and Lithuania',
      'unknown kind · unknown country',
    ]);
  });

  it('describes a trail once three of its places are known', () => {
    const kinds = KINDS.filter(({ one }) => one === 'river');
    const river: PlaceFacts = { kinds, countries: ['LT'] };
    trails.set([group('aaaa-1', 9, 8, 7, 5)]);
    factsById.set(new Map(['Q0', 'Q1'].map((id) => [id, river])));
    fixture.detectChanges();
    expect(textOf('.theme')).toEqual([]);

    // The fourth place is still being looked up.
    factsById.set(new Map(['Q0', 'Q1', 'Q2'].map((id) => [id, river])));
    fixture.detectChanges();
    expect(textOf('.theme strong')).toEqual(['Rivers in Lithuania']);
    expect(textOf('.theme')[0]).toContain('· 3 places in 2 minutes');

    factsById.update((known) => new Map([...known, ['Q3', { kinds, countries: ['BY'] }]]));
    fixture.detectChanges();
    expect(textOf('.theme strong')).toEqual(['Rivers, mostly in Lithuania']);
    expect(textOf('.theme')[0]).toContain('· 4 places in 4 minutes');
  });

  it('can list an editor twice, which happens in a quiet hour', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    groups.set([group('aaaa-1', 14), group('aaaa-1', 2)]);
    fixture.detectChanges();
    // Angular compares the entries, and warns about equal ones, when the list changes.
    groups.set([group('aaaa-1', 14), group('aaaa-1', 1)]);
    fixture.detectChanges();

    expect(textOf('h2')[2]).toBe('1 of 3 places (2)');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
