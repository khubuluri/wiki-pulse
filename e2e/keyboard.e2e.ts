import { Locator } from '@playwright/test';
import { expect, test } from './test';

test('goes through a trail with only the keyboard', async ({ app, page }) => {
  const { note, position } = app;
  const heading = note.getByRole('heading');
  const bridges = app.trail('Bridges in Norway');
  const follow = app.trails.getByRole('button', { name: 'Follow this trail' });
  await app.open();
  await expect(app.trails).toHaveCount(4);

  // The motion switch comes first, and then the trails.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('switch', { name: 'Motion' })).toBeFocused();
  for (let i = 0; i < 4 && !(await isFocused(bridges)); i++) await page.keyboard.press('Tab');
  await expect(bridges).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(follow).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(follow).toBeFocused();
  await page.keyboard.press('Enter');
  // Screen readers read out what gets the focus.
  await expect(note).toBeFocused();
  await expect(heading).toHaveText('Long Bridge');

  await page.keyboard.press('ArrowRight');
  await expect(heading).toHaveText('Hohe Brücke');
  // Not the whole text, which would be too much at every step.
  await expect(note.locator('[aria-live]')).toHaveText(
    'Hohe Brücke, road bridge in Trondheim, 2 of 3',
  );
  await page.keyboard.press('ArrowRight');
  await expect(position).toHaveText('3 of 3');
  await page.keyboard.press('ArrowLeft');
  await expect(position).toHaveText('2 of 3');

  // Back to where it started, first out of the note and then out of the trail.
  await page.keyboard.press('Escape');
  await expect(note).toBeHidden();
  await expect(bridges).toBeFocused();
  await expect(bridges).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(bridges).toHaveAttribute('aria-pressed', 'false');
});

function isFocused(locator: Locator): Promise<boolean> {
  return locator.evaluate((element) => element === document.activeElement);
}
