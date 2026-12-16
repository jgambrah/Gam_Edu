import { roundHalfUpScore } from '@/lib/academic-series';

export interface AcademicHealthSnapshot {
    avgScore: number;
    passingRate: number;
    topSubject: string;
    topSubjectScore: number;
    totalAssessments: number;
    syncedAt: string | null;
}

function toIsoStringSafe(v: any): string | null {
    if (!v) return null;
    if (typeof v.toDate === 'function') {
        try {
            return v.toDate().toISOString();
        } catch {
            return null;
        }
    }
    if (typeof v === 'string') return v;
    if (v instanceof Date) return v.toISOString();
    return null;
}

/**
 * Extracts live Academic Health metrics from the server-maintained 1-document rollup
 * `academicSummary/{schoolId}__{termId}` (cost: 1 Firestore read, updated automatically on every mark write).
 */
export function extractAcademicHealthFromSummaryDoc(docData: any): AcademicHealthSnapshot | null {
    if (!docData || typeof docData !== 'object') return null;
    const totals = docData.totals;
    const count = Number(totals?.c) || 0;
    const sumPct = Number(totals?.s) || 0;
    const passCount = Number(totals?.p) || 0;
    if (count <= 0) return null;

    const avgScore = Math.min(100, Math.max(0, roundHalfUpScore(sumPct / count)));
    const passingRate = Math.min(100, Math.max(0, roundHalfUpScore((passCount / count) * 100)));

    let topSubject = '';
    let bestAvg = -1;
    const subjects = docData.subjects && typeof docData.subjects === 'object' ? docData.subjects : {};
    for (const [subId, entry] of Object.entries(subjects as Record<string, any>)) {
        const subCount = Number(entry?.c) || 0;
        const subSum = Number(entry?.s) || 0;
        if (subCount <= 0) continue;
        const avg = subSum / subCount;
        if (avg > bestAvg) {
            bestAvg = avg;
            topSubject = String(entry?.name || subId || '').trim();
        }
    }

    return {
        avgScore,
        passingRate,
        topSubject,
        topSubjectScore: bestAvg >= 0 ? Math.min(100, Math.max(0, roundHalfUpScore(bestAvg))) : 0,
        totalAssessments: count,
        syncedAt: toIsoStringSafe(docData.updatedAt) || new Date().toISOString(),
    };
}

/**
 * Fallback calculation from a bounded list of current-term assessment documents
 * (only used when `academicSummary/{schoolId}__{termId}` does not exist yet).
 */
export function computeAcademicHealthFromAssessments(docs: any[]): AcademicHealthSnapshot {
    let totalPct = 0;
    let count = 0;
    let passingCount = 0;
    const subjects: Record<string, { total: number; count: number }> = {};

    (docs || []).forEach((a) => {
        if (!a) return;
        const score = Number(a.score);
        const max = Number(a.maxScore);
        if (!Number.isFinite(score) || score < 0 || !Number.isFinite(max) || max <= 0) return;
        const pct = Math.min(100, (score / max) * 100);
        totalPct += pct;
        count++;
        if (pct >= 50) passingCount++;
        if (a.subjectName) {
            if (!subjects[a.subjectName]) subjects[a.subjectName] = { total: 0, count: 0 };
            subjects[a.subjectName].total += pct;
            subjects[a.subjectName].count++;
        }
    });

    const avgScore = count > 0 ? Math.min(100, roundHalfUpScore(totalPct / count)) : 0;
    const passingRate = count > 0 ? Math.min(100, roundHalfUpScore((passingCount / count) * 100)) : 0;

    let topSubject = '';
    let bestAvg = -1;
    Object.entries(subjects).forEach(([sub, data]) => {
        const avg = data.total / data.count;
        if (avg > bestAvg) {
            bestAvg = avg;
            topSubject = sub;
        }
    });

    return {
        avgScore,
        passingRate,
        topSubject,
        topSubjectScore: bestAvg >= 0 ? Math.min(100, roundHalfUpScore(bestAvg)) : 0,
        totalAssessments: count,
        syncedAt: count > 0 ? new Date().toISOString() : null,
    };
}
