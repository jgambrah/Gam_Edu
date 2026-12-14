import { describe, expect, it } from 'vitest';
import { generateDeviceToken, hashDeviceToken } from './server';

describe('Smart School Bell — Security & Device Token Integrity', () => {
  it('generates high-entropy gbell_ device tokens and deterministic SHA-256 hashes', () => {
    const a = generateDeviceToken();
    const b = generateDeviceToken();

    expect(a.rawToken.startsWith('gbell_')).toBe(true);
    expect(a.rawToken.length).toBeGreaterThanOrEqual(32);
    expect(a.rawToken).not.toBe(b.rawToken);
    expect(a.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDeviceToken(a.rawToken)).toBe(a.tokenHash);
    expect(hashDeviceToken(a.rawToken)).not.toBe(b.tokenHash);
    // Plaintext token must never equal its stored hash
    expect(a.tokenHash).not.toContain(a.rawToken);
  });
});
