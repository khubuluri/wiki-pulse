import { trailColor } from './trail-colors';

describe('trailColor', () => {
  it('gives the next 20 trails different colours, and keeps them', () => {
    const editors = Array.from({ length: 20 }, (_, i) => `editor-${i}`);
    const colors = editors.map(trailColor);

    expect(new Set(colors).size).toBe(20);
    expect(editors.map(trailColor)).toEqual(colors);
  });

  it('gives no colour that looks dull on the dark map', () => {
    /** As defined by WCAG. */
    const brightness = (hex: string) =>
      [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
        const value = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
        return sum + weight * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      }, 0);
    const land = brightness('#101632');
    for (let i = 0; i < 20; i++) {
      const color = trailColor(`bright-${i}`);
      expect((brightness(color) + 0.05) / (land + 0.05), color).toBeGreaterThan(5.5);
    }
  });
});
