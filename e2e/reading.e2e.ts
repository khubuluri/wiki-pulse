import { expect, test } from './test';

test('reads a trail from the first place to the last', async ({ app }) => {
  const { note, map, position } = app;
  const next = note.getByRole('button', { name: 'Next' });
  await app.open();
  await app.trail('Bridges in Norway').click();
  await expect(map.getByText('Someone is working through bridges in Norway.')).toBeVisible();
  await map.getByText('Follow this trail').click();

  await expect(note.getByRole('heading')).toHaveText('Long Bridge');
  await expect(note).toContainText('bridge in Norway');
  await expect(note).toContainText('Long Bridge is an invented bridge.');
  // Counted from the newest edit, because the visitor's clock may be wrong.
  await expect(note).toContainText('edited in English 12 minutes ago');
  await expect(note.locator('img')).toBeVisible();
  // The licence of a photo asks for the author's name.
  await expect(
    note.getByRole('link', { name: 'Photo: Jane Photographer, CC BY 4.0' }),
  ).toBeVisible();
  await expect(note.getByRole('link', { name: 'Text: CC BY-SA 4.0' })).toBeVisible();
  // The edited article is the one it shows.
  await expect(note.getByRole('link', { name: 'Read in' })).toBeHidden();
  await expect(position).toHaveText('1 of 3');

  await next.click();
  await expect(note.getByRole('heading')).toHaveText('Hohe Brücke');
  await expect(note).toContainText('road bridge in Trondheim');
  await expect(note.getByText('Die Hohe Brücke ist')).toHaveAttribute('lang', 'de');
  await expect(note).toContainText('There is no English text about this place.');

  await next.click();
  await expect(note.getByRole('heading')).toHaveText('Old Bridge');
  await expect(note).toContainText('Old Bridge is another invented bridge.');
  await expect(note).toContainText('edited in German');
  await expect(note.getByRole('link', { name: 'Read in German' })).toHaveAttribute(
    'href',
    `https://de.wikipedia.org/wiki/${encodeURIComponent('Alte_Brücke')}`,
  );
  await expect(position).toHaveText('3 of 3');
  await expect(next).toHaveAttribute('aria-disabled', 'true');

  await note.getByRole('button', { name: 'Close' }).click();
  await expect(note).toBeHidden();
  await expect(app.trail('Bridges in Norway')).toHaveAttribute('aria-pressed', 'true');
});
