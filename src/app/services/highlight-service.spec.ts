import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Place } from '../models/place';
import { Trail } from '../models/trail';
import { HighlightService } from './highlight-service';
import { Kept, TrailService } from './trail-service';

const trail = (editor: string): Trail => ({ editor, stops: [] });

describe('HighlightService', () => {
  const trails = signal<readonly Trail[]>([]);
  const kept = signal<Kept | undefined>(undefined);
  let service: HighlightService;
  const now = new Date('2026-12-28T10:00:00Z');
  const lastEdit = vi.fn();

  beforeEach(() => {
    lastEdit.mockReset();
    kept.set(undefined);
    trails.set(['pointed', 'clicked', 'automatic'].map(trail));
    TestBed.configureTestingModule({
      providers: [
        { provide: TrailService, useValue: { trails, kept, now: signal(now), lastEdit } },
      ],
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
      const tiflis: Place = { ...tbilisi, language: 'de', title: 'Tiflis' };
      lastEdit.mockReturnValue({ place: tiflis, time });
      service.open(tbilisi);
      expect(service.opened()).toEqual({
        place: tbilisi,
        time,
        article: tiflis,
        editor: undefined,
      });

      // It may already be forgotten.
      lastEdit.mockReturnValue(undefined);
      service.open(tbilisi);
      expect(service.opened()).toMatchObject({ time: now, article: tbilisi });
    });

    it('knows the time of a place in an old trail, whose edits are forgotten', () => {
      const time = new Date('2026-12-28T09:20:00Z');
      trails.set([{ editor: 'clicked', stops: [{ place: tbilisi, time }] }]);
      service.open(tbilisi, 'clicked');
      expect(service.opened()?.time).toEqual(time);
    });

    it('starts with the first place of the chosen trail, for the mouse or the keyboard', () => {
      service.follow('keyboard');
      expect(service.opened()).toBeUndefined();
      expect(service.isKeyboardInNote()).toBe(false);

      const stops = [tbilisi, { ...tbilisi, id: 'Q25475' }].map((place) => ({ place, time: now }));
      trails.set([{ editor: 'clicked', stops }]);
      service.selected.set('clicked');
      service.follow('keyboard');
      expect(service.opened()).toMatchObject({ place: tbilisi, editor: 'clicked' });
      expect(service.isKeyboardInNote()).toBe(true);
      service.follow('mouse');
      expect(service.isKeyboardInNote()).toBe(false);
    });

    describe('keeps what it is about on the map', () => {
      beforeEach(() => vi.useFakeTimers());
      afterEach(() => vi.useRealTimers());

      const keptAfter = (ms: number) => {
        TestBed.tick();
        vi.advanceTimersByTime(ms);
        return kept();
      };

      it('while it is open, and for a minute after', () => {
        service.open(tbilisi);
        expect(keptAfter(60 * 60_000)).toEqual({ place: tbilisi });
        service.stepBack();
        expect(keptAfter(59_999)).toEqual({ place: tbilisi });
        expect(keptAfter(1)).toBeUndefined();
      });

      it('with the whole trail, also when only the trail is chosen', () => {
        service.open(tbilisi, 'clicked');
        expect(keptAfter(0)).toEqual({ editor: 'clicked' });
        service.stepBack();
        expect(keptAfter(60 * 60_000)).toEqual({ editor: 'clicked' });
        service.stepBack();
        expect(keptAfter(60_000)).toBeUndefined();
      });

      it('and only the last one', () => {
        service.open(tbilisi, 'clicked');
        keptAfter(0);
        service.stepBack();
        service.stepBack();
        keptAfter(30_000);
        service.open(tbilisi);
        expect(keptAfter(0)).toEqual({ place: tbilisi });
        // The minute of the one before does not end this one.
        expect(keptAfter(60_000)).toEqual({ place: tbilisi });
      });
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
