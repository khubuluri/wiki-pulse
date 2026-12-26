import { KINDS } from '../models/kind';
import { PlaceFacts } from '../models/place-facts';
import { findTheme } from './themes';

/** Places of these kinds, such as "church, building", in a country such as FI, or in several. */
const places = (count: number, kinds: string, ...countries: string[]): PlaceFacts[] =>
  Array.from({ length: count }, () => ({
    kinds: KINDS.filter(({ one }) => kinds.split(', ').includes(one)),
    countries,
  }));

/** The theme in short: "most" stands before what is only true of most places. */
const themeOf = (...groups: PlaceFacts[][]) => {
  const { kind, isKindWhole, countries, isCountryWhole, countryCount } = findTheme(groups.flat());
  const what = `${isKindWhole ? '' : 'most '}${kind?.many ?? 'places'}`;
  const where = countries.length > 0 ? `in ${countries.join(' and ')}` : `across ${countryCount}`;
  return `${what} ${isCountryWhole ? '' : 'most '}${where}`;
};

describe('findTheme', () => {
  it('names the kind and the country when every place fits', () => {
    expect(themeOf(places(3, 'church', 'FI'))).toBe('churches in FI');
  });

  it('needs 60% to fit, and says so when it is not all of them', () => {
    expect(themeOf(places(6, 'church', 'FI'), places(4, 'mine', 'FI'))).toBe('most churches in FI');
    expect(themeOf(places(59, 'church', 'FI'), places(41, 'mine', 'FI'))).toBe('places in FI');
  });

  it('needs three that fit, even in a short trail', () => {
    expect(themeOf(places(2, 'church', 'FI'), places(1, 'mine', 'FI'))).toBe('places in FI');
    expect(themeOf(places(3, 'church', 'FI'), places(1, 'mine', 'FI'))).toBe('most churches in FI');
    expect(themeOf(places(2, 'church', 'FI'), places(1, 'church', 'SE'))).toBe(
      'churches in FI and SE',
    );
  });

  it('uses only the stronger one when kind and country fit different places', () => {
    const swedish = places(4, 'church', 'SE');
    // Of 10 places, 6 are churches and 6 are in Finland, but only 2 are both.
    expect(themeOf(swedish, places(2, 'church', 'FI'), places(4, 'mine', 'FI'))).toBe(
      'most churches across 2',
    );
    // Of 10 places, 6 are churches and 7 are in Finland, but only 3 are both.
    expect(
      themeOf(places(3, 'church', 'SE'), places(3, 'church', 'FI'), places(4, 'mine', 'FI')),
    ).toBe('places most in FI');
  });

  it('chooses the kind that covers the most places, and then the more telling one', () => {
    expect(themeOf(places(3, 'cathedral, church', 'FR'), places(2, 'church', 'FR'))).toBe(
      'churches in FR',
    );
    expect(themeOf(places(3, 'cathedral, church', 'FR'))).toBe('cathedrals in FR');
  });

  it('uses a vague kind only when it is true of all and nothing better fits', () => {
    const churches = places(3, 'church, building', 'FR');
    expect(themeOf(churches, places(1, 'castle, building', 'FR'))).toBe('most churches in FR');
    const mixed = [...places(2, 'church, building', 'FR'), ...places(2, 'castle, building', 'FR')];
    expect(themeOf(mixed)).toBe('buildings in FR');
    expect(themeOf(mixed, places(1, 'river', 'FR'))).toBe('places in FR');
  });

  it('names two countries only if they hold every place', () => {
    const pair = [...places(3, 'church', 'FI'), ...places(3, 'church', 'EE')];
    expect(themeOf(pair)).toBe('churches in FI and EE');
    expect(themeOf(pair, places(1, 'church', 'SE'))).toBe('churches across 3');
    expect(themeOf(pair, places(1, 'church'))).toBe('churches across 2');
  });

  it('counts a river for each of its countries, and names the one with the most', () => {
    const shared = places(3, 'river', 'BY', 'LT');
    expect(themeOf(shared, places(1, 'river', 'LT'))).toBe('rivers in LT');
    expect(themeOf(shared, places(1, 'river', 'BY'))).toBe('rivers in BY');
  });

  it('does not claim anything about places that Wikidata does not know', () => {
    expect(themeOf(places(3, 'church', 'FI'), places(1, ''))).toBe('most churches most in FI');
    expect(themeOf(places(3, 'church', 'FI'), places(3, ''))).toBe('places across 1');
    expect(themeOf(places(3, ''))).toBe('places across 0');
  });
});
