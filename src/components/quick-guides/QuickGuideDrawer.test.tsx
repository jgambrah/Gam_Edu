// @vitest-environment jsdom
import React, { useState } from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  QuickGuideButton,
  QuickGuideInfoButton,
  QuickGuideProvider,
} from './index';

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/reports/academics',
}));

vi.mock('@/context/role-context', () => ({
  useRole: () => ({
    role: 'Director',
    profile: { role: 'Director' },
    loading: false,
    setRole: vi.fn(),
    refreshRole: vi.fn(),
  }),
}));

function TestHarness({ role = 'Director' }: { role?: string }) {
  const [unsavedName, setUnsavedName] = useState('Kwame Mensah');
  const [unsavedRemark, setUnsavedRemark] = useState('Strong term performance');

  return (
    <QuickGuideProvider roleOverride={role} profileOverride={{ role }}>
      <div>
        <header>
          <h1>Master Sheet Test Page</h1>
          <QuickGuideButton moduleId="master-sheet" />
        </header>
        <main>
          <label>
            Student Name
            <input
              aria-label="Student Name"
              value={unsavedName}
              onChange={(e) => setUnsavedName(e.target.value)}
            />
          </label>
          <label>
            Remark
            <textarea
              aria-label="Remark"
              value={unsavedRemark}
              onChange={(e) => setUnsavedRemark(e.target.value)}
            />
          </label>
          <QuickGuideInfoButton
            moduleId="master-sheet"
            topicId="provisional-ranking"
            label="Provisional Ranking"
          />
          <QuickGuideInfoButton
            moduleId="report-card-manager"
            topicId="update-and-resign"
            label="Update and Re-Sign"
          />
        </main>
      </div>
    </QuickGuideProvider>
  );
}

describe('Contextual Quick Guide UI behaviour', () => {
  beforeEach(() => {
    cleanup();
  });

  it('starts collapsed by default and opens/closes cleanly while preserving unsaved form values', async () => {
    render(<TestHarness role="Director" />);

    expect(screen.queryByTestId('quick-guide-drawer')).toBeNull();
    const trigger = screen.getByTestId('quick-guide-trigger');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    // Edit unsaved form state before opening Quick Guide
    const nameInput = screen.getByLabelText('Student Name') as HTMLInputElement;
    const remarkArea = screen.getByLabelText('Remark') as HTMLTextAreaElement;
    fireEvent.change(nameInput, { target: { value: 'Ama Osei (Edited)' } });
    fireEvent.change(remarkArea, { target: { value: 'Unsaved draft remark' } });

    // Open Quick Guide
    fireEvent.click(trigger);
    await waitFor(() => {
      expect(screen.getByTestId('quick-guide-drawer')).toBeTruthy();
      expect(screen.getByTestId('quick-guide-topic-provisional-ranking')).toBeTruthy();
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Topics start collapsed until selected
    expect(screen.queryByTestId('quick-guide-topic-panel-provisional-ranking')).toBeNull();
    fireEvent.click(screen.getByTestId('quick-guide-topic-btn-provisional-ranking'));
    expect(screen.getByTestId('quick-guide-topic-panel-provisional-ranking')).toBeTruthy();

    // Search filters topics live
    const search = screen.getByTestId('quick-guide-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Export Excel' } });
    expect(screen.getByTestId('quick-guide-topic-exporting-and-printing-results')).toBeTruthy();
    expect(screen.queryByTestId('quick-guide-topic-provisional-ranking')).toBeNull();

    // Close via Escape key
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('quick-guide-drawer')).toBeNull();
    });

    // Unsaved form values are 100% preserved
    expect(nameInput.value).toBe('Ama Osei (Edited)');
    expect(remarkArea.value).toBe('Unsaved draft remark');
  });

  it('opens directly to a specific topic when clicking a context-sensitive info icon', async () => {
    render(<TestHarness role="Director" />);

    fireEvent.click(screen.getByTestId('quick-guide-info-provisional-ranking'));
    await waitFor(() => {
      expect(screen.getByTestId('quick-guide-drawer')).toBeTruthy();
      expect(screen.getByTestId('quick-guide-topic-panel-provisional-ranking')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('quick-guide-close'));
    await waitFor(() => {
      expect(screen.queryByTestId('quick-guide-drawer')).toBeNull();
    });
  });

  it('hides Director/Administrator-only topics when viewed by a Teacher', async () => {
    render(<TestHarness role="Teacher" />);

    fireEvent.click(screen.getByTestId('quick-guide-info-update-and-resign'));
    await waitFor(() => {
      expect(screen.getByTestId('quick-guide-drawer')).toBeTruthy();
      expect(screen.getByTestId('quick-guide-topic-remarks-and-promotions')).toBeTruthy();
    });

    // Teacher must NOT see admin-only publishing / update-and-resign / version-history topics
    expect(screen.queryByTestId('quick-guide-topic-update-and-resign')).toBeNull();
    expect(screen.queryByTestId('quick-guide-topic-publishing-reports')).toBeNull();
    expect(screen.queryByTestId('quick-guide-topic-version-history')).toBeNull();

    // Restricted topics must NOT surface through search either
    const search = screen.getByTestId('quick-guide-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Bulk Publish' } });
    expect(screen.queryByTestId('quick-guide-topic-publishing-reports')).toBeNull();
    fireEvent.change(search, { target: { value: 'Update & Re-Sign' } });
    expect(screen.queryByTestId('quick-guide-topic-update-and-resign')).toBeNull();
  });

  it('displays HoD role badge, toggles Expand all / Collapse all, and restores focus to trigger on Escape', async () => {
    render(
      <QuickGuideProvider
        roleOverride="Teacher"
        profileOverride={{ role: 'Teacher', designation: 'Head of Department' }}
      >
        <div>
          <QuickGuideButton moduleId="teacher-appraisal" />
        </div>
      </QuickGuideProvider>
    );

    const trigger = screen.getByTestId('quick-guide-trigger');
    trigger.focus();
    fireEvent.click(trigger);

    await waitFor(() => {
      expect(screen.getByTestId('quick-guide-drawer')).toBeTruthy();
      expect(screen.getByTestId('quick-guide-role-badge').textContent).toContain('Teacher · HoD');
      expect(screen.getByTestId('quick-guide-toggle-all')).toBeTruthy();
    });

    // HoD must NOT see Rubric Settings even via search
    const search = screen.getByTestId('quick-guide-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Save Versioned Rubric' } });
    expect(screen.queryByTestId('quick-guide-topic-configuring-rubrics')).toBeNull();

    // Clear search and test Expand all / Collapse all
    fireEvent.change(search, { target: { value: '' } });
    const toggleAll = screen.getByTestId('quick-guide-toggle-all');
    expect(toggleAll.textContent).toBe('Expand all');
    fireEvent.click(toggleAll);
    expect(toggleAll.textContent).toBe('Collapse all');
    expect(screen.getByTestId('quick-guide-topic-panel-scheduling-and-conducting')).toBeTruthy();

    fireEvent.click(toggleAll);
    expect(toggleAll.textContent).toBe('Expand all');

    // Escape closes drawer and restores focus to original trigger
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('quick-guide-drawer')).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });
});
