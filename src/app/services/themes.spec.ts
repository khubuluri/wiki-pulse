import { KINDS } from '../models/kind';
import { CountryPart, PlaceFacts } from '../models/place-facts';
import { findTheme } from './themes';

/** Places of these kinds, such as "church, building", in a country such as FI, or in several. */
const places = (count: number, kinds: string, ...countries: string[]): PlaceFacts[] =>
  Array.from({ length: count }, () => ({
    kinds: KINDS.filter(({ one }) => kinds.split(', ').includes(one)),
    countries,
    parts: [],
  }));

/** The same, but in a part of a country, such as DE-BY for Bavaria. */
const within = (group: PlaceFacts[], ...parts: CountryPart[]): PlaceFacts[] =>
  group.map((place) => ({ ...place, parts }));
const BAVARIA = { code: 'DE-BY', name: 'Bavaria' };

/** The theme in short: "most" stands before what is only true of most places. */
const themeOf = (...groups: PlaceFacts[][]) => {
  const { kind, isKindWhole, area, isAreaWhole, isWorldwide } = findTheme(groups.flat());
  const what = `${isKindWhole ? '' : 'most '}${kind?.many ?? 'places'}`;
  if (area) return `${what} ${isAreaWhole ? '' : 'most '}in ${area.name}`;
  return isWorldwide ? `${what} around the world` : what;
};

