/** Somewhere a trail can be: a part of a country, a country, two of them, a region or a continent. */
export interface Area {
  /** Ready to follow "in", such as "Finland" or "the Middle East". */
  readonly name: string;
  /** Of its countries, such as FI, or of the one part it stands for, such as DE-BY. */
  readonly codes: readonly string[];
}

const region = (name: string, countries: string): Area => ({
  name,
  codes: countries.split(' '),
});
/** Joins regions, and adds single countries. */
const join = (name: string, regions: readonly Area[], more?: string): Area => ({
  name,
  codes: [...new Set([...regions.flatMap(({ codes }) => codes), ...(more?.split(' ') ?? [])])],
});

const CAUCASUS = region('the Caucasus', 'AM AZ GE');
const MIDDLE_EAST = region('the Middle East', 'AE BH CY EG IL IQ IR JO KW LB OM PS QA SA SY TR YE');
const CARIBBEAN = region(
  'the Caribbean',
  'AG AI AW BB BL BQ BS CU CW DM DO GD GP HT JM KN KY LC MF MQ MS PR SX TC TT VC VG VI',
);
const CENTRAL_AMERICA = region('Central America', 'BZ CR GT HN NI PA SV');
const SOUTH_AMERICA = region('South America', 'AR BO BR CL CO EC FK GF GY PE PY SR UY VE');

const EUROPEAN = [
  region('Western Europe', 'AT BE CH DE FR GB GG IE IM JE LI LU MC NL'),
  region('Northern Europe', 'AX DK EE FI FO GB GG IE IM IS JE LT LV NO SE SJ'),
  region('Southern Europe', 'AD AL BA CY ES GI GR HR IT ME MK MT PT RS SI SM VA XK'),
  region('Eastern Europe', 'BG BY CZ HU MD PL RO RU SK UA'),
];
const ASIAN = [
  region('Central Asia', 'KG KZ TJ TM UZ'),
  region('South Asia', 'AF BD BT IN LK MV NP PK'),
  region('Southeast Asia', 'BN ID KH LA MM MY PH SG TH TL VN'),
  region('East Asia', 'CN HK JP KP KR MN MO TW'),
];
const AFRICAN = [
  region('North Africa', 'DZ EG EH LY MA SD TN'),
  region('West Africa', 'BF BJ CI CV GH GM GN GW LR ML MR NE NG SH SL SN TG'),
  region('East Africa', 'BI DJ ER ET KE KM MG MU MW MZ RE RW SC SO SS TZ UG YT ZM ZW'),
  region('Central Africa', 'AO CD CF CG CM GA GQ ST TD'),
  region('Southern Africa', 'BW LS NA SZ ZA'),
];

const NORTH_AMERICA = join('North America', [CARIBBEAN, CENTRAL_AMERICA], 'BM CA GL MX PM US');
const CONTINENTS = [
  // The Caucasus, Russia, Turkey and Cyprus are counted as part of both.
  join('Europe', [...EUROPEAN, CAUCASUS], 'TR'),
  join('Asia', [...ASIAN, CAUCASUS], 'AE BH CY IL IQ IR JO KW LB OM PS QA RU SA SY TR YE'),
  join('Africa', AFRICAN),
  join('the Americas', [NORTH_AMERICA, SOUTH_AMERICA]),
  region('Oceania', 'AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV VU WF WS'),
];

/**
 * Regions in the words people use, the smallest first. The larger ones follow the regions of the
 * United Nations, but those have no Benelux or Middle East, and call Poland eastern and Britain
 * only northern. A country can be in several.
 */
export const REGIONS: readonly Area[] = [
  region('the Benelux', 'BE LU NL'),
  region('the Baltic states', 'EE LT LV'),
  region('Scandinavia', 'DK NO SE'),
  CAUCASUS,
  region('the Nordic countries', 'AX DK FI FO GL IS NO SE SJ'),
  region('the Balkans', 'AL BA BG GR HR ME MK RS XK'),
  region('Central Europe', 'AT CH CZ DE HU LI PL SI SK'),
  ...EUROPEAN,
  MIDDLE_EAST,
  ...ASIAN,
  ...AFRICAN,
  CENTRAL_AMERICA,
  CARIBBEAN,
  SOUTH_AMERICA,
  NORTH_AMERICA,
  ...CONTINENTS,
];

/** Such as "Europe and Asia". */
export const CONTINENT_PAIRS: readonly Area[] = CONTINENTS.flatMap((one, index) =>
  CONTINENTS.slice(index + 1).map((other) => join(`${one.name} and ${other.name}`, [one, other])),
);
