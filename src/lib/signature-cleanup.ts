/**
 * Pure pixel-level paper background removal for photographed/scanned signatures.
 * Estimates the paper brightness from border pixels (so even dim/grey phone photos work),
 * turns paper pixels fully transparent with smooth anti-aliased ink edges, and returns
 * the tight bounding box around the remaining ink strokes.
 */
export function stripPaperBackgroundFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): { minX: number; minY: number; maxX: number; maxY: number; hasInk: boolean } {
  // 1. Sample border pixels to estimate paper luminance (median is robust to stray marks)
  const borderLums: number[] = [];
  let alreadyTransparentCount = 0;
  let borderTotal = 0;

  const sampleBorder = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    const a = data[idx + 3];
    borderTotal++;
    if (a < 20) {
      alreadyTransparentCount++;
      return;
    }
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    borderLums.push(lum);
  };

  for (let x = 0; x < width; x++) {
    sampleBorder(x, 0);
    if (height > 1) sampleBorder(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    sampleBorder(0, y);
    if (width > 1) sampleBorder(width - 1, y);
  }

  // If the image already has a transparent background (e.g. drawn on a signature pad),
  // preserve its pixels and only compute the tight bounding box.
  const isAlreadyTransparent = borderTotal > 0 && alreadyTransparentCount / borderTotal >= 0.7;

  let paperLum = 230;
  if (!isAlreadyTransparent && borderLums.length > 0) {
    borderLums.sort((a, b) => a - b);
    paperLum = borderLums[Math.floor(borderLums.length * 0.65)];
  }

  // Adaptive thresholds: anything within ~14% of paper brightness becomes fully transparent,
  // anything darker than ~55% of paper brightness stays full-strength ink, with smooth transition in between.
  const transparentCutoff = Math.max(90, paperLum - Math.max(22, paperLum * 0.14));
  const solidInkCutoff = Math.max(40, paperLum - Math.max(60, paperLum * 0.38));

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3];
      if (a < 15) {
        data[idx + 3] = 0;
        continue;
      }

      if (!isAlreadyTransparent) {
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;

        if (lum >= transparentCutoff) {
          data[idx + 3] = 0;
          continue;
        }

        // Smooth alpha ramp for crisp anti-aliased ink edges
        const t =
          lum <= solidInkCutoff
            ? 1
            : (transparentCutoff - lum) / Math.max(1, transparentCutoff - solidInkCutoff);
        const newAlpha = Math.round(Math.min(1, Math.max(0, t)) * 255);

        // Gently darken ink slightly so faint pen strokes stay legible on white report cards
        const darken = 0.78;
        data[idx] = Math.round(r * darken);
        data[idx + 1] = Math.round(g * darken);
        data[idx + 2] = Math.round(b * darken);
        data[idx + 3] = newAlpha;
      }

      if (data[idx + 3] >= 25) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    hasInk: maxX >= minX && maxY >= minY,
  };
}

/**
 * Browser helper: takes any signature data URL or image URL, strips the paper background
 * to pure transparency, auto-crops excess whitespace, and returns a crisp transparent PNG data URL.
 */
export function cleanSignatureDataUrl(
  srcUrl: string,
  maxWidth = 600,
  maxHeight = 220,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(srcUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const bounds = stripPaperBackgroundFromImageData(imageData.data, w, h);
        ctx.putImageData(imageData, 0, 0);

        if (!bounds.hasInk) {
          resolve(canvas.toDataURL('image/png'));
          return;
        }

        // Tight crop with a small 8px breathing margin
        const pad = 8;
        const sx = Math.max(0, bounds.minX - pad);
        const sy = Math.max(0, bounds.minY - pad);
        const sw = Math.min(w - sx, bounds.maxX - bounds.minX + 1 + pad * 2);
        const sh = Math.min(h - sy, bounds.maxY - bounds.minY + 1 + pad * 2);

        const out = document.createElement('canvas');
        out.width = Math.max(1, sw);
        out.height = Math.max(1, sh);
        const outCtx = out.getContext('2d');
        if (!outCtx) {
          resolve(canvas.toDataURL('image/png'));
          return;
        }
        outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        resolve(out.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('Could not load signature image for cleanup.'));
    img.src = srcUrl;
  });
}
