import { KINDS } from '../models/kind';
import { Theme } from '../models/theme';
import { describeTrail } from './sentences';

const MINUTE = 60_000;

const theme = (
  kind: string | null,
  countries: string[],
  overrides: Partial<Theme> = {},
): Theme => ({
  kind: KINDS.find(({ one }) => one === kind),
  isKindWhole: true,
  countries,
  isCountryWhole: true,
  countryCount: countries.length,
  ...overrides,
});
const subjectOf = (...args: Parameters<typeof theme>) =>
  describeTrail(theme(...args), 3, 0).subject;

describe('describeTrail', () => {
  it('writes a line for a list, and a sentence that stands alone', () => {
    expect(describeTrail(theme('railway station', ['JP']), 6, 10 * MINUTE)).toEqual({
      subject: 'Railway stations in Japan',
      detail: '6 places in 10 minutes',
      sentence: 'Someone is working through railway stations in Japan. 6 articles in 10 minutes.',
    });
  });

  it('does not make a trail without a theme sound planned', () => {
    const { sentence } = describeTrail(theme(null, ['PL']), 10, 15 * MINUTE);
    expect(sentence).toBe(
      'Someone is editing articles about places in Poland. 10 articles in 15 minutes.',
    );
  });

  it('says when only most places fit', () => {
    const mixed = { isKindWhole: false };
    expect(subjectOf('church', ['FI'], mixed)).toBe('Churches and other places in Finland');
    expect(subjectOf('town or village', ['IN'], mixed)).toBe(
      'Towns, villages and other places in India',
    );
    expect(subjectOf('church', ['FI'], { isCountryWhole: false })).toBe(
      'Churches, mostly in Finland',
    );
    expect(subjectOf(null, ['IT'], { isCountryWhole: false })).toBe('Places, mostly in Italy');
  });

  it('names two countries, or counts them', () => {
    expect(subjectOf('town or village', ['FI', 'NL'])).toBe(
      'Towns and villages in Finland and the Netherlands',
    );
    expect(subjectOf('stadium', [], { countryCount: 4 })).toBe('Stadiums across 4 countries');
    expect(subjectOf(null, [], { countryCount: 6 })).toBe('Places across 6 countries');
  });

  it('does not say where countries are', () => {
    expect(subjectOf('country', [], { countryCount: 6 })).toBe('Countries');
    expect(subjectOf('country', [], { countryCount: 6, isKindWhole: false })).toBe(
      'Countries and other places',
    );
  });

  it('never says "across 1 country" when it does not know where the rest are', () => {
    expect(subjectOf('church', [], { countryCount: 1 })).toBe('Churches');
    expect(subjectOf(null, [], { countryCount: 1 })).toBe('Various places');
    expect(subjectOf(null, [], { countryCount: 0 })).toBe('Various places');
  });

  it.each([
    [29_000, 'under a minute'],
    [31_000, 'a minute'],
    [2 * MINUTE, '2 minutes'],
    [59 * MINUTE, '59 minutes'],
    [60 * MINUTE, 'over an hour'],
    [119 * MINUTE, 'over an hour'],
    [150 * MINUTE, 'over 2 hours'],
  ])('puts %i ms into words', (ms, words) => {
    expect(describeTrail(theme(null, ['PL']), 3, ms).detail).toBe(`3 places in ${words}`);
  });
});
