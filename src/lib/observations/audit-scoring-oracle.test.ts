/**
 * Independent acceptance audit (Claude) — Checkpoint E: independent mathematical reference for the weighted
 * classroom-observation scoring engine.
 *
 * The oracle below shares NO code with scoring.ts. It works in exact rational arithmetic (BigInt numerator /
 * denominator), so its rounding is exact half-up to one decimal place. Every generated case must agree 100%:
 *   applicable weight  A = Σ weights of domains not marked Not Applicable
 *   eligible weight    E = Σ weights of domains rated with an integer 1..5
 *   coverage           C = E / A × 100            (0 when A = 0)
 *   score              S = Σ (w × r) / (5 × E) × 100, reported only when E > 0 and C ≥ minimum coverage
 * Not Observed counts toward A (it lowers coverage) but never toward E (it is never a zero score);
 * Unanswered behaves the same as Not Observed for weight but is counted separately.
 */
import { describe, expect, it } from 'vitest';
import { computeObservationScore, sanitizeDomainRatings, summarizeObservationEvidenceForAppraisal, validateObservationRubric } from './scoring';
import { createDefaultFormalRubric, createDefaultWalkthroughRubric } from './rubrics';
import type { ClassroomObservation, DomainRatingEntry, ObservationRubric } from './types';

// ---------- exact rational arithmetic ----------
type Q = { n: bigint; d: bigint };
// BigInt() calls rather than 0n-style literals: the repository tsconfig targets below ES2020.
const [B0, B1, B2, B5, B10, B100] = [0, 1, 2, 5, 10, 100].map((x) => BigInt(x));
const gcd = (a: bigint, b: bigint): bigint => (b === B0 ? (a < B0 ? -a : a) : gcd(b, a % b));
const q = (n: bigint, d: bigint = B1): Q => {
  if (d < B0) { n = -n; d = -d; }
  const g = gcd(n, d) || B1;
  return { n: n / g, d: d / g };
};
const add = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
const mul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
const div = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
const cmp = (a: Q, b: Q) => { const x = a.n * b.d - b.n * a.d; return x < B0 ? -1 : x > B0 ? 1 : 0; };
/** Parse a finite decimal number (as written in the rubric) exactly. */
const fromDecimal = (x: number): Q => {
  const s = x.toString();
  if (s.includes('e')) throw new Error('oracle: exponent notation not used in cases');
  const [i, f = ''] = s.split('.');
  return q(BigInt(i + f), B10 ** BigInt(f.length));
};
/** Exact half-up rounding to one decimal place, returned as a JS number for comparison with the display value. */
const round1 = (x: Q): number => {
  const tenX = mul(x, q(B10));
  const floor = tenX.n >= B0 ? tenX.n / tenX.d : -((-tenX.n + tenX.d - B1) / tenX.d);
  const frac = add(tenX, q(-floor));
  const r = cmp(frac, q(B1, B2)) >= 0 ? floor + B1 : floor;
  return Number(r) / 10;
};
const toNum = (x: Q) => Number(x.n) / Number(x.d);

function oracle(rubric: ObservationRubric, ratings: DomainRatingEntry[]) {
  const by = new Map(ratings.map((r) => [r.domainId, r]));
  let A = q(B0), E = q(B0), WR = q(B0);
  let rated = 0, notObserved = 0, notApplicable = 0, unanswered = 0;
  for (const d of rubric.domains) {
    const w = fromDecimal(d.weight);
    const r = by.get(d.id)?.rating ?? null;
    if (r === 'not_applicable') { notApplicable++; continue; }
    A = add(A, w);
    if (r === 'not_observed') { notObserved++; continue; }
    if (typeof r === 'number' && Number.isInteger(r) && r >= 1 && r <= 5) {
      rated++; E = add(E, w); WR = add(WR, mul(w, q(BigInt(r))));
    } else unanswered++;
  }
  const coverage = A.n === B0 ? q(B0) : mul(div(E, A), q(B100));
  const sufficient = E.n > B0 && cmp(coverage, fromDecimal(rubric.minCoveragePercent)) >= 0;
  const score = sufficient ? mul(div(WR, mul(q(B5), E)), q(B100)) : null;
  return {
    applicable: A, eligible: E, coverage, score,
    coverageDisplay: round1(coverage),
    scoreDisplay: score ? round1(score) : null,
    rated, notObserved, notApplicable, unanswered,
    completeness: !sufficient ? 'insufficiently_assessed' : unanswered === 0 && notObserved === 0 ? 'complete' : 'sufficient',
  };
}

// ---------- deterministic case generation ----------
let seed = 20261215;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];

