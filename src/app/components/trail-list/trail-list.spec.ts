import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DescribedTrail } from '../../models/described-trail';
import { HighlightService } from '../../services/highlight-service';
import { TrailService } from '../../services/trail-service';
import { TrailList } from './trail-list';

const trail = (editor: string, subject = editor): DescribedTrail => ({
  editor,
  color: '#ff0000',
  text: { subject, detail: '3 places in 5 minutes', sentence: '' },
  rank: 0,
  startedAt: new Date(0),
});

describe('TrailList', () => {
  let fixture: ComponentFixture<TrailList>;
  let list: HTMLElement;
  let highlight: HighlightService;
  const lit = signal<readonly { editor: string }[]>([]);
  const leaving = signal<ReadonlyMap<string, number>>(new Map());

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: TrailService, useValue: { trails: lit, leaving } }],
    });
    highlight = TestBed.inject(HighlightService);
    fixture = TestBed.createComponent(TrailList);
    list = fixture.nativeElement as HTMLElement;
  });

  const show = (...trails: DescribedTrail[]) => {
    lit.set(trails);
    fixture.componentRef.setInput('trails', trails);
    fixture.detectChanges();
  };
  const point = (type: 'pointerenter' | 'pointerleave') => {
    list.dispatchEvent(new Event(type));
    fixture.detectChanges();
  };
  const subjects = () => [...list.querySelectorAll('.subject')].map((line) => line.textContent);

  it('shows each trail in its colour', () => {
    show(trail('a', 'Railway stations in Japan'));
    const line = list.querySelector('button')!;
    expect(line.style.getPropertyValue('--color')).toBe('#ff0000');
    expect(subjects()).toEqual(['Railway stations in Japan']);
    expect(line.querySelector('.detail')?.textContent).toBe('3 places in 5 minutes');
  });

  it('dims a trail that leaves soon', () => {
    leaving.set(new Map([['b', 0.4]]));
    show(trail('a'), trail('b'));
    const left = [...list.querySelectorAll('button')].map((line) =>
      line.style.getPropertyValue('--left'),
    );
    expect(left).toEqual(['1', '0.4']);
    leaving.set(new Map());
  });

  it('says so while there are no trails yet', () => {
    show();
    expect(list.textContent).toContain('Looking for the first trails…');
    show(trail('a'));
    expect(list.textContent).not.toContain('Looking for');
  });

  it('follows the order it is given', () => {
    show(trail('a'), trail('b'));
    show(trail('c'), trail('b'), trail('a'));
    expect(subjects()).toEqual(['c', 'b', 'a']);
  });

  it('keeps lines in place while somebody points at the list', () => {
    show(trail('a'), trail('b'), trail('c'));
    point('pointerenter');

    show(trail('new'), trail('c', 'c, now longer'), trail('a'));
    expect(subjects()).toEqual(['a', 'c, now longer', 'new']);
    show(trail('newer'), trail('new'), trail('c'), trail('a'));
    expect(subjects()).toEqual(['a', 'c', 'new', 'newer']);

    point('pointerleave');
    expect(subjects()).toEqual(['newer', 'new', 'c', 'a']);
  });

  describe('and the map', () => {
    const buttons = () => [...list.querySelectorAll('button')];
    const send = (index: number, type: string) => {
      buttons()[index].dispatchEvent(new Event(type));
      fixture.detectChanges();
    };
    const linesWith = (selector: string) =>
      [...list.querySelectorAll(`${selector} .subject`)].map((line) => line.textContent);
    /** The test environment cannot tell a keyboard from a mouse. */
    const focus = (index: number, isKeyboard: boolean) => {
      vi.spyOn(buttons()[index], 'matches').mockReturnValue(isKeyboard);
      buttons()[index].focus();
      fixture.detectChanges();
    };

    beforeEach(() => {
      document.body.append(list);
      show(trail('a'), trail('b'));
    });
    afterEach(() => vi.restoreAllMocks());

    it('lights up the trail of the line being pointed at', () => {
      send(1, 'pointerenter');
      expect(highlight.hovered()).toBe('b');
      send(1, 'pointerleave');
      expect(highlight.hovered()).toBeUndefined();
    });

    it('marks the line of the lit trail, wherever that was chosen', () => {
      highlight.automatic.set('b');
      fixture.detectChanges();
      expect(linesWith('.lit')).toEqual(['b']);
      highlight.hovered.set('a');
      fixture.detectChanges();
      expect(linesWith('.lit')).toEqual(['a']);
    });

    it('chooses a trail with a click, another with the next, and none with a click on the same', () => {
      send(0, 'click');
      expect(linesWith('[aria-pressed=true]')).toEqual(['a']);
      send(1, 'click');
      expect(highlight.selected()).toBe('b');
      send(1, 'click');
      expect(highlight.selected()).toBeUndefined();
      expect(linesWith('[aria-pressed=true]')).toEqual([]);
    });

    it('works with the keyboard, and keeps lines in place meanwhile', () => {
      focus(0, true);
      expect(highlight.hovered()).toBe('a');
      show(trail('new'), trail('b'), trail('a'));
      expect(subjects()).toEqual(['a', 'b', 'new']);

      buttons()[0].blur();
      fixture.detectChanges();
      expect(highlight.hovered()).toBeUndefined();
      expect(subjects()).toEqual(['new', 'b', 'a']);
    });

    it('does not keep a trail lit because a click or tap moved the focus', () => {
      focus(0, false);
      expect(highlight.hovered()).toBeUndefined();
      show(trail('b'), trail('a'));
      expect(subjects()).toEqual(['b', 'a']);
    });
  });
});
