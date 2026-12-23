// An in-memory stand-in for the parts of Firestore the reminder functions
// use, for tests only (tsconfig leaves test/ out of the build). Docs are kept
// by path. Transactions run one at a time, which is how Firestore's retry on
// conflict ends up for two runs that write the same doc.

type Data = Record<string, unknown>;

// What FieldValue.serverTimestamp() turns into: a timestamp of the write.
export class FakeTimestamp {
  constructor(readonly ms: number) {}
  toMillis(): number {
    return this.ms;
  }
}

const store = new Map<string, Data>();

const isPlain = (v: unknown): v is Data =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof FakeTimestamp);

function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clone) as T;
  if (isPlain(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clone(v)])) as T;
  }
  return value;
}

function merge(a: Data, b: Data): Data {
  const out: Data = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = isPlain(v) && isPlain(out[k]) ? merge(out[k] as Data, v) : v;
  }
  return out;
}

function write(path: string, data: Data, opts?: { merge?: boolean }) {
  store.set(path, opts?.merge ? merge(store.get(path) ?? {}, data) : data);
}

function snap(path: string) {
  const data = store.get(path);
  return {
    id: path.split("/").at(-1)!,
    ref: docRef(path),
    exists: data !== undefined,
    data: () => (data === undefined ? undefined : clone(data)),
  };
}

// `any` keeps the stand-in short; tests only call what exists.
function docRef(path: string): any {
  const segs = path.split("/");
  return {
    id: segs.at(-1),
    path,
    get parent() {
      return collRef(segs.slice(0, -1).join("/"));
    },
    get: async () => snap(path),
    set: async (data: Data, opts?: { merge?: boolean }) => write(path, data, opts),
    update: async (data: Data) => {
      if (!store.has(path)) throw new Error("5 NOT_FOUND: no document to update");
      write(path, data, { merge: true });
    },
    delete: async () => {
      if (fake.deleteError) throw fake.deleteError;
      store.delete(path);
    },
  };
}

function collRef(path: string): any {
  const segs = path.split("/");
  return {
    id: segs.at(-1),
    path,
    get parent() {
      return segs.length > 1 ? docRef(segs.slice(0, -1).join("/")) : null;
    },
    doc: (id: string) => docRef(`${path}/${id}`),
    get: async () => ({ docs: childPaths().map(snap) }),
    // Like Firestore, sorts ascending unless told otherwise, and leaves out
    // docs without the field.
    orderBy: (orderField: string, dir: "asc" | "desc" = "asc") => ({
      limit: (n: number) => ({
        get: async () => ({
          docs: childPaths()
            .filter((p) => field(store.get(p), orderField) !== undefined)
            .sort((a, b) => {
              const [x, y] = [field(store.get(a), orderField), field(store.get(b), orderField)];
              const order = compare(x, y);
              return dir === "desc" ? -order : order;
            })
            .slice(0, n)
            .map(snap),
        }),
      }),
    }),
  };

  function childPaths(): string[] {
    return [...store.keys()].filter(
      (p) => p.startsWith(`${path}/`) && p.split("/").length === segs.length + 1,
    );
  }
}

// Orders timestamps and strings, the field values the tests use.
function compare(a: unknown, b: unknown): number {
  const key = (v: unknown) => (v instanceof FakeTimestamp ? v.ms : (v as string | number));
  const [x, y] = [key(a), key(b)];
  return x < y ? -1 : x > y ? 1 : 0;
}

const field = (data: unknown, dotted: string) =>
  dotted.split(".").reduce<unknown>((v, k) => (isPlain(v) ? v[k] : undefined), data);

let txChain: Promise<unknown> = Promise.resolve();

export const fake = {
  store,
  queries: 0,
  // When set, every delete() fails with it.
  deleteError: null as Error | null,
  reset() {
    store.clear();
    fake.queries = 0;
    fake.deleteError = null;
    txChain = Promise.resolve();
  },
  serverTimestamp: () => new FakeTimestamp(Date.now()),
  db: {
    doc: docRef,
    collection: collRef,
    collectionGroup: (name: string) => ({
      where: (path: string, _op: "==", value: unknown) => ({
        get: async () => {
          fake.queries += 1;
          return {
            docs: [...store.keys()]
              .filter((p) => {
                const segs = p.split("/");
                return segs.length % 2 === 0 && segs.at(-2) === name && field(store.get(p), path) === value;
              })
              .map(snap),
          };
        },
      }),
    }),
    runTransaction: <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const run = txChain.then(async () => {
        const writes: (() => void)[] = [];
        const tx = {
          get: async (ref: any) => snap(ref.path),
          set: (ref: any, data: Data, opts?: { merge?: boolean }) =>
            writes.push(() => write(ref.path, data, opts)),
        };
        const result = await fn(tx);
        writes.forEach((w) => w());
        return result;
      });
      txChain = run.catch(() => undefined);
      return run;
    },
  },
};
