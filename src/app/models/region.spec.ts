import { CONTINENT_PAIRS, REGIONS } from './region';

const NAMES = new Intl.DisplayNames('en', { type: 'region' });
const region = (name: string) => REGIONS.find((area) => area.name === name)!;
const isInside = (small: readonly string[], large: readonly string[]) =>
  small.every((code) => large.includes(code));

describe('REGIONS', () => {
  it('has only real countries, and each region once', () => {
    const codes = REGIONS.flatMap(({ codes }) => codes);
    expect(codes.filter((code) => NAMES.of(code) === code)).toEqual([]);
    expect(new Set(REGIONS.map(({ name }) => name)).size).toBe(REGIONS.length);
  });

  it('lists a region before every larger one that contains it', () => {
    const wrong = REGIONS.flatMap((large, index) =>
      REGIONS.slice(index + 1)
        .filter((small) => isInside(small.codes, large.codes))
        .map((small) => `${small.name} after ${large.name}`),
    );
    expect(wrong).toEqual([]);
  });

  it('has a continent for every country', () => {
    const continents = REGIONS.slice(-5);
    expect(continents.map(({ name }) => name)).toEqual([
      'Europe',
      'Asia',
      'Africa',
      'the Americas',
      'Oceania',
    ]);
    const onContinents = continents.flatMap(({ codes }) => codes);
    const others = REGIONS.flatMap(({ codes }) => codes).filter((c) => !onContinents.includes(c));
    expect(others).toEqual([]);
  });

  it('counts countries between Europe and Asia as part of both', () => {
    for (const code of ['GE', 'RU', 'TR']) {
      expect(region('Europe').codes).toContain(code);
      expect(region('Asia').codes).toContain(code);
    }
  });
});

describe('CONTINENT_PAIRS', () => {
  it('has every pair once', () => {
    expect(CONTINENT_PAIRS).toHaveLength(10);
    const pair = CONTINENT_PAIRS.find(({ name }) => name === 'Europe and the Americas')!;
    expect(isInside(['PL', 'US', 'PE'], pair.codes)).toBe(true);
    expect(pair.codes).not.toContain('JP');
  });
});
