// @vitest-environment jsdom
import React, { useState } from 'react';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ResilientPythonEditor from './ResilientPythonEditor';

function FakeMonacoEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <textarea
      data-testid="fake-monaco-surface"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function EditorHarness({
  initialCode = 'total = 0\nprint(total)',
  loadMonacoOverride,
}: {
  initialCode?: string;
  loadMonacoOverride: (vsPath: string, timeoutMs: number) => Promise<any>;
}) {
  const [code, setCode] = useState(initialCode);
  return (
    <div>
      <output data-testid="live-code">{code}</output>
      <ResilientPythonEditor
        value={code}
        onChange={setCode}
        loadTimeoutMs={250}
        loadMonacoOverride={loadMonacoOverride}
        monacoComponentOverride={FakeMonacoEditor}
      />
    </div>
  );
}

describe('C13-06 ResilientPythonEditor fallback, retry & code preservation', () => {
  beforeEach(() => {
    cleanup();
  });

  it('transitions to accessible textarea fallback on blocked/failed load, preserves edits, and recovers on retry', async () => {
    let attempts = 0;
    const loader = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('EDITOR_SCRIPT_LOAD_ERROR');
      }
      return { editor: {} };
    });

    render(<EditorHarness loadMonacoOverride={loader} />);

    await waitFor(() => {
      expect(screen.getByTestId('python-fallback-editor')).toBeTruthy();
      expect(screen.getByTestId('python-editor-fallback-banner')).toBeTruthy();
    });

    const textarea = screen.getByTestId('python-fallback-editor') as HTMLTextAreaElement;
    expect(textarea.value).toBe('total = 0\nprint(total)');

    // Edit code in fallback mode
    fireEvent.change(textarea, { target: { value: 'total = 15\nprint(total)' } });
    expect(screen.getByTestId('live-code').textContent).toBe('total = 15\nprint(total)');

    // Retry rich editor -> succeeds and preserves edits made in fallback mode
    fireEvent.click(screen.getByTestId('python-editor-retry'));
    await waitFor(() => {
      expect(screen.getByTestId('fake-monaco-surface')).toBeTruthy();
    });
    expect((screen.getByTestId('fake-monaco-surface') as HTMLTextAreaElement).value).toBe(
      'total = 15\nprint(total)',
    );
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('allows immediate manual switch to basic editor during slow loading without losing code', async () => {
    const neverResolvingLoader = vi.fn(() => new Promise(() => {}));
    render(<EditorHarness initialCode="print('hello')" loadMonacoOverride={neverResolvingLoader} />);

    expect(screen.getByTestId('python-editor-loading')).toBeTruthy();
    fireEvent.click(screen.getByTestId('python-editor-use-basic'));

    await waitFor(() => {
      expect(screen.getByTestId('python-fallback-editor')).toBeTruthy();
    });
    expect((screen.getByTestId('python-fallback-editor') as HTMLTextAreaElement).value).toBe(
      "print('hello')",
    );
  });
});
