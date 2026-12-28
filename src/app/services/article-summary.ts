import { LanguageCode } from '../models/language';
import { Picture } from '../models/place-details';
import { withoutPronunciations } from './pronunciations';
import { ApiResponse } from './wikipedia-api';

/** Enough for about two sentences. The sentence that reaches the first number is the last one. */
const ENOUGH_TEXT = 160;
const MAX_TEXT = 320;
/** Large enough for a sharp picture on screens with twice the pixels. */
const PICTURE_WIDTH = 640;
/** Such as "St.", which looks like the end of a sentence. */
const SHORT_LAST_WORD = /(^|[^\p{L}\d])\p{L}{1,3}\.\s*$/u;
/** Enough for a name and an organisation. */
const MAX_NAME_LENGTH = 60;
/** Words in the names of files that show a map, a flag or a coat of arms instead of the place. */
const DRAWINGS = new Set(
  `map karte carte mapa mappa harita карта locator location flag flagge drapeau bandera bandiera
  coat arms blason wappen escudo stemma arması herb герб logo`.split(/\s+/),
);

/** Notes for editors, such as "for other monasteries, see…", instead of a description. */
const NO_DESCRIPTION = /^for .*\bsee\b|^wikimedia |referred to by the same/i;

/** What Wikipedia calls a page, if that is not the title we asked for. */
interface Renamed {
  readonly from: string;
  readonly to: string;
}

interface Renames {
  readonly normalized?: readonly Renamed[];
  readonly redirects?: readonly Renamed[];
}

export interface SummaryResponse extends ApiResponse {
  readonly query?: Renames & {
    readonly pages?: readonly {
      readonly title: string;
      readonly missing?: boolean;
      readonly extract?: string;
      readonly description?: string;
      readonly pageimage?: string;
      readonly thumbnail?: {
        readonly source: string;
        readonly width: number;
        readonly height: number;
      };
      readonly langlinks?: readonly { readonly title: string }[];
    }[];
  };
}

export interface FileResponse extends ApiResponse {
  readonly query?: Renames & {
    readonly pages?: readonly {
      readonly title: string;
      readonly imageinfo?: readonly {
        readonly descriptionurl: string;
        readonly extmetadata?: {
          readonly LicenseShortName?: { readonly value: string };
          /** The author, as HTML. */
          readonly Artist?: { readonly value: string };
          /** How the author wants to be credited, if they wrote that down. Also HTML. */
          readonly Attribution?: { readonly value: string };
        };
      }[];
    }[];
  };
}

export interface DescriptionResponse extends ApiResponse {
  readonly entities?: Record<
    string,
    { readonly descriptions?: { readonly en?: { readonly value: string } } }
  >;
}

export interface Summary {
  readonly title: string;
  readonly text: string | null;
  readonly description: string | null;
  readonly picture: Omit<Picture, 'pageUrl' | 'licence' | 'author'> | null;
  /** The name of the picture's file, to ask for its licence. */
  readonly file: string | null;
  readonly englishTitle: string | null;
}

/** Asks for the introduction, the picture and the English version of up to 20 articles. */
export function summaryQuery(
  titles: readonly string[],
  language: LanguageCode,
): Record<string, string> {
  return {
    action: 'query',
    titles: titles.join('|'),
    redirects: '1',
    prop: language === 'en' ? 'extracts|pageimages|description' : 'extracts|pageimages|langlinks',
    exintro: '1',
    explaintext: '1',
    piprop: 'thumbnail|name',
    pithumbsize: `${PICTURE_WIDTH}`,
    ...(language !== 'en' && { lllang: 'en', lllimit: 'max' }),
  };
}

export function toSummary(
  { query }: SummaryResponse,
  asked: string,
  language: LanguageCode,
): Summary | null {
  const page = findPage(query?.pages, asked, query);
  if (!page || page.missing) return null;

  const { title, extract, description, thumbnail, pageimage, langlinks } = page;
  const hasPhoto = thumbnail && pageimage && !isDrawing(pageimage);
  return {
    title,
    text: firstSentences(extract ?? '', language) || null,
    description: toWords(description),
    picture: hasPhoto
      ? { url: thumbnail.source, width: thumbnail.width, height: thumbnail.height }
      : null,
    file: hasPhoto ? pageimage : null,
    englishTitle: langlinks?.[0]?.title ?? null,
  };
}

