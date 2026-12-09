import { ART_STUDIO_PILOT_PROJECTS as P } from './src/lib/art-studio/pilot-projects';
import { executeArtProgram, gradeArtProgram } from './src/lib/art-studio/turtle-engine';
const clone = (x: any) => JSON.parse(JSON.stringify(x));
type Mut = { desc: string; prog: any[] };
function muts(sol: any[]): Mut[] {
  const out: Mut[] = [];
  const walk = (list: any[], path: number[]) => list.forEach((c, i) => {
    const at = (m: (l: any[]) => void, d: string) => { const p = clone(sol); let l = p; for (const k of path) l = l[k].body; m(l); out.push({ desc: d + ' @' + [...path, i].join('.'), prog: p }); };
    at((l) => l.splice(i, 1), `remove ${c.type}`);
    if (c.type === 'forward' || c.type === 'backward') at((l) => { l[i].steps += 10; }, `${c.type}+10`);
    if (c.type === 'turnLeft' || c.type === 'turnRight') { at((l) => { l[i].degrees += 5; }, `${c.type}+5`); at((l) => { l[i].type = c.type === 'turnLeft' ? 'turnRight' : 'turnLeft'; }, `${c.type} flip dir`); }
    if (c.type === 'repeat') { at((l) => { l[i].times += 1; }, 'repeat+1'); at((l) => { l[i].times = Math.max(1, l[i].times - 1); }, 'repeat-1'); }
    if (c.type === 'goto') at((l) => { l[i].x += 10; }, 'goto x+10');
    if (c.type === 'setColor') at((l) => { l[i].color = '#000000'; }, 'color->black');
    if (c.body) walk(c.body, [...path, i]);
  });
  walk(sol, []); return out;
}
const inv=(r:any)=>{const sg=r.segments.map((q:any)=>({l:Math.hypot(q.to.x-q.from.x,q.to.y-q.from.y),mx:(q.to.x+q.from.x)/2,my:(q.to.y+q.from.y)/2}));const ml=sg.reduce((a:number,b:any)=>a+b.l,0)/sg.length;const cx=sg.reduce((a:number,b:any)=>a+b.mx,0)/sg.length,cy=sg.reduce((a:number,b:any)=>a+b.my,0)/sg.length;const d=sg.map((q:any)=>Math.hypot(q.mx-cx,q.my-cy)/ml);return sg.map((q:any)=>(q.l/ml).toFixed(2)).sort().join(',')+'#'+d.map((v:number)=>v.toFixed(2)).sort().join(',')};
const sig=(r:any)=>r.segments.map((q:any)=>JSON.stringify([q.from.x,q.from.y,q.to.x,q.to.y].map((v:number)=>Math.round(v*10)/10))).sort().join("|");
let tot = 0, accepted = 0, genuine = 0;
for (const pr of P as any[]) for (const [name, sol, goal] of [['main', pr.solutionProgram, pr.goal], ['transfer', pr.transferChallenge.solutionProgram, pr.transferChallenge.goal]] as any) {
  const baseR:any = executeArtProgram(clone(sol)); const base = gradeArtProgram(baseR, goal); const bsig=sig(baseR);
  const ms = muts(sol); let det = 0; const fa: string[] = []; const labels = new Set<string>(); let noDetail = 0;
  for (const m of ms) { const er:any=executeArtProgram(m.prog); const r = gradeArtProgram(er, goal); tot++;
    if (r.passed && sig(er)===bsig) { det++; } else if (r.passed) { const eq=inv(er)===inv(baseR); fa.push(m.desc+(eq?" [SIMILAR]":" [GENUINE]")); accepted++; if(!eq) genuine++; } else { det++; for (const c of r.checks.filter((c: any) => !c.passed)) { labels.add(c.label); if (!c.detail) noDetail++; } } }
  console.log("   LABELS["+name+"]: "+[...labels].join(" ; "));
  console.log(`${pr.id.padEnd(32)} ${name.padEnd(8)} solPass=${base.passed} faults=${ms.length} detected=${det} falseAccept=${fa.length}${fa.length ? ' -> ' + fa.slice(0, 8).join('; ') : ''}${noDetail ? ' NODETAIL=' + noDetail : ''}`);
}
console.log('TOTAL faults', tot, 'false accepts', accepted, 'genuine-wrong', genuine);
