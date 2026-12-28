/**
 * Chosen by measuring, so that they look as different as possible from each other and from the
 * other dots. Only the most vivid version of each hue counts, or a lighter one: darker ones look
 * dull on the map. Neighbours in the list differ most.
 */
const PALETTE = [
  '#f2a119',
  '#f923ff',
  '#0996fa',
  '#41fe07',
  '#26e8f8',
  '#fd98cd',
  '#fdde0e',
  '#f36f0b',
  '#c967fd',
  '#ff42b5',
  '#1af796',
  '#34bffe',
  '#c5aeff',
  '#fdc678',
  '#fd9883',
  '#fc7efe',
  '#fe5972',
  '#8dffd5',
  '#b3ff6b',
  '#968dfd',
];

const colors = new Map<string, string>();

/**
 * Gives each trail the next colour in turn, and always the same one after that.
 * A colour only comes back after 20 newer trails, when the old one has usually gone.
 */
export function trailColor(editor: string): string {
  let color = colors.get(editor);
  if (!color) {
    color = PALETTE[colors.size % PALETTE.length];
    colors.set(editor, color);
  }
  return color;
}
