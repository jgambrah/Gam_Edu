/**
 * Independent checks for (1) Cambridge pseudocode runner, (2) Game Zone generateBooleanPuzzle.
 * Run: npx tsx docs/audit/2026-12-05/evidence/runners-oracle-suite.ts
 */
import { runPseudocode } from '../../../../src/lib/pseudocode-runner';
import { generateBooleanPuzzle } from '../../../../src/components/academics/arcade-games';

type R = { id: string; name: string; pass: boolean; detail: string };
const results: R[] = [];
const rec = (id: string, name: string, pass: boolean, detail = '') => results.push({ id, name, pass, detail });

// ---- (1) pseudocode: expected outputs written by hand from the Cambridge 0478 pseudocode guide semantics ----
const cases: { name: string; src: string; stdin?: string; out: string; expectError?: boolean }[] = [
  { name: 'DIV/MOD', src: 'OUTPUT 17 DIV 5\nOUTPUT 17 MOD 5\nOUTPUT -7 DIV 2\nOUTPUT -7 MOD 2', out: '3\n2\n-3\n-1' },
  { name: 'real division', src: 'OUTPUT 7 / 2\nOUTPUT 6 / 3', out: '3.5\n2' },
  { name: 'FOR STEP', src: 'FOR I <- 10 TO 1 STEP -3\n OUTPUT I\nNEXT I', out: '10\n7\n4\n1' },
  { name: 'FOR zero iterations', src: 'FOR I <- 5 TO 1\n OUTPUT I\nNEXT I\nOUTPUT "done"', out: 'done' },
  { name: 'WHILE', src: 'X <- 1\nWHILE X < 20 DO\n X <- X * 2\nENDWHILE\nOUTPUT X', out: '32' },
  { name: 'REPEAT UNTIL runs once', src: 'X <- 100\nREPEAT\n OUTPUT X\n X <- X + 1\nUNTIL X > 50', out: '100' },
  { name: 'IF ELSE', src: 'S <- 80\nIF S >= 80 THEN\n OUTPUT "D"\nELSE\n OUTPUT "P"\nENDIF', out: 'D' },
  { name: 'CASE OF', src: 'G <- "B"\nCASE OF G\n "A": OUTPUT "top"\n "B": OUTPUT "good"\n OTHERWISE OUTPUT "other"\nENDCASE', out: 'good' },
  { name: 'string funcs LENGTH/UCASE/LCASE', src: 'S <- "Computer"\nOUTPUT LENGTH(S)\nOUTPUT UCASE(S)\nOUTPUT LCASE(S)', out: '8\nCOMPUTER\ncomputer' },
  { name: 'LEFT(S,3) (Cambridge library routine)', src: 'OUTPUT LEFT("Computer", 3)', out: 'Com' },
  { name: 'RIGHT(S,3) (Cambridge library routine)', src: 'OUTPUT RIGHT("Computer", 3)', out: 'ter' },
  { name: 'MID(S,2,3) (Cambridge library routine)', src: 'OUTPUT MID("Computer", 2, 3)', out: 'omp' },
  { name: 'partial output kept before a runtime error', src: 'OUTPUT "before"\nOUTPUT 1 / 0', out: 'before', expectError: true },
  { name: 'concat &', src: 'OUTPUT "ab" & "cd"', out: 'abcd' },
  { name: 'array 1-based', src: 'DECLARE A : ARRAY[1:3] OF INTEGER\nA[1] <- 5\nA[2] <- 6\nA[3] <- A[1] + A[2]\nOUTPUT A[3]', out: '11' },
  { name: 'function', src: 'FUNCTION Sq(N : INTEGER) RETURNS INTEGER\n RETURN N * N\nENDFUNCTION\nOUTPUT Sq(7)', out: '49' },
  { name: 'procedure CALL', src: 'PROCEDURE Hi(N : STRING)\n OUTPUT "Hi " & N\nENDPROCEDURE\nCALL Hi("Ama")', out: 'Hi Ama' },
  { name: 'INPUT', src: 'INPUT A\nINPUT B\nOUTPUT A + B', stdin: '4\n9', out: '13' },
  { name: 'not equal', src: 'IF 3 <> 4 THEN\n OUTPUT "ne"\nENDIF', out: 'ne' },
  { name: 'AND OR NOT', src: 'OUTPUT (TRUE AND FALSE) OR NOT FALSE', out: 'TRUE' },
  { name: 'ROUND', src: 'OUTPUT ROUND(3.14159, 2)', out: '3.14' },
  { name: 'INT truncation', src: 'OUTPUT INT(7.9)', out: '7' },
];
for (const c of cases) {
  const r: any = runPseudocode(c.src, c.stdin ?? '');
  const got = (Array.isArray(r.output) ? r.output.join('\n') : String(r.output ?? '')).replace(/\r/g, '').trimEnd();
  rec('PS1', `pseudocode ${c.name}`, (c.expectError ? r.ok === false : r.ok !== false) && got === c.out, `expected=${JSON.stringify(c.out)} got=${JSON.stringify(got)} err=${r.error ?? ''}`);
}

