import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Place } from '../models/place';
import { Trail } from '../models/trail';
import { HighlightService } from './highlight-service';
import { TrailService } from './trail-service';

const trail = (editor: string): Trail => ({ editor, stops: [] });

describe('HighlightService', () => {
  const trails = signal<readonly Trail[]>([]);
  let service: HighlightService;
  const now = new Date('2026-12-28T10:00:00Z');
  const lastEdit = vi.fn();

  beforeEach(() => {
    lastEdit.mockReset();
    trails.set(['pointed', 'clicked', 'automatic'].map(trail));
    TestBed.configureTestingModule({
      providers: [{ provide: TrailService, useValue: { trails, now: signal(now), lastEdit } }],
    });
    service = TestBed.inject(HighlightService);
  });

  const lit = () => service.trail()?.editor;

  it('prefers the trail being pointed at, then the clicked one, then the automatic one', () => {
    expect(lit()).toBeUndefined();
    service.automatic.set('automatic');
    expect(lit()).toBe('automatic');
    service.selected.set('clicked');
    expect(lit()).toBe('clicked');
    service.hovered.set('pointed');
    expect(lit()).toBe('pointed');
  });

  it('moves on when the trail being pointed at disappears', () => {
    service.automatic.set('automatic');
    service.hovered.set('pointed');
    trails.set([trail('automatic')]);
    expect(lit()).toBe('automatic');
  });

  it('forgets a clicked trail that disappears, even if its editor starts another', () => {
    service.selected.set('clicked');
    TestBed.tick();
    expect(service.selected()).toBe('clicked');

    trails.set([]);
    TestBed.tick();
    trails.set([trail('clicked')]);
    expect(service.selected()).toBeUndefined();
    expect(lit()).toBeUndefined();
  });

  describe('an open note', () => {
    const tbilisi: Place = {
      id: 'Q994',
      language: 'en',
      title: 'Tbilisi',
      longitude: 44.8,
      latitude: 41.7,
    };

    it('knows the newest edit of its place, which can be in another language', () => {
      const time = new Date('2026-12-28T09:00:00Z');
      lastEdit.mockReturnValue({ place: { ...tbilisi, language: 'de' }, time });
      service.open(tbilisi);
      expect(service.opened()).toEqual({ place: tbilisi, time, language: 'de', editor: undefined });

      // It may already be forgotten.
      lastEdit.mockReturnValue(undefined);
      service.open(tbilisi);
      expect(service.opened()).toMatchObject({ time: now, language: 'en' });
    });

    it('lights up its trail, and puts out another one for a single edit', () => {
      service.open(tbilisi, 'clicked');
      expect(lit()).toBe('clicked');
      expect(service.opened()?.editor).toBe('clicked');
      service.open(tbilisi);
      expect(lit()).toBeUndefined();
      expect(service.opened()).toBeDefined();
    });

    it('closes when a trail is chosen, also the same one', () => {
      service.open(tbilisi, 'clicked');
      service.selected.set('clicked');
      expect(service.opened()).toBeUndefined();
      expect(lit()).toBe('clicked');
    });

    it('closes before its trail does, one step at a time', () => {
      service.open(tbilisi, 'clicked');
      service.stepBack();
      expect(service.opened()).toBeUndefined();
      expect(service.selected()).toBe('clicked');
      service.stepBack();
      expect(service.selected()).toBeUndefined();

      // Choosing nothing once more would move the map.
      const set = vi.spyOn(service.selected, 'set');
      service.stepBack();
      expect(set).not.toHaveBeenCalled();
    });
  });
});
