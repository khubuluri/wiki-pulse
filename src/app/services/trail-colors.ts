/**
 * Chosen by measuring, so that they look as different as possible from each other, from the dark
 * map and from the grey dots. The first ones differ most.
 */
const PALETTE = [
  '#ffb703',
  '#e90bca',
  '#058dfa',
  '#27a833',
  '#f53f2d',
  '#45fe84',
  '#b480b8',
  '#ad8440',
  '#40b1b5',
  '#fd9cf5',
  '#f8907f',
  '#61fdf7',
  '#9cc060',
  '#a361fb',
  '#e1ee38',
  '#98aef1',
  '#f462a6',
  '#b7e8a7',
  '#e86df4',
  '#47d5b4',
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
