/**
 * Firestore rejects `undefined` anywhere in a document ("Unsupported field value: undefined").
 * This returns a copy with undefined object fields removed and undefined array items turned into null.
 * Only plain objects and arrays are rebuilt; Timestamps, Dates, FieldValue sentinels (serverTimestamp(),
 * deleteField(), increment()), DocumentReferences and other class instances are passed through unchanged.
 */
export function stripUndefinedDeep<T>(value: T): T {
  return strip(value, new WeakSet()) as T;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== 'object') return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function strip(v: unknown, seen: WeakSet<object>): unknown {
  if (Array.isArray(v)) {
    if (seen.has(v)) return null;
    seen.add(v);
    const out = v.map((item) => { const s = strip(item, seen); return s === undefined ? null : s; });
    seen.delete(v);
    return out;
  }
  if (isPlainObject(v)) {
    if (seen.has(v)) return null;
    seen.add(v);
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) {
      if (val === undefined) continue;
      out[k] = strip(val, seen);
    }
    seen.delete(v);
    return out;
  }
  return v;
}
