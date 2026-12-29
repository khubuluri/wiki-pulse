/** Whether this is ← or → on its own. With another key, they belong to the browser, or turn the map. */
export function isSidewaysKey(event: KeyboardEvent): boolean {
  const { key, altKey, ctrlKey, metaKey, shiftKey } = event;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return false;
  return !(altKey || ctrlKey || metaKey || shiftKey);
}
