export interface SignatureResolutionInput {
  schoolData?: Record<string, any> | null;
  schoolSettings?: Record<string, any> | null;
  existingReport?: Record<string, any> | null;
  profile?: Record<string, any> | null;
}

/**
 * Resolves the authoritative Head of School signature URL consistently across
 * Report Card Manager (compile, publish, bulk publish, Update & Re-Sign) and
 * the Signing Portal without silently overwriting an existing report signature
 * with null.
 */
export function resolveHeadmasterSignatureUrl(
  input: SignatureResolutionInput
): string | null {
  const candidates = [
    input.schoolData?.headmasterSignatureUrl,
    input.schoolData?.headmasterSignature,
    input.schoolSettings?.headmasterSignatureUrl,
    input.schoolSettings?.headmasterSignature,
    input.existingReport?.headmasterSignatureUrl,
    input.profile?.signatureUrl,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      return c.trim();
    }
  }
  return null;
}
