import { describe, expect, it } from 'vitest';
import {
  CURATED_SCRATCH_PROJECTS,
  SCRATCH_EMBED_ALLOW,
  SCRATCH_EMBED_SANDBOX,
  canPreviewCustomScratchProject,
  extractScratchProjectId,
  resolveAllowedScratchEmbed,
} from './scratch-embed-policy';

describe('P2A-061: Scratch / TurboWarp embed security policy', () => {
  it('restores fullscreen safely (P2A-071) while explicitly denying camera, microphone, MIDI, geolocation, payment, and USB', () => {
    expect(SCRATCH_EMBED_ALLOW).toContain('fullscreen');
    expect(SCRATCH_EMBED_ALLOW).toContain("camera 'none'");
    expect(SCRATCH_EMBED_ALLOW).toContain("microphone 'none'");
    expect(SCRATCH_EMBED_ALLOW).toContain("midi 'none'");
    expect(SCRATCH_EMBED_ALLOW).toContain("geolocation 'none'");
    expect(SCRATCH_EMBED_ALLOW).toContain("payment 'none'");
    expect(SCRATCH_EMBED_ALLOW).toContain("usb 'none'");
    expect(SCRATCH_EMBED_ALLOW).not.toMatch(/camera;|microphone;|midi;|geolocation;|payment;|usb;/);
  });

  it('uses a least-privilege iframe sandbox excluding top-navigation, popups, forms, and modals', () => {
    expect(SCRATCH_EMBED_SANDBOX).toContain('allow-scripts');
    expect(SCRATCH_EMBED_SANDBOX).toContain('allow-same-origin');
    expect(SCRATCH_EMBED_SANDBOX).not.toContain('allow-top-navigation');
    expect(SCRATCH_EMBED_SANDBOX).not.toContain('allow-popups');
    expect(SCRATCH_EMBED_SANDBOX).not.toContain('allow-forms');
    expect(SCRATCH_EMBED_SANDBOX).not.toContain('allow-modals');
  });

  it('allows students/minors to embed curated projects ONLY and blocks arbitrary unmoderated IDs', () => {
    const curatedId = CURATED_SCRATCH_PROJECTS[0].id;
    const okCurated = resolveAllowedScratchEmbed(curatedId, { role: 'Student' });
    expect(okCurated.allowed).toBe(true);
    expect(okCurated.embedUrl).toBe(`https://turbowarp.org/${curatedId}/embed`);

    const blocked = resolveAllowedScratchEmbed('99999999', { role: 'Student' });
    expect(blocked.allowed).toBe(false);
    expect(blocked.embedUrl).toBeNull();
    expect(blocked.reason).toMatch(/curated or teacher-approved/i);

    const blockedAnon = resolveAllowedScratchEmbed('https://scratch.mit.edu/projects/99999999/', { role: null });
    expect(blockedAnon.allowed).toBe(false);
  });

  it('allows teachers/admins (or explicit teacherApprovedIds) to preview valid HTTPS Scratch/TurboWarp IDs while rejecting unsafe URLs', () => {
    expect(canPreviewCustomScratchProject('Teacher')).toBe(true);
    expect(canPreviewCustomScratchProject('Admin')).toBe(true);
    expect(canPreviewCustomScratchProject('Student')).toBe(false);

    const teacherOk = resolveAllowedScratchEmbed('https://scratch.mit.edu/projects/12345678/', { role: 'Teacher' });
    expect(teacherOk.allowed).toBe(true);
    expect(teacherOk.projectId).toBe('12345678');

    const approvedForStudent = resolveAllowedScratchEmbed('12345678', {
      role: 'Student',
      teacherApprovedIds: ['12345678'],
    });
    expect(approvedForStudent.allowed).toBe(true);

    // Reject non-HTTPS, javascript:, and non-Scratch URLs even for teachers
    expect(extractScratchProjectId('javascript:alert(1)')).toBeNull();
    expect(extractScratchProjectId('http://scratch.mit.edu/projects/12345678')).toBeNull();
    expect(extractScratchProjectId('https://evil.example/projects/12345678')).toBeNull();
  });
});
