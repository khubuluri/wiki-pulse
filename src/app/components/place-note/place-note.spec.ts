import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { Place } from '../../models/place';
import { PlaceDetails } from '../../models/place-details';
import { Trail } from '../../models/trail';
import { HighlightService } from '../../services/highlight-service';
import { PlaceDetailsService } from '../../services/place-details-service';
import { TrailService } from '../../services/trail-service';
import { PlaceNote } from './place-note';

const start = new Date('2026-12-28T10:00:00Z');
const place = (id: string): Place => ({
  id,
  language: 'de',
  title: id,
  longitude: 44.75,
  latitude: 41.5,
});
const [first, second, third] = ['Tiflis', 'Gori', 'Batumi'].map(place);
const trail: Trail = {
  editor: 'A',
  stops: [first, second, third].map((each) => ({ place: each, time: start })),
};
const english: PlaceDetails = {
  title: 'Tbilisi',
  description: 'capital of Georgia',
  text: 'Tbilisi is a city.',
  language: 'en',
  url: 'https://en.wikipedia.org/wiki/Tbilisi',
  picture: null,
};
const picture = {
  url: 'https://upload.example/photo.jpg',
  width: 400,
  height: 300,
  pageUrl: 'https://commons.example/photo',
  licence: 'CC BY 4.0',
  author: 'Jane Doe',
};

