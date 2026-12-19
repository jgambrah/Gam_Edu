import { executeArtProgram, gradeArtProgram, validateArtProgram, emitPythonTurtleCode } from '../../../../src/lib/art-studio/turtle-engine';
import { ART_STUDIO_PILOT_PROJECTS } from '../../../../src/lib/art-studio/pilot-projects';

console.log('=== A. Starter vs solution grading ===');
for (const p of ART_STUDIO_PILOT_PROJECTS) {
  const s = executeArtProgram(p.starterProgram as any);
  const o = executeArtProgram(p.solutionProgram as any);
  const gs = gradeArtProgram(s, p.goal);
  const go = gradeArtProgram(o, p.goal);
  const same = JSON.stringify(p.starterProgram) === JSON.stringify(p.solutionProgram);
  const end = s.finalState;
  console.log(`${p.id}: starterPasses=${gs.passed} solutionPasses=${go.passed} starter==solution=${same} segs=${s.segments.length} end=(${end.x},${end.y}) failed=[${gs.checks.filter(c=>!c.passed).map(c=>c.label)}]`);
}

console.log('=== B. Clamp distortion (star-polygon starter pentagon) ===');
const star = ART_STUDIO_PILOT_PROJECTS.find(p=>p.id==='art-advanced-star-polygon')!;
const r = executeArtProgram(star.starterProgram as any);
console.log(r.segments.map(s=>`(${s.from.x},${s.from.y})->(${s.to.x},${s.to.y})`).join(' | '));
const r2 = executeArtProgram(star.solutionProgram as any);
console.log(r2.segments.map(s=>`(${s.from.x},${s.from.y})->(${s.to.x},${s.to.y})`).join(' | '));

console.log('=== C. Unbounded empty-repeat nesting (validator accepts?) ===');
const mk = (t:number)=>[{id:'a',type:'repeat',times:t,body:[{id:'b',type:'repeat',times:t,body:[{id:'c',type:'repeat',times:t,body:[{id:'d',type:'repeat',times:t,body:[]}]}]}]}];
console.log('validate 360^4:', JSON.stringify(validateArtProgram(mk(360))));
for (const t of [20,40,60,80]) {
  const t0=Date.now(); const rr=executeArtProgram(mk(t) as any); console.log(`times=${t} (${t**4} iterations) -> ${Date.now()-t0}ms ok=${rr.ok} steps=${rr.executedSteps}`);
}

console.log('=== D. Fake closed shape: out-and-back ===');
const fake=[{id:'1',type:'forward',steps:100},{id:'2',type:'backward',steps:50},{id:'3',type:'backward',steps:50}];
const fr=executeArtProgram(fake as any);
console.log(JSON.stringify(gradeArtProgram(fr,{requireClosedShape:true,minSegments:3}).checks));

console.log('=== E. Closed-with-penup-gap & clamp silent ===');
const clampProg=[{id:'1',type:'forward',steps:400},{id:'2',type:'forward',steps:400}];
const cr=executeArtProgram(clampProg as any);
console.log('ok=',cr.ok,'end=',cr.finalState.x,cr.finalState.y,'segs=',cr.segments.length);

console.log('=== F. Python preview initial state ===');
console.log(emitPythonTurtleCode([{id:'1',type:'forward',steps:50}] as any));

console.log('=== G. Rounding drift: heptagon closure ===');
const hept=[{id:'r',type:'repeat',times:7,body:[{id:'f',type:'forward',steps:100},{id:'t',type:'turnLeft',degrees:51.43}]}];
const hr=executeArtProgram(hept as any); console.log('end',hr.finalState.x,hr.finalState.y);

