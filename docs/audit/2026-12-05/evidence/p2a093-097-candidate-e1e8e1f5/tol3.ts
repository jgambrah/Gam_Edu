import { ART_STUDIO_PILOT_PROJECTS as P } from './src/lib/art-studio/pilot-projects';
import { executeArtProgram, gradeArtProgram } from './src/lib/art-studio/turtle-engine';
const pr:any=P.find((x:any)=>x.id==='art-primary-square-garden');const g=pr.transferChallenge.goal;
const prog=(a:number,b:number,turn='turnLeft',pre:any[]=[])=>[{id:'1',type:'setColor',color:'#16A34A'},...pre,{id:'3',type:'repeat',times:2,body:[{id:'4',type:'forward',steps:a},{id:'5',type:turn,degrees:90},{id:'6',type:'forward',steps:b},{id:'7',type:turn,degrees:90}]}];
for(const [a,b,t] of [[120,60,'turnLeft'],[120,60,'turnRight'],[60,120,'turnLeft'],[124,64,'turnLeft'],[116,56,'turnLeft'],[125,65,'turnLeft'],[115,55,'turnLeft'],[130,60,'turnLeft'],[121,59,'turnLeft']] as any){
 const r=gradeArtProgram(executeArtProgram(prog(a,b,t) as any),g);console.log(String(a).padStart(4),String(b).padStart(3),String(t).padEnd(10),r.passed,r.checks.filter((c:any)=>!c.passed).map((c:any)=>c.label).join('|'));}
