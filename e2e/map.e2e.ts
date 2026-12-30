import { BRIDGES, MUSEUM, TRAILS, byOne } from './articles';
import { expect, test } from './test';

test.use({ world: { edits: [...TRAILS, ...byOne('SecretName5', [MUSEUM], [3])] } });

test('opens the place of a dot on the map', async ({ app, page }) => {
  const { note, position } = app;
  const heading = note.getByRole('heading');
  const bridges = app.trail('Bridges in Norway');
  const clickOnNothing = () => page.mouse.click(1000, 80);
  await app.open();

  // A single edit is not in the list, so its dot is the only way to it.
  await app.pointAt(MUSEUM);
  await app.click();
  await expect(heading).toHaveText('Lonely Museum');
  await expect(note).toContainText('Lonely Museum is an invented museum.');
  await expect(position).toBeHidden();
  // The map flies there, and back once the note is closed.
  await app.wait(5);
  await clickOnNothing();
  await expect(note).toBeHidden();
  await app.wait(5);

  // A dot of a trail opens the note at that place, and chooses the trail.
  await app.pointAt(BRIDGES[1]);
  await app.click();
  await expect(heading).toHaveText('Hohe Brücke');
  await expect(position).toHaveText('2 of 3');
  await expect(bridges).toHaveAttribute('aria-pressed', 'true');

  // The first click beside the dots closes the note, and the second one leaves the trail.
  await app.wait(5);
  await clickOnNothing();
  await expect(note).toBeHidden();
  await expect(bridges).toHaveAttribute('aria-pressed', 'true');
  await app.wait(5);
  await clickOnNothing();
  await expect(bridges).toHaveAttribute('aria-pressed', 'false');
});
