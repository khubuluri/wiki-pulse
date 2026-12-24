import { trailColor } from './trail-colors';

describe('trailColor', () => {
  it('gives the next 20 trails different colours, and keeps them', () => {
    const editors = Array.from({ length: 20 }, (_, i) => `editor-${i}`);
    const colors = editors.map(trailColor);

    expect(new Set(colors).size).toBe(20);
    expect(editors.map(trailColor)).toEqual(colors);
  });
});
