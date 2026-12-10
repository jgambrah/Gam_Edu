import { ART_STUDIO_PILOT_PROJECTS as P } from './src/lib/art-studio/pilot-projects';
import { executeArtProgram, gradeArtProgram } from './src/lib/art-studio/turtle-engine';
const g=(id:string)=>(P.find((x:any)=>x.id===id) as any).transferChallenge.goal;
const hx=g('art-jhs-hexagon-kente'), pt=g('art-primary-colourful-triangle');
// independent oracle: side length is the walked distance per edge; expected pass iff |s-target|<=0.5
const poly=(n:number,s:number,a:number,dir:number,col:boolean)=>{const out:any[]=[{id:'p',type:'penDown'},{id:'c0',type:'setColor',color:'#0284C7'}];if(a)out.push({id:'r',type:'turnLeft',degrees:a});for(let i=0;i<n;i++){if(col&&i===n-2)out.push({id:'c'+i,type:'setColor',color:'#16A34A'});out.push({id:'f'+i,type:'forward',steps:s},{id:'t'+i,type:dir>0?'turnLeft':'turnRight',degrees:360/n})}out.push({id:'u',type:'penUp'});return out};
let bad=0,n=0;const run=(l:string,goal:any,N:number,s:number,a:number,d:number,target:number)=>{const r=gradeArtProgram(executeArtProgram(poly(N,s,a,d,N===5) as any),goal);const exp=Math.abs(s-target)<=0.5;n++;if(r.passed!==exp)bad++;console.log(l,'side',s,'rot',a,d>0?'L':'R',r.passed?'PASS':'FAIL','expected',exp?'PASS':'FAIL',r.passed===exp?'':'<<MISMATCH '+r.checks.filter((c:any)=>!c.passed).map((c:any)=>c.label+':'+c.detail).join('|'))};
for(const a of [0,10,22.5,45,90,137]) for(const d of [1,-1]) for(const s of [54.4,54.6,55,55.4,55.6,50.82,45,65]) run('P4',hx,8,s,a,d,55);
for(const a of [0,18,27,36,200]) for(const d of [1,-1]) for(const s of [74.4,74.6,75,75.4,75.6,62,70,80,100]) run('P2',pt,5,s,a,d,75);
console.log('cases',n,'mismatches',bad);
// split side: draw one side as 40+35 with colour change mid-side (still a valid 75-side pentagon visually)
const split:any[]=[{id:'p',type:'penDown'},{id:'c',type:'setColor',color:'#0284C7'}];for(let i=0;i<5;i++){if(i===4){split.push({id:'a',type:'forward',steps:40},{id:'cc',type:'setColor',color:'#16A34A'},{id:'b',type:'forward',steps:35})}else split.push({id:'f'+i,type:'forward',steps:75});split.push({id:'t'+i,type:'turnLeft',degrees:72})}
const r=gradeArtProgram(executeArtProgram(split),pt);console.log('P2 split-side colour change',r.passed,r.checks.filter((c:any)=>!c.passed).map((c:any)=>c.label).join('|'));
