import AxeBuilder from '@axe-core/playwright';
import { Page } from '@playwright/test';
import { BRIDGES } from './articles';
import { expect, test } from './test';

const SCREENS = {
  'a wide screen': { width: 1440, height: 800 },
  'a phone': { width: 390, height: 700 },
  'a phone on its side': { width: 844, height: 340 },
};

/**
 * The check gives up on text in front of pictures and soft shadows. So the map gets the colour of
 * land, which is its brightest large area, and the shadows that make text easier to read are gone.
 */
const PLAIN_BACKGROUND = `
  canvas, svg { visibility: hidden }
  .maplibregl-map { background: #101632 }
  *::before, *::after { background: none !important }
`;

/** Such as weak contrast, missing names and wrong roles. It cannot tell if the app makes sense. */
async function expectAccessible(page: Page, state: string): Promise<void> {
  await page.addStyleTag({ content: PLAIN_BACKGROUND });
  // Words that are still fading in are too weak. These animations ignore the clock of the test.
  await page.evaluate(() => {
    const ends = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    return Promise.allSettled(ends.map(({ finished }) => finished)).then(() => undefined);
  });
  const { violations } = await new AxeBuilder({ page })
    .options({ rules: { 'target-size': { enabled: true } } })
    .analyze();
  const problems = violations.flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => `${id}: ${target.join(' ')}\n${failureSummary}`),
  );
  expect(problems, state).toEqual([]);
}

for (const [screen, viewport] of Object.entries(SCREENS)) {
  test.describe(() => {
    test.use({ viewport });

    test(`has no accessibility problems on ${screen}`, async ({ app, page }) => {
      await page.goto('/');
      await expect(app.status).toContainText('Last 20 minutes');
      await expectAccessible(page, 'while the last 20 minutes play');

      await app.wait(10);
      await expect(app.trails).toHaveCount(4);
      await app.trail('Bridges in Norway').click();
      await app.wait(5);
      await expectAccessible(page, 'with a chosen trail');

      await page.keyboard.press('ArrowRight');
      await expect(app.note.locator('img')).toBeVisible();
      await app.wait(5);
      await expectAccessible(page, 'with a photo');

      await page.keyboard.press('ArrowRight');
      await expect(app.note).toContainText(BRIDGES[1].text!);
      await app.wait(5);
      await expectAccessible(page, 'with a text in German');
    });
  });
}
