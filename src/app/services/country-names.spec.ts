import { countryName, partName, partWithCountry } from './country-names';

describe('countryName', () => {
  it.each([
    ['FI', 'Finland'],
    ['NL', 'the Netherlands'],
    ['US', 'the United States'],
    ['CZ', 'the Czech Republic'],
    ['BA', 'Bosnia and Herzegovina'],
    ['CD', 'the DR Congo'],
    ['HK', 'Hong Kong'],
  ])('writes %s as it belongs after "in"', (code, name) => {
    expect(countryName(code)).toBe(name);
  });

  it('copes with browsers that name a country differently', () => {
    const of = vi.spyOn(Intl.DisplayNames.prototype, 'of');
    of.mockReturnValue('Palestine');
    expect(countryName('PS')).toBe('Palestine');
    of.mockReturnValue('Palestinian Territories');
    expect(countryName('PS')).toBe('the Palestinian Territories');
    of.mockRestore();
  });
});

describe('partName', () => {
  it.each([
    ['DE-BY', 'Bavaria', 'Bavaria'],
    ['ES-CN', 'Canary Islands', 'the Canary Islands'],
    ['BY-BR', 'Brest region', 'the Brest region'],
    ['CH-SO', 'Canton of Solothurn', 'the Canton of Solothurn'],
    ['PL-30', 'Greater Poland Voivodeship', 'Greater Poland'],
    ['PL-14', 'Masovian Voivodeship', 'Masovia'],
    ['PL-28', 'Warmian-Masurian Voivodeship', 'Warmia-Masuria'],
    ['AU-NT', 'Northern Territory', 'the Northern Territory'],
    ['SI-003', 'Municipality of Bled', 'the Municipality of Bled'],
    ['TT-POS', 'Port of Spain', 'Port of Spain'],
    ['UA-43', 'Autonomous Republic of Crimea', 'Crimea'],
  ])('writes %s as it belongs after "in"', (code, official, name) => {
    expect(partName(code, official)).toBe(name);
  });
});

describe('partWithCountry', () => {
  it.each([
    ['DE-BY', 'Bavaria', 'Bavaria, Germany'],
    ['US-WI', 'Wisconsin', 'Wisconsin, United States'],
    ['CZ-10', 'Prague', 'Prague, Czech Republic'],
    ['GB-SCT', 'Scotland', 'Scotland'],
  ])('adds the country of %s, unless everybody knows it', (code, name, full) => {
    expect(partWithCountry(code, name)).toBe(full);
  });
});
