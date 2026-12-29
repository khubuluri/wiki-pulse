import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DescribedTrail } from '../../models/described-trail';
import { Place } from '../../models/place';
import { Trail } from '../../models/trail';
import { HighlightService } from '../../services/highlight-service';
import { TrailService } from '../../services/trail-service';
import { TrailList } from './trail-list';

const place: Place = { id: 'Q994', language: 'en', title: 'Tbilisi', longitude: 45, latitude: 42 };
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
  const lit = signal<readonly Trail[]>([]);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: TrailService,
          useValue: {
            trails: lit,
            kept: signal(undefined),
            now: signal(new Date(0)),
            lastEdit: () => undefined,
          },
        },
      ],
    });
    highlight = TestBed.inject(HighlightService);
    fixture = TestBed.createComponent(TrailList);
    fixture.componentRef.setInput('emptyText', 'No trails yet.');
    list = fixture.nativeElement as HTMLElement;
  });

  const show = (...trails: DescribedTrail[]) => {
    lit.set(trails.map(({ editor }) => ({ editor, stops: [{ place, time: new Date(0) }] })));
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

  it('says why it is empty, without a heading that promises trails', () => {
    const texts = () =>
      [...list.querySelectorAll('h2, [role=status]')].map(({ textContent }) => textContent);
    show();
    expect(texts()).toEqual(['Trails', 'No trails yet.']);
    show(trail('a'));
    expect(texts()).toEqual(['Right now, someone is editing articles about…']);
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
    const buttons = () => [...list.querySelectorAll<HTMLElement>('.line')];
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
    afterEach(() => {
      list.remove();
      vi.restoreAllMocks();
    });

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

    it('scrolls to the button that appears below a chosen trail', async () => {
      const item = buttons()[1].parentElement!;
      item.scrollIntoView = vi.fn(() => {
        expect(item.querySelector('.follow')).not.toBeNull();
      });
      send(1, 'click');
      await fixture.whenStable();
      expect(item.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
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

    describe('with the keyboard', () => {
      const follow = () => list.querySelector<HTMLElement>('.follow');
      const choose = (editor: string) => {
        highlight.selected.set(editor);
        fixture.detectChanges();
        // The window of the tests is as narrow as a phone, where there is no note.
        follow()!.style.display = 'block';
      };

      it('starts the chosen trail with the button right after it', () => {
        expect(follow()).toBeNull();
        choose('a');
        expect(buttons()[0].nextElementSibling).toBe(follow());
        expect(list.querySelectorAll('.follow')).toHaveLength(1);

        vi.spyOn(follow()!, 'matches').mockReturnValue(true);
        follow()!.focus();
        expect(highlight.hovered()).toBe('a');
        // Not every browser reports that a button with the focus is gone.
        follow()!.addEventListener('blur', (event) => event.stopImmediatePropagation(), true);
        follow()!.click();
        expect(highlight.hovered()).toBeUndefined();
        fixture.detectChanges();
        expect(highlight.opened()).toMatchObject({ place, editor: 'a' });
        expect(highlight.isKeyboardInNote()).toBe(true);
        expect(follow()).toBeNull();
        // Nothing holds the lines in place any more.
        show(trail('b'), trail('a'));
        expect(subjects()).toEqual(['b', 'a']);
      });

      it('goes back to the trail before Escape removes that button', () => {
        choose('b');
        follow()!.focus();
        follow()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(document.activeElement).toBe(buttons()[1]);
      });

      it('comes back to the trail when its note closes, but only from the note', () => {
        choose('b');
        highlight.follow('keyboard');
        fixture.detectChanges();
        expect(document.activeElement).toBe(document.body);
        highlight.stepBack();
        fixture.detectChanges();
        expect(document.activeElement).toBe(buttons()[1]);
        expect(highlight.isKeyboardInNote()).toBe(false);

        buttons()[1].blur();
        highlight.follow('mouse');
        fixture.detectChanges();
        highlight.stepBack();
        fixture.detectChanges();
        expect(document.activeElement).toBe(document.body);
      });
    });

    it('does not keep a trail lit because a click or tap moved the focus', () => {
      focus(0, false);
      expect(highlight.hovered()).toBeUndefined();
      show(trail('b'), trail('a'));
      expect(subjects()).toEqual(['b', 'a']);
    });
  });
});
