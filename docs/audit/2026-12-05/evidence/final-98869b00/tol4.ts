import { ART_STUDIO_PILOT_PROJECTS as P } from './src/lib/art-studio/pilot-projects';
import { executeArtProgram, gradeArtProgram } from './src/lib/art-studio/turtle-engine';
const clone=(x:any)=>JSON.parse(JSON.stringify(x));
const g=(id:string)=>P.find((x:any)=>x.id===id) as any;
const run=(l:string,prog:any,goal:any)=>{const r=gradeArtProgram(executeArtProgram(prog),goal);console.log(l.padEnd(46),r.passed,r.checks.filter((c:any)=>!c.passed).map((c:any)=>c.label).join('|'))};
const sq=g('art-primary-square-garden');console.log('P1 transfer goal',JSON.stringify(sq.transferChallenge.goal));console.log('P1 transfer title/prompt',sq.transferChallenge.title,'|',sq.transferChallenge.prompt?.slice(0,300));
const rect=(a:number,b:number,t='turnLeft')=>[{id:'1',type:'setColor',color:'#16A34A'},{id:'3',type:'repeat',times:2,body:[{id:'4',type:'forward',steps:a},{id:'5',type:t,degrees:90},{id:'6',type:'forward',steps:b},{id:'7',type:t,degrees:90}]}];
for(const [a,b,t] of [[120,60,'turnLeft'],[60,120,'turnLeft'],[120,60,'turnRight'],[60,120,'turnRight'],[124,64,'turnLeft'],[121,60,'turnLeft'],[120.4,60,'turnLeft'],[130,60,'turnLeft'],[100,80,'turnLeft']] as any) run(`P1T rect ${a}x${b} ${t}`,rect(a,b,t),sq.transferChallenge.goal);
const hx=g('art-jhs-hexagon-kente');console.log('P4 transfer goal',JSON.stringify(hx.transferChallenge.goal));console.log('P4 transfer prompt',(hx.transferChallenge.prompt||'').slice(0,300));
const hex=(s:number,t='turnLeft')=>[{id:'1',type:'setColor',color:'#16A34A'},{id:'2',type:'repeat',times:6,body:[{id:'3',type:'forward',steps:s},{id:'4',type:t,degrees:60}]}];
for(const s of [55,54,56,50,60,54.6]) run(`P4T hexagon side ${s}`,hex(s),hx.transferChallenge.goal);
const kb=g('art-jhs-kente-band');console.log('P6 transfer goal',JSON.stringify(kb.transferChallenge.goal));console.log('P6 prompt',(kb.transferChallenge.prompt||'').slice(0,400));
for(const d of [-4,-3,-1,0,1,3,4]){const p=clone(kb.transferChallenge.solutionProgram);const gt:any[]=[];const w=(l:any[])=>l.forEach(c=>{if(c.type==='goto')gt.push(c);if(c.body)w(c.body)});w(p);gt[gt.length-1].x+=d;run(`P6T last tile x shift ${d}`,p,kb.transferChallenge.goal)}
