import { expect, test } from './test';

const PHONE = { width: 390, height: 700 };

test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

test('reads a trail on a phone', async ({ app, page }) => {
  const { note, position } = app;
  const bridges = app.trail('Bridges in Norway');
  const next = note.getByRole('button', { name: 'Next' });
  await app.open();
  await bridges.tap();
  await app.trails.getByRole('button', { name: 'Follow this trail' }).tap();
  await expect(note.getByRole('heading')).toHaveText('Long Bridge');
  await expect(note.locator('img')).toBeVisible();

  // The note covers the list and leaves a strip of the map above it. Nothing sticks out sideways.
  await expect(bridges).toBeHidden();
  const { x, y, width, height } = (await note.boundingBox())!;
  expect(y).toBeGreaterThan(PHONE.height / 4);
  expect(y).toBeLessThan(PHONE.height / 2);
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(PHONE.width);
  expect(y + height).toBeLessThanOrEqual(PHONE.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);

  // Next stays under the finger.
  const before = await next.boundingBox();
  await next.tap();
  await expect(position).toHaveText('2 of 3');
  await expect(note.getByRole('heading')).toHaveText('Hohe Brücke');
  expect(await next.boundingBox()).toEqual(before);

  await note.getByRole('button', { name: 'Close' }).tap();
  await expect(note).toBeHidden();
  await expect(bridges).toBeVisible();
});
