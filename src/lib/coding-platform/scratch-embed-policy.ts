/**
 * P2A-061: Least-privilege Scratch / TurboWarp embed policy for Coding Club.
 *
 * Security controls:
 *  - Explicitly allows `fullscreen` (P2A-071) while denying camera, microphone, MIDI, geolocation, payment, and USB.
 *  - Applies a least-privilege iframe sandbox (`allow-scripts allow-same-origin` only; excludes
 *    `allow-top-navigation`, `allow-popups`, `allow-forms`, `allow-modals`, `allow-pointer-lock`).
 *  - Restricts students/minors to the curated allowlist (`CURATED_SCRATCH_PROJECTS`) in the UI so unmoderated
 *    third-party Scratch projects cannot be embedded by minors during normal classroom use.
 *  - Allows teacher/admin roles to preview teacher-reviewed Scratch project IDs.
 *
 * Authorization boundary note (P2A-071):
 *  - `canPreviewCustomScratchProject` and `resolveAllowedScratchEmbed` enforce a **client-side UI role gate**,
 *    NOT server-side authorization. Because TurboWarp embeds are public cross-origin URLs loaded directly by the
 *    browser, a technical user with DevTools could still open turbowarp.org in another tab; true server-side
 *    enforcement requires network/proxy policy or authenticated backend gating.
 */

export interface CuratedScratchProject {
  id: string;
  title: string;
  desc: string;
}

export const CURATED_SCRATCH_PROJECTS: readonly CuratedScratchProject[] = [
  { id: '60917032', title: 'Starter: Move & Jump', desc: 'Basic movement controls' },
  { id: '10128407', title: 'Starter: Draw & Paint', desc: 'Drawing with the pen tool' },
  { id: '1026256', title: 'Starter: Music Maker', desc: 'Play sounds and music' },
] as const;

const CURATED_IDS = new Set(CURATED_SCRATCH_PROJECTS.map((p) => p.id));

/**
 * Least-privilege iframe sandbox for TurboWarp embeds:
 * - `allow-scripts` + `allow-same-origin` are required for TurboWarp's WebGL/project-asset fetch.
 * - Intentionally omits `allow-top-navigation`, `allow-popups`, `allow-forms`, `allow-modals`, and `allow-pointer-lock`.
 */
export const SCRATCH_EMBED_SANDBOX = 'allow-scripts allow-same-origin';

/**
 * Explicitly enables `fullscreen` (P2A-071) while denying camera, microphone, MIDI, geolocation,
 * payment, and USB inside the TurboWarp embed.
 */
export const SCRATCH_EMBED_ALLOW =
  "fullscreen; camera 'none'; microphone 'none'; midi 'none'; geolocation 'none'; payment 'none'; usb 'none'";

const TEACHER_ADMIN_ROLES = new Set([
  'teacher',
  'admin',
  'administrator',
  'director',
  'superadmin',
  'super_admin',
]);

export function canPreviewCustomScratchProject(role: string | null | undefined): boolean {
  if (!role) return false;
  return TEACHER_ADMIN_ROLES.has(role.trim().toLowerCase());
}

/** Extracts a strictly numeric Scratch/TurboWarp project ID (3..12 digits) or returns null. */
export function extractScratchProjectId(text: string): string | null {
  const t = String(text || '').trim();
  if (/^\d{3,12}$/.test(t)) return t;
  const m = t.match(/^https:\/\/(?:www\.)?(?:scratch\.mit\.edu\/projects|turbowarp\.org)\/(\d{3,12})(?:\/.*)?$/i);
  return m ? m[1] : null;
}

export interface ScratchEmbedResolution {
  allowed: boolean;
  projectId: string | null;
  embedUrl: string | null;
  reason?: string;
}

/**
 * Resolves whether a requested Scratch project may be embedded for the caller's role.
 * Students/minors are restricted strictly to `CURATED_SCRATCH_PROJECTS` (or explicit teacher-approved IDs).
 */
export function resolveAllowedScratchEmbed(
  input: string,
  opts: { role?: string | null; teacherApprovedIds?: readonly string[] } = {},
): ScratchEmbedResolution {
  const id = extractScratchProjectId(input);
  if (!id) {
    return {
      allowed: false,
      projectId: null,
      embedUrl: null,
      reason: 'Enter a valid HTTPS Scratch/TurboWarp project link or numeric project ID.',
    };
  }

  const isCurated = CURATED_IDS.has(id);
  const isTeacherApproved = Array.isArray(opts.teacherApprovedIds) && opts.teacherApprovedIds.includes(id);

  if (isCurated || isTeacherApproved || canPreviewCustomScratchProject(opts.role)) {
    return {
      allowed: true,
      projectId: id,
      embedUrl: `https://turbowarp.org/${id}/embed`,
    };
  }

  return {
    allowed: false,
    projectId: null,
    embedUrl: null,
    reason: 'For student safety, only curated or teacher-approved Scratch projects can be embedded.',
  };
}
