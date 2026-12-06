import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

const listeners = vi.hoisted(() => new Set<(ev: any) => void>());
const stopMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/python-runner', () => ({
  onPythonStatus: (fn: (ev: any) => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  stopPython: () => stopMock(),
}));

import { PythonRuntimeStatusBanner } from './PythonRuntimeStatusBanner';

describe('P2A-060: PythonRuntimeStatusBanner learner loading & retry feedback', () => {
  it('displays downloading MB progress, retry feedback, and Cancel control calling stopPython()', () => {
    stopMock.mockClear();
    render(<PythonRuntimeStatusBanner isRunning={true} />);
    expect(screen.queryByTestId('python-runtime-status-banner')).not.toBeInTheDocument();

    act(() => {
      listeners.forEach((fn) =>
        fn({
          phase: 'downloading',
          bytesLoaded: 2_500_000,
          attempt: 1,
          message: 'Downloading Python runtime (2.4 MB)...',
        }),
      );
    });
    expect(screen.getByText(/Downloading Python runtime \(2\.4 MB\)/i)).toBeInTheDocument();

    act(() => {
      listeners.forEach((fn) =>
        fn({
          phase: 'retrying',
          attempt: 2,
          message: 'Retrying Python startup (using cached assets)...',
        }),
      );
    });
    expect(screen.getByText(/Retrying Python startup/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('python-runtime-status-banner')).not.toBeInTheDocument();
  });
});
