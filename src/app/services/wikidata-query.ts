import { KINDS, Kind } from '../models/kind';
import { CountryPart, PlaceFacts } from '../models/place-facts';
import { countryName, partName } from './country-names';

export interface FactsResponse {
  readonly results: {
    readonly bindings: readonly {
      readonly item: { readonly value: string };
      /** Each row has either a kind, a country or a part of a country. */
      readonly kind?: { readonly value: string };
      readonly country?: { readonly value: string };
      readonly part?: { readonly value: string };
      readonly name?: { readonly value: string };
      readonly within?: { readonly value: string };
    }[];
  };
}

/** Kosovo as a part of Serbia, and Taiwan, Hong Kong and Macau as parts of China. */
const DISPUTED = new Set('RS-KM RS-25 RS-26 RS-27 RS-28 RS-29 CN-TW CN-HK CN-MO'.split(' '));

/**
 * Asks which of our kinds these places are, and where. P31 is "instance of", P279 is "subclass of",
 * P17 is "country" and P297 its two-letter code. P131 is the area a place is in, and P300 the code
 * of a part of a country. Each question names the places again, which makes it several times faster.
 */
export function factsQuery(ids: readonly string[]): string {
  const list = (all: readonly string[]) => all.map((id) => `wd:${id}`).join(' ');
  const places = `VALUES ?item { ${list(ids)} }`;
  // Without a semicolon, because Angular sends those in a way that cuts the question off.
  return `SELECT DISTINCT ?item ?kind ?country ?part ?name ?within WHERE {
    { ${places} VALUES ?kind { ${list(KINDS.flatMap(idsOf))} } ?item wdt:P31/wdt:P279* ?kind }
    UNION { ${places} ?item wdt:P17/wdt:P297 ?country }
    UNION {
      ${places} ?item wdt:P131* ?area . ?area wdt:P300 ?part . ?area rdfs:label ?name .
      FILTER(LANG(?name) = "en")
      OPTIONAL { ?area wdt:P131/wdt:P300 ?within }
    }
  }`.replace(/\s+/g, ' ');
}

/** The facts for each of these places. Those that Wikidata says nothing about get empty lists. */
export function toFacts(
  { results }: FactsResponse,
  ids: readonly string[],
): (readonly [id: string, facts: PlaceFacts])[] {
  return ids.map((id) => {
    const rows = results.bindings.filter(({ item }) => idOf(item) === id);
    const kindIds = new Set(rows.map(({ kind }) => kind && idOf(kind)));
    return [
      id,
      {
        kinds: KINDS.filter((kind) => idsOf(kind).some((id) => kindIds.has(id))),
        countries: rows.flatMap(({ country }) => (country ? [country.value] : [])),
        parts: rows.flatMap(toPart),
      },
    ];
  });
}

type Row = FactsResponse['results']['bindings'][number];

function toPart({ part, name, within }: Row): CountryPart[] {
  // Some whole countries have such a code too.
  if (!part || !name || !part.value.includes('-') || DISPUTED.has(part.value)) return [];
  // The United Kingdom is even a part of itself.
  if (countryName(part.value.slice(0, 2)).replace(/^the /, '') === name.value) return [];
  return [{ code: part.value, name: partName(part.value, name.value), within: within?.value }];
}

function idsOf({ id, also = [] }: Kind): readonly string[] {
  return [id, ...also];
}

/** Wikidata gives IDs as web addresses that end with the ID. */
function idOf({ value }: { readonly value: string }): string {
  return value.slice(value.lastIndexOf('/') + 1);
}
