import { CASTLES } from './articles';
import { expect, test } from './test';

const [, , , fourth, fifth] = CASTLES;

test('lets a trail grow while somebody reads it', async ({ app, wikipedia }) => {
  await app.open();
  await app.trail('Castles in Ireland 3 places').click();
  await app.map.getByText('Follow this trail').click();
  await expect(app.position).toHaveText('1 of 3');

  await wikipedia.edit('SecretName2', fourth);
  // Neither a bot nor somebody else continues this trail.
  await wikipedia.edit('SecretName2', fifth, { isBot: true });
  await wikipedia.edit('SecretName6', fifth);
  // The app collects titles for 15 seconds, so that one request covers many of them.
  await app.wait(15);
  await expect(app.trail('Castles in Ireland 4 places')).toBeVisible();
  await expect(app.position).toHaveText('1 of 4');
  await expect(app.note.getByRole('heading')).toHaveText('Castle Green');
});

test('loses no edit when the live feed drops', async ({ app, wikipedia, page }) => {
  await app.open();
  await expect(app.trail('Castles in Ireland 3 places')).toBeVisible();

  await wikipedia.dropFeed();
  await expect(app.status).toHaveText('Reconnecting…');
  await wikipedia.edit('SecretName2', fourth);
  await app.wait(5);
  await expect(app.status).toHaveText('Live');
  await expect(app.trail('Castles in Ireland 4 places')).toBeVisible();

  // The new feed works, and only one of them is open.
  await wikipedia.edit('SecretName2', fifth);
  await app.wait(15);
  await expect(app.trail('Castles in Ireland 5 places')).toBeVisible();
  const states = await page.evaluate(() => window.fakeFeeds.map(({ readyState }) => readyState));
  expect(states).toEqual([2, 1]);
});

test('says so when the connection is lost for a moment', async ({ app, wikipedia, page }) => {
  await app.open();
  await wikipedia.interruptFeed();
  await expect(app.status).toHaveText('Reconnecting…');
  await wikipedia.resumeFeed();
  await expect(app.status).toHaveText('Live');

  // The browser continues with the same feed, so the app must not open another.
  await wikipedia.edit('SecretName2', fourth);
  await app.wait(15);
  await expect(app.trail('Castles in Ireland 4 places')).toBeVisible();
  expect(await page.evaluate(() => window.fakeFeeds.length)).toBe(1);
});
