# CX-03 reproduction

Use an isolated disposable Linux workspace. All product paths below refer to dd77f38d. No external accounts, service keys, real data or paid services. Keep servers on loopback. Run from the audit checkout with C-12 objects fetched. Tools used were Node 24.24, Python 3, Chromium 158.0.8127.0 from @sparticuz/chromium 158.0.1 at /tmp/chromium, Java and Firebase CLI. Supply an equivalent Chromium executable via CHROME and adapt the app script path if needed. Only use a disposable sandbox with synthetic inputs.

~~~bash
set -e
D=$PWD/docs/audit/2026-12-18/cx03
mkdir ../lab3 ../h3
git archive dd77f38d2fe3d0dd68a1b9c7d17ce1d99f9423bd | tar -x -C ../lab3
for n in pathway payload python-trace python-trace2; do
 git show 4401db61:docs/audit/2026-12-17/evidence/harness/c12-$n.spec.ts.txt >../h3/c12-$n.spec.ts
done
git show 4401db61:docs/audit/2026-12-17/evidence/harness/c12-unit-audit.test.ts.txt >../h3/c12-unit-audit.test.ts
(cd ../h3 && npm pack pyodide@0.25.1 && tar xf pyodide-0.25.1.tgz && curl -fsSL https://cdn.tailwindcss.com/3.4.17 -o tailwind.js)
cd ../lab3
npm ci --ignore-scripts
export PATH="$PWD/node_modules/.bin:$PATH" CHROME=/tmp/chromium
python "$D/kit.py"
for f in cx-assets.ts scope.spec.ts runtime.spec.ts; do cp "$D/$f.txt" tests/e2e/$f; done
for f in assessment.spec.ts player.spec.ts; do cp "$D/$f.txt" tests/e2e/engines/$f; done
cp "$D/checks.test.ts.txt" src/lib/coding-platform/checks.test.ts
python "$D/setup.py"
for t in c12-python-trace c12-python-trace2 c12-payload runtime scope; do
 playwright test -c cxconfig.ts --project=chromium "$t.spec.ts"
done
export C12_PATH_OUT=../h3/strict.json
for t in c12-pathway player assessment visual-execution-phase-b; do
 playwright test -c cxengines.config.ts --project=desktop-chromium --workers=1 "$t.spec.ts"
done
C12_UNIT_OUT=../h3/unit.json C12_KIT_EXAMPLE=../h3/ex.json vitest run src/lib/coding-platform/cx03.test.ts
vitest run src/lib/coding-platform/{checks.test,visual-execution.oracle.test}.ts src/lib/art-studio/{pilot-projects-educational,turtle-engine}.test.ts src/components/art-studio/ArtCodingStudio.test.tsx src/lib/narrated-lessons/interactive-registry.test.tsx
python "$D/reduce.py"
~~~

The browser asset routes serve real binaries locally. SHA256 for the npm tarball is d301c5b18b888ec7ad2bf616fcdd14eb36f4c9f41c513f89fcfcc3455d447a63 and Tailwind is 176e894661aa9cdc9a5cba6c720044cbbf7b8bd80d1c9a142a7c24b1b6c50d15. Initial bootstrap failures without these assets were discarded. setup.py adapts Claude's output path and singular checkpoint lookup, disables fixture normalization in the test harness and sets the browser executable. Run specs separately so the asset hooks register. No edits to product code.

For the actual Next routes use another clean sibling export of dd77f38d with npm ci and Firebase CLI available. Keep lab3 for Playwright imports. From that export run the following with D still defined.

~~~bash
for n in app3.cjs start3.sh envcx; do cp "$D/$n.txt" ../$n; done
source ../envcx
npm run build
firebase emulators:exec --only auth,firestore --project demo-gam-edu --config firebase.emulators.auth.json "bash ../start3.sh"
~~~

Only local synthetic identity and school configuration are created. No lessons are seeded. App rows record route, width, Home/Right/End indices, document overflow in pixels and inspector excerpt. The standalone player uses the ZIP example as a local static fixture. No live learner was enrolled.

These probes collect observations. Successful test exits alone do not indicate acceptance. Compare results.json and browser-and-tests.txt against the adjacent matrix and register. Compact events give line, kind, changed variables, stack with return values, and control flow. Long traces retain first three and last two sampled events. Runtime controls capture up to the first 20 before reduction. n counts captured runtime frames before sampling. Long output is recorded by length. Null console means not captured. Times, trace cutoffs, ephemeral identifiers and transport fragment lengths can vary. No raw internal payload is needed for CX03-06.
