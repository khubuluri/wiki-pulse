import { FakeArticle } from './fake-wikipedia';
import { expect, test } from './test';

declare global {
  interface Window {
    /** How many times the map was drawn. */
    drawn: number;
  }
}

// Only what is the same on every computer. Frames per second depend on the graphics card.

test('opens with few requests, and does not draw a map that stays the same', async ({
  app,
  page,
  wikipedia,
}) => {
  await page.addInitScript(() => {
    window.drawn = 0;
    let last = 0;
    const clear = WebGL2RenderingContext.prototype.clear;
    WebGL2RenderingContext.prototype.clear = function (mask) {
      // Several times for one picture, but always at the same moment.
      const now = Math.floor(performance.now());
      if (now !== last) window.drawn++;
      last = now;
      clear.call(this, mask);
    };
  });
  await app.open();
  await expect(app.trails).toHaveCount(4);
  // One for each language, one to check the places, and one to ask what they are.
  expect(wikipedia.requests).toBe(13);

  await page.getByRole('switch', { name: 'Motion' }).click();
  await page.waitForTimeout(3_000);
  const before = await page.evaluate(() => window.drawn);
  await page.waitForTimeout(10_000);
  const drawn = (await page.evaluate(() => window.drawn)) - before;
  // Usually about 7, because trails light up in turn. All the time would be 90 on a slow computer.
  expect(drawn).toBeGreaterThan(0);
  expect(drawn).toBeLessThan(30);
});

test('needs no more memory after 50 minutes than after 25', async ({ app, page, wikipedia }) => {
  const articles = Array.from({ length: 500 }, (_, i): FakeArticle => ({ title: `Article ${i}` }));
  const browser = await page.context().newCDPSession(page);
  const usedMegabytes = async () => {
    await browser.send('HeapProfiler.collectGarbage');
    return (await browser.send('Runtime.getHeapUsage')).usedSize / 1e6;
  };
  let count = 0;
  /** About as many edits as there really are. The feed must not be silent for 30 seconds. */
  const passMinutes = async (minutes: number) => {
    for (let seconds = 0; seconds < minutes * 60; seconds += 25) {
      const edits = Array.from({ length: 58 }, () => {
        count++;
        return { user: `SecretName${count % 40}`, article: articles[count % articles.length] };
      });
      await wikipedia.editMany(edits);
      await app.wait(25);
    }
  };
  await app.open();
  await page.getByRole('switch', { name: 'Motion' }).click();

  await passMinutes(25);
  const before = await usedMegabytes();
  await passMinutes(25);
  const growth = (await usedMegabytes()) - before;
  // Usually 0.02. If old edits were never forgotten, it would be 0.7.
  expect(growth).toBeLessThan(0.4);
});
