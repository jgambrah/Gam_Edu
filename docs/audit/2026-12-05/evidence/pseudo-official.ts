import { runPseudocode } from '../../../../src/lib/pseudocode-runner';
const cases: [string,string,string][] = [
 ['DIV function form','OUTPUT DIV(7,2)','3'],
 ['MOD function form','OUTPUT MOD(7,2)','1'],
 ['SUBSTRING("Happy Days",1,5) (official example)','OUTPUT SUBSTRING("Happy Days", 1, 5)','Happy'],
 ['LENGTH("Happy Days") (official example)','OUTPUT LENGTH("Happy Days")','10'],
 ['UCASE("Happy") (official example)','OUTPUT UCASE("Happy")','HAPPY'],
 ['ROUND(3.14159,2)','OUTPUT ROUND(3.14159, 2)','3.14'],
 ['ROUND(RANDOM()*6,0) always an integer 0..6 (official example)','FOR I <- 1 TO 300\n X <- ROUND(RANDOM() * 6, 0)\n IF X < 0 OR X > 6 OR X <> INT(X) THEN\n  OUTPUT "BAD"\n ENDIF\nNEXT I\nOUTPUT "done"','done'],
 ['LEFT is NOT in 0478 guide: accepted by runner?','OUTPUT LEFT("Computer", 3)','(info)'],
];
for (const [n,s,e] of cases){ const r:any = runPseudocode(s,''); const out=Array.isArray(r.output)?r.output.join('\n'):String(r.output); console.log((out===e?'PASS':'DIFF'), n, JSON.stringify({expected:e,got:out,err:r.error})); }