/** Weights that sum to exactly 100 in a given decimal resolution (1, 0.5 or 0.1). */
function randomWeights(n: number, step: number): number[] {
  const units = Math.round(100 / step);
  const cuts = new Set<number>();
  while (cuts.size < n - 1) cuts.add(1 + Math.floor(rand() * (units - 1)));
  const pts = [0, ...[...cuts].sort((a, b) => a - b), units];
  return pts.slice(1).map((p, i) => Number(((p - pts[i]) * step).toFixed(1)));
}
function rubricOf(weights: number[], minCoveragePercent: number): ObservationRubric {
  return {
    id: 'oracle', schoolId: 's', name: 'Oracle rubric', version: 'oracle/1', levelPreset: 'general', isWalkthrough: false,
    minCoveragePercent, active: true,
    domains: weights.map((w, i) => ({ id: `d${i}`, name: `Domain ${i}`, weight: w, description: '', indicators: [] })),
  };
}
const RATING_VALUES = [1, 2, 3, 4, 5, 'not_observed', 'not_applicable', null] as const;

function check(rubric: ObservationRubric, ratings: DomainRatingEntry[]) {
  const got = computeObservationScore(rubric, ratings);
  const exp = oracle(rubric, ratings);
  expect(got.applicableWeight).toBeCloseTo(toNum(exp.applicable), 9);
  expect(got.eligibleRatedWeight).toBeCloseTo(toNum(exp.eligible), 9);
  expect(got.assessedCoveragePercent).toBe(exp.coverageDisplay);
  expect(got.completeness).toBe(exp.completeness);
  expect(got.ratedDomainCount).toBe(exp.rated);
  expect(got.notObservedCount).toBe(exp.notObserved);
  expect(got.notApplicableCount).toBe(exp.notApplicable);
  expect(got.unansweredCount).toBe(exp.unanswered);
  if (exp.score === null) {
    expect(got.weightedScoreRaw).toBeNull();
    expect(got.weightedScoreDisplay).toBeNull();
    expect(got.canReleaseFormally).toBe(false);
  } else {
    expect(got.weightedScoreRaw).not.toBeNull();
    expect(got.weightedScoreRaw as number).toBeCloseTo(toNum(exp.score), 9);
    expect(got.weightedScoreDisplay).toBe(exp.scoreDisplay);
  }
}

