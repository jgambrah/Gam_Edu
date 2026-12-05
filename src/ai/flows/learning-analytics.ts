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

/**
 * Authoritative server-side Learning Analytics diagnostic generator (P2A-039):
 * Charges exactly 10 credits ONCE via the atomic, idempotent credit ledger (`chargeCreditsIdempotent`),
 * marks the ledger entry completed on success, and refunds the exact ledger entry once on any AI failure.
 */
export async function generateLearningInsights(input: {
  classData: any[];
  schoolId: string;
  requestId?: string;
}) {
  await requireSignedInAction();
  const opId = (input.requestId && input.requestId.trim()) || crypto.randomUUID();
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

    if (!output) throw new Error('No insight generated');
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
