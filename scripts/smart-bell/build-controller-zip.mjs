#!/usr/bin/env node
/**
 * Deterministic packager for GAM_EDU_SmartSchoolBell_Windows_Controller.zip.
 * Packages ONLY the strict allowlist from tools/smart-bell-controller/ into
 * public/downloads/GAM_EDU_SmartSchoolBell_Windows_Controller.zip and verifies
 * zero secrets, credentials, or pairing tokens are bundled.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'tools', 'smart-bell-controller');
const OUT_DIR = path.join(ROOT, 'public', 'downloads');
const OUT_ZIP = path.join(OUT_DIR, 'GAM_EDU_SmartSchoolBell_Windows_Controller.zip');

export const CONTROLLER_ZIP_ALLOWLIST = [
  'VERSION.json',
  'README.md',
  'controller.mjs',
  'launch-controller-hidden.vbs',
  'setup.bat',
  'controller-menu.bat',
  'install-windows-startup.ps1',
  'uninstall-windows-startup.ps1',
];

const FORBIDDEN_PATTERNS = [
  /gbell_[A-Za-z0-9_-]{12,}/,
  /AIza[0-9A-Za-z_-]{20,}/,
  /sk_(live|test)_[0-9A-Za-z]{16,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

// Standard CRC-32 table for ZIP archive creation (zero external dependencies)
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Deterministic ZIP writer (fixed DOS timestamp 2026-01-01 00:00:00, sorted allowlist). */
function createDeterministicZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const fixedTime = 0x0000;
  const fixedDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const compressed = zlib.deflateRawSync(data, { level: 9 });

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(fixedTime, 10);
    localHeader.writeUInt16LE(fixedDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(fixedTime, 12);
    centralHeader.writeUInt16LE(fixedDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function buildControllerZip() {
  const entries = [];
  for (const filename of CONTROLLER_ZIP_ALLOWLIST) {
    const full = path.join(SRC_DIR, filename);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing required controller asset: ${full}`);
    }
    const raw = fs.readFileSync(full);
    const text = raw.toString('utf8');
    for (const pat of FORBIDDEN_PATTERNS) {
      if (pat.test(text)) {
        throw new Error(`SECURITY ABORT: Forbidden secret pattern (${pat}) detected in ${filename}`);
      }
    }
    // Normalize CRLF for Windows .bat/.vbs/.ps1, LF for .mjs/.json/.md for cross-platform deterministic hash
    const isWinScript = /\.(bat|vbs|ps1)$/i.test(filename);
    const normalized = isWinScript
      ? text.replace(/\r?\n/g, '\r\n')
      : text.replace(/\r\n/g, '\n');
    entries.push({ name: filename, data: Buffer.from(normalized, 'utf8') });
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const zipBuf = createDeterministicZip(entries);
  fs.writeFileSync(OUT_ZIP, zipBuf);
  const sha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
  return { outZip: OUT_ZIP, bytes: zipBuf.length, files: CONTROLLER_ZIP_ALLOWLIST, sha256 };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'build-controller-zip.mjs') {
  const res = buildControllerZip();
  console.log(JSON.stringify(res, null, 2));
}
