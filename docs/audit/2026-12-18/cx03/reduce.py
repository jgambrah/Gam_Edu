import json
from pathlib import Path
h=Path('../h3')
def read(n):return json.loads((h/(n+'.json')).read_text())
def compact(r):
 t=r.get('trace',r)
 frames=t.get('frames',[])
 def row(f):
  return [f.get('line'), f['eventKind'],[x['name']+'='+x['valuePreview'][:36] for x in f['locals'] if x['changed']], [x['fnName']+('='+x['returnPreview'] if 'returnPreview'in x else '') for x in f['callStack']],f.get('controlFlow')]
 return dict(ok=r['ok'],console=r.get('consoleOutput'),status=t['status'],n=t.get('n',len(frames)),out=r['output'] if len(r['output'])<90 else len(r['output']),plainParity=(r['plain']['ok'],r['plain']['output'])==(r['ok'],r['output']) if 'plain'in r else None,passed=r.get('passed'),events=[row(f)for f in (frames if len(frames)<=20 else frames[:3]+frames[-2:])])
u=read('unit')
data={k:u[k]for k in ['matching','artPilot','kitExample']}
data['pseudo']={k:[v['status'],v['output'],[f.get('cf') for f in v['frames'][:20]if f.get('cf')]]for k,v in u['pseudocode'].items()}
data['artNested']=[[f['line'],f['cf']['iteration']] for f in u['art']['nested']['frames']]
for name in ['c12-python-trace.spec','c12-python-trace2.spec','extra']:
 data[name]={k:compact(v)for k,v in read(name).items() if 'ok'in v}
for name in ['checks','art','strict','player','scope','c12-payload.spec']:data[name]=read(name)
for v in data['strict'].values():v.pop('pageText',None)
Path('results.json').write_text(json.dumps(data,indent=1,ensure_ascii=False)+'\n')