describe('Checkpoint E — independent oracle agreement', () => {
  it('default presets: weights total exactly 100 and pass validation', () => {
    for (const p of ['general', 'early_years', 'primary', 'jhs', 'shs'] as const) {
      const r = createDefaultFormalRubric('s', p);
      expect(r.domains.reduce((a, d) => a + d.weight, 0)).toBe(100);
      expect(validateObservationRubric(r).valid).toBe(true);
    }
    const w = createDefaultWalkthroughRubric('s');
    expect(w.domains.reduce((a, d) => a + d.weight, 0)).toBe(100);
    expect(validateObservationRubric(w).valid).toBe(true);
  });

  it('exhaustive: every rating value on every domain of the default 10-domain rubric (single-domain variation)', () => {
    const r = createDefaultFormalRubric('s', 'general');
    let n = 0;
    for (const base of RATING_VALUES) {
      for (const d of r.domains) {
        for (const v of RATING_VALUES) {
          const ratings = r.domains.map((x) => ({ domainId: x.id, rating: x.id === d.id ? v : base, evidence: '', exclusionReason: 'reason' })) as DomainRatingEntry[];
          check(r, ratings); n++;
        }
      }
    }
    expect(n).toBe(8 * 10 * 8);
  });

  it('randomised: 6,000 cases over custom rubrics (2–12 domains; integer, 0.5 and 0.1 weight steps; minimum coverage 20–100%)', () => {
    let n = 0;
    const disagreements: string[] = [];
    for (let i = 0; i < 6000; i++) {
      const domains = 2 + Math.floor(rand() * 11);
      const rubric = rubricOf(randomWeights(domains, pick([1, 1, 0.5, 0.1])), pick([20, 50, 60, 60, 75, 90, 100, 33.3]));
      expect(validateObservationRubric(rubric).valid).toBe(true);
      const ratings = rubric.domains.map((d) => ({ domainId: d.id, rating: pick(RATING_VALUES), evidence: '' })) as DomainRatingEntry[];
      try { check(rubric, ratings); } catch (err: any) { disagreements.push(`case ${i}: ${String(err?.message).split('\n')[0]}`); }
      n++;
    }
    expect(n).toBe(6000);
    // 100% agreement required. On candidate 8e751f58 this list was non-empty (half-up rounding at exact .x5 values).
    expect(disagreements, `${disagreements.length} disagreements, e.g. ${disagreements.slice(0, 5).join(' | ')}`).toEqual([]);
  });

  it('boundaries: all Not Applicable, all Not Observed, all Unanswered, exactly-at and just-below minimum coverage', () => {
    const r = rubricOf([25, 25, 25, 25], 50);
    const all = (v: any) => r.domains.map((d) => ({ domainId: d.id, rating: v, evidence: '', exclusionReason: 'x' }));
    for (const v of ['not_applicable', 'not_observed', null]) {
      const s = computeObservationScore(r, all(v) as DomainRatingEntry[]);
      expect(s.weightedScoreRaw).toBeNull();
      expect(s.canReleaseFormally).toBe(false);
      check(r, all(v) as DomainRatingEntry[]);
    }
    // exactly 50% coverage (2 of 4 equal domains) → sufficient
    const at = [5, 1, 'not_observed', null].map((v, i) => ({ domainId: `d${i}`, rating: v, evidence: '' })) as DomainRatingEntry[];
    expect(computeObservationScore(r, at).weightedScoreDisplay).toBe(60);
    check(r, at);
    // 49.9% coverage → insufficient, no score
    const r2 = rubricOf([49.9, 50.1], 50);
    const below = [{ domainId: 'd0', rating: 5, evidence: '' }, { domainId: 'd1', rating: 'not_observed', evidence: '' }] as DomainRatingEntry[];
    expect(computeObservationScore(r2, below).weightedScoreDisplay).toBeNull();
    check(r2, below);
  });

  it('rounding: exact .x5 values round half-up (coverage 51/80 = 63.75% → 63.8%)', () => {
    const r = rubricOf([51, 29], 20);
    // weights are rescaled so that the rubric still totals 100
    r.domains = [
      { id: 'd0', name: 'a', weight: 51, description: '', indicators: [] },
      { id: 'd1', name: 'b', weight: 29, description: '', indicators: [] },
      { id: 'd2', name: 'c', weight: 20, description: '', indicators: [] },
    ];
    const ratings = [
      { domainId: 'd0', rating: 4, evidence: '' },
      { domainId: 'd1', rating: 'not_observed', evidence: '' },
      { domainId: 'd2', rating: 'not_applicable', evidence: '', exclusionReason: 'n/a' },
    ] as DomainRatingEntry[];
    expect(computeObservationScore(r, ratings).assessedCoveragePercent).toBe(63.8);
    check(r, ratings);
  });

  it('Not Applicable is excluded (does not lower coverage); Not Observed lowers coverage; neither becomes a zero score', () => {
    const r = rubricOf([50, 30, 20], 50);
    const na = computeObservationScore(r, [
      { domainId: 'd0', rating: 4, evidence: '' }, { domainId: 'd1', rating: 4, evidence: '' },
      { domainId: 'd2', rating: 'not_applicable', evidence: '', exclusionReason: 'No ICT available' },
    ]);
    expect(na.assessedCoveragePercent).toBe(100);
    expect(na.weightedScoreDisplay).toBe(80);
    const no = computeObservationScore(r, [
      { domainId: 'd0', rating: 4, evidence: '' }, { domainId: 'd1', rating: 4, evidence: '' },
      { domainId: 'd2', rating: 'not_observed', evidence: '' },
    ]);
    expect(no.assessedCoveragePercent).toBe(80);
    expect(no.weightedScoreDisplay).toBe(80); // not dragged towards 0
  });

  it('non-permitted ratings (3.5, "4", 0, 6, NaN) are never scored', () => {
    const r = rubricOf([50, 50], 20);
    for (const bad of [3.5, '4', 0, 6, Number.NaN, -1, {}]) {
      const s = computeObservationScore(r, [{ domainId: 'd0', rating: 5, evidence: '' }, { domainId: 'd1', rating: bad as any, evidence: '' }]);
      expect(s.ratedDomainCount).toBe(1);
      expect(s.unansweredCount).toBe(1);
      expect(s.weightedScoreDisplay).toBe(100);
    }
  });

  it('invalid rubric configurations are rejected', () => {
    const ok = rubricOf([60, 40], 60);
    expect(validateObservationRubric(ok).valid).toBe(true);
    expect(validateObservationRubric(rubricOf([60, 39.9], 60)).valid).toBe(false); // totals 99.9
    expect(validateObservationRubric(rubricOf([60, 41], 60)).valid).toBe(false); // totals 101
    expect(validateObservationRubric(rubricOf([100, 0], 60)).valid).toBe(false); // zero weight
    expect(validateObservationRubric(rubricOf([110, -10], 60)).valid).toBe(false);
    expect(validateObservationRubric({ ...ok, domains: [] }).valid).toBe(false);
    expect(validateObservationRubric({ ...ok, domains: [ok.domains[0], { ...ok.domains[1], id: 'd0' }] }).valid).toBe(false); // duplicate id
    expect(validateObservationRubric({ ...ok, minCoveragePercent: 10 }).valid).toBe(false);
    expect(validateObservationRubric({ ...ok, name: ' ' }).valid).toBe(false);
    expect(validateObservationRubric({ ...ok, domains: [{ ...ok.domains[0], weight: Number.NaN }, ok.domains[1]] }).valid).toBe(false);
  });

  it('historical integrity: a released score is recomputed from its own rubric snapshot, unaffected by later rubric edits', () => {
    const snapshot = createDefaultFormalRubric('s', 'jhs');
    const ratings = snapshot.domains.map((d, i) => ({ domainId: d.id, rating: ((i % 5) + 1) as 1 | 2 | 3 | 4 | 5, evidence: '' }));
    const before = computeObservationScore(snapshot, ratings);
    const frozen = JSON.parse(JSON.stringify(snapshot)) as ObservationRubric;
    // School later edits its live rubric (weights moved between domains)
    const live = JSON.parse(JSON.stringify(snapshot)) as ObservationRubric;
    live.domains[0].weight = 25; live.domains[1].weight = 0.0001;
    expect(computeObservationScore(frozen, ratings)).toEqual(before);
  });

  it('sanitizeDomainRatings: drops unknown domains and duplicates; keeps only permitted values', () => {
    const r = rubricOf([50, 50], 20);
    const s = sanitizeDomainRatings(r, [
      { domainId: 'd0', rating: 5, evidence: 'first' },
      { domainId: 'd0', rating: 1, evidence: 'duplicate' },
      { domainId: 'ghost', rating: 5, evidence: '' },
      { domainId: 'd1', rating: 3.5, evidence: 'x'.repeat(5000) },
    ]);
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ domainId: 'd0', rating: 5, evidence: 'first' });
    expect(s[1].rating).toBeNull();
    expect(s[1].evidence.length).toBe(1500);
  });
});

