import { LanguageCode } from '../models/language';
import {
  SummaryResponse,
  descriptionQuery,
  fileQuery,
  summaryQuery,
  toDescription,
  toPicture,
  toSummary,
} from './article-summary';

type Page = NonNullable<NonNullable<SummaryResponse['query']>['pages']>[number];

const thumbnail = { source: 'https://example.org/photo.jpg', width: 640, height: 480 };
const summary = (page: Partial<Page>, language: LanguageCode = 'en') =>
  toSummary({ query: { pages: [{ title: 'Tbilisi', ...page }] } }, 'Tbilisi', language);
const textOf = (extract: string, language?: LanguageCode) => summary({ extract }, language)?.text;

describe('an article summary', () => {
  it('asks other languages for the English version, and English for the description', () => {
    expect(summaryQuery(['Tiflis', 'Batumi'], 'de')).toMatchObject({
      titles: 'Tiflis|Batumi',
      prop: 'extracts|pageimages|langlinks',
      lllang: 'en',
      // Otherwise only ten articles would get their English version.
      lllimit: 'max',
    });
    expect(summaryQuery(['Tbilisi'], 'en')['prop']).toBe('extracts|pageimages|description');
  });

  it('has nothing if the article is gone', () => {
    expect(summary({ missing: true })).toBeNull();
    expect(toSummary({}, 'Tbilisi', 'en')).toBeNull();
  });

  it('finds each article in a joint response, also under a new title', () => {
    const query = {
      normalized: [{ from: 'old_Tiflis', to: 'Old Tiflis' }],
      redirects: [{ from: 'Old Tiflis', to: 'Tbilisi' }],
      pages: [{ title: 'Batumi' }, { title: 'Tbilisi' }],
    };
    const titleOf = (asked: string) => toSummary({ query }, asked, 'en')?.title;
    expect(titleOf('old_Tiflis')).toBe('Tbilisi');
    expect(titleOf('Batumi')).toBe('Batumi');
    expect(titleOf('Gori')).toBeUndefined();
  });

  it('works for an article without a text, a picture or an English version', () => {
    expect(summary({})).toEqual({
      title: 'Tbilisi',
      text: null,
      description: null,
      picture: null,
      file: null,
      englishTitle: null,
    });
  });

  describe('text', () => {
    const long = `Many ${'word '.repeat(35)}follow.`;

    it('ends with the sentence that makes it long enough', () => {
      expect(textOf(`Short one. ${long} Another one.`)).toBe(`Short one. ${long}`);
      expect(textOf('Only one. And two.')).toBe('Only one. And two.');
    });

    it('does not take an abbreviation for the end of a sentence', () => {
      const text = `${'word '.repeat(35)}parish of St. Bruno in Querfurt.`;
      expect(textOf(`${text} More.`, 'de')).toBe(text);
    });

    it('stops before a sentence that would make it too long', () => {
      expect(textOf(`Short one. Many ${'word '.repeat(80)}follow.`)).toBe('Short one.');
    });

    it('cuts a first sentence that is too long, also in a language without spaces', () => {
      const cut = textOf(`${'word '.repeat(80)}end.`)!;
      expect(cut).toMatch(/word…$/);
      expect(cut.length).toBeLessThanOrEqual(321);
      expect(textOf('大'.repeat(500), 'ja')).toBe(`${'大'.repeat(320)}…`);
    });

    it('leaves out pronunciations and empty brackets, but no others', () => {
      expect(textOf('Merck (French pronunciation: [mɛʁk]; Picard: Merk) is a village.')).toBe(
        'Merck is a village.',
      );
      expect(textOf('Tbilisi ( ; ) is\nthe capital (since 1918).')).toBe(
        'Tbilisi is the capital (since 1918).',
      );
      expect(textOf('塚西（、）は駅。', 'ja')).toBe('塚西は駅。');
    });
  });

  describe('picture', () => {
    it('is the photo of the article, with the file to ask for its licence', () => {
      expect(summary({ thumbnail, pageimage: 'Tbilisi_view.jpg' })).toMatchObject({
        picture: { url: thumbnail.source, width: 640, height: 480 },
        file: 'Tbilisi_view.jpg',
      });
    });

    it('is not a map, a flag or a coat of arms', () => {
      const files = ['Relief.svg', 'Karte_Hof.png', 'Flag_of_India.jpg', 'Wappen-Hof.jpg'];
      for (const pageimage of files) {
        expect(summary({ thumbnail, pageimage })).toMatchObject({ picture: null, file: null });
      }
      // These only contain such a word.
      for (const pageimage of ['Mapledurham_House.jpg', 'Flagstaff_station.jpg']) {
        expect(summary({ thumbnail, pageimage })?.file).toBe(pageimage);
      }
    });

    const picture = { url: thumbnail.source, width: 640, height: 480 };
    const file = 'Tbilisi_view.jpg';
    const pageUrl = 'https://commons.wikimedia.org/wiki/File:Tbilisi_view.jpg';
    const answer = (extmetadata: object) => ({
      query: {
        normalized: [{ from: `File:${file}`, to: 'File:Tbilisi view.jpg' }],
        pages: [
          { title: 'File:Other.jpg' },
          { title: 'File:Tbilisi view.jpg', imageinfo: [{ descriptionurl: pageUrl, extmetadata }] },
        ],
      },
    });

    it('needs a licence', () => {
      const licence = 'CC BY-SA 4.0';
      expect(toPicture(answer({ LicenseShortName: { value: licence } }), file, picture)).toEqual({
        ...picture,
        pageUrl,
        licence,
        author: null,
      });
      expect(toPicture(answer({}), file, picture)).toBeNull();
      expect(toPicture({}, file, picture)).toBeNull();
    });

    describe('credit', () => {
      const author = (Artist?: string, Attribution?: string) => {
        const toValue = (value?: string) => (value === undefined ? {} : { value });
        const LicenseShortName = { value: 'CC BY 4.0' };
        const fields = {
          LicenseShortName,
          ...(Artist !== undefined && { Artist: toValue(Artist) }),
          ...(Attribution !== undefined && { Attribution: toValue(Attribution) }),
        };
        return toPicture(answer(fields), file, picture)?.author;
      };

      it('names the author, without the links and line breaks around the name', () => {
        expect(author('<a href="//example.org">Jane\n <b>Doe</b></a> &amp; Co')).toBe(
          'Jane Doe & Co',
        );
        expect(author('<a href="//example.org">User:Jane</a>')).toBe('Jane');
      });

      it('is what the author asks for, if they wrote that down', () => {
        expect(author('Jane', 'Jane Doe / Example Archive')).toBe('Jane Doe / Example Archive');
        expect(author('Jane', ' ')).toBe('Jane');
      });

      it('has only the name when Commons had to guess it', () => {
        const guess =
          'No machine-readable author provided. Jane Doe assumed (based on copyright claims).';
        expect(author(guess)).toBe('Jane Doe');
      });

      it('cuts off a whole paragraph', () => {
        expect(author('a'.repeat(60))).toBe('a'.repeat(60));
        expect(author('a'.repeat(61))).toBe(`${'a'.repeat(60)}…`);
      });

      it('has no name if there is none', () => {
        expect(author()).toBeNull();
        expect(author('<br>')).toBeNull();
      });
    });

    it('is asked for with its licence and its author', () => {
      expect(fileQuery([file, 'Hof.jpg'])).toMatchObject({
        titles: 'File:Tbilisi_view.jpg|File:Hof.jpg',
        iiprop: 'url|extmetadata',
        iiextmetadatafilter: 'LicenseShortName|Artist|Attribution',
      });
    });
  });

  it('takes the English words of a place from Wikidata', () => {
    expect(descriptionQuery(['Q994', 'Q25475'])['ids']).toBe('Q994|Q25475');
    const entities = { Q994: { descriptions: { en: { value: 'capital of Georgia' } } } };
    expect(toDescription({ entities }, 'Q994')).toBe('capital of Georgia');
    expect(toDescription({ entities: { Q994: {} } }, 'Q994')).toBeNull();
  });
});
