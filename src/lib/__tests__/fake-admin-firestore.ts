/**
 * A small in-memory stand-in for the firebase-admin Firestore API, covering exactly what the end-of-term
 * rollover uses (collection/doc paths, where('==') queries, get/set(merge)/update/add, getAll, batches,
 * runTransaction and the FieldValue transforms). Test helper only — not a general Firestore emulator.
 *
 * Hooks let a test inject faults (interrupted runs) or concurrent writes (a cashier receipting while the
 * close runs) at a precise point.
 */
type Data = Record<string, any>;

const isTransform = (v: any, name: string) => !!v && typeof v === 'object' && v.constructor?.name === name;

function applyField(prev: any, v: any, now: Date): any {
  if (isTransform(v, 'ServerTimestampTransform')) return now;
  if (isTransform(v, 'NumericIncrementTransform')) return (Number(prev) || 0) + Number(v.operand);
  if (isTransform(v, 'ArrayUnionTransform')) {
    const arr = Array.isArray(prev) ? [...prev] : [];
    for (const e of v.elements) if (!arr.some(x => JSON.stringify(x) === JSON.stringify(e))) arr.push(e);
    return arr;
  }
  return v;
}

function applyData(prev: Data | undefined, patch: Data, merge: boolean, now: Date): Data {
  const out: Data = merge && prev ? { ...prev } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (isTransform(v, 'DeleteTransform')) { delete out[k]; continue; }
    out[k] = applyField(out[k], v, now);
  }
  return out;
}

export interface FakeHooks {
  /** Called before every write commit; throw to simulate an interruption. */
  beforeCommit?: (writes: Array<{ path: string; data?: Data }>) => void;
  /** Called before every getAll (e.g. to change a bill between plan freeze and archiving). */
  beforeGetAll?: (paths: string[]) => void;
}

export class FakeFirestore {
  store = new Map<string, Data>();
  hooks: FakeHooks = {};
  private seq = 0;
  now = () => new Date('2027-01-05T10:00:00Z');

  collection(path: string) { return new FakeCollection(this, path); }
  doc(path: string) { return new FakeDocRef(this, path); }

  seed(path: string, data: Data) { this.store.set(path, { ...data }); }
  read(path: string) { return this.store.get(path); }
  /** Documents directly in a collection path. */
  docsIn(collPath: string) {
    const depth = collPath.split('/').length + 1;
    return Array.from(this.store.entries())
      .filter(([p]) => p.startsWith(collPath + '/') && p.split('/').length === depth)
      .map(([p, d]) => ({ path: p, id: p.split('/').pop()!, data: d }));
  }

  nextId() { this.seq++; return `auto${String(this.seq).padStart(5, '0')}`; }

  commit(writes: Array<{ kind: 'set' | 'update' | 'delete'; path: string; data?: Data; merge?: boolean }>) {
    this.hooks.beforeCommit?.(writes.map(w => ({ path: w.path, data: w.data })));
    for (const w of writes) {
      if (w.kind === 'update' && !this.store.has(w.path)) throw new Error(`NOT_FOUND: ${w.path}`);
    }
    const now = this.now();
    for (const w of writes) {
      if (w.kind === 'delete') this.store.delete(w.path);
      else this.store.set(w.path, applyData(this.store.get(w.path), w.data || {}, w.kind === 'update' || !!w.merge, now));
    }
  }

  batch() { return new FakeBatch(this); }

  async getAll(...refs: FakeDocRef[]) {
    this.hooks.beforeGetAll?.(refs.map(r => r.path));
    return refs.map(r => r.snapshot());
  }

  async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const writes: any[] = [];
    const tx = {
      get: async (ref: FakeDocRef) => ref.snapshot(),
      set: (ref: FakeDocRef, data: Data, opts?: { merge?: boolean }) => { writes.push({ kind: 'set', path: ref.path, data, merge: !!opts?.merge }); },
      update: (ref: FakeDocRef, data: Data) => { writes.push({ kind: 'update', path: ref.path, data }); },
    };
    const out = await fn(tx);
    this.commit(writes);
    return out;
  }
}

class FakeSnap {
  constructor(public ref: FakeDocRef, private d: Data | undefined) {}
  get exists() { return this.d !== undefined; }
  get id() { return this.ref.id; }
  data() { return this.d === undefined ? undefined : JSON.parse(JSON.stringify(this.d, (_k, v) => v), reviveDates); }
}
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
function reviveDates(_k: string, v: any) { return typeof v === 'string' && ISO.test(v) ? new Date(v) : v; }

export class FakeDocRef {
  constructor(public db: FakeFirestore, public path: string) {}
  get id() { return this.path.split('/').pop()!; }
  get firestore() { return this.db; }
  collection(name: string) { return new FakeCollection(this.db, `${this.path}/${name}`); }
  snapshot() { return new FakeSnap(this, this.db.store.get(this.path)); }
  async get() { return this.snapshot(); }
  async set(data: Data, opts?: { merge?: boolean }) { this.db.commit([{ kind: 'set', path: this.path, data, merge: !!opts?.merge }]); }
  async update(data: Data) { this.db.commit([{ kind: 'update', path: this.path, data }]); }
}

class FakeQuery {
  constructor(public db: FakeFirestore, public path: string, public filters: Array<[string, any]> = []) {}
  where(field: string, op: string, value: any) {
    if (op !== '==') throw new Error(`FakeFirestore supports only '==' (got ${op})`);
    return new FakeQuery(this.db, this.path, [...this.filters, [field, value]]);
  }
  async get() {
    const docs = this.db.docsIn(this.path)
      .filter(d => this.filters.every(([f, v]) => d.data[f] === v))
      .map(d => new FakeSnap(new FakeDocRef(this.db, d.path), d.data));
    return { docs, empty: docs.length === 0, size: docs.length, forEach: (cb: any) => docs.forEach(cb) };
  }
}

class FakeCollection extends FakeQuery {
  doc(id?: string) { return new FakeDocRef(this.db, `${this.path}/${id || this.db.nextId()}`); }
  async add(data: Data) { const ref = this.doc(); await ref.set(data); return ref; }
}

class FakeBatch {
  private writes: any[] = [];
  constructor(private db: FakeFirestore) {}
  set(ref: FakeDocRef, data: Data, opts?: { merge?: boolean }) { this.writes.push({ kind: 'set', path: ref.path, data, merge: !!opts?.merge }); return this; }
  update(ref: FakeDocRef, data: Data) { this.writes.push({ kind: 'update', path: ref.path, data }); return this; }
  delete(ref: FakeDocRef) { this.writes.push({ kind: 'delete', path: ref.path }); return this; }
  async commit() { this.db.commit(this.writes); }
}
