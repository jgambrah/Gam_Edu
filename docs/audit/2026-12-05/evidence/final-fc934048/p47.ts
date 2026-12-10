import { ART_STUDIO_PILOT_PROJECTS as P } from './src/lib/art-studio/pilot-projects';
import { executeArtProgram, gradeArtProgram } from './src/lib/art-studio/turtle-engine';
const g=(id:string)=>(P.find((x:any)=>x.id===id) as any).transferChallenge.goal;
const hx=g('art-jhs-hexagon-kente'), pt=g('art-primary-colourful-triangle');
// independent oracle: polygon vertices from side s, n, start angle a (deg), turn dir
function bbox(n:number,s:number,a:number,dir:number){let x=0,y=0,h=a,xs=[0],ys=[0];for(let i=0;i<n;i++){x+=s*Math.cos(h*Math.PI/180);y+=s*Math.sin(h*Math.PI/180);xs.push(x);ys.push(y);h+=dir*360/n}const w=Math.max(...xs)-Math.min(...xs),hh=Math.max(...ys)-Math.min(...ys);return [Math.max(w,hh),Math.min(w,hh)].map(v=>v.toFixed(2)).join('x')}
const poly=(n:number,s:number,a:number,dir:number)=>{const pre:any[]=a?[{id:'0',type:'turnLeft',degrees:a}]:[];return [...pre,{id:'1',type:'repeat',times:n,body:[{id:'2',type:'forward',steps:s},{id:'3',type:dir>0?'turnLeft':'turnRight',degrees:360/n}]},{id:'4',type:'penUp'}]};
const run=(label:string,goal:any,n:number,s:number,a:number,dir:number)=>{const r=gradeArtProgram(executeArtProgram(poly(n,s,a,dir) as any),goal);console.log(label,'side',s,'rot',a,dir>0?'L':'R','oracle',bbox(n,s,a,dir),r.passed?'PASS':'FAIL',r.checks.filter((c:any)=>!c.passed).map((c:any)=>c.label+':'+(c.detail||'')).join(' | ').slice(0,160))};
console.log('P4 goal',JSON.stringify(hx));
for(const [s,a,d] of [[55,0,1],[55,0,-1],[54.6,0,1],[55.4,0,1],[54,0,1],[56,0,1],[45,0,1],[65,0,1],[55,22.5,1],[55,10,1],[55,45,1],[55,90,1],[50.82,22.5,1],[52,15,1]]) run('P4',hx,8,s as number,a as number,d as number);
console.log('P2 goal',JSON.stringify(pt));
for(const [s,a,d] of [[75,0,1],[75,0,-1],[75,18,1],[75,36,1],[60,0,1],[62,0,1],[70,0,1],[80,0,1],[100,0,1],[150,0,1]]) run('P2',pt,5,s as number,a as number,d as number);