describe('PlaceNote', () => {
  let fixture: ComponentFixture<PlaceNote>;
  let highlight: HighlightService;
  let details: Subject<PlaceDetails>;
  let load: ReturnType<typeof vi.fn>;
  let loadAhead: ReturnType<typeof vi.fn>;
  const trails = signal<readonly Trail[]>([]);

  beforeEach(() => {
    trails.set([trail]);
    load = vi.fn(() => (details = new Subject()));
    loadAhead = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: PlaceDetailsService, useValue: { load, loadAhead } },
        {
          provide: TrailService,
          useValue: {
            trails,
            kept: signal(undefined),
            now: signal(new Date(start.getTime() + 5 * 60_000)),
            lastEdit: (id: string) => ({ place: place(id), time: start }),
          },
        },
      ],
    });
    highlight = TestBed.inject(HighlightService);
  });

  /** Angular only counts as stable once the article is there, but the tests also look before that. */
  const settle = async () => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  };
  /** Shows the note of the opened place, as the map does. */
  const update = async () => {
    fixture.componentRef.setInput('opened', highlight.opened());
    await settle();
  };
  const open = async (opened: Place, editor?: string) => {
    highlight.open(opened, editor);
    fixture = TestBed.createComponent(PlaceNote);
    fixture.componentRef.setInput('freeWidth', 1000);
    await update();
  };
  const answer = async (changes: Partial<PlaceDetails> = {}) => {
    details.next({ ...english, ...changes });
    await settle();
  };
  const find = <T extends HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
  const text = (selector: string) => find(selector)?.textContent?.replace(/\s+/g, ' ').trim();

  describe('loads the next places ahead', () => {
    const goOn = async () => {
      find('nav button:last-child')!.click();
      await update();
    };

    it('once somebody follows the trail, but only after the opened place', async () => {
      await open(first, 'A');
      await answer();
      expect(loadAhead).not.toHaveBeenCalled();
      await goOn();
      expect(loadAhead).not.toHaveBeenCalled();
      await answer();
      expect(loadAhead).toHaveBeenLastCalledWith([third]);

      // Not only at the first step.
      loadAhead.mockClear();
      await goOn();
      await answer();
      expect(loadAhead).toHaveBeenLastCalledWith([]);
    });

    it('but not while somebody looks at one place of each trail', async () => {
      trails.set([trail, { editor: 'B', stops: trail.stops }]);
      await open(first, 'A');
      await answer();
      await goOn();
      await answer();
      loadAhead.mockClear();
      highlight.open(first, 'B');
      await update();
      await answer();
      expect(loadAhead).not.toHaveBeenCalled();
    });
  });

  describe('what it says', () => {
    it('has the title and the position while the article loads', async () => {
      await open(first);
      expect(text('h2')).toBe('Tiflis');
      expect(find('h2')?.lang).toBe('de');
      expect(text('.coordinates')).toBe('41°30′ N, 44°45′ E');
      expect(text('.waiting')).toBe('Opening the article…');
    });

    it('shows the article, and in which language the edit was', async () => {
      await open(first);
      await answer();
      expect(text('h2')).toBe('Tbilisi');
      expect(text('.description')).toBe('capital of Georgia');
      expect(text('.text')).toBe('Tbilisi is a city.');
      expect(text('.edited')).toBe('edited in German 5 minutes ago');
      expect(find('.waiting')).toBeNull();
      expect(find('.other')).toBeNull();
    });

    const links = (selector: string) =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>(selector)].map(
        (link) => [link.textContent?.trim(), link.href],
      );

    it('links to the shown article, and to the edited one if that is another', async () => {
      await open(first);
      await answer();
      expect(links('.links a')).toEqual([
        ['Read on Wikipedia', english.url],
        ['Read in German', 'https://de.wikipedia.org/wiki/Tiflis'],
      ]);

      const url = 'https://de.wikipedia.org/wiki/Tiflis';
      await answer({ language: 'de', title: 'Tiflis', url });
      expect(links('.links a')).toEqual([['Read on Wikipedia', url]]);
    });

    it('names the licence of the text, but only if there is a text', async () => {
      const licence = ['Text: CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'];
      const photo = ['Photo: Jane Doe, CC BY 4.0', picture.pageUrl];
      await open(first);
      await answer({ picture });
      expect(links('.credit a')).toEqual([licence, photo]);
      await answer();
      expect(links('.credit a')).toEqual([licence]);
      await answer({ text: null, picture });
      expect(links('.credit a')).toEqual([photo]);
    });

    it('says so when there is no English text', async () => {
      await open(first);
      await answer({ language: 'de', title: 'Tiflis', text: 'Tiflis ist eine Stadt.' });
      expect(text('.other')).toBe('There is no English text about this place.');
      // So that screen readers read it in the right language.
      expect(find('.text')?.lang).toBe('de');
    });

    it('leaves out what is missing', async () => {
      await open(first);
      await answer({ description: null, text: null });
      expect(find('.description')).toBeNull();
      expect(find('.text')).toBeNull();
      expect(find('figure')).toBeNull();
      expect(find('.credit')).toBeNull();
    });

    it('keeps room for a photo that is still loading, and credits it', async () => {
      await open(first);
      await answer({ picture: undefined });
      expect(find('figure')).not.toBeNull();
      expect(find('img')).toBeNull();

      await answer({ picture });
      expect(find<HTMLImageElement>('img')?.src).toBe(picture.url);
      expect(text('.credit')).toBe('Text: CC BY-SA 4.0 · Photo: Jane Doe, CC BY 4.0');

      await answer({ picture: { ...picture, author: null } });
      expect(text('.credit')).toBe('Text: CC BY-SA 4.0 · Photo: CC BY 4.0');
    });

    it('gives a photo its own shape, but never a very wide or tall one', async () => {
      await open(first);
      const shape = async (width: number, height: number) => {
        await answer({ picture: { ...picture, width, height } });
        return fixture.componentInstance['shape']({ ...picture, width, height });
      };
      expect(await shape(300, 200)).toBe(1.5);
      expect(find('img')?.classList.contains('tall')).toBe(false);
      expect(await shape(900, 100)).toBe(2);
      expect(await shape(200, 300)).toBe(1.3);
      expect(find('img')?.classList.contains('tall')).toBe(true);
    });

    it('offers to try again when the article cannot be loaded', async () => {
      await open(first);
      details.error(new Error('Failed to fetch'));
      await settle();
      expect(text('h2')).toBe('Tiflis');
      expect(text('.text')).toBe('The article could not be loaded.');

      find('.links button')!.click();
      await settle();
      expect(load).toHaveBeenCalledTimes(2);
      await answer();
      expect(text('h2')).toBe('Tbilisi');
    });
  });

  describe('in a trail', () => {
    const buttons = () => [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('nav button'),
    ];
    const press = (key: string, options: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...options,
      });
      document.body.dispatchEvent(event);
      return event;
    };
    const title = () => highlight.opened()?.place.title;
    const areOff = () => buttons().map((button) => button.getAttribute('aria-disabled') === 'true');

    it('goes to the next and the previous place, but not past the ends', async () => {
      await open(first, 'A');
      expect(text('.position')).toBe('1 of 3');
      expect(areOff()).toEqual([true, false]);

      buttons()[1].click();
      await update();
      expect(title()).toBe('Gori');
      expect(text('.position')).toBe('2 of 3');
      expect(load).toHaveBeenLastCalledWith(second);
      // The trail stays chosen.
      expect(highlight.selected()).toBe('A');

      buttons()[1].click();
      await update();
      expect(areOff()).toEqual([false, true]);
      // A button that is really disabled would lose the focus.
      expect(buttons()[1].disabled).toBe(false);
      buttons()[1].click();
      expect(title()).toBe('Batumi');
      buttons()[0].click();
      expect(title()).toBe('Gori');
    });

    it('starts at the top of each place, but does not jump while somebody reads', async () => {
      await open(first, 'A');
      await answer();
      const rest = find('.rest')!;
      rest.scrollTop = 80;
      const stops = [...trail.stops, { place: place('Poti'), time: start }];
      trails.set([{ ...trail, stops }]);
      await settle();
      expect(rest.scrollTop).toBe(80);
      buttons()[1].click();
      await update();
      expect(rest.scrollTop).toBe(0);
    });

    it('does the same with the arrow keys, before the map gets them', async () => {
      await open(first, 'A');
      const heard = vi.fn();
      document.body.addEventListener('keydown', heard);
      expect(press('ArrowRight').defaultPrevented).toBe(true);
      expect(title()).toBe('Gori');
      await update();
      press('ArrowLeft');
      expect(title()).toBe('Tiflis');
      await update();
      press('ArrowLeft');
      expect(title()).toBe('Tiflis');
      expect(heard).not.toHaveBeenCalled();

      press('ArrowUp');
      expect(heard).toHaveBeenCalledOnce();
      document.body.removeEventListener('keydown', heard);
    });

    it('leaves the arrow keys alone when they mean something else', async () => {
      await open(second, 'A');
      // Alt and the left arrow go back in the browser.
      for (const key of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
        expect(press('ArrowLeft', { [key]: true }).defaultPrevented).toBe(false);
      }
      expect(title()).toBe('Gori');
      // A key that is held does not rush through the trail, or move the map instead.
      expect(press('ArrowRight', { repeat: true }).defaultPrevented).toBe(true);
      expect(title()).toBe('Gori');

      fixture.destroy();
      expect(press('ArrowRight').defaultPrevented).toBe(false);
      expect(title()).toBe('Gori');
    });

    it('counts the new places of a trail that grows', async () => {
      await open(third, 'A');
      expect(areOff()).toEqual([false, true]);
      const stops = [...trail.stops, { place: place('Poti'), time: start }];
      trails.set([{ ...trail, stops }]);
      await settle();
      expect(text('.position')).toBe('3 of 4');
      expect(areOff()).toEqual([false, false]);
    });

    describe('lights up what is new when it grows', () => {
      const glowing = () =>
        [...(fixture.nativeElement as HTMLElement).querySelectorAll('.joined')].map((element) =>
          element.textContent?.replace(/\s+/g, ' ').trim(),
        );
      const grow = async (id: string) => {
        const [current] = trails();
        const stops = [...current.stops, { place: place(id), time: start }];
        trails.set([{ ...current, stops }]);
        await settle();
      };

      it('with the way to the next place, if there was none before', async () => {
        await open(third, 'A');
        await answer();
        expect(glowing()).toEqual([]);
        await grow('Poti');
        expect(glowing()).toEqual(['4', 'Next →']);
        // A new element, because the old one would not light up again.
        const before = find('.position .joined');
        await grow('Kutaisi');
        expect(glowing()).toEqual(['5', 'Next →']);
        expect(find('.position .joined')).not.toBe(before);
      });

      it('but only the number in the middle of a trail, and nothing once it goes on', async () => {
        await open(second, 'A');
        await answer();
        await grow('Poti');
        expect(glowing()).toEqual(['4']);
        highlight.open(third, 'A');
        await update();
        expect(glowing()).toEqual([]);
      });
    });

    it('has no such buttons or keys for a single edit', async () => {
      await open(first);
      expect(find('nav')).toBeNull();
      expect(press('ArrowRight').defaultPrevented).toBe(false);
      expect(title()).toBe('Tiflis');
    });
  });

  describe('with the keyboard', () => {
    const show = async (by: 'mouse' | 'keyboard') => {
      highlight.selected.set('A');
      highlight.follow(by);
      fixture = TestBed.createComponent(PlaceNote);
      document.body.append(fixture.nativeElement);
      fixture.componentRef.setInput('freeWidth', 1000);
      vi.spyOn(find('article')!, 'matches').mockReturnValue(true);
      await update();
    };
    const article = () => find('article')!;
    afterEach(() => (fixture.nativeElement as HTMLElement).remove());

    it('gets the focus when it opens, and has the name of its place', async () => {
      await show('keyboard');
      expect(document.activeElement).toBe(article());
      const name = article().getAttribute('aria-labelledby');
      expect(text(`#${name}`)).toBe('Tiflis');
      await answer();
      expect(text(`#${name}`)).toBe('Tbilisi');
    });

    it('does not take the focus from the mouse', async () => {
      await show('mouse');
      expect(document.activeElement).toBe(document.body);
    });

    it('remembers that the focus was in it, unless it went somewhere else', async () => {
      await show('keyboard');
      article().blur();
      expect(highlight.isKeyboardInNote()).toBe(true);

      article().focus();
      const elsewhere = document.createElement('button');
      document.body.append(elsewhere);
      elsewhere.focus();
      expect(highlight.isKeyboardInNote()).toBe(false);
      elsewhere.remove();

      // A click also moves the focus.
      const close = find('.close')!;
      const isKeyboard = vi.spyOn(close, 'matches').mockReturnValue(true);
      close.focus();
      expect(highlight.isKeyboardInNote()).toBe(true);
      close.blur();
      isKeyboard.mockReturnValue(false);
      close.focus();
      expect(highlight.isKeyboardInNote()).toBe(false);
    });

    it('keeps the focus when the button to try again disappears', async () => {
      await show('keyboard');
      details.error(new Error('Failed to fetch'));
      await settle();
      const again = find('.links button')!;
      again.focus();
      again.click();
      await settle();
      await answer();
      expect(find('.links button')).toBeNull();
      expect(document.activeElement).toBe(article());
    });

    describe('says to screen readers', () => {
      /** Everything that is announced, wherever it is in the note. */
      const said = () =>
        [...(fixture.nativeElement as HTMLElement).querySelectorAll('[aria-live], [role=status]')]
          .map(({ textContent }) => textContent.trim())
          .join(' | ');

      it('which place it is, but not the whole text, and only once it is there', async () => {
        await open(first, 'A');
        expect(said()).toBe('');
        await answer({ picture: undefined });
        expect(said()).toBe('Tbilisi, capital of Georgia, 1 of 3');
        await answer({ picture });
        expect(said()).toBe('Tbilisi, capital of Georgia, 1 of 3');

        find('nav button:last-child')!.click();
        await update();
        expect(said()).toBe('');
        await answer({ title: 'Gori', description: null });
        expect(said()).toBe('Gori, 2 of 3');
      });

      it('nothing more when the trail grows, because somebody may be reading', async () => {
        await open(first, 'A');
        await answer();
        const stops = [...trail.stops, { place: place('Poti'), time: start }];
        trails.set([{ ...trail, stops }]);
        await settle();
        expect(text('.position')).toBe('1 of 4');
        expect(said()).toBe('Tbilisi, capital of Georgia, 1 of 3');
      });

      it('no position outside a trail', async () => {
        await open(first);
        await answer();
        expect(said()).toBe('Tbilisi, capital of Georgia');
      });

      it('that an article could not be loaded', async () => {
        await open(first);
        details.error(new Error('Failed to fetch'));
        await settle();
        expect(said()).toBe('Tiflis, the article could not be loaded');
      });
    });
  });

  it('closes with its button', async () => {
    await open(first);
    const close = find<HTMLButtonElement>('.close')!;
    expect(close.ariaLabel ?? close.getAttribute('aria-label')).toBe('Close');
    close.click();
    expect(highlight.opened()).toBeUndefined();
  });

  describe('the line to the dot', () => {
    const points = async (x: number, y = 300) => {
      fixture.componentRef.setInput('dot', { x, y });
      await settle();
      return find('polyline')?.getAttribute('points');
    };

    it('reaches the dot, unless it is under the note or the list', async () => {
      await open(first, 'A');
      expect(find('polyline')).toBeNull();
      expect(await points(700)).toBe('404,230 440,230 692,297');
      expect(await points(300)).toBeUndefined();
      expect(await points(1001)).toBeUndefined();
      // The dot itself still shines.
      expect(find('.light')).not.toBeNull();
    });

    it('is not drawn across half of the world for a single edit', async () => {
      await open(first, 'A');
      expect(await points(900)).toBeDefined();
      highlight.open(first);
      await update();
      expect(await points(900)).toBeUndefined();
      expect(await points(800)).toBeDefined();
      expect(await points(800, 700)).toBeUndefined();
    });
  });
});
