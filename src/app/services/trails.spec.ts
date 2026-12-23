import { LanguageCode } from '../models/language';
import { PlacedEdit, Trail } from '../models/trail';
import { findTrails, isLit } from './trails';

const START = Date.parse('2026-12-23T10:00:00Z');

/** The time this many minutes and seconds after the start. */
const at = (minutes: number, seconds = 0) => new Date(START + (minutes * 60 + seconds) * 1000);

const edit = (
  id: string,
  time: Date,
  { editor = 'editor-1', language = 'en' as LanguageCode } = {},
): PlacedEdit => ({
  editor,
  place: { id, language, title: `${id} in ${language}`, longitude: 0, latitude: 0 },
  time,
});

const placeIds = (trails: readonly Trail[]) =>
  trails.map(({ stops }) => stops.map(({ place }) => place.id));

describe('findTrails', () => {
  it('needs three different places', () => {
    const porto = edit('Porto', at(0));
    const lisbon = edit('Lisbon', at(5));
    const faro = edit('Faro', at(10));

    expect(findTrails([])).toEqual([]);
    expect(findTrails([porto, lisbon])).toEqual([]);
    expect(findTrails([porto, lisbon, faro])).toEqual([
      {
        editor: 'editor-1',
        stops: [
          { place: porto.place, time: at(0) },
          { place: lisbon.place, time: at(5) },
          { place: faro.place, time: at(10) },
        ],
      },
    ]);
  });

  it('can also return groups with fewer places', () => {
    const edits = [edit('Porto', at(0)), edit('Kyoto', at(1), { editor: 'editor-2' })];
    expect(placeIds(findTrails(edits, 1))).toEqual([['Porto'], ['Kyoto']]);
  });

  it('counts a place once, even in two languages', () => {
    const edits = [
      edit('Porto', at(0)),
      edit('Lisbon', at(1)),
      edit('Porto', at(2)),
      edit('Lisbon', at(3), { language: 'fr' }),
    ];

    expect(findTrails(edits)).toEqual([]);
    expect(placeIds(findTrails([...edits, edit('Faro', at(4))]))).toEqual([
      ['Porto', 'Lisbon', 'Faro'],
    ]);
  });

  it('continues after a gap of 15 minutes, but not a second more', () => {
    const edits = [edit('Porto', at(0)), edit('Lisbon', at(1))];

    expect(findTrails([...edits, edit('Faro', at(16))])).toHaveLength(1);
    expect(findTrails([...edits, edit('Faro', at(16, 1))])).toEqual([]);
  });

  it('is not kept alive by editing the same place again', () => {
    const trails = findTrails([
      edit('Porto', at(0)),
      edit('Lisbon', at(5)),
      edit('Faro', at(10)),
      edit('Faro', at(20)),
      edit('Sagres', at(30)),
    ]);

    expect(placeIds(trails)).toEqual([['Porto', 'Lisbon', 'Faro']]);
  });

  it('starts a new trail after a long gap, which may return to the same places', () => {
    const trails = findTrails([
      edit('Porto', at(0)),
      edit('Lisbon', at(1)),
      edit('Faro', at(2)),
      edit('Faro', at(30)),
      edit('Lisbon', at(31)),
      edit('Porto', at(32)),
    ]);

    expect(placeIds(trails)).toEqual([
      ['Porto', 'Lisbon', 'Faro'],
      ['Faro', 'Lisbon', 'Porto'],
    ]);
  });

  it('never mixes editors', () => {
    const other = { editor: 'editor-2' };
    const trails = findTrails([
      edit('Porto', at(0)),
      edit('Kyoto', at(1), other),
      edit('Lisbon', at(2)),
      edit('Osaka', at(3), other),
      edit('Faro', at(4)),
    ]);

    expect(trails.map(({ editor }) => editor)).toEqual(['editor-1']);
    expect(placeIds(trails)).toEqual([['Porto', 'Lisbon', 'Faro']]);
  });

  it('gives the same trails when edits arrive late, twice or in the same second', () => {
    const edits = [
      edit('Porto', at(0)),
      edit('Lisbon', at(5)),
      edit('Faro', at(5)),
      edit('Sagres', at(18)),
    ];
    const received = [...edits, ...edits].reverse();
    const untouched = [...received];

    expect(findTrails(received)).toEqual(findTrails(edits));
    expect(placeIds(findTrails(received))).toEqual([['Porto', 'Faro', 'Lisbon', 'Sagres']]);
    expect(received).toEqual(untouched);
  });
});

describe('isLit', () => {
  it('fades once the newest place is more than 15 minutes old', () => {
    const [trail] = findTrails([
      edit('Porto', at(0)),
      edit('Lisbon', at(5)),
      edit('Faro', at(10)),
      edit('Faro', at(20)),
    ]);

    expect(isLit(trail, at(10))).toBe(true);
    expect(isLit(trail, at(25))).toBe(true);
    expect(isLit(trail, at(25, 1))).toBe(false);
  });
});
