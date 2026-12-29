import { noteLayout } from './note-layout';

describe('noteLayout', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['a computer', 1440, 800, 'beside'],
    ['the smallest computer window', 1120, 800, 'beside'],
    ['a window just below that', 1119, 800, 'list'],
    ['a phone on its side', 844, 340, 'list'],
    ['the smallest phone on its side', 560, 340, 'list'],
    ['a window just below that one', 559, 340, 'below'],
    ['a phone', 390, 700, 'below'],
    ['a large tablet held upright', 1200, 1600, 'below'],
    ['a small window', 500, 400, 'below'],
  ])('fits %s', (_, width, height, layout) => {
    vi.stubGlobal('matchMedia', (query: string) => {
      const [, rem] = /^\(orientation: landscape\) and \(width >= (\d+)rem\)$/.exec(query)!;
      return { matches: width >= height && width >= Number(rem) * 16 };
    });
    expect(noteLayout()).toBe(layout);
  });
});
