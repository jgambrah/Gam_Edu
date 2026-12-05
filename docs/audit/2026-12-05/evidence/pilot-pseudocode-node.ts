import { runPseudocode } from '../../../../src/lib/pseudocode-runner';
import { CODING_PLATFORM_PILOT_CHALLENGES as P } from '../../../../src/lib/coding-platform/pilot-challenges';
const norm=(s:string)=>s.replace(/\r/g,'').trim();
for (const ch of P) {
  const res = (code:string)=>ch.publicTests.map(t=>{ const r:any=runPseudocode(code,t.stdin); const out=Array.isArray(r.output)?r.output.join('\n'):String(r.output); return (r.ok!==false && !r.error && norm(out)===t.expectedStdout) ? 'P' : 'F'; }).join('');
  const hasArrow = ch.pseudocodeSolution.includes('\u2190');
  console.log(ch.id, 'solution', res(ch.pseudocodeSolution), 'starter', res(ch.pseudocodeStarter), 'arrow-glyph-in-solution=', hasArrow);
}
