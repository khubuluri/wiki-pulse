import { countryName } from './country-names';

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
});
