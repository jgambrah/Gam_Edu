import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ArtCodingStudio } from './ArtCodingStudio';

describe('ArtCodingStudio component (Step 5H)', () => {
  it('renders accessible controls, steps through commands, and switches visual-to-text tabs', () => {
    render(<ArtCodingStudio />);

    expect(screen.getByRole('region', { name: /Art and Turtle Creative Coding Studio/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Run/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Step/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reset/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export PNG/i })).toBeInTheDocument();

    // Step button updates accessible live status region
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    fireEvent.click(screen.getByRole('button', { name: /Step/i }));
    expect(screen.getByRole('status').textContent).toMatch(/Step 1\//i);

    // Visual-to-text correspondence toggles cleanly between Python and Pseudocode
    expect(screen.getByText(/import turtle/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Pseudocode$/i }));
    expect(screen.getByText(/Cambridge 0478 Pseudocode/i)).toBeInTheDocument();
  });

  it('allows adding a command block and filtering pilot projects by tier', () => {
    render(<ArtCodingStudio />);

    fireEvent.click(screen.getByRole('button', { name: /^JHS$/i }));
    expect(screen.getByText(/Hexagon Kente Tile/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Forward$/i }));
    expect(screen.getByText(/Program Blocks \(4\)/i)).toBeInTheDocument();
  });
});
