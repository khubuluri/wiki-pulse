const NAMES = new Intl.DisplayNames('en', { type: 'region' });

/** Countries whose name needs "the" in a sentence. */
const WITH_THE = new Set(
  'AE AX BQ BS CC CF CK DO FK FO GB GM IC IM KM KY MH MP MV NL PH PN SB TC US VG VI'.split(' '),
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
  // Browsers disagree: PS is Palestine in some, and the Palestinian Territories in others.
  const needsThe = WITH_THE.has(code) || name.endsWith(' Territories');
  return BETTER_NAMES[code] ?? (needsThe ? `the ${name}` : name);
}

/** Of parts whose official name is too long for a sentence. */
const SHORT_NAMES: Readonly<Record<string, string>> = { 'UA-43': 'Crimea' };
/** The countries of the United Kingdom are known well enough on their own. */
const KNOWN_ALONE = new Set('GB-ENG GB-NIR GB-SCT GB-WLS'.split(' '));
const PART_WITH_THE =
  /^(?!Port of |6th of ).+ of |(Islands|Territory|Territories|Region|District|Republic|Okrug|Azores|Basque Country)$/i;

/** The name of a part of a country, ready to follow "in": Bavaria, or the Canary Islands. */
export function partName(code: string, name: string): string {
  const short =
    SHORT_NAMES[code] ??
    name
      // Polish ones are often adjectives: the Masovian Voivodeship is Masovia.
      .replace(/^.*(?= Voivodeship$)/, (adjective) => adjective.replace(/ian\b/g, 'ia'))
      .replace(/ (Voivodeship|Department)$/, '');
  return PART_WITH_THE.test(short) ? `the ${short}` : short;
}

/** Adds the country, because few people know every part of every country. */
export function partWithCountry(code: string, name: string): string {
  if (KNOWN_ALONE.has(code)) return name;
  return `${name}, ${countryName(code.slice(0, 2)).replace(/^the /, '')}`;
}
