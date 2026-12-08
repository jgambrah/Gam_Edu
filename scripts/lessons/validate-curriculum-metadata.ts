/**
 * Authoring-time CLI validator for GAM EDU CurriculumMetadataV1 (`curriculum-metadata/1.0`, P2A-076).
 *
 * Usage:
 *   npm run validate:curriculum-metadata -- path/to/lesson-or-metadata.json
 *
 * Accepts either:
 *   1. A standalone `CurriculumMetadataV1` JSON file, OR
 *   2. A Narrated Lesson JSON file containing an optional `curriculumMetadata` field (legacy lessons
 *      without `curriculumMetadata` pass with an informational notice).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  validateCurriculumMetadataV1,
} from '../../src/lib/narrated-lessons/curriculum-metadata';

const targetArg = process.argv[2];
if (!targetArg) {
  console.error('Usage: npm run validate:curriculum-metadata -- <path-to-json>');
  process.exit(1);
}

const resolved = path.resolve(process.cwd(), targetArg);
if (!fs.existsSync(resolved)) {
  console.error(`File not found: ${resolved}`);
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(resolved, 'utf8')) as Record<string, unknown>;
const isLessonEnvelope = Array.isArray(raw.slides) || typeof raw.lessonId === 'string';
const target = isLessonEnvelope ? raw.curriculumMetadata : raw;

if (isLessonEnvelope && target === undefined) {
  console.log(`PASS (legacy backward-compatible lesson — no curriculumMetadata present): ${targetArg}`);
  process.exit(0);
}

const result = validateCurriculumMetadataV1(target);
if (!result.valid) {
  console.error(`FAIL (${result.errors.length} error(s)) in ${targetArg}:`);
  for (const err of result.errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

console.log(`PASS (CurriculumMetadataV1 valid): ${targetArg}`);
