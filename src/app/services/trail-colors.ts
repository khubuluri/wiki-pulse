const PALETTE = [
  '#ffb703', // amber
  '#4cc9f0', // sky
  '#ff5d8f', // pink
  '#80ed99', // green
  '#b388ff', // violet
  '#ff7b3a', // orange
  '#2ec4b6', // teal
  '#f4f27e', // yellow
  '#6c8cff', // blue
  '#f28cf5', // orchid
];

const colors = new Map<string, string>();

/** Gives each trail the next colour in turn, and always the same one after that. */
export function trailColor(editor: string): string {
  let color = colors.get(editor);
  if (!color) {
    color = PALETTE[colors.size % PALETTE.length];
    colors.set(editor, color);
  }
  return color;
}
