import { KINDS, Kind } from '../models/kind';
import { PlaceFacts } from '../models/place-facts';
import { Theme } from '../models/theme';

/** At least 60% of the places have to fit, and at least three. Two churches are not a theme. */
const MIN_PERCENT = 60;
const MIN_FITTING = 3;

type Test = (place: PlaceFacts) => boolean;

/** Finds the most telling description that is true of most places in a trail. */
export function findTheme(places: readonly PlaceFacts[]): Theme {
  const count = (test: Test) => places.filter(test).length;
  const isEnough = (fitting: number) =>
    fitting >= MIN_FITTING && fitting * 100 >= places.length * MIN_PERCENT;
  const theme = (kind: Kind | undefined, countries: readonly string[]): Theme => ({
    kind,
    countries,
    isKindWhole: places.every(isKind(kind)),
    isCountryWhole: places.every(isIn(countries)),
    countryCount: allCountries.length,
  });

  const allCountries = [...new Set(places.flatMap(({ countries }) => countries))];
  // A vague kind has to be true of every place. "Mostly buildings" says less than the country alone.
  const isTheme = (kind: Kind) =>
    kind.isVague ? places.every(isKind(kind)) : isEnough(count(isKind(kind)));
  // Sorting keeps the order of equals, so of two that fit as many places, the more telling one wins.
  const [kind] = KINDS.filter(isTheme).sort(
    (a, b) =>
      Number(a.isVague ?? false) - Number(b.isVague ?? false) ||
      count(isKind(b)) - count(isKind(a)),
  );

  const [country] = allCountries
    .filter((code) => isEnough(count(isIn([code]))))
    .sort((a, b) => count(isIn([b])) - count(isIn([a])));
  const isInTwo = allCountries.length === 2 && places.every(isIn(allCountries));
  const countries = country ? [country] : isInTwo ? allCountries : [];

  // Most can be churches and most can be in Finland, without most being churches in Finland.
  const fitsBoth = count((place) => isKind(kind)(place) && isIn(countries)(place));
  if (!kind || countries.length === 0 || isEnough(fitsBoth)) return theme(kind, countries);
  return count(isKind(kind)) >= count(isIn(countries))
    ? theme(kind, [])
    : theme(undefined, countries);
}

/** Everything fits if there is no kind to compare with. */
function isKind(kind: Kind | undefined): Test {
  return ({ kinds }) => !kind || kinds.includes(kind);
}

/** Everything fits if there are no countries to compare with. */
function isIn(codes: readonly string[]): Test {
  return ({ countries }) => codes.length === 0 || countries.some((code) => codes.includes(code));
}
