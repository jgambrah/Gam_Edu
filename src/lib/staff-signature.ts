import { stripPaperBackgroundFromImageData } from '@/lib/signature-cleanup';

export const MAX_SIGNATURE_BYTES = 750 * 1024; // 750 KB decoded ceiling (keeps Firestore doc safely < 1 MB)
export const MAX_SIGNATURE_DATA_URL_LENGTH = 1_100_000;

const ALLOWED_MANAGER_ROLES = new Set(['director', 'owner', 'administrator', 'admin']);

export function isStaffSignatureManagerRole(role?: string | null): boolean {
    if (!role) return false;
    return ALLOWED_MANAGER_ROLES.has(String(role).trim().toLowerCase());
}

export function canManageStaffSignature(params: {
    callerRole?: string | null;
    callerSchoolId?: string | null;
    targetSchoolId?: string | null;
    isSuperAdmin?: boolean;
}): { allowed: boolean; reason?: string } {
    if (params.isSuperAdmin) {
        if (!String(params.targetSchoolId || '').trim()) {
            return { allowed: false, reason: 'Target staff member has no assigned schoolId.' };
        }
        return { allowed: true };
    }

    const callerSchool = String(params.callerSchoolId || '').trim();
    const targetSchool = String(params.targetSchoolId || '').trim();

    if (!isStaffSignatureManagerRole(params.callerRole)) {
        return {
            allowed: false,
            reason: 'Only a school Director, Owner, or Administrator can upload or manage staff signatures.',
        };
    }
    if (!callerSchool || !targetSchool) {
        return { allowed: false, reason: 'School membership could not be verified.' };
    }
    if (callerSchool !== targetSchool) {
        return {
            allowed: false,
            reason: 'Cross-school access denied: you can only manage signatures for staff in your own school.',
        };
    }
    return { allowed: true };
}

export interface ValidatedSignatureImage {
    valid: true;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    extension: 'png' | 'jpg' | 'webp';
    buffer: Buffer;
    dataUrl: string;
    byteLength: number;
}

export interface InvalidSignatureImage {
    valid: false;
    error: string;
}

/**
 * Strictly validates a Base64 signature image data URL:
 * - Only accepts PNG, JPEG, or WebP (explicitly rejects SVG, HTML, scripts, PDFs).
 * - Enforces decoded byte size <= 750 KB.
 * - Verifies binary file magic bytes match the declared image format.
 */
export function validateSignatureImageDataUrl(
    dataUrl: unknown
): ValidatedSignatureImage | InvalidSignatureImage {
    if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
        return { valid: false, error: 'Signature image data is required.' };
    }
    const trimmed = dataUrl.trim();
    if (trimmed.length > MAX_SIGNATURE_DATA_URL_LENGTH) {
        return { valid: false, error: 'Signature image is too large (max 750 KB).' };
    }

    const match = trimmed.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i);
    if (!match) {
        return {
            valid: false,
            error: 'Unsupported file format. Please upload a PNG, JPG, or WebP signature image.',
        };
    }

    const declaredMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : (match[1].toLowerCase() as 'image/png' | 'image/jpeg' | 'image/webp');
    const b64Payload = match[2].replace(/[\r\n]/g, '');
    const buffer = Buffer.from(b64Payload, 'base64');

    if (buffer.length < 12) {
        return { valid: false, error: 'Signature image file is empty or corrupted.' };
    }
    if (buffer.length > MAX_SIGNATURE_BYTES) {
        return { valid: false, error: 'Signature image exceeds the 750 KB limit.' };
    }

    // Verify magic bytes
    const isPng =
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a;
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isWebp =
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP';

    if (declaredMime === 'image/png' && !isPng) {
        return { valid: false, error: 'Invalid PNG signature image.' };
    }
    if (declaredMime === 'image/jpeg' && !isJpeg) {
        return { valid: false, error: 'Invalid JPEG signature image.' };
    }
    if (declaredMime === 'image/webp' && !isWebp) {
        return { valid: false, error: 'Invalid WebP signature image.' };
    }

    const extension = declaredMime === 'image/png' ? 'png' : declaredMime === 'image/jpeg' ? 'jpg' : 'webp';
    return {
        valid: true,
        mimeType: declaredMime,
        extension,
        buffer,
        dataUrl: `data:${declaredMime};base64,${b64Payload}`,
        byteLength: buffer.length,
    };
}

/**
 * Browser-side helper: resizes & compresses any uploaded signature photo (even 5 MB phone photos)
 * into a crisp PNG data URL (max 600x240, typically 15-60 KB) and Blob so uploads never fail the 1 MB cap.
 */
export async function compressSignatureImageFile(
    file: File,
    maxWidth = 600,
    maxHeight = 240
): Promise<{ dataUrl: string; blob: Blob }> {
    if (!file || !file.type.startsWith('image/') || file.type === 'image/svg+xml') {
        throw new Error('Please choose a valid PNG, JPG, or WebP image file.');
    }

    const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read the selected image file.'));
        reader.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
        el.src = rawDataUrl;
    });

    const scale = Math.min(1, maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('Canvas 2D context unavailable.');
    }
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    // Strip photographed grey/white paper backgrounds to clean transparent ink and auto-crop whitespace
    const imageData = ctx.getImageData(0, 0, width, height);
    const bounds = stripPaperBackgroundFromImageData(imageData.data, width, height);
    ctx.putImageData(imageData, 0, 0);

    let outputCanvas = canvas;
    if (bounds.hasInk) {
        const pad = 8;
        const sx = Math.max(0, bounds.minX - pad);
        const sy = Math.max(0, bounds.minY - pad);
        const sw = Math.min(width - sx, bounds.maxX - bounds.minX + 1 + pad * 2);
        const sh = Math.min(height - sy, bounds.maxY - bounds.minY + 1 + pad * 2);
        const cropped = document.createElement('canvas');
        cropped.width = Math.max(1, sw);
        cropped.height = Math.max(1, sh);
        const cCtx = cropped.getContext('2d');
        if (cCtx) {
            cCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
            outputCanvas = cropped;
        }
    }

    let dataUrl = outputCanvas.toDataURL('image/png');
    if (dataUrl.length > MAX_SIGNATURE_DATA_URL_LENGTH) {
        dataUrl = outputCanvas.toDataURL('image/jpeg', 0.85);
    }

    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return { dataUrl, blob };
}
