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
  stopPython: (runId?: number) => stopMock(runId),
}));

import { PythonRuntimeStatusBanner } from './PythonRuntimeStatusBanner';

describe('P2A-060 / P2A-065: PythonRuntimeStatusBanner scoped loading, retry & cancel feedback', () => {
  it('filters unrelated runId status events and cancels ONLY its own runId', () => {
    stopMock.mockClear();
    render(<PythonRuntimeStatusBanner isRunning={true} runId={101} />);
    expect(screen.queryByTestId('python-runtime-status-banner')).not.toBeInTheDocument();

    // Unrelated runId=202 must be ignored by this banner
    act(() => {
      listeners.forEach((fn) =>
        fn({
          phase: 'downloading',
          bytesLoaded: 1_000_000,
          attempt: 1,
          runId: 202,
          message: 'Downloading Python runtime (1.0 MB)...',
        }),
      );
    });
    expect(screen.queryByTestId('python-runtime-status-banner')).not.toBeInTheDocument();

    // Owned runId=101 is displayed
    act(() => {
      listeners.forEach((fn) =>
        fn({
          phase: 'downloading',
          bytesLoaded: 2_500_000,
          attempt: 1,
          runId: 101,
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
          runId: 101,
          message: 'Retrying Python startup (using cached assets)...',
        }),
      );
    });
    expect(screen.getByText(/Retrying Python startup/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    // P2A-065: MUST pass exact owned runId (101), NEVER unscoped stopPython()
    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(stopMock).toHaveBeenCalledWith(101);
    expect(screen.queryByTestId('python-runtime-status-banner')).not.toBeInTheDocument();
  });
});
