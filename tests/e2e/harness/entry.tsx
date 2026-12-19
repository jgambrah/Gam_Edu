import React from 'react';
import { createRoot } from 'react-dom/client';
import { NarratedLessonPlayer } from '@/components/narrated-lessons/NarratedLessonPlayer';
import { VisualExecutionInspector } from '@/components/coding-platform/VisualExecutionInspector';
import { runPseudocode } from '@/lib/pseudocode-runner';
import type { PredictionCheckpoint } from '@/lib/coding-platform/visual-execution';
import { normalizeFixtureForPlayer } from './normalize';

// ?fixture=step5c-measurement-lab-pilot&slide=s03  (or ?mode=visual-execution for Phase B)
async function main() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'visual-execution') {
    const sampleCode = [
      'DECLARE Nums : ARRAY[1:3] OF INTEGER',
      'DECLARE Total : INTEGER',
      'Nums[1] <- 5',
      'Nums[2] <- 7',
      'Total <- Nums[1] + Nums[2]',
      'OUTPUT Total',
    ].join('\n');
    const runRes = runPseudocode(sampleCode, '', { captureTrace: true });
    const cp: PredictionCheckpoint = {
      id: 'e2e-cp-total',
      targetStepIndex: 4,
      prompt: 'What will Total equal after Total <- Nums[1] + Nums[2]?',
      expectedValue: '12',
      hint: 'Add Nums[1] (5) and Nums[2] (7).',
    };
    createRoot(document.getElementById('root')!).render(
      <div className="min-h-screen bg-slate-50 py-4">
        <div className="mx-auto max-w-5xl px-3">
          <VisualExecutionInspector
            sourceCode={sampleCode}
            trace={runRes.visualTrace ?? null}
            predictionCheckpoint={cp}
            title="Phase B Visual Execution Harness"
          />
        </div>
      </div>,
    );
    (window as any).__ready = true;
    return;
  }

  const fixture = params.get('fixture') || 'step5c-measurement-lab-pilot';
  const res = await fetch(`/preview-fixtures/${fixture}.json`);
  const lesson = normalizeFixtureForPlayer(await res.json());
  (window as any).__lesson = lesson;
  createRoot(document.getElementById('root')!).render(
    <div className="min-h-screen bg-slate-50 py-6">
      <div className="mx-auto max-w-4xl px-4">
        <NarratedLessonPlayer lesson={lesson} />
      </div>
    </div>,
  );
  (window as any).__ready = true;
}
main();
