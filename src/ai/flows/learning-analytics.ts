'use server';
import crypto from 'node:crypto';
import { requireSignedInAction } from '@/lib/session-guard';
import { ai } from '@/ai/genkit';
import { z } from 'zod';
import { chargeCreditsIdempotent } from '@/app/actions/credits';
import { markChargeCompleted, refundChargeOnce } from '@/lib/credits-server';

// Output: Structured Report
const AnalysisOutputSchema = z.object({
  atRiskStudents: z.array(
    z.object({
      studentName: z.string(),
      riskLevel: z.enum(['High', 'Medium']),
      reason: z.string(),
      intervention: z.string(),
    }),
  ),
  classTrends: z.string().describe('Summary of the correlation between attendance and grades'),
  teachingStrategy: z.string().describe('Specific advice for the teacher to improve results'),
});

const MAX_CLASS_DATA_ROWS = 500;

function isSubstantiveReport(output: z.infer<typeof AnalysisOutputSchema> | null | undefined): boolean {
  if (!output || typeof output !== 'object') return false;
  if (!Array.isArray(output.atRiskStudents)) return false;
  if (typeof output.classTrends !== 'string' || output.classTrends.trim().length === 0) return false;
  if (typeof output.teachingStrategy !== 'string' || output.teachingStrategy.trim().length === 0) return false;
  return true;
}

/**
 * Authoritative server-side Learning Analytics diagnostic generator (P2A-039):
 * - Requires a stable non-empty `requestId` so retries cannot silently double-charge.
 * - Bounds `classData` (1..500 rows) before debiting credits.
 * - Charges exactly 10 credits ONCE via the atomic, idempotent credit ledger (`chargeCreditsIdempotent`).
 * - Validates substantive AI output before calling `markChargeCompleted`; refunds once on any failure or empty output.
 */
export async function generateLearningInsights(input: {
  classData: any[];
  schoolId: string;
  requestId?: string;
}) {
  await requireSignedInAction();
  const opId = typeof input.requestId === 'string' ? input.requestId.trim() : '';
  if (!opId) {
    return {
      success: false,
      error: 'A valid requestId is required to prevent duplicate credit charges.',
    };
  }
  if (!Array.isArray(input.classData) || input.classData.length === 0 || input.classData.length > MAX_CLASS_DATA_ROWS) {
    return {
      success: false,
      error: `Class data must contain between 1 and ${MAX_CLASS_DATA_ROWS} student records.`,
    };
  }
  const charge = await chargeCreditsIdempotent(input.schoolId, 10, opId, 'learning-analytics-insights');
  if (!charge.success || !charge.key) {
    return { success: false, error: charge.error || 'Insufficient AI credits.' };
  }

  try {
    const prompt = `
      Act as an Expert Educational Data Scientist.
      Analyze the following performance data for a class of students in Ghana.
      
      DATA PROVIDED:
      ${JSON.stringify(input.classData)}

      GOALS:
      1. Identify students who are "At-Risk". 
         - Look for Low Grades (<50%).
         - Look for Low Attendance (<80%).
         - Look for "Silent Strugglers" (High Attendance but Low Grades).
         - Look for "Disengaged" (High Grades but Low Attendance).
      2. Analyze the Class Trend. Is attendance correlating with grades?
      3. Suggest a Teaching Strategy to fix the specific weaknesses found.

      Return the result in strict JSON format.
    `;

    const { output } = await ai.generate({
      model: 'googleai/gemini-3-flash-preview',
      prompt,
      output: { schema: AnalysisOutputSchema },
    });

    if (!isSubstantiveReport(output)) {
      throw new Error('AI returned an empty or incomplete learning analytics report.');
    }
    await markChargeCompleted(input.schoolId, charge.key);
    return { success: true, data: output };
  } catch (error: any) {
    await refundChargeOnce(input.schoolId, charge.key).catch((refundErr) => {
      console.error('ANALYTICS_LEDGER_REFUND_FAILED:', refundErr);
    });
    console.error('Analytics Error:', error);
    return { success: false, error: error.message || 'Failed to generate learning insights.' };
  }
}
