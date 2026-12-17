import { describe, it, expect } from 'vitest';
import { stripPaperBackgroundFromImageData } from '@/lib/signature-cleanup';

describe('Signature Paper-Background Cleanup', () => {
  it('strips grey photographed paper pixels to transparent while preserving dark ink strokes', () => {
    // 4x4 synthetic signature: grey paper (RGB 165,162,158) with a dark blue ink stroke in the middle
    const width = 4;
    const height = 4;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      data[i * 4 + 0] = 165;
      data[i * 4 + 1] = 162;
      data[i * 4 + 2] = 158;
      data[i * 4 + 3] = 255;
    }
    // Ink pixels at (1,1) and (2,2)
    for (const [x, y] of [[1, 1], [2, 2]]) {
      const idx = (y * width + x) * 4;
      data[idx + 0] = 30;
      data[idx + 1] = 45;
      data[idx + 2] = 95;
      data[idx + 3] = 255;
    }

    const bounds = stripPaperBackgroundFromImageData(data, width, height);
    expect(bounds).toEqual({ minX: 1, minY: 1, maxX: 2, maxY: 2, hasInk: true });
    // Corner paper pixel must be 100% transparent
    expect(data[3]).toBe(0);
    // Ink pixel at (1,1) must remain fully opaque
    const inkIdx = (1 * width + 1) * 4;
    expect(data[inkIdx + 3]).toBe(255);
  });

  it('preserves already-transparent PNG signatures without distorting ink', () => {
    const width = 3;
    const height = 3;
    const data = new Uint8ClampedArray(width * height * 4); // all transparent (0,0,0,0)
    const idx = (1 * width + 1) * 4;
    data[idx + 0] = 25;
    data[idx + 1] = 50;
    data[idx + 2] = 140;
    data[idx + 3] = 255;

    const bounds = stripPaperBackgroundFromImageData(data, width, height);
    expect(bounds).toEqual({ minX: 1, minY: 1, maxX: 1, maxY: 1, hasInk: true });
    expect(data[idx + 0]).toBe(25);
    expect(data[idx + 3]).toBe(255);
  });
});
