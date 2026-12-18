from pathlib import Path,PurePosixPath
import zipfile,hashlib,json
def kit(v):return zipfile.ZipFile(next(Path('docs/audit/2026-12-17').glob('*2.11r'+v+'.zip')))
z=kit('3')
old=kit('2')
names=z.namelist()
print(hashlib.sha256(Path(z.filename).read_bytes()).hexdigest(),len(names),z.testzip())
assert len(set(x.casefold() for x in names))==len(names)
assert all('..' not in PurePosixPath(x).parts and not x.startswith('/') and '\\' not in x and ':' not in x and z.getinfo(x).external_attr>>28!=10 for x in names)
checks={x.split(None,1)[1]:x[:64] for x in z.read('CHECKSUMS.sha256').decode().splitlines()}
assert set(checks)==set(names)-{'CHECKSUMS.sha256'}
for k,h in checks.items():assert hashlib.sha256(z.read(k)).hexdigest()==h
print('verified',len(checks),'removed',set(old.namelist())-set(names),'changed',[n for n in names if n not in old.namelist() or old.read(n)!=z.read(n)])
print('parsed',len([json.loads(z.read(x)) for x in names if x.endswith('.json')]))
