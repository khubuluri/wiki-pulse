import { trailColor } from './trail-colors';

describe('trailColor', () => {
  it('gives the next ten trails different colours, and keeps them', () => {
    const editors = Array.from({ length: 10 }, (_, i) => `editor-${i}`);
    const colors = editors.map(trailColor);

    expect(new Set(colors).size).toBe(10);
    expect(editors.map(trailColor)).toEqual(colors);
  });
});
