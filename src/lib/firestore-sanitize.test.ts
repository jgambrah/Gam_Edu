import { describe, it, expect } from 'vitest';
import { stripUndefinedDeep } from './firestore-sanitize';

describe('stripUndefinedDeep (report-card draft save: Unsupported field value: undefined)', () => {
  it('removes undefined fields at every depth, including inside arrays of objects', () => {
    const input = { a: 1, b: undefined, student: { id: 's1', photo: undefined, g: { x: undefined, y: 2 } }, subjects: [{ name: 'Maths', remark: undefined, ca: 14 }] };
    expect(stripUndefinedDeep(input)).toEqual({ a: 1, student: { id: 's1', g: { y: 2 } }, subjects: [{ name: 'Maths', ca: 14 }] });
    expect('b' in (stripUndefinedDeep(input) as any)).toBe(false);
  });
  it('turns undefined array items into null (Firestore also rejects them)', () => {
    expect(stripUndefinedDeep({ list: [1, undefined, 3] })).toEqual({ list: [1, null, 3] });
  });
  it('keeps null, 0, empty string and false', () => {
    expect(stripUndefinedDeep({ n: null, z: 0, s: '', f: false })).toEqual({ n: null, z: 0, s: '', f: false });
  });
  it('passes Dates and class instances (such as FieldValue sentinels) through by reference', () => {
    class Sentinel { readonly kind = 'serverTimestamp'; }
    const sentinel = new Sentinel(); const d = new Date(0);
    const out: any = stripUndefinedDeep({ updatedAt: sentinel, when: d, gone: undefined });
    expect(out.updatedAt).toBe(sentinel); expect(out.when).toBe(d); expect('gone' in out).toBe(false);
  });
  it('does not mutate its input and survives circular references', () => {
    const input: any = { a: undefined, b: { c: 1 } }; input.b.self = input;
    const out: any = stripUndefinedDeep(input);
    expect('a' in input).toBe(true); expect(out.b.c).toBe(1); expect(out.b.self).toBeNull();
  });
});
