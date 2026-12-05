import { CURRICULUM } from '../../../../src/lib/logic-lab-data';
import { IGCSE_CH8_PYTHON_PHASE } from '../../../../src/lib/python-ch8-missions';
const c:any = CURRICULUM;
const phases = Array.isArray(c) ? c : Object.values(c);
let lm=0; const ids=new Set<string>(); const dup:string[]=[];
for (const ph of phases as any[]) { const ms = ph.missions||ph.items||[]; for (const m of ms){ lm++; if(ids.has(m.id)) dup.push(m.id); ids.add(m.id);} console.log('LOGIC phase', ph.id||ph.title||'?', (ph.missions||[]).length); }
console.log('LOGIC LAB missions', lm, 'unique ids', ids.size, 'duplicates', dup);
const k:any = IGCSE_CH8_PYTHON_PHASE; const km = k.missions||[]; console.log('PY CH8 phase', k.id||k.title, 'missions', km.length, 'keys', Object.keys(k).join(','));
console.log('sample logic mission keys', Object.keys((phases as any[])[0].missions?.[0]||{}).join(','));
console.log('sample python mission keys', Object.keys(km[0]||{}).join(','));
