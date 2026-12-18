import { describe, expect, it } from 'vitest';
import { resolveHeadmasterSignatureUrl } from './report-card-signature';

describe('resolveHeadmasterSignatureUrl (QG-02)', () => {
  it('prefers schoolData.headmasterSignatureUrl first', () => {
    expect(
      resolveHeadmasterSignatureUrl({
        schoolData: { headmasterSignatureUrl: 'https://cdn.example/school.png' },
        schoolSettings: { headmasterSignatureUrl: 'https://cdn.example/settings.png' },
        existingReport: { headmasterSignatureUrl: 'https://cdn.example/report.png' },
        profile: { signatureUrl: 'https://cdn.example/profile.png' },
      })
    ).toBe('https://cdn.example/school.png');
  });

  it('falls back to schoolSettings and existingReport so Update & Re-Sign never wipes a saved signature', () => {
    expect(
      resolveHeadmasterSignatureUrl({
        schoolData: { headmasterSignatureUrl: null },
        schoolSettings: { headmasterSignature: 'https://cdn.example/settings-legacy.png' },
        existingReport: { headmasterSignatureUrl: 'https://cdn.example/report.png' },
      })
    ).toBe('https://cdn.example/settings-legacy.png');

    expect(
      resolveHeadmasterSignatureUrl({
        schoolData: {},
        schoolSettings: {},
        existingReport: { headmasterSignatureUrl: 'https://cdn.example/existing.png' },
      })
    ).toBe('https://cdn.example/existing.png');
  });

  it('returns null cleanly when no signature is configured anywhere', () => {
    expect(resolveHeadmasterSignatureUrl({ schoolData: {}, schoolSettings: {} })).toBeNull();
  });
});
