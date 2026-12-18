# Run in a disposable exported tree of dd77f38d with ../h3 containing the Claude probes.
from pathlib import Path
import zipfile
h=Path('../h3')
ex=zipfile.ZipFile(next(Path('docs/audit/2026-12-17').glob('*2.11r3.zip'))).read('v2.11/examples/phase-b-visual-execution-lesson.json')
(h/'ex.json').write_bytes(ex)
dest=Path('public/preview-fixtures/zz-c12-kit-example.json')
dest.parent.mkdir(exist_ok=True)
dest.write_bytes(ex)
for tag in ('','engines.'):
 p=Path('playwright.'+tag+'config.ts')
 Path('cx'+tag+'config.ts').write_text(p.read_text().replace("use: { baseURL:", "use: { launchOptions: { executablePath:process.env.CHROME, args:['--no-sandbox','--disable-gpu'] }, baseURL:"))
for p in h.glob('c12-*.spec.ts'):
 if 'probe-traced' in p.name:continue
 s=p.read_text()
 dest=Path('tests/e2e/engines' if 'pathway' in p.name else 'tests/e2e')/p.name
 dest.write_text(s.replace("from '@playwright/test';","from '@playwright/test';\nimport '"+ ('../' if 'pathway' in p.name else './')+"cx-assets';").replace("process.env.C12_OUT",repr('../h3/'+p.stem+'.json')))
s=(h/'c12-unit-audit.test.ts').read_text().replace('cfg.predictionCheckpoint.targetStepIndex','cfg.predictionCheckpoints.pseudocode.targetStepIndex')
Path('src/lib/coding-platform/cx03.test.ts').write_text(s)
p=Path('tests/e2e/harness/entry.tsx')
p.write_text(p.read_text().replace('normalizeFixtureForPlayer(await res.json())','await res.json()'))
p=Path('tests/e2e/engines/visual-execution-phase-b.spec.ts')
if 'cx-assets' not in p.read_text():p.write_text("import '../cx-assets';\n"+p.read_text())
