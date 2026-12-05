// Runs the P2A-001 worst case (360^4 empty repeats). Run under an external timeout: it is expected NOT to finish on a vulnerable engine.
import { executeArtProgram } from '../../../../src/lib/art-studio/turtle-engine';
const leaf: any[] = [];
const r4 = (b: any[]) => [{ id: 'r', type: 'repeat', times: 360, body: b }];
const prog = r4(r4(r4(r4(leaf)))) as any;
const t0 = Date.now();
const r = executeArtProgram(prog);
console.log(`FINISHED in ${Date.now() - t0} ms ok=${r.ok} error=${r.error ?? ''}`);
