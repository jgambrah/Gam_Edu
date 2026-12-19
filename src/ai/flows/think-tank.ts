'use server';
import crypto from 'node:crypto';
import { requireSignedInAction } from '@/lib/session-guard';
import { ai } from '@/ai/genkit';
import { z } from 'zod';
import { chargeCreditsIdempotent } from '@/app/actions/credits';
import { markChargeCompleted, refundChargeOnce } from '@/lib/credits-server';

// --- VALIDATION HELPERS (P2A-019) ---
function assertBoundedInput(label: string, value: string, maxLen: number): string {
  const clean = String(value ?? '').trim();
  if (!clean || clean.length > maxLen) {
    throw new Error(`${label} must be between 1 and ${maxLen} characters.`);
  }
  return clean;
}

/**
 * Structural answer-integrity guard (P2A-019): ensures 4 distinct non-empty options and that
 * correctAnswer matches one of the 4 options verbatim. (Note: structural validation does not
 * guarantee factual accuracy of AI prose.)
 */
function normalizeValidatedChoiceItem<T extends { question: string; options: string[]; correctAnswer: string; explanation: string }>(
  item: T,
): T | null {
  const question = String(item.question ?? '').trim();
  const correctAnswer = String(item.correctAnswer ?? '').trim();
  const explanation = String(item.explanation ?? '').trim();
  const seen = new Set<string>();
  const distinctOptions: string[] = [];
  for (const raw of Array.isArray(item.options) ? item.options : []) {
    const opt = String(raw ?? '').trim();
    const key = opt.toLowerCase();
    if (opt && !seen.has(key)) {
      seen.add(key);
      distinctOptions.push(opt);
    }
  }
  if (!question || distinctOptions.length !== 4) return null;
  const matchedCorrect = distinctOptions.find((o) => o.toLowerCase() === correctAnswer.toLowerCase());
  if (!matchedCorrect) return null;
  return {
    ...item,
    question,
    options: distinctOptions,
    correctAnswer: matchedCorrect,
    explanation: explanation || 'Review the reasoning behind the correct option.',
  };
}

// --- HELPER TO PREVENT 500 CRASHES ---
async function callAi(prompt: string, schema: any) {
  try {
    const { output } = await ai.generate({
      model: 'googleai/gemini-3-flash-preview',
      prompt,
      output: { schema },
    });
    if (!output) throw new Error('AI returned no results.');
    return output;
  } catch (error: any) {
    console.error('GENKIT_ERROR:', error.message);
    throw new Error(error.message || 'AI failed to generate response');
  }
}

/**
 * Wraps a paid Think-Tank AI generation with atomic, idempotent ledger-backed credit accounting (P2A-036):
 * - Verifies school membership and available balance via `chargeCreditsIdempotent`.
 * - Marks the ledger entry completed ONLY after AI generation and structural validation succeed.
 * - Atomically refunds the exact ledger entry once via `refundChargeOnce` on any failure (never a blind increment).
 */
async function withLedgerCredits<T>(
  schoolId: string,
  cost: number,
  step: string,
  requestId: string | undefined,
  work: () => Promise<T>,
): Promise<T> {
  const opId = (requestId && requestId.trim()) || crypto.randomUUID();
  const charge = await chargeCreditsIdempotent(schoolId, cost, opId, step);
  if (!charge.success || !charge.key) {
    throw new Error(charge.error || 'Insufficient AI credits.');
  }
  try {
    const result = await work();
    await markChargeCompleted(schoolId, charge.key);
    return result;
  } catch (err) {
    await refundChargeOnce(schoolId, charge.key).catch((refundErr) => {
      console.error('LEDGER_REFUND_FAILED:', refundErr);
    });
    throw err;
  }
}

// --- ACTIONS ---

export async function generateDetectiveCase(input: { targetGroup: string; schoolId: string; requestId?: string }) {
  await requireSignedInAction();
  const targetGroup = assertBoundedInput('Target group', input.targetGroup, 60);

  const schema = z.object({
    scenario: z.string(),
    question: z.string(),
    caseType: z.string(),
    options: z.array(z.string()),
    correctAnswer: z.string(),
    explanation: z.string(),
  });

  const instruction =
    {
      'Novice (Basic 1-3)': "Activity: 'Fact vs Opinion'. Simple statements.",
      'Apprentice (Basic 4-6)': "Activity: 'Bias Hunter'.",
      'Scholar (JHS)': "Activity: 'Fake News Spotter'. Sensationalized headlines.",
      'Master (SHS)': "Activity: 'Fallacy Spotter'. Short arguments.",
    }[targetGroup] || 'General critical thinking exercise.';

  return withLedgerCredits(input.schoolId, 2, 'think-tank-detective', input.requestId, async () => {
    const output = await callAi(
      `Generate a Critical Thinking 'Detective Case'. ${instruction} Provide exactly 4 distinct options and ensure correctAnswer matches one of the 4 options verbatim. Output strictly JSON.`,
      schema,
    );
    const validated = normalizeValidatedChoiceItem(output);
    if (!validated) {
      throw new Error('AI returned an invalid detective case (must have 4 distinct options including the correct answer).');
    }
    return { ...validated, targetGroup };
  });
}

export async function generateDebateTopic(input: { targetGroup: string; schoolId: string; topic: string; requestId?: string }) {
  await requireSignedInAction();
  const targetGroup = assertBoundedInput('Target group', input.targetGroup, 60);
  const topic = assertBoundedInput('Debate topic', input.topic, 160);

  return withLedgerCredits(input.schoolId, 2, 'think-tank-debate', input.requestId, async () => {
    const schema = z.object({ topic: z.string(), context: z.string() });
    const prompt = `The user-provided topic is: "${topic}". Generate a brief, neutral, one-paragraph context for a debate on this topic. The output JSON should include the original topic and the new context.`;

    const output = await callAi(prompt, schema);

    if (output && output.topic.toLowerCase() !== topic.toLowerCase()) {
      output.topic = topic;
    }

    return { ...output, targetGroup };
  });
}

export async function generateTriviaQuiz(input: { targetGroup: string; category: string; schoolId: string; requestId?: string }) {
  await requireSignedInAction();
  const targetGroup = assertBoundedInput('Target group', input.targetGroup, 60);
  const category = assertBoundedInput('Category', input.category, 80);

  const schema = z.object({
    questions: z.array(
      z.object({
        question: z.string(),
        options: z.array(z.string()),
        correctAnswer: z.string(),
        explanation: z.string(),
      }),
    ),
  });

  return withLedgerCredits(input.schoolId, 2, 'think-tank-trivia', input.requestId, async () => {
    const output = await callAi(
      `Generate a 5-question multiple choice trivia quiz. Target level: ${targetGroup}. Category: ${category}. Each question MUST have exactly 4 distinct choices and correctAnswer MUST match one of those 4 choices verbatim. Return the list of questions. Output strictly JSON.`,
      schema,
    );
    const validQuestions = (Array.isArray(output?.questions) ? output.questions : [])
      .map((q: any) => normalizeValidatedChoiceItem(q))
      .filter((q: any): q is NonNullable<typeof q> => q !== null);

    // Require the full 5 valid questions; otherwise fail & refund the entire charge atomically (P2A-036).
    if (validQuestions.length < 5) {
      throw new Error('AI trivia output did not contain 5 structurally valid questions. Credits have been refunded.');
    }
    return { questions: validQuestions.slice(0, 5) };
  });
}