/** Asks for the licence and the author of each file. Most licences want the author named. */
export function fileQuery(files: readonly string[]): Record<string, string> {
  return {
    action: 'query',
    titles: files.map(toFileTitle).join('|'),
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiextmetadatafilter: 'LicenseShortName|Artist|Attribution',
  };
}

export function toPicture(
  { query }: FileResponse,
  file: string,
  picture: Summary['picture'],
): Picture | null {
  const info = findPage(query?.pages, toFileTitle(file), query)?.imageinfo?.[0];
  const { LicenseShortName, Artist, Attribution } = info?.extmetadata ?? {};
  const licence = LicenseShortName?.value;
  // Without a licence there is nothing to credit, so the picture stays away.
  if (!picture || !info || !licence) return null;
  const author = toName(Attribution?.value) ?? toName(Artist?.value);
  return { ...picture, pageUrl: info.descriptionurl, licence, author };
}

function toFileTitle(file: string): string {
  return `File:${file}`;
}

/** Finds the page we asked for, which may have come back under another title. */
function findPage<T extends { readonly title: string }>(
  pages: readonly T[] = [],
  asked: string,
  { normalized = [], redirects = [] }: Renames = {},
): T | undefined {
  // Wikipedia tidies the title up first, and then follows redirects.
  const title = [...normalized, ...redirects].reduce(
    (current, { from, to }) => (from === current ? to : current),
    asked,
  );
  return pages.find((page) => page.title === title);
}

function toName(html: string | undefined): string | null {
  if (!html) return null;
  const text = new DOMParser().parseFromString(html, 'text/html').body.textContent;
  const name = text
    .replace(/\s+/g, ' ')
    .trim()
    // What Commons writes when it had to guess the author of an old upload.
    .replace(/^No machine-readable author provided\. (.+?) assumed\b.*$/, '$1')
    .replace(/^User:/i, '');
  // Some write a whole paragraph. All of it is on the picture's page, which the credit links to.
  return (
    (name.length > MAX_NAME_LENGTH ? `${name.slice(0, MAX_NAME_LENGTH).trim()}…` : name) || null
  );
}

export function descriptionQuery(placeIds: readonly string[]): Record<string, string> {
  return {
    action: 'wbgetentities',
    ids: placeIds.join('|'),
    props: 'descriptions',
    languages: 'en',
  };
}

export function toDescription(response: DescriptionResponse, placeId: string): string | null {
  return toWords(response.entities?.[placeId]?.descriptions?.en?.value);
}

function toWords(description: string | undefined): string | null {
  return description && !NO_DESCRIPTION.test(description) ? description : null;
}

function isDrawing(file: string): boolean {
  if (/\.(svg|gif)$/i.test(file)) return true;
  return file
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .some((word) => DRAWINGS.has(word));
}

/** The browser takes some abbreviations in brackets for the end of a sentence. */
function isInBracket(text: string): boolean {
  const count = (bracket: RegExp) => text.match(bracket)?.length ?? 0;
  return count(/[(（]/g) > count(/[)）]/g);
}

/** The browser knows how sentences end in each language. */
function firstSentences(extract: string, language: LanguageCode): string {
  const clean = withoutPronunciations(extract.replace(/\s+/g, ' '), language).trim();
  let text = '';
  for (const { segment } of new Intl.Segmenter(language, { granularity: 'sentence' }).segment(
    clean,
  )) {
    if (text && !isInBracket(text) && text.length + segment.length > MAX_TEXT) break;
    text += segment;
    const isEnough = text.length >= ENOUGH_TEXT && !SHORT_LAST_WORD.test(text);
    if (isEnough && !isInBracket(text)) break;
  }
  if (text.length <= MAX_TEXT) return text.trim();
  // Japanese and Chinese have no spaces between words.
  const lastSpace = text.lastIndexOf(' ', MAX_TEXT);
  return `${text.slice(0, lastSpace > 0 ? lastSpace : MAX_TEXT)}…`;
}
