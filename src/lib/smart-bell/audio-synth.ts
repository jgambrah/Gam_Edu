import type { BuiltInBellSoundId } from './types';

const SAMPLE_RATE = 22050; // Crisp, compact WAV (~44 KB/sec) ideal for fast local caching

/**
 * Generates an original, zero-copyright 16-bit PCM mono WAV buffer for any built-in school bell sound.
 * All routine sounds are deliberately kept distinct from high-frequency pulsing fire/evacuation alarms.
 */
export function synthesizeBellPcm16Wav(
  soundId: BuiltInBellSoundId,
  durationSeconds = 4,
  volumePercent = 80
): Uint8Array {
  const clampedDur = Math.max(1, Math.min(30, Number(durationSeconds) || 4));
  const gain = Math.max(0, Math.min(100, Number(volumePercent) ?? 80)) / 100;
  const numSamples = Math.floor(SAMPLE_RATE * clampedDur);
  const pcm = new Int16Array(numSamples);

  const strike = (tRel: number, freqs: number[], amps: number[], decay: number): number => {
    if (tRel < 0) return 0;
    const attack = Math.min(1, tRel / 0.008);
    const env = attack * Math.exp(-decay * tRel);
    let val = 0;
    for (let k = 0; k < freqs.length; k++) {
      val += amps[k] * Math.sin(2 * Math.PI * freqs[k] * tRel);
    }
    return val * env;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / SAMPLE_RATE;
    let sample = 0;

    switch (soundId) {
      case 'traditional-bell': {
        // Metallic bell harmonics (fundamental 660 Hz + inharmonic overtones)
        sample = strike(t, [660, 1320, 1985, 2650], [0.55, 0.25, 0.14, 0.06], 1.2);
        break;
      }
      case 'single-short-bell': {
        sample = strike(t, [784, 1568, 2360], [0.6, 0.25, 0.15], 2.6);
        break;
      }
      case 'double-bell': {
        const s1 = strike(t, [740, 1480, 2225], [0.55, 0.28, 0.12], 2.2);
        const s2 = strike(t - 0.85, [740, 1480, 2225], [0.55, 0.28, 0.12], 1.8);
        sample = s1 + s2;
        break;
      }
      case 'triple-bell': {
        const s1 = strike(t, [698.46, 1396.9, 2098], [0.55, 0.28, 0.12], 2.4);
        const s2 = strike(t - 0.75, [698.46, 1396.9, 2098], [0.55, 0.28, 0.12], 2.4);
        const s3 = strike(t - 1.5, [698.46, 1396.9, 2098], [0.55, 0.28, 0.12], 1.6);
        sample = s1 + s2 + s3;
        break;
      }
      case 'long-bell': {
        // Sustained electric school bell clapper vibration (warm 620 Hz + gentle 14 Hz clapper modulation)
        const fadeIn = Math.min(1, t / 0.05);
        const fadeOut = Math.min(1, Math.max(0, (clampedDur - t) / 0.4));
        const clapper = 0.75 + 0.25 * Math.sin(2 * Math.PI * 14 * t);
        sample =
          fadeIn *
          fadeOut *
          clapper *
          (0.5 * Math.sin(2 * Math.PI * 620 * t) +
            0.3 * Math.sin(2 * Math.PI * 1244 * t) +
            0.15 * Math.sin(2 * Math.PI * 1870 * t));
        break;
      }
      case 'gentle-chime': {
        // Ascending pleasant triad: C5 (523.25) -> E5 (659.25) -> G5 (783.99) -> C6 (1046.5)
        sample =
          strike(t, [523.25, 1046.5], [0.65, 0.2], 2.0) +
          strike(t - 0.45, [659.25, 1318.5], [0.65, 0.2], 2.0) +
          strike(t - 0.9, [783.99, 1568], [0.65, 0.2], 1.8) +
          strike(t - 1.35, [1046.5, 2093], [0.55, 0.18], 1.4);
        break;
      }
      case 'electronic-bell': {
        // Clean modern two-tone institutional chime (880 Hz -> 660 Hz)
        sample =
          strike(t, [880, 1760], [0.6, 0.15], 2.2) +
          strike(t - 0.65, [660, 1320], [0.65, 0.15], 1.5);
        break;
      }
      case 'routine-siren': {
        // Smooth low-mid institutional horn (420 -> 510 Hz gentle rise & hold),
        // deliberately distinct from high-frequency pulsing fire alarms (2000-3500 Hz)
        const fadeIn = Math.min(1, t / 0.35);
        const fadeOut = Math.min(1, Math.max(0, (clampedDur - t) / 0.45));
        const freq = 420 + 90 * Math.min(1, t / 0.8);
        sample =
          fadeIn *
          fadeOut *
          (0.6 * Math.sin(2 * Math.PI * freq * t) + 0.22 * Math.sin(2 * Math.PI * freq * 1.5 * t));
        break;
      }
      default: {
        throw new Error(`Unsupported built-in bell sound: ${String(soundId)}`);
      }
    }

    const scaled = Math.max(-1, Math.min(1, sample * gain * 0.85));
    pcm[i] = Math.round(scaled * 32767);
  }

  return encodePcm16ToWav(pcm, SAMPLE_RATE);
}

function encodePcm16ToWav(pcm: Int16Array, sampleRate: number): Uint8Array {
  const dataSize = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < pcm.length; i++, offset += 2) {
    view.setInt16(offset, pcm[i], true);
  }

  return new Uint8Array(buffer);
}

// Browser-only audio preview state
let activeAudioEl: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;

export function stopBrowserBellPreview(): void {
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (activeObjectUrl && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // ignore
    }
    activeObjectUrl = null;
  }
}

/**
 * Plays a synthesized built-in bell sound in the browser (for Admin Preview & Demo Mode).
 * Returns a clean structured result and handles autoplay blocks or invalid sounds safely.
 */
export async function previewBellSoundInBrowser(
  soundId: BuiltInBellSoundId,
  durationSeconds = 4,
  volumePercent = 80
): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return { ok: false, error: 'Browser audio is unavailable in this environment.' };
  }
  try {
    stopBrowserBellPreview();
    const wavBytes = synthesizeBellPcm16Wav(soundId, durationSeconds, volumePercent);
    const blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
    activeObjectUrl = URL.createObjectURL(blob);
    const audio = new Audio(activeObjectUrl);
    audio.volume = Math.max(0, Math.min(1, volumePercent / 100));
    activeAudioEl = audio;
    audio.addEventListener('ended', () => {
      if (activeAudioEl === audio) stopBrowserBellPreview();
    });
    await audio.play();
    return { ok: true };
  } catch (err: any) {
    stopBrowserBellPreview();
    return {
      ok: false,
      error: err?.message || 'Browser blocked audio playback. Click anywhere on the page and try again.',
    };
  }
}
