import { describe, expect, it } from 'vitest';
import { validatePronunciationCoverage } from './pronunciation';
import type { LessonSlide, PronunciationEntry } from './types';

const slide = (id: string, script: string, onScreenText: string[] = []) =>
  ({ id, narration: { script }, onScreenText }) as unknown as LessonSlide;

const guide = (respelling: string): PronunciationEntry[] => [
  { term: 'Accra', respelling, slides: ['s1'] } as PronunciationEntry,
];

describe('validatePronunciationCoverage — respelling leak detection', () => {
  it('does not flag a respelling that is only a substring of another word', () => {
    // "Akra" must not match inside "Akrasi" / "Akrabong"
    const r = validatePronunciationCoverage(
      [slide('s1', 'Accra is the capital.', ['Akrasi market'])],
      guide('Akra'),
    );
    expect(r.errors).toEqual([]);
  });

  it('flags a respelling that leaks as a whole word on screen or in the script', () => {
    const r = validatePronunciationCoverage(
      [slide('s1', 'Accra is the capital.', ['Welcome to Akra'])],
      guide('Akra'),
    );
    expect(r.errors.some((e) => e.includes('onScreenText contains voice-only respelling'))).toBe(true);
  });

  it('reports a missing respelling once without crashing', () => {
    const r = validatePronunciationCoverage([slide('s1', 'Accra')], guide(' '));
    expect(r.ok).toBe(false);
    expect(r.errors.filter((e) => e.includes('missing a non-empty respelling'))).toHaveLength(1);
  });
});
