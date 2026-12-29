import { Locator, Page, test as base, expect } from '@playwright/test';
import { TRAILS } from './articles';
import { FakeArticle, FakeEdit, FakeWikipedia } from './fake-wikipedia';

export { expect };

/** The part of the world that the map shows at first, and the latitude in its middle. */
const WORLD = { west: -132, east: 156, latitude: 27 };

/** What a visitor sees and does. */
class App {
  readonly status: Locator;
  readonly trails: Locator;
  readonly map: Locator;
  readonly note: Locator;
  /** Such as "2 of 3". */
  readonly position: Locator;

  constructor(private readonly page: Page) {
    this.status = page.getByRole('banner').getByRole('status');
    this.trails = page.getByRole('region', { name: 'Trails' }).getByRole('listitem');
    this.map = page.getByRole('region', { name: 'Map of edited articles' });
    this.note = page.getByRole('article');
    this.position = this.note.getByRole('navigation').getByText(/\d+ of \d+/);
  }

  trail(name: string): Locator {
    return this.trails.getByRole('button', { name });
  }

  /** Opens the page, and skips the ten seconds in which it plays the last 20 minutes. */
  async open(): Promise<void> {
    await this.page.goto('/');
    await expect(this.status).toContainText('Last 20 minutes');
    await this.wait(10);
    await expect(this.status).toHaveText('Live');
  }

  /** Moves the mouse to the dot of this place, while the map shows the world. */
  async pointAt({ title, at }: FakeArticle): Promise<void> {
    const { x, y } = await this.positionOf(at!);
    // The map draws new dots a moment later, and only looks for them when the mouse moves.
    await expect(async () => {
      await this.page.mouse.move(x + 3, y);
      await this.page.mouse.move(x, y);
      await expect(this.map.getByText(title, { exact: true })).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 15_000 });
  }

  /** Clicks where the mouse already is. */
  async click(): Promise<void> {
    await this.page.mouse.down();
    await this.page.mouse.up();
  }

  /** The dots are part of one picture, so their positions have to be worked out. */
  private async positionOf([latitude, longitude]: readonly [number, number]) {
    // The free part of the map, which the list does not cover.
    const free = (await this.map.getByRole('status').boundingBox())!;
    const { height } = this.page.viewportSize()!;
    const perDegree = free.width / (WORLD.east - WORLD.west);
    // The Mercator projection, in degrees.
    const north = (degrees: number) =>
      (Math.log(Math.tan(Math.PI / 4 + (degrees * Math.PI) / 360)) * 180) / Math.PI;
    return {
      x: free.x + (longitude - WORLD.west) * perDegree,
      y: height / 2 - (north(latitude) - north(WORLD.latitude)) * perDegree,
    };
  }

  /** Lets time pass in the page, but not for whoever runs the tests. */
  async wait(seconds: number): Promise<void> {
    await this.page.clock.fastForward(seconds * 1000);
  }
}

interface Fixtures {
  /** What was edited before the page opens. */
  world: { readonly edits: readonly FakeEdit[] };
  wikipedia: FakeWikipedia;
  app: App;
}

export const test = base.extend<Fixtures>({
  world: [{ edits: TRAILS }, { option: true }],
  wikipedia: async ({ page, world }, use) => {
    const wikipedia = await FakeWikipedia.start(page, world.edits);
    await use(wikipedia);
    expect(wikipedia.unexpected, 'requests without an answer').toEqual([]);
  },
  app: async ({ page, wikipedia }, use) => {
    void wikipedia;
    await use(new App(page));
  },
});