describe('Checkpoint G — appraisal evidence aggregation', () => {
  const base = (over: Partial<ClassroomObservation>): ClassroomObservation => ({
    id: 'o', schoolId: 's', teacherId: 't', teacherName: 'T', observerId: 'h', observerName: 'H', classId: 'c', className: 'C',
    lessonTopic: 'L', observationDate: '2026-10-01', durationMinutes: 40, academicYear: '2026/2027', term: 'First Term',
    observationType: 'formal', schedulingMode: 'scheduled', status: 'released', lessonPlanAvailability: 'unavailable',
    rubricId: 'default-formal-general', rubricVersion: 'nts-default-general/1.1', rubricSnapshot: createDefaultFormalRubric('s'),
    domainRatings: [], scoring: { weightedScoreRaw: 80 } as any, strengths: '', improvementAreas: '', recommendations: '',
    supportRequired: '', actionItems: [], followUpRequired: false, eligibleForAppraisal: true, acknowledged: false,
    amendments: [], version: 1, createdAt: '', updatedAt: '', ...over,
  });

  it('excludes drafts, scheduled records and walkthroughs; deduplicates; averages one instrument only', () => {
    const s = summarizeObservationEvidenceForAppraisal([
      base({ id: 'a', scoring: { weightedScoreRaw: 80 } as any }),
      base({ id: 'a', scoring: { weightedScoreRaw: 80 } as any }), // duplicate
      base({ id: 'b', scoring: { weightedScoreRaw: 60 } as any, status: 'acknowledged' }),
      base({ id: 'c', status: 'draft', scoring: { weightedScoreRaw: 0 } as any }),
      base({ id: 'd', status: 'scheduled' }),
      base({ id: 'e', observationType: 'walkthrough', eligibleForAppraisal: false, scoring: { weightedScoreRaw: 10 } as any }),
    ]);
    expect(s.eligibleCount).toBe(2);
    expect(s.averageScorePercent).toBe(70);
    expect(s.walkthroughExcludedCount).toBe(1);
  });

  it('two different custom rubrics that share a version label are treated as different instruments (no combined average)', () => {
    const s = summarizeObservationEvidenceForAppraisal([
      base({ id: 'a', rubricId: 'custom-a', rubricVersion: 'school-custom/1', scoring: { weightedScoreRaw: 90 } as any }),
      base({ id: 'b', rubricId: 'custom-b', rubricVersion: 'school-custom/1', scoring: { weightedScoreRaw: 50 } as any }),
    ]);
    expect(s.mixedRubricWarning).toBe(true);
    expect(s.averageScorePercent).toBeNull();
    expect(s.domainAverages).toEqual([]);
  });
});
