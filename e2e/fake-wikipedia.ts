import { Page, Route } from '@playwright/test';

/** When every test starts, so that they always see the same. */
export const START = new Date('2026-06-01T12:00:00Z');

export interface FakeArticle {
  readonly title: string;
  readonly language?: string;
  /** The ID in Wikidata. */
  readonly id?: string;
  readonly at?: readonly [latitude: number, longitude: number];
  /** Companies often have the coordinates of an address, but not in Wikidata. */
  readonly isMissingInWikidata?: boolean;
  readonly kind?: string;
  readonly country?: string;
  readonly description?: string;
  readonly text?: string;
  /** The name of a file. */
  readonly photo?: string;
  /** The same article in English, if this one is in another language. */
  readonly english?: FakeArticle;
}

export interface FakeEdit {
  readonly article: FakeArticle;
  readonly user: string;
  readonly time: Date;
}

export function minutesBeforeStart(minutes: number): Date {
  return new Date(START.getTime() - minutes * 60_000);
}

/** What the page has instead of a connection to the live feed. */
interface FakeFeed {
  readyState: number;
  onopen?: () => void;
  onerror?: () => void;
  onmessage?: (event: { data: string }) => void;
}

declare global {
  interface Window {
    /** The newest one is the last. */
    fakeFeeds: FakeFeed[];
  }
}

const LOADED_MS = 20 * 60_000;
const PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"/>';

/** A map style with only the parts that the app looks for. Its tiles are empty. */
const MAP_STYLE = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    openmaptiles: {
      type: 'vector',
      tiles: ['https://tiles.openfreemap.org/empty/{z}/{x}/{y}.pbf'],
      maxzoom: 14,
    },
  },
  layers: [
    { id: 'background', type: 'background' },
    { id: 'place_other', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place' },
  ],
};

/**
 * Answers every request of the app instead of Wikipedia, Wikidata and the map's server, so that
 * the tests need no connection and never depend on what is being edited right now.
 */
export class FakeWikipedia {
  /** How many requests Wikipedia and Wikidata got. */
  requests = 0;
  /** Requests that nobody has an answer for. There should not be any. */
  readonly unexpected: string[] = [];

  private readonly edits: FakeEdit[];

  private constructor(
    private readonly page: Page,
    edits: readonly FakeEdit[],
  ) {
    this.edits = [...edits];
  }

  static async start(page: Page, edits: readonly FakeEdit[]): Promise<FakeWikipedia> {
    const fake = new FakeWikipedia(page, edits);
    await page.clock.install({ time: START });
    await page.addInitScript(() => {
      window.fakeFeeds = [];
      Object.assign(window, {
        EventSource: class {
          static readonly CLOSED = 2;
          readyState = 1;
          onopen?: () => void;
          constructor() {
            window.fakeFeeds.push(this);
            setTimeout(() => this.onopen?.());
          }
          close() {
            this.readyState = 2;
          }
        },
      });
    });
    await page.route(
      (url) => url.hostname !== 'localhost',
      (route) => fake.answer(route),
    );
    return fake;
  }

  /** Somebody edits this article now. The app only hears of it if the feed is connected. */
  async edit(user: string, article: FakeArticle, { isBot = false } = {}): Promise<void> {
    await this.editMany([{ user, article }], { isBot });
  }

  /** All of these happen now. */
  async editMany(edits: readonly Omit<FakeEdit, 'time'>[], { isBot = false } = {}): Promise<void> {
    const time = new Date(await this.page.evaluate(() => Date.now()));
    const changes = edits.map((edit) => {
      this.edits.push({ ...edit, time });
      return JSON.stringify(this.toChange({ ...edit, time }, isBot));
    });
    await this.page.evaluate((all) => {
      const feed = window.fakeFeeds.at(-1);
      if (feed?.readyState === 1) all.forEach((data) => feed.onmessage?.({ data }));
    }, changes);
  }

  /** What the feed says about the edit that was added last. */
  private toChange({ article, user, time }: FakeEdit, isBot: boolean) {
    const language = article.language ?? 'en';
    return {
      meta: { domain: `${language}.wikipedia.org` },
      timestamp: Math.floor(time.getTime() / 1000),
      wiki: `${language}wiki`,
      type: 'edit',
      namespace: 0,
      bot: isBot,
      user,
      revision: { new: this.edits.length },
      title: article.title,
      title_url: `https://${language}.wikipedia.org/wiki/${article.title}`,
    };
  }

  /** The connection is lost for a moment. The browser is already connecting again by itself. */
  async interruptFeed(): Promise<void> {
    await this.page.evaluate(() => {
      const feed = window.fakeFeeds.at(-1)!;
      feed.readyState = 0;
      feed.onerror?.();
    });
  }

  /** The browser has connected again, after `interruptFeed`. */
  async resumeFeed(): Promise<void> {
    await this.page.evaluate(() => {
      const feed = window.fakeFeeds.at(-1)!;
      feed.readyState = 1;
      feed.onopen?.();
    });
  }

  /** The server ends the connection, so that the browser does not connect again by itself. */
  async dropFeed(): Promise<void> {
    await this.page.evaluate(() => {
      const feed = window.fakeFeeds.at(-1)!;
      feed.readyState = 2;
      feed.onerror?.();
    });
  }

