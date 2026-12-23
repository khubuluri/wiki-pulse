import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Trail } from '../../models/trail';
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

  beforeEach(() => {
    now.set(new Date(NOW));
    const groups = [group('aaaa-1', 9, 8, 5), group('bbbb-2', 4, 1), group('cccc-3', 16)];
    const trailService = { groups: signal(groups), placedEdits: signal([]), now, keepMs };
    TestBed.configureTestingModule({
      providers: [{ provide: TrailService, useValue: trailService }],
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

    now.set(new Date(NOW + 10 * 60_000 + 1_000));
    fixture.detectChanges();
    expect(textOf('h2')[0]).toBe('Trails (0)');
  });
});
