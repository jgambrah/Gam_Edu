import { ART_STUDIO_PILOT_PROJECTS as P } from './src/lib/art-studio/pilot-projects';
import { executeArtProgram, gradeArtProgram } from './src/lib/art-studio/turtle-engine';
const clone=(x:any)=>JSON.parse(JSON.stringify(x));
const syl=(w:string)=>{w=w.toLowerCase().replace(/[^a-z]/g,'');if(!w)return 0;const m=w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/,'').replace(/^y/,'').match(/[aeiouy]{1,2}/g);return Math.max(1,m?m.length:1)};
const fk=(t:string)=>{const sents=t.split(/[.!?]+\s|\n/).filter(s=>s.trim().split(/\s+/).length>2);const words=t.split(/\s+/).filter(w=>/[a-z]/i.test(w));const sy=words.reduce((a,w)=>a+syl(w),0);const ns=Math.max(1,sents.length);return {grade:+(0.39*words.length/ns+11.8*sy/words.length-15.59).toFixed(1),wps:+(words.length/ns).toFixed(1)}};
console.log('D3 readability (Flesch-Kincaid grade of understand+predict+modify+debug+hints1-2+reflect):');
for(const p of P as any[]){const t=[p.understand,p.predictPrompt,p.experimentHint,p.debugTip,p.progressiveHints?.[0]?.text??p.progressiveHints?.[0],p.explainPrompt].filter(Boolean).map((x:any)=>typeof x==='string'?x:JSON.stringify(x)).join('. ');const r=fk(t);console.log(p.id.padEnd(32),p.tier.padEnd(9),'FKgrade',r.grade,'words/sentence',r.wps)}
// D10
let rej=0,withDetail=0,named=0;const bad:string[]=[];
for(const p of P as any[]) for(const [n,sol,goal] of [['main',p.solutionProgram,p.goal],['transfer',p.transferChallenge.solutionProgram,p.transferChallenge.goal]] as any){
  const walk=(l:any[],path:number[],out:any[])=>l.forEach((c,i)=>{out.push({path:[...path,i],c});if(c.body)walk(c.body,[...path,i],out)});const all:any[]=[];walk(sol,[],all);
  const base:any=executeArtProgram(clone(sol));const bs=JSON.stringify(base.segments.map((q:any)=>[q.from,q.to]));
  for(const {path,c} of all){const pr=clone(sol);let l=pr;for(const k of path.slice(0,-1))l=l[k].body;const i=path[path.length-1];
    const ms:any[]=[];if(c.type==='forward'||c.type==='backward')ms.push(()=>{l[i].steps+=10});if(c.type==='turnLeft'||c.type==='turnRight')ms.push(()=>{l[i].degrees+=5});if(c.type==='repeat')ms.push(()=>{l[i].times+=1});ms.push(()=>{l.splice(i,1)});
    for(const m of ms){const q=clone(sol);let ll=q;for(const k of path.slice(0,-1))ll=ll[k].body;const old=ll;(function(){l=ll;})();
      const t=clone(sol);let l2=t;for(const k of path.slice(0,-1))l2=l2[k].body;const mm=m.toString();
      // apply on t
      if(mm.includes('steps'))l2[i].steps+=10;else if(mm.includes('degrees'))l2[i].degrees+=5;else if(mm.includes('times'))l2[i].times+=1;else l2.splice(i,1);
      const er:any=executeArtProgram(t);const r=gradeArtProgram(er,goal);if(!r.passed){rej++;const f=r.checks.filter((x:any)=>!x.passed);if(f.length&&f.every((x:any)=>x.label&&x.detail&&x.detail.length>10))withDetail++;else bad.push(p.id+' '+n);}}}}
console.log('D10: rejected mutants',rej,'with every failing check carrying a label+detail',withDetail,'; bad groups',[...new Set(bad)].length);
// starters
for(const p of P as any[]){const r=gradeArtProgram(executeArtProgram(clone(p.starterProgram)),p.goal);const f=r.checks.filter((x:any)=>!x.passed);console.log(p.id.padEnd(32),'starter passes?',r.passed,'failing',f.length,'all with detail',f.every((x:any)=>x.detail))}
