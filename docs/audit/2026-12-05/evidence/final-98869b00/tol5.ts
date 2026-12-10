import { ART_STUDIO_PILOT_PROJECTS as P } from './src/lib/art-studio/pilot-projects';
import { executeArtProgram, gradeArtProgram } from './src/lib/art-studio/turtle-engine';
const hx=P.find((x:any)=>x.id==='art-jhs-hexagon-kente') as any;
const oct=(s:number)=>[{id:'1',type:'repeat',times:8,body:[{id:'2',type:'forward',steps:s},{id:'3',type:'turnLeft',degrees:45}]},{id:'4',type:'penUp'}];
for(const s of [55,50,46,45,60,80,100]){const r=gradeArtProgram(executeArtProgram(oct(s) as any),hx.transferChallenge.goal);console.log('octagon side',s,r.passed,r.checks.filter((c:any)=>!c.passed).map((c:any)=>c.label).join('|'))}
console.log(JSON.stringify(hx.transferChallenge.solutionProgram).slice(0,400));
