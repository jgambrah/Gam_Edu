import { describe, it, expect } from 'vitest';
import {
    canManageStaffSignature,
    isStaffSignatureManagerRole,
    MAX_SIGNATURE_BYTES,
    validateSignatureImageDataUrl,
} from '@/lib/staff-signature';

// Minimal valid 1x1 transparent PNG
const VALID_PNG_B64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const VALID_PNG_URL = `data:image/png;base64,${VALID_PNG_B64}`;

// Minimal JPEG magic-byte header (12+ bytes)
const VALID_JPEG_BUF = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const VALID_JPEG_URL = `data:image/jpeg;base64,${VALID_JPEG_BUF.toString('base64')}`;

// Minimal WebP magic-byte header (RIFF....WEBP)
const VALID_WEBP_BUF = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'binary');
const VALID_WEBP_URL = `data:image/webp;base64,${VALID_WEBP_BUF.toString('base64')}`;

describe('Staff Signature Management RBAC & Image Validation', () => {
    it('allows Director, Owner, and Administrator for staff in the same school', () => {
        for (const role of ['Director', 'Owner', 'Administrator', 'Admin', 'director', 'administrator']) {
            expect(isStaffSignatureManagerRole(role)).toBe(true);
            const res = canManageStaffSignature({
                callerRole: role,
                callerSchoolId: 'school-A',
                targetSchoolId: 'school-A',
            });
            expect(res.allowed).toBe(true);
        }
    });

    it('denies non-manager roles (Teacher, Principal, Registrar, Accountant, Parent, Student)', () => {
        for (const role of ['Teacher', 'Principal', 'Registrar', 'Admissions', 'Accountant', 'Parent', 'Student', '']) {
            expect(isStaffSignatureManagerRole(role)).toBe(false);
            const res = canManageStaffSignature({
                callerRole: role,
                callerSchoolId: 'school-A',
                targetSchoolId: 'school-A',
            });
            expect(res.allowed).toBe(false);
        }
    });

    it('strictly enforces tenant isolation (rejects cross-school Director/Administrator)', () => {
        const res = canManageStaffSignature({
            callerRole: 'Director',
            callerSchoolId: 'school-A',
            targetSchoolId: 'school-B',
        });
        expect(res.allowed).toBe(false);
        expect(res.reason).toMatch(/cross-school/i);
    });

    it('allows platform super admin when target has a valid schoolId', () => {
        expect(canManageStaffSignature({
            callerRole: '',
            callerSchoolId: '',
            targetSchoolId: 'school-A',
            isSuperAdmin: true,
        }).allowed).toBe(true);
        expect(canManageStaffSignature({
            callerRole: '',
            callerSchoolId: '',
            targetSchoolId: '',
            isSuperAdmin: true,
        }).allowed).toBe(false);
    });

    it('accepts valid PNG, JPEG, and WebP data URLs', () => {
        const png = validateSignatureImageDataUrl(VALID_PNG_URL);
        expect(png.valid).toBe(true);
        if (png.valid) {
            expect(png.mimeType).toBe('image/png');
            expect(png.extension).toBe('png');
        }

        const jpg = validateSignatureImageDataUrl(VALID_JPEG_URL);
        expect(jpg.valid).toBe(true);
        if (jpg.valid) expect(jpg.mimeType).toBe('image/jpeg');

        const webp = validateSignatureImageDataUrl(VALID_WEBP_URL);
        expect(webp.valid).toBe(true);
        if (webp.valid) expect(webp.mimeType).toBe('image/webp');
    });

    it('rejects SVG, HTML, spoofed PNG magic bytes, and oversized payloads', () => {
        const svgUrl = `data:image/svg+xml;base64,${Buffer.from('<svg onload=alert(1)></svg>').toString('base64')}`;
        expect(validateSignatureImageDataUrl(svgUrl).valid).toBe(false);

        const spoofedPng = `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`;
        expect(validateSignatureImageDataUrl(spoofedPng).valid).toBe(false);

        const oversizedBuf = Buffer.alloc(MAX_SIGNATURE_BYTES + 100);
        oversizedBuf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
        const oversizedUrl = `data:image/png;base64,${oversizedBuf.toString('base64')}`;
        expect(validateSignatureImageDataUrl(oversizedUrl).valid).toBe(false);
    });
});
