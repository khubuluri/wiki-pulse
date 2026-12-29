import { KINDS, Kind } from '../models/kind';
import { PlaceFacts } from '../models/place-facts';
import { Area, CONTINENT_PAIRS, REGIONS } from '../models/region';
import { Theme } from '../models/theme';
import { countryName, partWithCountry } from './country-names';

/** At least 60% of the places have to fit, and at least three. Two churches are not a theme. */
const MIN_PERCENT = 60;
const MIN_FITTING = 3;

type Test = (place: PlaceFacts) => boolean;

/** Finds the most telling description that is true of most places in a trail. */
export function findTheme(places: readonly PlaceFacts[]): Theme {
  const count = (test: Test) => places.filter(test).length;
  const isEnough = (fitting: number) =>
    fitting >= MIN_FITTING && fitting * 100 >= places.length * MIN_PERCENT;
  const theme = (kind: Kind | undefined, area: Area | undefined): Theme => ({
    kind,
    area,
    isKindWhole: places.every(isKind(kind)),
    isAreaWhole: places.every(isIn(area)),
    isWorldwide: !area && countries.length > 1 && !isNeighbours,
  });

  const countries = [...new Set(places.flatMap(({ countries }) => countries))];
  // Without this, France, Germany and an unknown place would be "around the world".
  const isNeighbours = REGIONS.some((area) => countries.every((code) => area.codes.includes(code)));
  // A vague kind has to be true of every place. "Mostly buildings" says less than the country alone.
  const isTheme = (kind: Kind) =>
    kind.isVague ? places.every(isKind(kind)) : isEnough(count(isKind(kind)));
  // Sorting keeps the order of equals, so of two that fit as many places, the more telling one wins.
  const [kind] = KINDS.filter(isTheme).sort(
    (a, b) =>
      Number(a.isVague ?? false) - Number(b.isVague ?? false) ||
      count(isKind(b)) - count(isKind(a)),
  );

  const single = countries
    .map((code): Area => ({ name: countryName(code), codes: [code] }))
    .sort((a, b) => count(isIn(b)) - count(isIn(a)));
  const pair = { name: single.map(({ name }) => name).join(' and '), codes: countries };
  const holdsAll = (area: Area) => places.every(isIn(area));
  // The smallest area comes first, so a country is always better than a region.
  const areas = [
    ...findParts(places).filter((area) => isEnough(count(isIn(area)))),
    ...single.filter((area) => isEnough(count(isIn(area)))),
    ...[pair].filter((area) => countries.length === 2 && holdsAll(area)),
    ...REGIONS.filter((area) => isEnough(count(isIn(area)))),
    ...CONTINENT_PAIRS.filter(holdsAll),
  ];
  const [smallest] = areas;
  if (!kind || !smallest) return theme(kind, smallest);

  // Most can be churches and most can be in Finland, without most being churches in Finland.
  const areaOfKind = areas.find((area) =>
    isEnough(count((place) => isKind(kind)(place) && isIn(area)(place))),
  );
  return areaOfKind === smallest || count(isKind(kind)) >= count(isIn(smallest))
    ? theme(kind, areaOfKind)
    : theme(undefined, smallest);
}

/** Everything fits if there is no kind to compare with. */
function isKind(kind: Kind | undefined): Test {
  return ({ kinds }) => !kind || kinds.includes(kind);
}

/** Everything fits if there is no area to compare with. */
function isIn(area: Area | undefined): Test {
  return ({ countries, parts }) =>
    !area || [...countries, ...parts.map(({ code }) => code)].some((c) => area.codes.includes(c));
}

/** The parts of countries that these places are in, those with the most places first. */
function findParts(places: readonly PlaceFacts[]): Area[] {
  const parts = new Map(places.flatMap((place) => place.parts.map((part) => [part.code, part])));
  const all = [...parts.values()].map((part) => ({
    ...part,
    places: places.filter((place) => place.parts.some(({ code }) => code === part.code)),
  }));
  return (
    all
      // If a province holds as many of them as its region, the province says more.
      .filter(
        ({ code, places }) =>
          !all.some((other) => other.within === code && other.places.length === places.length),
      )
      .sort((a, b) => b.places.length - a.places.length)
      .map(({ code, name, places }) => {
        // Where most places are claimed by two countries, naming one of them would take a side.
        const claimed = places.filter(({ countries }) => countries.join() !== code.slice(0, 2));
        const isDisputed = claimed.length * 2 > places.length;
        return { name: isDisputed ? name : partWithCountry(code, name), codes: [code] };
      })
  );
}
