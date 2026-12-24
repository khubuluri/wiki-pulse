import { WikiEdit } from '../models/wiki-edit';
import { findOldEdits } from './old-edits';

const OLDEST = new Date('2026-12-23T10:00:00Z');

/** An edit this many minutes after the oldest time to keep. Only articles called "Place" are places. */
const edit = (id: string, minutes: number, title: string, editor: string | null = 'A') =>
  ({
    id,
    editor,
    language: 'en',
    title,
    url: '',
    time: new Date(OLDEST.getTime() + minutes * 60_000),
  }) satisfies WikiEdit;

const oldIds = (...edits: WikiEdit[]) => [
  ...findOldEdits(edits, ({ title }) => title === 'Place', OLDEST),
];

describe('findOldEdits', () => {
  it('finds edits from before the oldest time', () => {
    expect(oldIds(edit('1', -1, 'Person'), edit('2', 0, 'Person'), edit('3', 1, 'Person'))).toEqual(
      ['1'],
    );
    expect(oldIds(edit('1', -1, 'Place'))).toEqual(['1']);
  });

  it('spares old places while their editor still edits places', () => {
    expect(oldIds(edit('1', -60, 'Place'), edit('2', 0, 'Place'))).toEqual([]);
    expect(oldIds(edit('1', -60, 'Place'), edit('2', 0, 'Place', 'B'))).toEqual(['1']);
    expect(oldIds(edit('1', -60, 'Place'), edit('2', 0, 'Person'))).toEqual(['1']);
    expect(oldIds(edit('1', -60, 'Person'), edit('2', 0, 'Place'))).toEqual(['1']);
  });

  it('does not take hidden editors for one person', () => {
    expect(oldIds(edit('1', -60, 'Place', null), edit('2', 0, 'Place', null))).toEqual(['1']);
  });
});
