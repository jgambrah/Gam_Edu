$env:PATH = 'C:\Users\DELL\AppData\Local\GitHubDesktop\app-3.5.12\resources\app\git\cmd;' + $env:PATH
Set-Location "$env:TEMP\wtI"
$o = "$env:TEMP\g3\final"; New-Item -ItemType Directory -Force $o | Out-Null
$h = 'docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs'; $env:PR_SRC = "$PWD\src\lib\python-runner.ts"
foreach ($b in 'chromium', 'webkit') { $env:ADV_JSON = "$o\adv-results.$b.json"; node $h $b > "$o\independent-$b.txt" 2>&1; "$b exit $LASTEXITCODE" | Add-Content "$o\progress.txt" }
$env:ADV_SELFTEST = '1'; $env:ADV_JSON = "$o\selftest.json"; node $h chromium > "$o\selftest.txt" 2>&1; "selftest exit $LASTEXITCODE" | Add-Content "$o\progress.txt"; Remove-Item Env:ADV_SELFTEST
'ALLDONE' | Add-Content "$o\progress.txt"
