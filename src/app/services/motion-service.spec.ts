import { TestBed } from '@angular/core/testing';
import { MotionService } from './motion-service';

describe('MotionService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  /** Starts the app again, like a reload does. */
  const visit = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(MotionService);
  };

  it('is on for a first visit', () => {
    expect(visit().on()).toBe(true);
  });

  it('remembers the last choice for the next visit', () => {
    const service = visit();
    service.toggle();
    expect(service.on()).toBe(false);
    expect(visit().on()).toBe(false);

    visit().toggle();
    expect(visit().on()).toBe(true);
  });

  it('still works when the browser blocks storage', () => {
    const blocked = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });

    const service = visit();
    expect(service.on()).toBe(true);
    service.toggle();
    expect(service.on()).toBe(false);
  });
});
