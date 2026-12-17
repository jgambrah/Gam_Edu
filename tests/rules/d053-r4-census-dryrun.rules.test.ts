/** D-053 R4 dry run (Claude): seeds synthetic docs in the emulator, runs the aggregate script, checks counts and that no ids/content are printed; and that it refuses without the emulator. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { spawnSync } from 'node:child_process';
const hasEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
describe.skipIf(!hasEmulator)('D-053 R4: aggregate census dry run', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-gam-edu', firestore: { rules: 'rules_version = "2"; service cloud.firestore { match /databases/{d}/documents { match /{x=**} { allow read, write: if true; } } }' } }); });
  afterAll(async () => { if (env) await env.cleanup(); });
  it('counts missing/empty/distinct schoolId and prints no ids or content', async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      await setDoc(doc(db, 'budgets/b1'), { schoolId: 'school-a', secretNote: 'PRIVATE-CONTENT' });
      await setDoc(doc(db, 'budgets/b2'), { schoolId: 'school-b' });
      await setDoc(doc(db, 'budgets/b3'), { schoolId: '' });
      await setDoc(doc(db, 'budgets/b4'), { name: 'legacy' });
      await setDoc(doc(db, 'inventory/i1'), { schoolId: 'school-a' });
    });
    const r = spawnSync('node', ['scripts/audit/d053-schoolid-census.mjs', 'budgets', 'inventory'], { encoding: 'utf8', env: process.env });
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.collections.budgets).toEqual({ total: 4, missingOrEmptySchoolId: 2, distinctSchoolIds: 2 });
    expect(j.collections.inventory).toEqual({ total: 1, missingOrEmptySchoolId: 0, distinctSchoolIds: 1 });
    expect(j.estimatedReads).toBe(5);
    expect(r.stdout).not.toMatch(/PRIVATE-CONTENT|b1|b4|school-a/);
  });
  it('refuses to run without the emulator host', () => {
    const env2 = { ...process.env }; delete env2.FIRESTORE_EMULATOR_HOST;
    const r = spawnSync('node', ['scripts/audit/d053-schoolid-census.mjs', 'budgets'], { encoding: 'utf8', env: env2 });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/REFUSED/);
  });
});
