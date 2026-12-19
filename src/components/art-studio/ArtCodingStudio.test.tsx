import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ArtCodingStudio } from './ArtCodingStudio';

describe('ArtCodingStudio component (Step 5H-R1)', () => {
  it('P2A-002 & P2A-017: opens unmastered with explicit text check badges and resets cleanly', () => {
    render(<ArtCodingStudio />);

    expect(screen.getByRole('region', { name: /Art and Turtle Creative Coding Studio/i })).toBeInTheDocument();
    expect(screen.queryByText(/Challenge Mastered!/i)).not.toBeInTheDocument();
    expect(screen.getByText(/In Progress/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Not yet|Passed/i).length).toBeGreaterThan(0);

    // Reset shows explicit reset status (never "Challenge Mastered!")
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    expect(screen.getByText(/Reset — click Run to check/i)).toBeInTheDocument();

    // Step button updates accessible live status region
    fireEvent.click(screen.getByRole('button', { name: /^Step$/i }));
    expect(screen.getByRole('status').textContent).toMatch(/Step 1\//i);

    // Visual-to-text correspondence includes matching preamble
    expect(screen.getByText(/t\.pencolor\("#4F46E5"\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Pseudocode$/i }));
    expect(screen.getByText(/helper procedures/i)).toBeInTheDocument();
  });

  it('P2A-014 & P2A-015: supports typing negative numbers, adding inside Repeat, and Undo/Redo', () => {
    render(<ArtCodingStudio />);

    // Add a Go To block and type a negative X coordinate
    fireEvent.click(screen.getByRole('button', { name: /^Go To \(x,y\)$/i }));
    const xInput = screen.getByLabelText(/X coordinate for block 4/i) as HTMLInputElement;
    fireEvent.change(xInput, { target: { value: '-' } });
    expect(xInput.value).toBe('-');
    fireEvent.change(xInput, { target: { value: '-120' } });
    expect(xInput.value).toBe('-120');

    // Undo restores previous block count (3 blocks)
    fireEvent.click(screen.getByRole('button', { name: /Undo block edit/i }));
    fireEvent.click(screen.getByRole('button', { name: /Undo block edit/i }));
    expect(screen.getByText(/Program Blocks \(3\)/i)).toBeInTheDocument();

    // Add inside Repeat works cleanly
    const addInsideBtns = screen.getAllByRole('button', { name: /Add Forward inside Repeat/i });
    fireEvent.click(addInsideBtns[0]);
    expect(screen.getByLabelText(/Forward steps for block 3/i)).toBeInTheDocument();
  });

  it('P2A-043: Skip to Run controls is a focusable button that moves programmatic focus to #art-studio-run-controls (tabindex=-1)', () => {
    render(<ArtCodingStudio />);

    const skipBtn = screen.getByRole('button', { name: /Skip to Run controls/i });
    expect(skipBtn.tagName).toBe('BUTTON');
    const target = document.getElementById('art-studio-run-controls');
    expect(target).not.toBeNull();
    expect(target?.getAttribute('tabindex')).toBe('-1');

    fireEvent.click(skipBtn);
    expect(document.activeElement).toBe(target);
  });

  it('Phase A: supports 9 guided projects, Goals/Prereqs, Worked Example, Progressive Hints (1-3), Free Draw, and Active step highlight', () => {
    render(<ArtCodingStudio />);

    // Guided Projects mode shows 9 projects with accurate geometric titles
    expect(screen.getByRole('button', { name: /Guided Projects \(9\)/i })).toBeInTheDocument();
    expect(screen.getByText(/Four-Way Cross Pattern/i)).toBeInTheDocument();
    expect(screen.getByText(/Woven Geometric Tile Band/i)).toBeInTheDocument();
    expect(screen.getByText(/Golden Sunburst Rosette/i)).toBeInTheDocument();

    // Interactive prediction input, Goals & Prereqs, Worked Example, Progressive Hints, Debug Tip
    const predInput = screen.getByLabelText(/My Prediction/i) as HTMLInputElement;
    fireEvent.change(predInput, { target: { value: 'It draws 3 sides and stays open.' } });
    expect(predInput.value).toBe('It draws 3 sides and stays open.');

    fireEvent.click(screen.getByRole('button', { name: /Goals & Prereqs/i }));
    expect(screen.getByText(/Learning Objectives/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Worked Example/i }));
    expect(screen.getByText(/Worked Example \(Distinct from Challenge\)/i)).toBeInTheDocument();

    // Progressive hints reveal 1 -> 2 -> 3 on demand (never spoiled upfront)
    expect(screen.queryByText(/Progressive Hints/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Show Hint \(1\/3\)/i }));
    expect(screen.getByText(/Progressive Hints \(1 of 3\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next Hint \(2\/3\)/i }));
    expect(screen.getByText(/Progressive Hints \(2 of 3\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Debug Tip/i }));
    expect(screen.getByText(/check your Repeat count/i)).toBeInTheDocument();
    expect(screen.getByText(/Independent Creative Challenge:/i)).toBeInTheDocument();

    // Step highlights active executing block
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Step$/i }));
    expect(screen.getByText(/^Active$/i)).toBeInTheDocument();

    // Free Draw mode + Rotated Square Rosette stamp
    fireEvent.click(screen.getByRole('button', { name: /Free Draw & Experiment/i }));
    expect(screen.getByText(/Free Draw Creative Telemetry/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Rotated Square Rosette/i }));
    expect(screen.getByRole('status').textContent).toMatch(/Rotated Square Rosette/i);
  });

  it('P2A-078, P2A-081 & D14b: enforces 6-tier mastery terminology, persists concept attempts/disclosure across project switches, bounds reassessment, and awards Independent Mastery only on Conceptual + Transfer', () => {
    const { container } = render(<ArtCodingStudio />);

    // 1. Solve P1 main guided build without Hint 3 -> Guided Practice Completed (NEVER Independent Mastery alone!)
    const repeatInput = screen.getByLabelText(/Repeat count for block 3/i) as HTMLInputElement;
    fireEvent.change(repeatInput, { target: { value: '4' } });
    expect(screen.getByText(/Guided Practice Completed/i)).toBeInTheDocument();
    expect(screen.queryByText(/Independent Mastery/i)).not.toBeInTheDocument();
    expect(container.querySelector('[data-independent-mastery]')?.getAttribute('data-independent-mastery')).toBe('false');

    // Layer A construction alone MUST NOT award conceptual or transfer mastery
    expect(container.querySelector('[data-conceptual-status]')?.getAttribute('data-conceptual-status')).toBe('unanswered');
    expect(container.querySelector('[data-transfer-status]')?.getAttribute('data-transfer-status')).toBe('in-progress');

    // Wrong conceptual answer (1st try) -> not-yet
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[0]);
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    expect(container.querySelector('[data-conceptual-status]')?.getAttribute('data-conceptual-status')).toBe('not-yet');

    // Correct conceptual answer (2nd try, index 2) -> Concept Understood (still NOT Independent Mastery without Transfer!)
    fireEvent.click(radios[2]);
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    expect(container.querySelector('[data-conceptual-status]')?.getAttribute('data-conceptual-status')).toBe('concept-understood');
    expect(screen.getByText(/Concept Understood/i)).toBeInTheDocument();
    expect(container.querySelector('[data-independent-mastery]')?.getAttribute('data-independent-mastery')).toBe('false');

    // Reveal Hint 3, Restore Starter, solve again -> Assisted Completion (persists across Restore Starter)
    fireEvent.click(screen.getByRole('button', { name: /Restore Starter/i }));
    fireEvent.click(screen.getByRole('button', { name: /Show Hint \(1\/3\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next Hint \(2\/3\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next Hint \(3\/3\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Restore Starter/i }));
    fireEvent.change(screen.getByLabelText(/Repeat count for block 3/i), { target: { value: '4' } });
    expect(screen.getByText(/Assisted Completion/i)).toBeInTheDocument();
    expect(screen.queryByText(/Guided Practice Completed/i)).not.toBeInTheDocument();

    // Enter Transfer Mode -> Hints/Debug/Worked Example hidden; solving Transfer + Concept Understood awards Independent Mastery!
    fireEvent.click(screen.getByRole('button', { name: /Try Bonus Challenge/i }));
    expect(screen.queryByRole('button', { name: /Show Hint/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Debug Tip/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Worked Example/i })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Repeat count for block 3/i), { target: { value: '2' } });
    expect(container.querySelector('[data-transfer-status]')?.getAttribute('data-transfer-status')).toBe('independent-transfer');
    expect(container.querySelector('[data-independent-mastery]')?.getAttribute('data-independent-mastery')).toBe('true');
    expect(screen.getByText(/^Independent Mastery$/i)).toBeInTheDocument();

    // 2. D14b Project-Switch Exploit Reproduction Test:
    // On P2, fail 2 conceptual attempts -> switch to P3 -> return to P2 -> attempts & disclosure MUST persist!
    fireEvent.click(screen.getByRole('button', { name: /Two-Colour Triangle Pennant/i }));
    const p2Radios = screen.getAllByRole('radio');
    fireEvent.click(p2Radios[0]); // wrong 1
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    fireEvent.click(p2Radios[2]); // wrong 2 -> explanation immediately disclosed!
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    expect(container.querySelector('[data-concept-assisted-history]')?.getAttribute('data-concept-assisted-history')).toBe('true');

    // Switch away to P3 and immediately back to P2
    fireEvent.click(screen.getByRole('button', { name: /Four-Way Cross Pattern/i }));
    fireEvent.click(screen.getByRole('button', { name: /Two-Colour Triangle Pennant/i }));
    // Disclosure & attempt exhaustion MUST still be active (cannot select correct answer for Concept Understood)
    expect(container.querySelector('[data-concept-assisted-history]')?.getAttribute('data-concept-assisted-history')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Review & Try Again/i }));
    const p2RadiosAfter = screen.getAllByRole('radio');
    fireEvent.click(p2RadiosAfter[1]); // correct after disclosure
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    expect(container.querySelector('[data-conceptual-status]')?.getAttribute('data-conceptual-status')).toBe('assisted-review');
    expect(screen.getByText(/Assisted Review/i)).toBeInTheDocument();

    // 3. Legitimate Mastery Recovery via Fresh Concept Check -> Reassessment Passed (retains assisted history)
    fireEvent.click(screen.getByRole('button', { name: /Try Fresh Concept Check/i }));
    expect(container.querySelector('[data-concept-mode]')?.getAttribute('data-concept-mode')).toBe('reassessment');
    const p2ReRadios = screen.getAllByRole('radio');
    fireEvent.click(p2ReRadios[1]); // correct on P2 reassessmentCheck
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    expect(container.querySelector('[data-conceptual-status]')?.getAttribute('data-conceptual-status')).toBe('reassessment-passed');
    expect(screen.getByText(/Reassessment Passed/i)).toBeInTheDocument();
    expect(container.querySelector('[data-concept-assisted-history]')?.getAttribute('data-concept-assisted-history')).toBe('true');

    // 4. Reassessment Attempt Exhaustion + Project Switch Persistence (P3):
    fireEvent.click(screen.getByRole('button', { name: /Four-Way Cross Pattern/i }));
    const p3Radios = screen.getAllByRole('radio');
    fireEvent.click(p3Radios[0]);
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    fireEvent.click(p3Radios[1]);
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    fireEvent.click(screen.getByRole('button', { name: /Try Fresh Concept Check/i }));
    const p3ReRadios = screen.getAllByRole('radio');
    fireEvent.click(p3ReRadios[0]); // wrong 1 on reassessment
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    fireEvent.click(p3ReRadios[1]); // wrong 2 on reassessment -> reassessment disclosed!
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    // Switch to P1 and back to P3 -> reassessment exhaustion MUST persist!
    fireEvent.click(screen.getByRole('button', { name: /Square Garden Path/i }));
    fireEvent.click(screen.getByRole('button', { name: /Four-Way Cross Pattern/i }));
    expect(container.querySelector('[data-concept-mode]')?.getAttribute('data-concept-mode')).toBe('reassessment');
    fireEvent.click(screen.getByRole('button', { name: /Review & Try Again/i }));
    fireEvent.click(screen.getAllByRole('radio')[2]); // correct on P3 reassessment after disclosure
    fireEvent.click(screen.getByRole('button', { name: /Check Answer/i }));
    expect(container.querySelector('[data-conceptual-status]')?.getAttribute('data-conceptual-status')).toBe('assisted-review');
  });

  it('P2A-087 Option A: Project 4 requires mastering both Pen Up check and dedicated Python loop correspondence check', () => {
    const { container } = render(<ArtCodingStudio />);
    fireEvent.click(screen.getByRole('button', { name: /Regular Hexagon Tile/i }));

    const primaryCard = container.querySelector('[data-conceptual-status]:not([data-concept-check-id])')!;
    const loopCard = container.querySelector('[data-concept-check-id="python-loop-correspondence"]')!;
    expect(primaryCard).toBeTruthy();
    expect(loopCard).toBeTruthy();
    expect(primaryCard.getAttribute('data-conceptual-status')).toBe('unanswered');
    expect(loopCard.getAttribute('data-conceptual-status')).toBe('unanswered');

    // Pass primary Pen Up check only
    const primaryRadios = primaryCard.querySelectorAll('input[type="radio"]');
    fireEvent.click(primaryRadios[0]);
    const checkButtons = screen.getAllByRole('button', { name: /^Check Answer$/i });
    fireEvent.click(checkButtons[0]);
    expect(primaryCard.getAttribute('data-conceptual-status')).toBe('concept-understood');
    // Negative control: secondary Python loop check remains unanswered & independent mastery is still false
    expect(loopCard.getAttribute('data-conceptual-status')).toBe('unanswered');
    expect(primaryCard.getAttribute('data-independent-mastery')).toBe('false');

    // Negative control: wrong answer on Python loop check returns not-yet
    const loopRadios = loopCard.querySelectorAll('input[type="radio"]');
    fireEvent.click(loopRadios[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^Check Answer$/i })[1]);
    expect(loopCard.getAttribute('data-conceptual-status')).toBe('not-yet');

    // Positive control: correct answer on Python loop check passes it
    fireEvent.click(loopRadios[1]);
    fireEvent.click(screen.getAllByRole('button', { name: /^Check Answer$/i })[1]);
    expect(loopCard.getAttribute('data-conceptual-status')).toBe('concept-understood');
  });
});
