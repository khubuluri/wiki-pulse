import { KINDS, Kind } from '../models/kind';
import { PlaceFacts } from '../models/place-facts';

export interface FactsResponse {
  readonly results: {
    readonly bindings: readonly {
      readonly item: { readonly value: string };
      /** Each row has either a kind or a country. */
      readonly kind?: { readonly value: string };
      readonly country?: { readonly value: string };
    }[];
  };
}

/**
 * Asks which of our kinds these places are, and in which countries. P31 is "instance of", P279 is
 * "subclass of", P17 is "country" and P297 its two-letter code.
 */
export function factsQuery(ids: readonly string[]): string {
  const list = (all: readonly string[]) => all.map((id) => `wd:${id}`).join(' ');
  return `SELECT DISTINCT ?item ?kind ?country WHERE {
    VALUES ?item { ${list(ids)} }
    { VALUES ?kind { ${list(KINDS.flatMap(idsOf))} } ?item wdt:P31/wdt:P279* ?kind }
    UNION { ?item wdt:P17/wdt:P297 ?country }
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
      },
    ];
  });
}

function idsOf({ id, also = [] }: Kind): readonly string[] {
  return [id, ...also];
}

/** Wikidata gives IDs as web addresses that end with the ID. */
function idOf({ value }: { readonly value: string }): string {
  return value.slice(value.lastIndexOf('/') + 1);
}
