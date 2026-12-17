export interface SMSBalanceResult {
  success: boolean;
  provider?: string;
  senderId?: string;
  smsBalance?: number;
  mainBalance?: string;
  unsupported?: boolean;
  error?: string;
}

/**
 * Parses Arkesel v2 `GET /api/v2/clients/balance-details` responses safely.
 * Example success body: `{"data":{"sms_balance":801,"main_balance":"GHS 1.45"},"status":"success"}`
 */
export function parseArkeselBalanceResponse(
  httpStatus: number,
  bodyText: string,
  senderId?: string,
): SMSBalanceResult {
  if (!bodyText || !bodyText.trim()) {
    return {
      success: false,
      provider: 'arkesel',
      senderId,
      error: `Empty response from Arkesel (HTTP ${httpStatus}).`,
    };
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return {
      success: false,
      provider: 'arkesel',
      senderId,
      error: `Unexpected response from Arkesel (HTTP ${httpStatus}).`,
    };
  }

  if (httpStatus === 401 || /invalid\s+key/i.test(String(parsed?.message || ''))) {
    return {
      success: false,
      provider: 'arkesel',
      senderId,
      error: 'Invalid Arkesel API key. Update it in School Profile → SMS Automation.',
    };
  }

  if (parsed?.status === 'success' && parsed?.data) {
    const rawBalance = Number(parsed.data.sms_balance);
    if (Number.isFinite(rawBalance)) {
      return {
        success: true,
        provider: 'arkesel',
        senderId,
        smsBalance: rawBalance,
        mainBalance: typeof parsed.data.main_balance === 'string' ? parsed.data.main_balance.trim() : undefined,
      };
    }
  }

  return {
    success: false,
    provider: 'arkesel',
    senderId,
    error: String(parsed?.message || `Unable to read SMS balance (HTTP ${httpStatus}).`),
  };
}
