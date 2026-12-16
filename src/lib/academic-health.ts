import { roundHalfUpScore } from '@/lib/academic-series';

export interface AcademicHealthSnapshot {
    avgScore: number;
    passingRate: number;
    topSubject: string;
    topSubjectId?: string;
    topSubjectScore: number;
    totalAssessments: number;
    syncedAt: string | null;
}

export interface SubjectRefLike {
    id?: string;
    name?: string;
    subjectName?: string;
    title?: string;
}

function buildSubjectNameMap(subjects?: SubjectRefLike[] | null): Map<string, string> {
    const map = new Map<string, string>();
    if (!Array.isArray(subjects)) return map;
    for (const s of subjects) {
        if (!s || typeof s !== 'object') continue;
        const id = String(s.id || '').trim();
        const label = String(s.name || s.subjectName || s.title || '').trim();
        if (id && label) {
            map.set(id, label);
        }
    }
    return map;
}

/**
 * Resolves a Lead Subject display name using already-loaded school `subjects` (0 extra Firestore reads).
 * Handles both `topSubjectId` and legacy snapshots where `topSubject` holds a Firestore subject ID.
 */
export function resolveAcademicHealthSubjectName<T extends { topSubject?: string; topSubjectId?: string }>(
    snapshot: T,
    subjects?: SubjectRefLike[] | null,
): T {
    if (!snapshot) return snapshot;
    const map = buildSubjectNameMap(subjects);
    if (map.size === 0) return snapshot;

    const byId = snapshot.topSubjectId ? map.get(String(snapshot.topSubjectId).trim()) : undefined;
    const byCurrent = snapshot.topSubject ? map.get(String(snapshot.topSubject).trim()) : undefined;
    const resolved = byId || byCurrent;
    if (resolved && resolved !== snapshot.topSubject) {
        return { ...snapshot, topSubject: resolved };
    }
    return snapshot;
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
export function extractAcademicHealthFromSummaryDoc(
    docData: any,
    subjectsList?: SubjectRefLike[] | null,
): AcademicHealthSnapshot | null {
    if (!docData || typeof docData !== 'object') return null;
    const totals = docData.totals;
    const count = Number(totals?.c) || 0;
    const sumPct = Number(totals?.s) || 0;
    const passCount = Number(totals?.p) || 0;
    if (count <= 0) return null;

    const avgScore = Math.min(100, Math.max(0, roundHalfUpScore(sumPct / count)));
    const passingRate = Math.min(100, Math.max(0, roundHalfUpScore((passCount / count) * 100)));

    const subjectNameMap = buildSubjectNameMap(subjectsList);
    let topSubject = '';
    let topSubjectId = '';
    let bestAvg = -1;
    const subjects = docData.subjects && typeof docData.subjects === 'object' ? docData.subjects : {};
    for (const [subId, entry] of Object.entries(subjects as Record<string, any>)) {
        const subCount = Number(entry?.c) || 0;
        const subSum = Number(entry?.s) || 0;
        if (subCount <= 0) continue;
        const avg = subSum / subCount;
        if (avg > bestAvg) {
            bestAvg = avg;
            topSubjectId = String(subId || '').trim();
            const entryName = String(entry?.name || '').trim();
            const mappedName = subjectNameMap.get(topSubjectId);
            // Prefer mapped name if entryName is absent or equals the raw ID
            topSubject = (entryName && entryName !== topSubjectId)
                ? entryName
                : (mappedName || entryName || topSubjectId);
        }
    }

    return {
        avgScore,
        passingRate,
        topSubject,
        topSubjectId: topSubjectId || undefined,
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