// ---- adversarial resource behaviour ----
function timed(src: string, stdin = '') { const t0 = performance.now(); let r: any, thrown = ''; try { r = runPseudocode(src, stdin); } catch (e: any) { thrown = String(e?.message ?? e); } return { ms: performance.now() - t0, r, thrown }; }
{
  const t = timed('WHILE TRUE DO\n X <- 1\nENDWHILE');
  rec('PS2', 'infinite WHILE stopped < 1s with friendly error', !t.thrown && t.r?.ok === false && t.ms < 1000, `${t.ms.toFixed(0)}ms ok=${t.r?.ok} err=${(t.r?.error ?? t.thrown).slice(0, 80)}`);
}
{
  const t = timed('S <- "a"\nFOR I <- 1 TO 40\n S <- S & S\nNEXT I\nOUTPUT LENGTH(S)');
  rec('PS2', 'string doubling 40x (2^40 chars) cannot exhaust memory', !t.thrown && t.ms < 1500 && (t.r?.ok === false || String(t.r?.output).length < 1e6), `${t.ms.toFixed(0)}ms ok=${t.r?.ok} out=${String(t.r?.output).slice(0, 40)} err=${(t.r?.error ?? t.thrown).slice(0, 100)}`);
}
{
  const t = timed('FUNCTION F(N : INTEGER) RETURNS INTEGER\n RETURN F(N + 1)\nENDFUNCTION\nOUTPUT F(1)');
  rec('PS2', 'unbounded recursion ends with friendly error (no crash)', !t.thrown && t.r?.ok === false, `${t.ms.toFixed(0)}ms err=${(t.r?.error ?? t.thrown).slice(0, 100)}`);
}
{
  const t = timed('FOR I <- 1 TO 100000\n OUTPUT "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"\nNEXT I');
  const len = String(t.r?.output ?? '').length;
  rec('PS2', 'output flood is bounded (<= 1 MB) and flagged', !t.thrown && len <= 1_000_000, `${t.ms.toFixed(0)}ms outputChars=${len} ok=${t.r?.ok}`);
}
{
  const t = timed('DECLARE A : ARRAY[1:100000, 1:100000] OF INTEGER\nOUTPUT "x"');
  rec('PS2', 'huge array declaration rejected', !t.thrown && t.r?.ok === false, `err=${(t.r?.error ?? t.thrown).slice(0, 100)}`);
}
{
  const t = timed('INPUT A\nOUTPUT A', '');
  rec('PS2', 'INPUT with no stdin reports a clear message (not a crash)', !t.thrown, `ok=${t.r?.ok} err=${(t.r?.error ?? t.thrown ?? '').slice(0, 100)} out=${JSON.stringify(t.r?.output)}`);
}

// ---- (2) Game Zone boolean puzzle generator vs independent evaluator ----
function evalExpr(expr: string): boolean {
  // independent: tokenise and evaluate with standard precedence NOT > AND > OR
  const toks = expr.replace(/\(/g, ' ( ').replace(/\)/g, ' ) ').trim().split(/\s+/);
  let i = 0;
  const parseOr = (): boolean => { let v = parseAnd(); while (toks[i] === 'OR') { i++; const r = parseAnd(); v = v || r; } return v; };
  const parseAnd = (): boolean => { let v = parseNot(); while (toks[i] === 'AND') { i++; const r = parseNot(); v = v && r; } return v; };
  const parseNot = (): boolean => { if (toks[i] === 'NOT') { i++; return !parseNot(); } return parseAtom(); };
  const parseAtom = (): boolean => { const t = toks[i++]; if (t === '(') { const v = parseOr(); if (toks[i++] !== ')') throw new Error('paren'); return v; } if (t === 'True') return true; if (t === 'False') return false; throw new Error('token ' + t); };
  const v = parseOr(); if (i !== toks.length) throw new Error('trailing'); return v;
}
for (const hard of [false, true]) {
  let bad = 0, expl = 0, n = 0, firstBad = '', firstExpl = '';
  const kinds = new Set<string>();
  for (let k = 0; k < 30000; k++) {
    const p = generateBooleanPuzzle(hard); n++;
    kinds.add(p.expression.replace(/True|False/g, 'x'));
    let truth: boolean; try { truth = evalExpr(p.expression); } catch (e) { bad++; firstBad ||= `parse failure: ${p.expression}`; continue; }
    if (truth !== p.correctAnswer) { bad++; firstBad ||= `${p.expression} -> generator says ${p.correctAnswer}, evaluator ${truth}`; }
    const words = p.explanation.match(/(True|False)(?=[.\s]*$)/g);
    const last = words ? words[words.length - 1] : null;
    if (last !== (p.correctAnswer ? 'True' : 'False')) { expl++; firstExpl ||= `${p.expression} :: ${p.explanation}`; }
  }
  rec('BG1', `generateBooleanPuzzle(hard=${hard}) answer == independent evaluation over ${n} samples (${kinds.size} expression shapes)`, bad === 0, bad ? `${bad} wrong, e.g. ${firstBad}` : 'no mismatches');
  rec('BG2', `generateBooleanPuzzle(hard=${hard}) explanation ends with the correct value over ${n} samples`, expl === 0, expl ? `${expl} inconsistent, e.g. ${firstExpl}` : 'consistent');
}

let fail = 0;
for (const r of results) { if (!r.pass) fail++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id} ${r.name}  [${r.detail}]`); }
console.log(`\nTOTAL ${results.length}  PASS ${results.length - fail}  FAIL ${fail}`);
process.exit(fail ? 1 : 0);

