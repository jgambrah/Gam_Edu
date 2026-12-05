# CI gap in `e2e-python-sandbox-adversarial` (R5, 8e9cc670) — required correction (workflow is Gemini-owned)

## What the audit established (not just the job conclusion)
* GitHub API for run 47532192017 (head_sha `8e9cc670b11fad3c456e01fce7acca36c07060b7`): all five jobs `success`. Step list of the adversarial job: "Run extended Python isolation & adversarial checks (Chromium & WebKit)" ran 14:45:04→14:45:37 (33 s for two browsers), artifact `python-sandbox-adversarial-evidence` is 1,086 bytes (zipped).
* `git ls-tree -r 8e9cc670` contains **no** `docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs` (the independent suite was untracked), so the job took the `else` branch and ran only Gemini's smaller `scripts/audit/python-isolation-ci.mjs`. The timing and artifact size are consistent with that. **The green job did not run the independent suite.**
* Log text and the artifact could not be downloaded (GitHub returns 403 to unauthenticated requests for logs/artifacts); the conclusion above rests on the tracked tree, step timing and artifact size. Someone with repository access should open the job log and confirm which script printed.
* The step has no `set -o pipefail`: GitHub's default `run:` shell is `bash -e {0}`, so `node … | tee …` returns tee's exit status and a failing Node process is **masked**. This is also true of the first branch. As soon as the independent suite is tracked, the first branch would be taken, and a mandatory FAIL (exit 1) or INCONCLUSIVE (exit 2) would still leave the job green.
* The grep gates are ineffective for the new suite: it prints no `EXPLOITED` lines, and "Python could not start" is only a symptom, not the gate. The suite's own exit code (0 / 1 / 2) is the gate.
* The fallback script's V15–V17 checks only assert that the next run prints correct output; they do not prove a recycle happened and V15–V17 are not the independent suite's cases.

## Required change (same push that tracks python-sandbox-adv.mjs)
```yaml
      - name: Independent Python adversarial suite (Chromium & WebKit) — exit code is the gate
        shell: bash            # bash -eo pipefail
        run: |
          set -euo pipefail
          mkdir -p test-results/python-adv
          test -f docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs   # NO fallback: absence must fail the job
          rc=0
          for BR in chromium webkit; do
            echo "=== python-sandbox-adv.mjs ($BR) impl=$(git rev-parse HEAD) harness=$(sha256sum docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs | cut -d' ' -f1) ==="
            ADV_JSON="$PWD/test-results/python-adv/adv-results.$BR.json" PR_SRC="$PWD/src/lib/python-runner.ts" \
              node docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs "$BR" 2>&1 | tee "test-results/python-adv/$BR.txt" || rc=$?
          done
          # self-test: the harness must refuse to certify when Pyodide cannot load
          ADV_SELFTEST=1 ADV_JSON="$PWD/test-results/python-adv/selftest.json" node docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs chromium
          exit $rc
      - name: Assert every mandatory case executed (no INCONCLUSIVE / NOT_RUN / FAIL)
        run: |
          node -e "
            const fs=require('fs');let bad=0;
            for (const b of ['chromium','webkit']) {
              const j=JSON.parse(fs.readFileSync('test-results/python-adv/adv-results.'+b+'.json','utf8'));
              const m=j.results.filter(r=>r.mandatory);
              const notOk=m.filter(r=>!['PASS','EXPECTED_LIMITATION'].includes(r.status));
              console.log(b, j.browser, 'bootGate='+j.bootGate, 'mandatory='+m.length, 'tally='+JSON.stringify(j.tally), 'impl='+j.repoHead, 'harness='+j.harnessSha256.slice(0,12));
              if (!j.bootGate || m.length < 29 || notOk.length) { bad++; console.error('NOT ACCEPTED', b, notOk.map(r=>r.id+':'+r.status)); }
            }
            process.exit(bad?1:0);"
```
Also: run the same job against the exact R4 baseline (`6fa89e66`) via `workflow_dispatch` with a `ref` input so R4 and R5 results are comparable (`actions/checkout` with `ref: ${{ inputs.ref }}`), keep `if-no-files-found: error` on the artifact upload, and drop the `if: github.ref == …` restriction in favour of `workflow_dispatch` plus that branch.

## Acceptance for the CI job
`bootGate=true`, 29 mandatory cases (P0–P2, V1–V24 incl. CTX2, TC1) all `PASS` or `EXPECTED_LIMITATION` (V6/V7 only), uploaded JSON for both browsers, and the self-test step green. Any FAIL, INCONCLUSIVE or NOT_RUN blocks acceptance.
