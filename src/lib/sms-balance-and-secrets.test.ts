import { describe, it, expect } from 'vitest';
import { parseArkeselBalanceResponse } from '@/lib/sms-balance';
import { isMaskedSecretPlaceholder } from '@/lib/school-secrets';

describe('SMS Balance Parser & Secret Placeholder Guard', () => {
  it('parses a valid Arkesel v2 balance-details response', () => {
    const res = parseArkeselBalanceResponse(
      200,
      '{"data":{"sms_balance":801,"main_balance":"GHS 1.45"},"status":"success"}',
      'SUNNYSIDE',
    );
    expect(res).toEqual({
      success: true,
      provider: 'arkesel',
      senderId: 'SUNNYSIDE',
      smsBalance: 801,
      mainBalance: 'GHS 1.45',
    });
  });

  it('surfaces a clear error when Arkesel returns 401 Invalid key', () => {
    const res = parseArkeselBalanceResponse(
      401,
      '{"message":"Invalid key","status":"error"}',
      'SUNNYSIDE',
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Invalid Arkesel API key/i);
  });

  it('handles empty or malformed provider responses safely', () => {
    expect(parseArkeselBalanceResponse(502, '').success).toBe(false);
    expect(parseArkeselBalanceResponse(500, '<html>error</html>').success).toBe(false);
  });

  it('blocks masked UI placeholder strings from overwriting real school secrets', () => {
    expect(isMaskedSecretPlaceholder('••••2834')).toBe(true);
    expect(isMaskedSecretPlaceholder('****2834')).toBe(true);
    expect(isMaskedSecretPlaceholder('Saved (••••aS1E) — leave blank to keep')).toBe(true);
    expect(isMaskedSecretPlaceholder('sk_live_9f8e7d6c5b4a3210')).toBe(false);
    expect(isMaskedSecretPlaceholder('R2FtRWR1U2FtcGxlS2V5MTIzNDU')).toBe(false);
    expect(isMaskedSecretPlaceholder('')).toBe(false);
  });
});
