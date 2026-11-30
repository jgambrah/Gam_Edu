// @vitest-environment jsdom
/**
 * Found by the real-browser sweep: 8 of 13 pilot fixtures have no masteryCheck (and 4f no checkpoints), and the player
 * crashed to a blank page for them. Partial/legacy lesson JSON must render, not throw.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { NarratedLessonPlayer } from './NarratedLessonPlayer';
import { normalizeFixtureForPlayer } from '../../../tests/e2e/harness/normalize';

vi.mock('next/link', () => ({ default: ({ href, children }: any) => <a href={href}>{children}</a> }));

// The fixtures are partial lessons (no meta/askTeacherContext etc.). The harness normaliser fills the structural fields the
// player legitimately requires; the player itself must tolerate the absent masteryCheck/checkpoints (the defect found).
const fixture = (name: string) => normalizeFixtureForPlayer(JSON.parse(fs.readFileSync(path.resolve('public/preview-fixtures', name), 'utf8')));

describe('player with partial lesson JSON', () => {
  for (const name of ['step4e-atom-bond-pilot.json', 'step4f-geometry-pilot.json', 'step5c-measurement-lab-pilot.json', 'step5e-geometry-extensions-pilot.json']) {
    it(`renders ${name} (no masteryCheck${name.startsWith('step4f') ? ', no checkpoints' : ''}) without throwing`, () => {
      const lesson = fixture(name);
      window.history.replaceState({}, '', `/?slide=${lesson.slides[0].id}`);
      expect(() => render(<NarratedLessonPlayer lesson={lesson} />)).not.toThrow();
      expect(screen.getAllByText(lesson.slides[0].title).length).toBeGreaterThan(0);
    });
  }

  it('a lesson with no mastery items has no Mastery step in the navigation', () => {
    const lesson = fixture('step5c-measurement-lab-pilot.json');
    window.history.replaceState({}, '', `/?slide=${lesson.slides[0].id}`);
    const { container } = render(<NarratedLessonPlayer lesson={lesson} />);
    expect(container.textContent).not.toMatch(/0-Item Mastery/);
  });

  it('renders the Summary step cleanly when extensionActivity is omitted (Cambridge lessons)', () => {
    const lesson = fixture('step5c-measurement-lab-pilot.json');
    lesson.slides = [lesson.slides[0]];
    lesson.checkpoints = [];
    lesson.masteryCheck = { passMark: 0, items: [] };
    delete (lesson as { extensionActivity?: unknown }).extensionActivity;
    window.history.replaceState({}, '', `/?slide=${lesson.slides[0].id}`);
    render(<NarratedLessonPlayer lesson={lesson} />);
    const continueBtn = screen.getByRole('button', { name: /Continue/i });
    expect(() => fireEvent.click(continueBtn)).not.toThrow();
    expect(screen.getByText(/Well Done! Lesson Completed\./i)).toBeTruthy();
  });

  it('allows refreshing an assessment in place and retaking from Summary with a clean state', () => {
    const lesson = fixture('step5c-measurement-lab-pilot.json');
    lesson.slides = [lesson.slides[0]];
    lesson.checkpoints = [];
    lesson.masteryCheck = {
      passMark: 1,
      items: [
        {
          id: 'm1',
          type: 'mcq',
          indicatorId: 'I1',
          cognitiveLevel: 'understand',
          prompt: 'Which organ pumps blood around the body?',
          options: [
            { id: 'a', text: 'Heart' },
            { id: 'b', text: 'Lungs' },
          ],
          correctOptionId: 'a',
          explanation: 'The heart pumps blood.',
          onWrong: [{ optionId: 'b', hintText: 'Lungs exchange gases.', misconceptionTargeted: 'organs' }],
        },
      ],
    };
    delete (lesson as { extensionActivity?: unknown }).extensionActivity;
    window.history.replaceState({}, '', `/?slide=${lesson.slides[0].id}`);
    render(<NarratedLessonPlayer lesson={lesson} />);

    // Advance from Slide 1 to Mastery Check
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    expect(screen.getByText(/Score:\s*0\s*\/\s*1/i)).toBeTruthy();

    // Answer correctly -> Score becomes 1 / 1 and Refresh Assessment appears
    fireEvent.click(screen.getByRole('button', { name: /Heart/i }));
    expect(screen.getByText(/Score:\s*1\s*\/\s*1/i)).toBeTruthy();

    // Click Refresh Assessment -> Score resets to 0 / 1 cleanly
    fireEvent.click(screen.getByRole('button', { name: /Refresh Assessment/i }));
    expect(screen.getByText(/Score:\s*0\s*\/\s*1/i)).toBeTruthy();

    // Answer again and advance to Summary -> Retake Mastery Assessment resets & returns to Mastery Check
    fireEvent.click(screen.getByRole('button', { name: /Heart/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    expect(screen.getByText(/Well Done! Lesson Completed\./i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Retake Mastery Assessment/i }));
    expect(screen.getByText(/Score:\s*0\s*\/\s*1/i)).toBeTruthy();
  });

  it('renders illustration images inside tapDiagram assessments when svgCode is absent', () => {
    const lesson = fixture('step5c-measurement-lab-pilot.json');
    const slide = {
      ...lesson.slides[0],
      id: 'b03',
      visual: {
        type: 'illustration' as const,
        description: 'Rainforest food web',
        labels: ['Orangutan'],
        altText: 'Rainforest food web 3D illustration',
        imageUrl: 'images/b03.6cd72ee899b2.webp',
      },
    };
    lesson.slides = [slide];
    lesson.checkpoints = [];
    lesson.masteryCheck = {
      passMark: 1,
      items: [
        {
          id: 't1',
          type: 'tapDiagram',
          indicatorId: 'I2',
          cognitiveLevel: 'apply',
          prompt: 'In the rainforest web, tap the omnivore.',
          diagramSlideId: 'b03',
          hotspots: [{ id: 'orangutan', label: 'Orangutan', x: 500, y: 300, width: 180, height: 120 }],
          correctHotspotId: 'orangutan',
          explanation: 'The orangutan eats both plants and animals.',
        },
      ],
    };
    window.history.replaceState({}, '', '/?slide=b03');
    render(<NarratedLessonPlayer lesson={lesson} />);

    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    const img = screen.getByAltText('Rainforest food web 3D illustration') as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.src).toContain('b03.6cd72ee899b2.webp');

    fireEvent.click(screen.getByRole('button', { name: 'Orangutan' }));
    expect(screen.getByText(/Score:\s*1\s*\/\s*1/i)).toBeTruthy();
  });
});
