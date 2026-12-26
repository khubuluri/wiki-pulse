const NAMES = new Intl.DisplayNames('en', { type: 'region' });

/** Countries whose name needs "the" in a sentence. */
const WITH_THE = new Set(
  'AE AX BQ BS CC CF CK DO FK FO GB GM IC IM KM KY MH MP MV NL PH PN PS SB TC US VG VI'.split(' '),
);
/** Where the browser's own names would read badly in a sentence. */
const BETTER_NAMES: Readonly<Record<string, string>> = {
  CD: 'the DR Congo',
  CG: 'the Republic of the Congo',
  CZ: 'the Czech Republic',
  HK: 'Hong Kong',
  MM: 'Myanmar',
  MO: 'Macau',
};

/** The name for a two-letter code, ready to follow "in": Finland, or the Netherlands. */
export function countryName(code: string): string {
  const name = NAMES.of(code)?.replace(' & ', ' and ') ?? code;
  return BETTER_NAMES[code] ?? (WITH_THE.has(code) ? `the ${name}` : name);
}
