import { TestBed } from '@angular/core/testing';
import { WikiEdit } from '../models/wiki-edit';
import { fakeRecentEdits } from '../../testing';
import { MotionService } from './motion-service';
import { PlaybackService } from './playback-service';

const NEWEST = Date.parse('2026-12-23T12:00:00Z');

describe('PlaybackService', () => {
  let service: PlaybackService;
  let recent: ReturnType<typeof fakeRecentEdits>;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    recent = fakeRecentEdits();
    TestBed.configureTestingModule({ providers: [recent.provider] });
    service = TestBed.inject(PlaybackService);
    TestBed.tick();
  });

  afterEach(() => vi.useRealTimers());

  const editAt = (time: number): WikiEdit => ({
    id: `en:${time}`,
    editor: 'A',
    language: 'en',
    title: 'Tbilisi',
    url: '',
    time: new Date(time),
  });
  const load = (...times: number[]) => {
    recent.edits.set(times.map(editAt));
    TestBed.tick();
  };
  const minutesBeforeNewest = () => (NEWEST - (service.playhead()?.getTime() ?? 0)) / 60_000;

  it('plays the last 20 minutes in ten seconds, then goes live', () => {
    load(NEWEST - 60_000, NEWEST);
    expect(minutesBeforeNewest()).toBe(20);

    vi.advanceTimersByTime(5_000);
    expect(minutesBeforeNewest()).toBeCloseTo(10);
    expect(service.isLive()).toBe(false);

    vi.advanceTimersByTime(5_000);
    expect(service.isLive()).toBe(true);
    expect(service.playhead()).toBeNull();
  });

  it('shows nothing before the edits have loaded, and starts when they have', () => {
    vi.advanceTimersByTime(3_000);
    expect(service.playhead()?.getTime()).toBeLessThan(0);

    load(NEWEST);
    vi.advanceTimersByTime(5_000);
    expect(minutesBeforeNewest()).toBeCloseTo(10);
  });

  it('adjusts when another language brings newer edits', () => {
    load(NEWEST - 5 * 60_000);
    expect(minutesBeforeNewest()).toBe(25);
    load(NEWEST - 5 * 60_000, NEWEST);
    expect(minutesBeforeNewest()).toBe(20);
  });

  it('goes live as soon as the edits have loaded when motion is off', () => {
    TestBed.inject(MotionService).toggle();
    vi.advanceTimersByTime(3_000);
    expect(service.isLive()).toBe(false);

    load(NEWEST);
    vi.advanceTimersByTime(100);
    expect(service.isLive()).toBe(true);
  });

  it('ends when motion is turned off, and does not start again', () => {
    const motion = TestBed.inject(MotionService);
    load(NEWEST);
    vi.advanceTimersByTime(3_000);
    expect(service.isLive()).toBe(false);

    motion.toggle();
    vi.advanceTimersByTime(100);
    expect(service.isLive()).toBe(true);
    motion.toggle();
    vi.advanceTimersByTime(100);
    expect(service.isLive()).toBe(true);
  });

  it('goes live after ten seconds if nothing loads', () => {
    vi.advanceTimersByTime(9_999);
    expect(service.isLive()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(service.isLive()).toBe(true);
  });
});
