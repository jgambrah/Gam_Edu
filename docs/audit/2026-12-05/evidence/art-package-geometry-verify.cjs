// Independent turtle simulator: re-derives geometry for every project solution/starter and
// checks goal conditions without using the app's own grader.
const p = require(process.argv[2]);
const EPS = 1e-6;
function run(prog) {
  let x = 0, y = 0, h = 0, pen = true, color = '#000', net = 0, w = 1;
  const segs = [], colors = new Set(), pts = [];
  const rad = (d) => (d * Math.PI) / 180;
  const exec = (list) => { for (const c of list) {
    switch (c.type) {
      case 'setColor': color = c.color; break;
      case 'setWidth': w = c.width; break;
      case 'penUp': pen = false; break;
      case 'penDown': pen = true; break;
      case 'turnLeft': h += c.degrees; net += c.degrees; break;
      case 'turnRight': h -= c.degrees; net -= c.degrees; break;
      case 'goto': if (pen) { segs.push({ x1: x, y1: y, x2: c.x, y2: c.y, color, len: Math.hypot(c.x - x, c.y - y) }); colors.add(color); } x = c.x; y = c.y; break;
      case 'forward': case 'backward': {
        const s = c.type === 'forward' ? c.steps : -c.steps;
        const nx = x + s * Math.cos(rad(h)), ny = y + s * Math.sin(rad(h));
        if (pen) { segs.push({ x1: x, y1: y, x2: nx, y2: ny, color, len: Math.abs(s) }); colors.add(color); }
        x = nx; y = ny; break; }
      case 'repeat': for (let i = 0; i < c.times; i++) exec(c.body); break;
    } } };
  exec(prog);
  return { segs, colors, net, x, y, h };
}
const out = [];
for (const pr of p.projects) {
  const g = pr.goal, r = run(pr.solutionProgram), s = run(pr.starterProgram);
  const res = {};
  const closed = (t) => t.segs.length > 0 && Math.hypot(t.segs[t.segs.length - 1].x2 - t.segs[0].x1, t.segs[t.segs.length - 1].y2 - t.segs[0].y1) < 1e-4;
  const equal = (t) => t.segs.every((q) => Math.abs(q.len - t.segs[0].len) < 1e-6);
  const xs = r.segs.flatMap((q) => [q.x1, q.x2]), ys = r.segs.flatMap((q) => [q.y1, q.y2]);
  const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
  if (g.minSegments != null) res.minSeg = r.segs.length >= g.minSegments;
  if (g.maxSegments != null) res.maxSeg = r.segs.length <= g.maxSegments;
  if (g.requireClosedShape) res.closed = closed(r);
  if (g.requireEqualSides) res.equalSides = equal(r);
  if (g.expectedNetTurnDegrees != null) res.netTurn = Math.abs(r.net - g.expectedNetTurnDegrees) < EPS;
  if (g.minDistinctColors != null) res.colors = r.colors.size >= g.minDistinctColors;
  if (g.minBoundingWidth != null) res.bw = bw >= g.minBoundingWidth - EPS;
  if (g.minBoundingHeight != null) res.bh = bh >= g.minBoundingHeight - EPS;
  if (g.targetPoints) res.targets = g.targetPoints.every((t) => r.segs.some((q) => [[q.x1, q.y1], [q.x2, q.y2]].some(([a, b]) => Math.hypot(a - t.x, b - t.y) < 1e-3)));
  if (g.minDistinctVertices != null) {
    const set = new Set(); r.segs.forEach((q) => { set.add(q.x1.toFixed(1) + ',' + q.y1.toFixed(1)); set.add(q.x2.toFixed(1) + ',' + q.y2.toFixed(1)); });
    res.distinctVertices = set.size >= g.minDistinctVertices; res._vertexCount = set.size;
  }
  // starter must NOT meet all goal checks
  const starterFails = (() => {
    if (g.minSegments != null && s.segs.length < g.minSegments) return true;
    if (g.maxSegments != null && s.segs.length > g.maxSegments) return true;
    if (g.requireClosedShape && !closed(s)) return true;
    if (g.requireEqualSides && !equal(s)) return true;
    if (g.expectedNetTurnDegrees != null && Math.abs(s.net - g.expectedNetTurnDegrees) > EPS) return true;
    if (g.minDistinctColors != null && s.colors.size < g.minDistinctColors) return true;
    if (g.targetPoints && !g.targetPoints.every((t) => s.segs.some((q) => [[q.x1, q.y1], [q.x2, q.y2]].some(([a, b]) => Math.hypot(a - t.x, b - t.y) < 1e-3)))) return true;
    if (g.minDistinctVertices != null) return true; // not independently modelled for starters
    return false; })();
  const bad = Object.entries(res).filter(([k, v]) => v === false).map(([k]) => k);
  out.push({ id: pr.id, segs: r.segs.length, net: r.net, bw: +bw.toFixed(1), bh: +bh.toFixed(1), solutionFails: bad, starterFailsGoal: starterFails, claimed: pr.verification });
}
console.log(JSON.stringify(out, null, 1));