describe('findTheme', () => {
  it('names the kind and the country when every place fits', () => {
    expect(themeOf(places(3, 'church', 'FI'))).toBe('churches in Finland');
  });

  it('needs 60% to fit, and says so when it is not all of them', () => {
    expect(themeOf(places(6, 'church', 'FI'), places(4, 'mine', 'FI'))).toBe(
      'most churches in Finland',
    );
    expect(themeOf(places(59, 'church', 'FI'), places(41, 'mine', 'FI'))).toBe('places in Finland');
  });

  it('needs three that fit, even in a short trail', () => {
    expect(themeOf(places(2, 'church', 'FI'), places(1, 'mine', 'FI'))).toBe('places in Finland');
    expect(themeOf(places(3, 'church', 'FI'), places(1, 'mine', 'FI'))).toBe(
      'most churches in Finland',
    );
    expect(themeOf(places(2, 'church', 'FI'), places(1, 'church', 'SE'))).toBe(
      'churches in Finland and Sweden',
    );
  });

  it('uses only the stronger one when kind and country fit different places', () => {
    const swedish = places(4, 'church', 'SE');
    // Of 10 places, 6 are churches and 6 are in Finland, but only 2 are both. So the area grows.
    expect(themeOf(swedish, places(2, 'church', 'FI'), places(4, 'mine', 'FI'))).toBe(
      'most churches in Finland and Sweden',
    );
    // Of 10 places, 6 are churches and 7 are in Finland, but only 3 are both.
    expect(
      themeOf(places(3, 'church', 'SE'), places(3, 'church', 'FI'), places(4, 'mine', 'FI')),
    ).toBe('places most in Finland');
  });

  it('chooses the kind that covers the most places, and then the more telling one', () => {
    expect(themeOf(places(3, 'cathedral, church', 'FR'), places(2, 'church', 'FR'))).toBe(
      'churches in France',
    );
    expect(themeOf(places(3, 'cathedral, church', 'FR'))).toBe('cathedrals in France');
  });

  it('uses a vague kind only when it is true of all and nothing better fits', () => {
    const churches = places(3, 'church, building', 'FR');
    expect(themeOf(churches, places(1, 'castle, building', 'FR'))).toBe('most churches in France');
    const mixed = [...places(2, 'church, building', 'FR'), ...places(2, 'castle, building', 'FR')];
    expect(themeOf(mixed)).toBe('buildings in France');
    expect(themeOf(mixed, places(1, 'river', 'FR'))).toBe('places in France');
  });

  it('names two countries only if they hold every place', () => {
    const pair = [...places(3, 'church', 'FI'), ...places(3, 'church', 'EE')];
    expect(themeOf(pair)).toBe('churches in Finland and Estonia');
    expect(themeOf(pair, places(1, 'church', 'SE'))).toBe('churches in Northern Europe');
    expect(themeOf(pair, places(1, 'church'))).toBe('churches most in Northern Europe');
  });

  it('counts a river for each of its countries, and names the one with the most', () => {
    const shared = places(3, 'river', 'BY', 'LT');
    expect(themeOf(shared, places(1, 'river', 'LT'))).toBe('rivers in Lithuania');
    expect(themeOf(shared, places(1, 'river', 'BY'))).toBe('rivers in Belarus');
  });

  it('does not claim anything about places that Wikidata does not know', () => {
    expect(themeOf(places(3, 'church', 'FI'), places(1, ''))).toBe('most churches most in Finland');
    expect(themeOf(places(3, 'church', 'FI'), places(3, ''))).toBe('places');
    expect(themeOf(places(3, ''))).toBe('places');
  });

  it('names the smallest region that fits, when no country does', () => {
    const one = (country: string) => places(1, '', country);
    expect(themeOf(one('BE'), one('NL'), one('LU'))).toBe('places in the Benelux');
    expect(themeOf(one('BE'), one('NL'), one('FR'))).toBe('places in Western Europe');
    expect(themeOf(one('BE'), one('NL'), one('GR'))).toBe('places in Europe');
    expect(themeOf(one('AM'), one('AZ'), one('GE'), one('US'))).toBe('places most in the Caucasus');
  });

  it('names two continents only if they hold every place', () => {
    const trail = [...places(1, '', 'PL'), ...places(1, '', 'US'), ...places(1, '', 'PE')];
    expect(themeOf(trail)).toBe('places in Europe and the Americas');
    expect(themeOf(trail, places(1, '', 'JP'), places(1, '', 'KE'))).toBe(
      'places around the world',
    );
  });

  it('does not call neighbours worldwide because the third place is unknown', () => {
    const unknown = places(1, '');
    expect(themeOf(places(1, '', 'FR'), places(1, '', 'DE'), unknown)).toBe('places');
    expect(themeOf(places(1, '', 'FR'), places(1, '', 'JP'), unknown)).toBe(
      'places around the world',
    );
  });

  it('prefers a part of a country, even if only most places are in it', () => {
    const bavarian = within(places(3, 'church', 'DE'), BAVARIA);
    expect(themeOf(bavarian)).toBe('churches in Bavaria, Germany');
    expect(themeOf(bavarian, places(2, 'church', 'DE'))).toBe('churches most in Bavaria, Germany');
    expect(themeOf(bavarian, places(3, 'church', 'DE'))).toBe('churches in Germany');

    const mixed = within(places(3, '', 'DE'), BAVARIA);
    expect(themeOf(mixed, places(3, '', 'DE'))).toBe('places in Germany');
  });

  it('names a province only if it holds as many places as its region', () => {
    const region = { code: 'FR-HDF', name: 'Hauts-de-France' };
    const oise = { code: 'FR-60', name: 'Oise', within: 'FR-HDF' };
    const inOise = within(places(4, '', 'FR'), region, oise);
    expect(themeOf(inOise)).toBe('places in Oise, France');
    expect(themeOf(inOise, within(places(1, '', 'FR'), region))).toBe(
      'places in Hauts-de-France, France',
    );
  });

  it('leaves the country out where two of them claim most of the places', () => {
    const crimea = { code: 'UA-43', name: 'Crimea' };
    expect(themeOf(within(places(3, '', 'RU', 'UA'), crimea))).toBe('places in Crimea');
    const river = within(places(1, '', 'DE', 'AT'), BAVARIA);
    expect(themeOf(within(places(2, '', 'DE'), BAVARIA), river)).toBe('places in Bavaria, Germany');
  });
});
