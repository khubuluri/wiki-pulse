import { CASTLES, COMPANY, LIGHTHOUSES, PERSON, TRAILS, byOne } from './articles';
import { expect, test } from './test';

test.use({
  world: {
    edits: [
      ...TRAILS,
      // Not a trail, because only two of these four articles are places.
      ...byOne('SecretName5', [LIGHTHOUSES[0], CASTLES[0], COMPANY, PERSON], [7, 5, 4, 3]),
    ],
  },
});

test('plays the last 20 minutes, and shows the trails that people left', async ({ app, page }) => {
  await app.open();

  for (const trail of [
    'Lighthouses in Portugal 4 places in 11 minutes',
    'Castles in Ireland 3 places in 6 minutes',
    'Bridges in Norway 3 places in 10 minutes',
    'Tunnels in Japan 3 places in 8 minutes',
  ]) {
    await expect(app.trail(trail)).toBeVisible();
  }
  await expect(app.trails).toHaveCount(4);
  await expect(page.locator('canvas')).toBeVisible();
  // Usernames never get as far as the page.
  expect(await page.content()).not.toContain('SecretName');
});
