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
    fireEvent.click(screen.getByRole('button', { name: /Step/i }));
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

  it('Phase A: supports 9 guided projects (incl. Ghanaian Adinkra/Kente), Free Draw mode, prediction input, Debug Tip, and Active step highlight', () => {
    render(<ArtCodingStudio />);

    // Guided Projects mode shows 9 projects including the 3 Ghanaian-inspired geometric projects
    expect(screen.getByRole('button', { name: /Guided Projects \(9\)/i })).toBeInTheDocument();
    expect(screen.getByText(/Four-Way Symmetry Cross \(Ghanaian-Inspired\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Woven Geometric Tile Band \(Ghanaian-Inspired\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Golden Sunburst Geometric Rosette/i)).toBeInTheDocument();

    // Interactive prediction input & Debug Tip toggle
    const predInput = screen.getByLabelText(/My Prediction/i) as HTMLInputElement;
    fireEvent.change(predInput, { target: { value: 'It draws 3 sides and stays open.' } });
    expect(predInput.value).toBe('It draws 3 sides and stays open.');
    fireEvent.click(screen.getByRole('button', { name: /Debug Tip/i }));
    expect(screen.getByText(/check that Repeat runs 4 times/i)).toBeInTheDocument();

    // Step highlights active executing block
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    fireEvent.click(screen.getByRole('button', { name: /Step/i }));
    expect(screen.getByText(/^Active$/i)).toBeInTheDocument();

    // Free Draw mode + Rotated Square Rosette stamp
    fireEvent.click(screen.getByRole('button', { name: /Free Draw & Experiment/i }));
    expect(screen.getByText(/Free Draw Creative Telemetry/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Rotated Square Rosette/i }));
    expect(screen.getByRole('status').textContent).toMatch(/Rotated Square Rosette/i);
  });
});
