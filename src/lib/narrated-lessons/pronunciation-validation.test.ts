import { describe, expect, it } from 'vitest';
import { buildTtsText, findGuideTermsInScript, validatePronunciationCoverage } from './pronunciation';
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

// ---------------------------------------------------------------------------
// Boundary-contract regression tests.
// JS `\b` is ASCII-only: it treats ɔ, ɛ, ŋ, é, ñ … as NON-word characters, so
// it misplaces boundaries around Ghanaian-language and accented text. The
// implementation therefore uses Unicode-aware letter/number lookarounds.
// Contract: terms are matched case-insensitively; respelling-leak detection is
// case-SENSITIVE (a respelling is a literal voice-only spelling).
// ---------------------------------------------------------------------------

const entry = (term: string, respelling: string, slides = ['s1']): PronunciationEntry =>
  ({ term, respelling, languageOrContext: 'test', slides }) as PronunciationEntry;

const leakErrors = (r: { errors: string[] }) =>
  r.errors.filter((e) => e.includes('voice-only respelling'));

describe('respelling leak detection — contract', () => {
  it('flags a complete respelling on screen', () => {
    const r = validatePronunciationCoverage(
      [slide('s1', 'Accra is big.', ['Say Ah-kra today'])],
      [entry('Accra', 'Ah-kra')],
    );
    expect(leakErrors(r)).toHaveLength(1);
  });

  it('does not flag a short respelling inside unrelated longer words (both sides)', () => {
    const r = validatePronunciationCoverage(
      [slide('s1', 'Accra rocks.', ['Akrasi', 'bakra', 'Nakrah'])],
      [entry('Accra', 'Akra')],
    );
    expect(leakErrors(r)).toEqual([]);
  });

  it('skips empty/whitespace respellings without flagging leaks', () => {
    const r = validatePronunciationCoverage([slide('s1', 'Accra', ['anything'])], [entry('Accra', '   ')]);
    expect(leakErrors(r)).toEqual([]);
  });

  it('is case-sensitive for respellings (existing contract) but case-insensitive for terms', () => {
    const lower = validatePronunciationCoverage(
      [slide('s1', 'ACCRA is big.', ['akra'])],
      [entry('Accra', 'Akra')],
    );
    expect(leakErrors(lower)).toEqual([]);
    expect(findGuideTermsInScript('We visit ACCRA', [entry('Accra', 'Akra')])).toHaveLength(1);
  });

  it('handles respellings with hyphens, apostrophes and punctuation', () => {
    for (const resp of ["Kum-AH-see", "O'koh", 'a.b.c', 'C++', '(Ah-kra)']) {
      const leak = validatePronunciationCoverage(
        [slide('s1', 'Term here.', [`see ${resp} now`])],
        [entry('Term', resp)],
      );
      expect(leakErrors(leak), resp).toHaveLength(1);
    }
    // hyphen-prefixed superstring is a different word → no leak for plain "Kum"
    const sub = validatePronunciationCoverage(
      [slide('s1', 'Term here.', ['Kumasi'])],
      [entry('Term', 'Kum')],
    );
    expect(leakErrors(sub)).toEqual([]);
  });

  it('treats Ghanaian-language and accented letters as letters at boundaries', () => {
    // ɔ/ɛ/ŋ are \W for ASCII \b; they must still count as word characters.
    const cases: Array<[string, string, string, boolean]> = [
      ['Ɔkɔmfo', 'Oh-kom-fo', 'Say Oh-kom-fo', true],
      ['Ɔkɔmfo', 'Ɔkɔm', 'Ɔkɔmfo Anokye', false], // prefix of a longer Twi word
      ['Aŋlɔ', 'Ahng-lo', 'The Ahng-lo people', true],
      ['café', 'ka-FAY', 'ka-FAY', true],
      ['café', 'caf', 'café', false], // "caf" must not match inside "café"
      ['Nzema', 'Nzé', 'Nzéma', false],
    ];
    for (const [term, resp, screen, shouldLeak] of cases) {
      const r = validatePronunciationCoverage([slide('s1', 'x', [screen])], [entry(term, resp)]);
      expect(leakErrors(r).length > 0, `${term}/${resp}/${screen}`).toBe(shouldLeak);
    }
  });

  it('matches and replaces terms that begin or end with non-ASCII letters', () => {
    const g = [entry('Ɔkɔmfo', 'Oh-kom-fo'), entry('Aŋlɔ', 'Ahng-lo')];
    expect(findGuideTermsInScript('Ɔkɔmfo spoke. Aŋlɔ too.', g)).toHaveLength(2);
    expect(buildTtsText('Ɔkɔmfo spoke. ɔkɔmfos? no. Aŋlɔ!', g)).toBe(
      'Oh-kom-fo spoke. ɔkɔmfos? no. Ahng-lo!',
    );
  });

  it('applies identical logic to narration script and on-screen text', () => {
    const g = [entry('Accra', 'Ah-kra')];
    const inScript = validatePronunciationCoverage([slide('s1', 'Accra Ah-kra')], g);
    const inScreen = validatePronunciationCoverage([slide('s1', 'Accra', ['Ah-kra'])], g);
    expect(leakErrors(inScript)).toHaveLength(1);
    expect(leakErrors(inScreen)).toHaveLength(1);
    for (const text of ['Ah-krasi', 'xAh-kra', 'Ah-kraɔ']) {
      const a = validatePronunciationCoverage([slide('s1', `Accra ${text}`)], g);
      const b = validatePronunciationCoverage([slide('s1', 'Accra', [text])], g);
      expect(leakErrors(a).length > 0, text).toBe(leakErrors(b).length > 0);
      expect(leakErrors(a), text).toEqual([]);
    }
  });
});