  private answer(route: Route): Promise<void> {
    const url = new URL(route.request().url());
    const json = (body: unknown) =>
      route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });

    if (url.hostname === 'tiles.openfreemap.org') {
      if (url.pathname.startsWith('/styles/')) return json(MAP_STYLE);
      return route.fulfill({ body: '', headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    this.requests++;
    if (url.hostname === 'upload.example') {
      return route.fulfill({ body: PHOTO, contentType: 'image/svg+xml' });
    }
    const query = url.searchParams;
    if (url.hostname === 'query-next.wikidata.org') return json(this.facts(query.get('query')!));
    if (url.hostname === 'www.wikidata.org') {
      const ids = (query.get('titles') ?? query.get('ids') ?? '').split('|');
      const isAboutWords = query.get('action') === 'wbgetentities';
      return json(isAboutWords ? this.descriptions(ids) : this.locations(ids));
    }
    const [, language] = /^(\w+)\.wikipedia\.org$/.exec(url.hostname) ?? [];
    if (language && query.get('list') === 'recentchanges')
      return json(this.recent(language, query));
    const titles = query.get('titles')?.split('|') ?? [];
    if (language && query.get('prop') === 'coordinates|pageprops') {
      return json({ query: { pages: this.withTitles(language, titles).map(toPage) } });
    }
    if (language && query.get('prop')?.startsWith('extracts')) {
      return json({ query: { pages: this.withTitles(language, titles).map(toSummary) } });
    }
    if (language && query.get('prop') === 'imageinfo') {
      return json({ query: { pages: titles.map(toCredit) } });
    }

    this.unexpected.push(url.href);
    return route.abort();
  }

  /** The edits of the time that was asked for, and the coordinates of their articles. */
  private recent(language: string, query: URLSearchParams) {
    const oldest = new Date(query.get('rcend')!);
    // Without an end, the app asks for everything until now, which is 20 minutes later.
    const newest = new Date(query.get('rcstart') ?? oldest.getTime() + LOADED_MS);
    const edits = this.edits.filter(
      ({ article, time }) => languageOf(article) === language && time >= oldest && time <= newest,
    );
    const articles = new Set(edits.map(({ article }) => article));
    return {
      curtimestamp: newest.toISOString(),
      query: {
        recentchanges: edits.map((edit) => ({
          title: edit.article.title,
          revid: this.edits.indexOf(edit) + 1,
          timestamp: edit.time.toISOString(),
          user: edit.user,
        })),
        pages: [...articles].map(toPage),
      },
    };
  }

  private descriptions(ids: readonly string[]) {
    const entities = this.withIds(ids).map(({ id, description }) => [
      id,
      { descriptions: description ? { en: { value: description } } : {} },
    ]);
    return { entities: Object.fromEntries(entities) };
  }

  private locations(ids: readonly string[]) {
    return {
      query: {
        pages: this.withIds(ids).map(({ id, at, isMissingInWikidata }) => ({
          title: id,
          ...(at &&
            !isMissingInWikidata && {
              coordinates: [{ lat: at[0], lon: at[1], globe: 'earth' }],
            }),
        })),
      },
    };
  }

  /** What the places are, and in which country. */
  private facts(query: string) {
    const ids = [...query.matchAll(/wd:(Q\d+)/g)].map(([, id]) => id);
    const entity = (id: string) => ({ value: `http://www.wikidata.org/entity/${id}` });
    const bindings = this.withIds(ids).flatMap(({ id, kind, country }) => [
      ...(kind ? [{ item: entity(id!), kind: entity(kind) }] : []),
      ...(country ? [{ item: entity(id!), country: { value: country } }] : []),
    ]);
    return { results: { bindings } };
  }

  private get articles(): readonly FakeArticle[] {
    return [...new Set(this.edits.map(({ article }) => article))];
  }

  private withTitles(language: string, titles: readonly string[]): readonly FakeArticle[] {
    return this.articles
      .flatMap((article) => (article.english ? [article, article.english] : [article]))
      .filter((article) => languageOf(article) === language && titles.includes(article.title));
  }

  private withIds(ids: readonly string[]): readonly FakeArticle[] {
    return this.articles.filter(({ id }) => id && ids.includes(id));
  }
}

function languageOf({ language = 'en' }: FakeArticle): string {
  return language;
}

function toPage({ title, id, at }: FakeArticle) {
  return {
    title,
    ...(at && { coordinates: [{ lat: at[0], lon: at[1], globe: 'earth' }] }),
    ...(id && { pageprops: { wikibase_item: id } }),
  };
}

function toSummary({ title, text, description, photo, english }: FakeArticle) {
  const source = `https://upload.example/${photo}`;
  return {
    title,
    extract: text,
    description,
    ...(photo && { pageimage: photo, thumbnail: { source, width: 400, height: 300 } }),
    ...(english && { langlinks: [{ title: english.title }] }),
  };
}

function toCredit(title: string) {
  const extmetadata = {
    LicenseShortName: { value: 'CC BY 4.0' },
    Artist: { value: '<a href="#">Jane Photographer</a>' },
  };
  return { title, imageinfo: [{ descriptionurl: 'https://commons.example/photo', extmetadata }] };
}
