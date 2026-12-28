import { LanguageCode } from '../models/language';
import { Picture } from '../models/place-details';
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

export interface SummaryResponse extends ApiResponse {
  readonly query?: {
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
  readonly query?: {
    readonly pages?: readonly {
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

/** Asks for the introduction, the picture and the English version of an article. */
export function summaryQuery(title: string, language: LanguageCode): Record<string, string> {
  return {
    action: 'query',
    titles: title,
    redirects: '1',
    prop: language === 'en' ? 'extracts|pageimages|description' : 'extracts|pageimages|langlinks',
    exintro: '1',
    explaintext: '1',
    piprop: 'thumbnail|name',
    pithumbsize: `${PICTURE_WIDTH}`,
    ...(language !== 'en' && { lllang: 'en' }),
  };
}

export function toSummary(response: SummaryResponse, language: LanguageCode): Summary | null {
  const page = response.query?.pages?.[0];
  if (!page || page.missing) return null;

  const { title, extract, description, thumbnail, pageimage, langlinks } = page;
  const hasPhoto = thumbnail && pageimage && !isDrawing(pageimage);
  return {
    title,
    text: firstSentences(extract ?? '', language) || null,
    description: description ?? null,
    picture: hasPhoto
      ? { url: thumbnail.source, width: thumbnail.width, height: thumbnail.height }
      : null,
    file: hasPhoto ? pageimage : null,
    englishTitle: langlinks?.[0]?.title ?? null,
  };
}

/** Asks for the licence and the author. Most licences ask for the author's name beside the picture. */
export function fileQuery(file: string): Record<string, string> {
  return {
    action: 'query',
    titles: `File:${file}`,
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiextmetadatafilter: 'LicenseShortName|Artist|Attribution',
  };
}

export function toPicture(response: FileResponse, picture: Summary['picture']): Picture | null {
  const info = response.query?.pages?.[0]?.imageinfo?.[0];
  const { LicenseShortName, Artist, Attribution } = info?.extmetadata ?? {};
  const licence = LicenseShortName?.value;
  // Without a licence there is nothing to credit, so the picture stays away.
  if (!picture || !info || !licence) return null;
  const author = toName(Attribution?.value) ?? toName(Artist?.value);
  return { ...picture, pageUrl: info.descriptionurl, licence, author };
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

export function descriptionQuery(placeId: string): Record<string, string> {
  return { action: 'wbgetentities', ids: placeId, props: 'descriptions', languages: 'en' };
}

export function toDescription(response: DescriptionResponse, placeId: string): string | null {
  return response.entities?.[placeId]?.descriptions?.en?.value ?? null;
}

function isDrawing(file: string): boolean {
  if (/\.(svg|gif)$/i.test(file)) return true;
  return file
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .some((word) => DRAWINGS.has(word));
}

/** The browser knows how sentences end in each language. */
function firstSentences(extract: string, language: LanguageCode): string {
  // Hard to read, and Wikipedia often leaves them out itself, but not the brackets around them.
  const clean = extract
    .replace(/\s+/g, ' ')
    .replace(/\s?\([^()]*\bpronunciation\b[^()]*\)/g, '')
    .replace(/\s?[(（][\s,;:、]*[)）]/g, '')
    .trim();
  let text = '';
  for (const { segment } of new Intl.Segmenter(language, { granularity: 'sentence' }).segment(
    clean,
  )) {
    if (text && text.length + segment.length > MAX_TEXT) break;
    text += segment;
    if (text.length >= ENOUGH_TEXT && !SHORT_LAST_WORD.test(text)) break;
  }
  if (text.length <= MAX_TEXT) return text.trim();
  // Japanese and Chinese have no spaces between words.
  const lastSpace = text.lastIndexOf(' ', MAX_TEXT);
  return `${text.slice(0, lastSpace > 0 ? lastSpace : MAX_TEXT)}…`;
}
