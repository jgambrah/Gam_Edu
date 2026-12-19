# C-13 baseline integration readiness: educational foundation vs current fixed-version

Date: 19 December 2026. Nothing here was pushed to fixed-version, and the scratch merge below was not pushed anywhere.

## Subjects

| Role | SHA |
|---|---|
| Educational candidate (frozen H-03) | d33de95c0227c4a316065755f65751b6522fba24 |
| Baseline `origin/fixed-version` | 37f9c56b418b83b6fbc4c60dd703eebffc3e12b3 |
| Common ancestor | 088b724c86947ec22dcda29df55208a0207e6dc5 |
| Scratch merge (local only) | 2fb9f3a6 on a detached worktree |

fixed-version has advanced beyond the common ancestor; merging it changes 52 files relative to H-03: Quick Guide components and registries, the Teacher Observation confidentiality correction (CX-02), report-card, academics and staff pages, class-access helpers and a QG03 planning document.

## Method

A no-commit merge of 37f9c56b into d33de95c in a clean worktree, then a clean `npm ci`, then tests and the TypeScript ratchet on the merged tree. No D-053 branch was involved.

## Results

| Check | Result |
|---|---|
| Textual conflicts | 1 file: `.github/workflows/foundation-verification.yml`, two hunks (the push-branch list and one job condition). Both sides only add branch names; resolved by keeping the union. No source file conflicted |
| Workflow validity | Merged file parses as YAML. All seven jobs remain; no job removed or condition narrowed |
| `firestore.rules` and `src/firestore.rules` | Byte-identical in the merged tree (SHA-256 3F8A0DF5...8C527). Neither side changed the rules in this merge (path diff empty) |
| Lockfile | `npm ci` exit 0, 1300 packages. Lockfile and package.json stay consistent |
| Tests on merged tree | 43 files, 433 of 433 tests passed: coding-platform, narrated-lessons (includes sanitizer and architecture boundaries), art-studio, quick-guides, observations (CX-02 confidentiality and QG02 usability), class access, report-card signature |
| TypeScript ratchet | 351 against a limit of 351, exit 0 |
| Core school-management isolation | No educational file touched finance, attendance, students, staff or dashboard layout paths in either direction; none of the 52 files the merge changes is an enrichment engine file |

## Integration risks and notes

1. **Blockly removal.** fixed-version still carries `src/components/BlocklyEditor.tsx` and the `blockly`, `react-blockly`, `@blockly/*`, `p5` and `@types/p5` dependencies. The Phase A line deliberately removed them (P2A-021, unreachable component). A merge therefore deletes that file and those packages from the production baseline. It built cleanly in the checks above, but the owner should know it is part of what merging means. Nothing imports it on either side.
2. **Workflow trigger lists.** Every corrective round has added its own branch name to the trigger and the gated job conditions. Merged to fixed-version, the lists will contain long-dead branch names. Harmless, but worth a clean-up when the foundation lands.
3. **Quick Guide adoption.** The new Quick Guide shell is not used inside the lesson player. No overlap found; any future guide for the player should use the new registry.
4. **Student Enrichment release gate.** `src/lib/student-enrichment-release.ts` is untouched by the baseline changes, so the Under Construction restriction is preserved after merge.
5. **Not exercised.** I did not run the academics emulator job locally (needs Java and a Next build). CI run 164 ran it green for H-03 alone, not for the merged tree. A merged-tree CI run is still required before any production decision.

## Readiness statement

Merge-compatible with one trivial workflow conflict and no source conflicts. Not yet integration-certified: merged-tree CI (all seven jobs) has not run, and the successor corrections in 9393e716 would need to be part of whatever merges. I did not merge into fixed-version and did not touch D-053.

