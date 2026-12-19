import { runPseudocode } from '../../../../src/lib/pseudocode-runner';
import { CODING_PLATFORM_PILOT_CHALLENGES as P } from '../../../../src/lib/coding-platform/pilot-challenges';
const norm=(s:string)=>s.replace(/\r/g,'').trim();
const run=(code:string,stdin:string)=>{ try{ const r:any=runPseudocode(code,stdin); return r.error?('ERR'):norm(Array.isArray(r.output)?r.output.join('\n'):String(r.output)); }catch(e){return 'ERR';} };
const passAll=(id:string,code:string)=>{ const ch=P.find(c=>c.id===id)!; return ch.publicTests.every(t=>run(code,t.stdin)===t.expectedStdout); };
const A='\u2190';
const classifier=(d:string,p:string)=>`DECLARE Score : INTEGER\nINPUT Score\nIF ${d} THEN\n  OUTPUT "Distinction"\nELSE\n  IF ${p} THEN\n    OUTPUT "Pass"\n  ELSE\n    OUTPUT "Retry"\n  ENDIF\nENDIF\n`;
const canteen=(e:string)=>`DECLARE Price, Qty, Total : INTEGER\nINPUT Price\nINPUT Qty\nTotal ${A} ${e}\nOUTPUT "Total:", Total\n`;
const accum=(lo:string,hi:string,mod:string)=>`DECLARE N, I, Total : INTEGER\nINPUT N\nTotal ${A} 0\nFOR I ${A} ${lo} TO ${hi}\n  IF I MOD 2 = ${mod} THEN\n    Total ${A} Total + I\n  ENDIF\nNEXT I\nOUTPUT Total\n`;
const sets:[string,[string,string,boolean][]][]=[
 ['code-primary-canteen-receipt',[['reference',canteen('Price * Qty'),true],['Price+Qty',canteen('Price + Qty'),false],['Price*Qty+1',canteen('Price * Qty + 1'),false],['Price*Price',canteen('Price * Price'),false],['Qty*Qty',canteen('Qty * Qty'),false],['Price*(Qty+0) equivalent',canteen('Price * (Qty + 0)'),true],['0 if Qty<1 else product (equivalent)',canteen('Price * Qty'),true],['Price*Qty+Qty*0 (equiv)',canteen('Price * Qty + Qty * 0'),true],['(Price+1)*Qty',canteen('(Price + 1) * Qty'),false],['Price*Qty + Price',canteen('Price * Qty + Price'),false]]],
 ['code-jhs-grade-classifier',[['reference',classifier('Score >= 80','Score >= 50'),true],['>80',classifier('Score > 80','Score >= 50'),false],['pass >50',classifier('Score >= 80','Score > 50'),false],['>=79',classifier('Score >= 79','Score >= 50'),false],['>=81',classifier('Score >= 81','Score >= 50'),false],['pass >=49',classifier('Score >= 80','Score >= 49'),false],['pass >=51',classifier('Score >= 80','Score >= 51'),false],['pass >=40',classifier('Score >= 80','Score >= 40'),false],['dist >=90',classifier('Score >= 90','Score >= 50'),false],['dist >=100',classifier('Score >= 100','Score >= 50'),false],['pass >=1',classifier('Score >= 80','Score >= 1'),false]]],
 ['code-advanced-bounded-accumulator',[['reference',accum('1','N','0'),true],['TO N-1',accum('1','N - 1','0'),false],['odd',accum('1','N','1'),false],['FROM 2 equiv',accum('2','N','0'),true],['TO N+1',accum('1','N + 1','0'),false],['FROM 0 equiv',accum('0','N','0'),true],['TO N-2',accum('1','N - 2','0'),false],['FROM 3 (skips 2: NOT equivalent)',accum('3','N','0'),false]]]
];
let bad=0;
for(const [id,ms] of sets){ for(const [name,code,shouldPass] of ms){ const p=passAll(id,code); const ok=p===shouldPass; if(!ok)bad++; console.log((ok?'ok  ':'BAD ')+id.padEnd(36)+name.padEnd(36)+'publicTestsPass='+p+' expected='+shouldPass); } }
console.log('MUTATION ROWS', sets.reduce((a,s)=>a+s[1].length,0), 'BAD', bad);

