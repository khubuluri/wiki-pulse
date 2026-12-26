import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Trail } from '../models/trail';
import { HighlightService } from './highlight-service';
import { TrailService } from './trail-service';

const trail = (editor: string): Trail => ({ editor, stops: [] });

describe('HighlightService', () => {
  const trails = signal<readonly Trail[]>([]);
  let service: HighlightService;

  beforeEach(() => {
    trails.set(['pointed', 'clicked', 'automatic'].map(trail));
    TestBed.configureTestingModule({
      providers: [{ provide: TrailService, useValue: { trails } }],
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
});
