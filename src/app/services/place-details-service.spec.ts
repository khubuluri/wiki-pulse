import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LanguageCode } from '../models/language';
import { Place } from '../models/place';
import { PlaceDetails } from '../models/place-details';
import { PlaceDetailsService } from './place-details-service';
import { WikipediaClient } from './wikipedia-client';

const thumbnail = { source: 'https://example.org/photo.jpg', width: 640, height: 480 };
const photo = { thumbnail, pageimage: 'Photo.jpg' };

describe('PlaceDetailsService', () => {
  let service: PlaceDetailsService;
  let http: HttpTestingController;
  let results: (PlaceDetails | 'failed')[];

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideHttpClientTesting()] });
    service = TestBed.inject(PlaceDetailsService);
    http = TestBed.inject(HttpTestingController);
    results = [];
  });
  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  const open = (language: LanguageCode, title: string) =>
    service.load({ id: 'Q1', language, title, longitude: 0, latitude: 0 }).subscribe({
      next: (details) => results.push(details),
      error: () => results.push('failed'),
    });
  /** The one request that is waiting for an answer, with a name such as "de.wikipedia.org Hof". */
  const nextRequest = () => {
    vi.advanceTimersByTime(0);
    const request = http.expectOne(() => true);
    const { url, params } = request.request;
    const name = `${new URL(url).host} ${params.get('titles') ?? params.get('ids')}`;
    return { name, request };
  };
  const answer = (expected: string, body: object) => {
    const { name, request } = nextRequest();
    expect(name).toBe(expected);
    request.flush(body);
  };
  const fail = () => nextRequest().request.error(new ProgressEvent('error'));
  const answerArticle = (name: string, page: object) =>
    answer(name, { query: { pages: [{ title: name.split(' ')[1], ...page }] } });
  const answerLicence = (name: string) => {
    const extmetadata = { LicenseShortName: { value: 'CC0' } };
    const imageinfo = [{ descriptionurl: 'its page', extmetadata }];
    answer(name, { query: { pages: [{ title: name.slice(name.indexOf('File:')), imageinfo }] } });
  };
  const last = () => results.at(-1);

  it('gives the text first, and once more with the picture', () => {
    open('en', 'Tbilisi');
    answerArticle('en.wikipedia.org Tbilisi', {
      extract: 'A city.',
      description: 'capital of Georgia',
      ...photo,
    });
    expect(last()).toEqual({
      title: 'Tbilisi',
      description: 'capital of Georgia',
      text: 'A city.',
      language: 'en',
      url: 'https://en.wikipedia.org/wiki/Tbilisi',
      picture: undefined,
    });

    answerLicence('en.wikipedia.org File:Photo.jpg');
    expect(last()).toMatchObject({
      text: 'A city.',
      picture: { url: thumbnail.source, pageUrl: 'its page', licence: 'CC0' },
    });
  });

  it('prefers the English article, with the picture of the edited one if it has none', () => {
    open('de', 'Tiflis');
    const langlinks = [{ title: 'Tbilisi' }];
    answerArticle('de.wikipedia.org Tiflis', { extract: 'Eine Stadt.', langlinks, ...photo });
    answerArticle('en.wikipedia.org Tbilisi', { extract: 'A city.' });
    expect(last()).toMatchObject({ title: 'Tbilisi', text: 'A city.', language: 'en' });

    answerLicence('de.wikipedia.org File:Photo.jpg');
    expect(last()).toMatchObject({ language: 'en', picture: { licence: 'CC0' } });
  });

  it('shows the edited article if the English one has no text', () => {
    open('de', 'Tiflis');
    const langlinks = [{ title: 'Tbilisi' }];
    answerArticle('de.wikipedia.org Tiflis', { extract: 'Eine Stadt.', langlinks });
    answerArticle('en.wikipedia.org Tbilisi', { description: 'capital of Georgia' });
    expect(last()).toEqual({
      title: 'Tiflis',
      description: 'capital of Georgia',
      text: 'Eine Stadt.',
      language: 'de',
      url: 'https://de.wikipedia.org/wiki/Tiflis',
      picture: null,
    });
  });

  it('shows the original language without an English article, with a few English words', () => {
    open('de', 'Hof');
    answerArticle('de.wikipedia.org Hof', { extract: 'Ein Hof.' });
    const descriptions = { en: { value: 'farm in Germany' } };
    answer('www.wikidata.org Q1', { entities: { Q1: { descriptions } } });
    expect(last()).toMatchObject({
      text: 'Ein Hof.',
      language: 'de',
      description: 'farm in Germany',
    });
  });

  it('does without the English words or the picture if only those fail', () => {
    open('de', 'Hof');
    answerArticle('de.wikipedia.org Hof', { extract: 'Ein Hof.', ...photo });
    fail();
    expect(last()).toMatchObject({ text: 'Ein Hof.', description: null, picture: undefined });
    fail();
    expect(last()).toMatchObject({ text: 'Ein Hof.', picture: null });
  });

  it('loads a place only once', () => {
    open('en', 'Tbilisi');
    answerArticle('en.wikipedia.org Tbilisi', { extract: 'A city.' });
    open('en', 'Tbilisi');
    vi.advanceTimersByTime(0);
    expect(results).toHaveLength(2);
    expect(results[1]).toBe(results[0]);
  });

  it('tries once more, then fails, and starts over when it is opened again', () => {
    open('en', 'Tbilisi');
    fail();
    expect(results).toEqual([]);
    fail();
    expect(results).toEqual(['failed']);

    open('en', 'Tbilisi');
    answerArticle('en.wikipedia.org Tbilisi', { extract: 'A city.' });
    expect(last()).toMatchObject({ text: 'A city.' });
  });

  it('does not wait for the background work', () => {
    const wikipedia = TestBed.inject(WikipediaClient);
    for (let sent = 0; sent < 45; sent++) {
      wikipedia.get('en.wikipedia.org', {}).subscribe();
      nextRequest().request.flush({});
    }
    wikipedia.get('en.wikipedia.org', {}).subscribe();
    open('en', 'Tbilisi');
    answerArticle('en.wikipedia.org Tbilisi', { extract: 'A city.', ...photo });
    answerLicence('en.wikipedia.org File:Photo.jpg');
    expect(last()).toMatchObject({ text: 'A city.', picture: { licence: 'CC0' } });
  });

  it('fails if the article is gone', () => {
    open('en', 'Tbilisi');
    answerArticle('en.wikipedia.org Tbilisi', { missing: true });
    expect(results).toEqual(['failed']);
  });

  describe('loading ahead', () => {
    let photos: string[];

    beforeEach(() => {
      photos = [];
      const fakeImage = class {
        set src(url: string) {
          photos.push(url);
        }
      };
      vi.stubGlobal('Image', fakeImage);
    });
    afterEach(() => vi.unstubAllGlobals());

    const place = (title: string, language: LanguageCode = 'en'): Place => ({
      id: `Q-${title}`,
      language,
      title,
      longitude: 0,
      latitude: 0,
    });
    const places = [...'ABCDEFGHIJKL'].map((title) => place(title));
    /** Everything that is sent now, as "host titles". Replies to each with these pages. */
    const reply = (toPage: (title: string) => object) => {
      vi.advanceTimersByTime(0);
      return http
        .match(() => true)
        .map((request) => {
          const { url, params } = request.request;
          const asked = (params.get('titles') ?? params.get('ids'))!;
          const pages = asked.split('|').map((title) => ({ title, ...toPage(title) }));
          const entities = Object.fromEntries(
            asked.split('|').map((id) => [id, { descriptions: { en: { value: `about ${id}` } } }]),
          );
          request.flush({ query: { pages }, entities });
          return `${new URL(url).host} ${asked}`;
        });
    };
    const withText = (title: string) => ({ extract: `About ${title}.` });
    const detailsOf = (asked: Place) => {
      let details: PlaceDetails | undefined;
      service.load(asked).subscribe((next) => (details = next));
      return details;
    };

    it('loads the next five places together, which are then there at once', () => {
      service.loadAhead(places);
      expect(reply(withText)).toEqual(['en.wikipedia.org A|B|C|D|E']);
      expect(detailsOf(places[2])).toMatchObject({ title: 'C', text: 'About C.' });
      expect(reply(withText)).toEqual([]);
    });

    it('loads five more when only two are left', () => {
      service.loadAhead(places);
      reply(withText);
      service.loadAhead(places.slice(2));
      expect(reply(withText)).toEqual([]);
      service.loadAhead(places.slice(3));
      expect(reply(withText)).toEqual(['en.wikipedia.org F|G|H|I|J']);
    });

    it('joins what follows too, and gives every place its own answer', () => {
      const german = ['Tiflis', 'Batum', 'Hof', 'Ulm'].map((title) => place(title, 'de'));
      const english = new Map([
        ['Tiflis', 'Tbilisi'],
        ['Batum', 'Batumi'],
      ]);
      service.loadAhead(german);
      reply((title) => {
        const inEnglish = english.get(title);
        return { ...withText(title), ...(inEnglish && { langlinks: [{ title: inEnglish }] }) };
      });
      expect(reply(withText)).toEqual([
        'en.wikipedia.org Tbilisi|Batumi',
        'www.wikidata.org Q-Hof|Q-Ulm',
      ]);
      expect(german.map((each) => detailsOf(each)?.title)).toEqual([
        'Tbilisi',
        'Batumi',
        'Hof',
        'Ulm',
      ]);
      expect(detailsOf(german[3])?.description).toBe('about Q-Ulm');
    });

    it('fetches only the photos of the next two places, and each once', () => {
      const extmetadata = { LicenseShortName: { value: 'CC0' } };
      const toPage = (title: string) => ({
        thumbnail: { ...thumbnail, source: `photo of ${title}` },
        pageimage: `${title}.jpg`,
        imageinfo: [{ descriptionurl: 'its page', extmetadata }],
      });
      service.loadAhead(places);
      reply(toPage);
      expect(reply(toPage)).toEqual([
        'en.wikipedia.org File:A.jpg|File:B.jpg|File:C.jpg|File:D.jpg|File:E.jpg',
      ]);
      expect(photos).toEqual(['photo of A', 'photo of B']);

      service.loadAhead(places);
      service.loadAhead(places.slice(1));
      expect(photos).toEqual(['photo of A', 'photo of B', 'photo of C']);
    });

    it('starts over after a failure, once somebody opens the place', () => {
      service.loadAhead(places.slice(0, 3));
      fail();
      fail();
      expect(detailsOf(places[0])).toBeUndefined();
      expect(reply(withText)).toEqual(['en.wikipedia.org A']);
      expect(detailsOf(places[0])).toMatchObject({ text: 'About A.' });
    });

    it('does not lose the other places when one article is gone', () => {
      service.loadAhead(places.slice(0, 3));
      reply((title) => (title === 'B' ? { missing: true } : withText(title)));
      expect(detailsOf(places[2])).toMatchObject({ text: 'About C.' });
    });
  });
});
