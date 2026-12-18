import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VisualExecutionInspector } from './VisualExecutionInspector';
import { runPseudocode } from '@/lib/pseudocode-runner';
import type { PredictionCheckpoint } from '@/lib/coding-platform/visual-execution';

describe('VisualExecutionInspector (Step 5H Phase B)', () => {
  const sampleCode = 'DECLARE A : INTEGER\nDECLARE B : INTEGER\nA <- 4\nB <- A * 3\nOUTPUT B';

  it('supports deterministic stepping, keyboard navigation, Updated badges, narration sync hook, and Low-Data table toggle', () => {
    const res = runPseudocode(sampleCode, '', { captureTrace: true });
    const trace = res.visualTrace!;
    const onNarrationSync = vi.fn();

    render(
      <VisualExecutionInspector
        sourceCode={sampleCode}
        trace={trace}
        onNarrationSync={onNarrationSync}
      />,
    );

    const root = screen.getByTestId('visual-execution-inspector');
    expect(root.getAttribute('data-trace-status')).toBe('complete');
    expect(root.getAttribute('data-trace-stale')).toBe('false');
    expect(root.getAttribute('data-mastery-eligible')).toBe('true');
    expect(onNarrationSync).toHaveBeenCalled();

    // Step forward via button and keyboard
    fireEvent.click(screen.getByRole('button', { name: /Step Forward/i }));
    expect(root.getAttribute('data-active-step')).toBe('1');
    fireEvent.keyDown(root, { key: 'ArrowRight' });
    expect(root.getAttribute('data-active-step')).toBe('2');
    // Updated badge present as explicit text (not colour-only)
    expect(screen.getAllByText('Updated').length).toBeGreaterThan(0);

    // Step back & Reset via keyboard
    fireEvent.keyDown(root, { key: 'ArrowLeft' });
    expect(root.getAttribute('data-active-step')).toBe('1');
    fireEvent.keyDown(root, { key: 'Home' });
    expect(root.getAttribute('data-active-step')).toBe('0');

    // Low-Data plain-text fallback table toggle
    fireEvent.click(screen.getByRole('button', { name: /Low-Data Table/i }));
    expect(screen.getByTestId('low-data-trace-table').textContent).toContain('Step | Line | Event');
  });

  it('marks stale trace on source edit and blocks mastery on truncated traces', () => {
    const res = runPseudocode(sampleCode, '', { captureTrace: true });
    const trace = res.visualTrace!;

    const { rerender } = render(<VisualExecutionInspector sourceCode={sampleCode} trace={trace} />);
    expect(screen.queryByTestId('stale-trace-banner')).toBeNull();

    // Edit source -> stale banner appears & mastery-eligible flips to false
    rerender(<VisualExecutionInspector sourceCode={sampleCode + '\nOUTPUT 99'} trace={trace} />);
    expect(screen.getByTestId('stale-trace-banner')).toBeInTheDocument();
    expect(screen.getByTestId('visual-execution-inspector').getAttribute('data-mastery-eligible')).toBe('false');

    // Truncated trace displays partial-trace banner & blocks mastery
    const truncRes = runPseudocode('X <- 1\nX <- 2\nX <- 3\nX <- 4', '', { captureTrace: true, maxTraceSteps: 2 });
    rerender(<VisualExecutionInspector sourceCode={'X <- 1\nX <- 2\nX <- 3\nX <- 4'} trace={truncRes.visualTrace!} />);
    expect(screen.getByTestId('partial-trace-banner')).toBeInTheDocument();
    expect(screen.getByTestId('visual-execution-inspector').getAttribute('data-mastery-eligible')).toBe('false');
  });

  it('enforces non-disclosing Predict-Next-State checkpoint in deduction mode and distinguishes guided vs independent prediction', () => {
    const res = runPseudocode(sampleCode, '', { captureTrace: true });
    const trace = res.visualTrace!;
    const cp: PredictionCheckpoint = {
      id: 'cp-b',
      targetStepIndex: 3,
      prompt: 'What will B equal after B <- A * 3?',
      expectedValue: '12',
      hint: 'Multiply A (4) by 3.',
    };

    render(<VisualExecutionInspector sourceCode={sampleCode} trace={trace} predictionCheckpoint={cp} />);

    // Advance to step 3 (targetStepIndex)
    const nextBtn = screen.getByRole('button', { name: /Step Forward/i });
    fireEvent.click(nextBtn);
    fireEvent.click(nextBtn);
    fireEvent.click(nextBtn);

    // Negative control: variables MUST be hidden before submission (zero premature disclosure)
    expect(screen.getByTestId('variables-hidden-for-prediction')).toBeInTheDocument();
    expect(screen.getByTestId('step-caption').textContent).not.toContain('12');

    // Negative control: wrong answer does not leak "12"
    const input = screen.getByLabelText(/Your prediction/i);
    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.click(screen.getByRole('button', { name: /Check Prediction/i }));
    const wrongRes = screen.getByTestId('prediction-result');
    expect(wrongRes.getAttribute('data-outcome-tier')).toBe('needs-work');
    expect(wrongRes.textContent).not.toContain('12');

    // PHASEB-C12-TIER: correct answer AFTER a wrong attempt is classified as guided-completion (after retry), NOT independent
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /Check Prediction/i }));
    expect(screen.getByTestId('prediction-result').getAttribute('data-outcome-tier')).toBe('guided-completion');
    expect(screen.queryByTestId('variables-hidden-for-prediction')).toBeNull();

    // CX03-03: Reset MUST NOT erase prior wrong attempts — Wrong -> Reset -> Correct remains guided-completion
    fireEvent.click(screen.getByRole('button', { name: /Reset to first step/i }));
    fireEvent.click(nextBtn);
    fireEvent.click(nextBtn);
    fireEvent.click(nextBtn);
    const afterResetInput = screen.getByLabelText(/Your prediction/i);
    fireEvent.change(afterResetInput, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /Check Prediction/i }));
    expect(screen.getByTestId('prediction-result').getAttribute('data-outcome-tier')).toBe('guided-completion');
    expect(screen.queryByTestId('variables-hidden-for-prediction')).toBeNull();
  });

  it('CX03-03 & CX03-02: awards independent-step-prediction on a genuinely fresh checkpoint and suspends checkpoint when source is modified', () => {
    const res = runPseudocode(sampleCode, '', { captureTrace: true });
    const trace = res.visualTrace!;
    const freshCp: PredictionCheckpoint = {
      id: 'cp-b-fresh-cx03',
      targetStepIndex: 3,
      prompt: 'What will B equal after B <- A * 3?',
      variableName: 'b',
      expectedValue: '12',
      hint: 'Multiply A (4) by 3.',
      expectedSourceHash: trace.sourceRevisionHash,
      expectedInputHash: trace.inputRevisionHash,
    };

    const { rerender } = render(
      <VisualExecutionInspector
        sourceCode={sampleCode}
        trace={trace}
        predictionCheckpoint={freshCp}
        assessmentScopeKey="test-lesson:fresh"
      />,
    );
    const root = screen.getByTestId('visual-execution-inspector');
    fireEvent.keyDown(root, { key: 'End' });
    fireEvent.change(screen.getByLabelText(/Your prediction/i), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /Check Prediction/i }));
    expect(screen.getByTestId('prediction-result').getAttribute('data-outcome-tier')).toBe('independent-step-prediction');

    // CX03-02: Modified source + rerun suspends starter checkpoint instead of crediting obsolete answer 12
    const editedCode = sampleCode.replace('A <- 4', 'A <- 10');
    const editedTrace = runPseudocode(editedCode, '', { captureTrace: true }).visualTrace!;
    rerender(
      <VisualExecutionInspector
        sourceCode={editedCode}
        trace={editedTrace}
        predictionCheckpoint={freshCp}
        assessmentScopeKey="test-lesson:fresh"
      />,
    );
    expect(screen.getByTestId('checkpoint-suspended-banner')).toBeInTheDocument();
    expect(screen.queryByTestId('prediction-checkpoint')).toBeNull();
  });

  it('DB4: blocks End key, Step Scrubber, and Low-Data Table from bypassing an unanswered deduction checkpoint from step 0', () => {
    const res = runPseudocode(sampleCode, '', { captureTrace: true });
    const trace = res.visualTrace!;
    const cp: PredictionCheckpoint = {
      id: 'cp-b-db4',
      targetStepIndex: 3,
      prompt: 'What will B equal after B <- A * 3?',
      expectedValue: '12',
      hint: 'Multiply A (4) by 3.',
    };

    render(<VisualExecutionInspector sourceCode={sampleCode} trace={trace} predictionCheckpoint={cp} />);
    const root = screen.getByTestId('visual-execution-inspector');
    expect(root.getAttribute('data-active-step')).toBe('0');

    // End key from step 0 must clamp to targetStepIndex (3) and NEVER expose 12
    fireEvent.keyDown(root, { key: 'End' });
    expect(root.getAttribute('data-active-step')).toBe('3');
    expect(screen.getByTestId('variables-hidden-for-prediction')).toBeInTheDocument();
    expect(screen.getByTestId('step-caption').textContent).not.toContain('12');

    // Scrubber attempt to jump past checkpoint (to last step) must stay clamped to 3
    const scrubber = screen.getByLabelText(/Scrub execution step/i) as HTMLInputElement;
    expect(Number(scrubber.max)).toBe(3);
    fireEvent.change(scrubber, { target: { value: String(trace.frames.length - 1) } });
    expect(root.getAttribute('data-active-step')).toBe('3');

    // Low-Data Table must redact locked checkpoint & hide all steps beyond it (no "12" leak)
    fireEvent.click(screen.getByRole('button', { name: /Low-Data Table/i }));
    expect(screen.getByTestId('low-data-trace-table').textContent).not.toContain('12');
  });
});
