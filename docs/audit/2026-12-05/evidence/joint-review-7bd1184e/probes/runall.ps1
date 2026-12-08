$ErrorActionPreference = 'Continue'
Set-Location "$env:TEMP\wtI"
$o = "$env:TEMP\g3"; New-Item -ItemType Directory -Force $o | Out-Null
$h = 'docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs'
$log = "$o\progress.txt"
function Run-Adv($label, $runner, $browser) {
  $env:PR_SRC = "$PWD\$runner"; $env:ADV_JSON = "$o\adv-$label.$browser.json"
  node $h $browser > "$o\independent-$label.$browser.txt" 2>&1
  "$label $browser exit $LASTEXITCODE" | Add-Content $log
}
Run-Adv 'secure' 'src/lib/python-runner.ts' 'chromium'
Run-Adv 'secure' 'src/lib/python-runner.ts' 'webkit'
foreach ($f in 'A-forged-result', 'B-no-recycle', 'C-token-leak') { Run-Adv "vuln-$f" "src/lib/python-runner-vuln-$f.ts" 'chromium' }
Run-Adv 'secure' 'src/lib/python-runner.ts' 'firefox'
'ALLDONE' | Add-Content $log
