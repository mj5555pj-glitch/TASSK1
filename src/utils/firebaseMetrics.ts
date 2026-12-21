import {
  setDoc as rawSetDoc,
  getDocs as rawGetDocs,
  getDocsFromServer as rawGetDocsFromServer,
  getDocFromServer as rawGetDocFromServer,
  onSnapshot as rawOnSnapshot,
  updateDoc as rawUpdateDoc,
  deleteDoc as rawDeleteDoc,
  runTransaction as rawRunTransaction,
  writeBatch as rawWriteBatch,
} from 'firebase/firestore';
import type {
  DocumentReference,
  DocumentSnapshot,
  Query,
  QuerySnapshot,
  SnapshotListenOptions,
  FirestoreError,
  Unsubscribe,
  Transaction,
  WriteBatch,
  Firestore,
  TransactionOptions,
} from 'firebase/firestore';

export const SPARK_LIMITS = {
  dailyReads: 50_000,
  dailyWrites: 20_000,
  dailyDeletes: 20_000,
  storageBytes: 1_073_741_824, // 1 GiB
} as const;

export const COLLECTION_LABELS_AR: Record<string, string> = {
  tasks: 'المهام',
  users: 'المستخدمين والفنيين',
  settings: 'الإعدادات',
  deductions: 'الخصومات',
  materials: 'مواد المخزن',
  technician_inventory: 'عهدة الفنيين',
  material_usages: 'استهلاك المواد',
  material_transfers: 'المواد المصرفة (حركات المخزن)',
  collection_records: 'المبالغ المستحصله',
  collection_cycle_resets: 'سجل تصفير الإجماليات',
  technician_locations: 'مواقع الفنيين',
  material_requests: 'طلبات المواد',
  quiz_attempts: 'الاختبارات',
  weekly_winners: 'الفائزون الأسبوعيون',
  activations: 'التفعيلات',
  activation_outlet_settlements: 'تصفيات منافذ التفعيلات',
  test: 'فحص الاتصال',
  unknown: 'غير محدد',
};

export function getCollectionLabelAr(name: string): string {
  return COLLECTION_LABELS_AR[name] || name;
}

export type FirebaseOpType = 'read' | 'write' | 'update' | 'delete' | 'realtime' | 'cache';

export interface CollectionStats {
  reads: number;
  writes: number;
  updates: number;
  deletes: number;
  cacheHits: number;
  snapshots: number;
  estimatedBytes: number;
}

export interface DailyUsageBucket {
  date: string; // YYYY-MM-DD (America/Los_Angeles — matches Firebase Spark daily reset)
  reads: number;
  writes: number;
  updates: number;
  deletes: number;
  cacheHits: number;
  snapshots: number;
  byCollection: Record<string, CollectionStats>;
}

export interface ActiveListenerInfo {
  id: string;
  collection: string;
  targetType: 'collection' | 'doc' | 'query';
  pathLabel: string;
  startedAt: number;
  lastEventAt: number | null;
  snapshotCount: number;
  docsRead: number;
  cacheHits: number;
  lastDocCount: number;
  estimatedBytes: number;
}

export interface RecentFirebaseEvent {
  id: string;
  timestamp: number;
  type: FirebaseOpType;
  collection: string;
  count: number;
  fromCache: boolean;
  detail: string;
}

export interface FirebaseMetricsSnapshot {
  todayKey: string;
  today: DailyUsageBucket;
  history: DailyUsageBucket[];
  activeListeners: ActiveListenerInfo[];
  recentEvents: RecentFirebaseEvent[];
  collectionBytes: Record<string, number>;
  totalEstimatedBytes: number;
  lastUpdatedAt: number;
}

const STORAGE_KEY = 'isp_firebase_usage_v1';
const MAX_HISTORY_DAYS = 14;
const MAX_RECENT_EVENTS = 60;
const SAVE_THROTTLE_MS = 1200;
const NOTIFY_THROTTLE_MS = 150;

function getQuotaDateKey(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function createEmptyCollectionStats(): CollectionStats {
  return {
    reads: 0,
    writes: 0,
    updates: 0,
    deletes: 0,
    cacheHits: 0,
    snapshots: 0,
    estimatedBytes: 0,
  };
}

function createEmptyBucket(date: string): DailyUsageBucket {
  return {
    date,
    reads: 0,
    writes: 0,
    updates: 0,
    deletes: 0,
    cacheHits: 0,
    snapshots: 0,
    byCollection: {},
  };
}

interface PersistedState {
  days: Record<string, DailyUsageBucket>;
  collectionBytes: Record<string, number>;
}

function loadPersistedState(): PersistedState {
  const empty: PersistedState = { days: {}, collectionBytes: {} };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const days: Record<string, DailyUsageBucket> = {};
    if (parsed && parsed.days && typeof parsed.days === 'object') {
      for (const [key, val] of Object.entries(parsed.days)) {
        if (!val || typeof val !== 'object') continue;
        const b = val as Partial<DailyUsageBucket>;
        days[key] = {
          date: key,
          reads: Number(b.reads) || 0,
          writes: Number(b.writes) || 0,
          updates: Number(b.updates) || 0,
          deletes: Number(b.deletes) || 0,
          cacheHits: Number(b.cacheHits) || 0,
          snapshots: Number(b.snapshots) || 0,
          byCollection: b.byCollection && typeof b.byCollection === 'object' ? b.byCollection : {},
        };
      }
    }
    const collectionBytes: Record<string, number> = {};
    if (parsed && parsed.collectionBytes && typeof parsed.collectionBytes === 'object') {
      for (const [col, val] of Object.entries(parsed.collectionBytes)) {
        collectionBytes[col] = Math.max(0, Number(val) || 0);
      }
    }
    return { days, collectionBytes };
  } catch {
    return empty;
  }
}

const persisted = loadPersistedState();
const activeListeners = new Map<string, ActiveListenerInfo>();
let recentEvents: RecentFirebaseEvent[] = [];
const subscribers = new Set<() => void>();

let listenerSeq = 0;
let eventSeq = 0;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let notifyTimer: ReturnType<typeof setTimeout> | null = null;
let lastUpdatedAt = Date.now();

function pruneOldDays() {
  const keys = Object.keys(persisted.days).sort();
  if (keys.length <= MAX_HISTORY_DAYS) return;
  const toRemove = keys.slice(0, keys.length - MAX_HISTORY_DAYS);
  for (const k of toRemove) {
    delete persisted.days[k];
  }
}

function flushPersist() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (typeof window === 'undefined') return;
  try {
    pruneOldDays();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function schedulePersist() {
  if (typeof window === 'undefined' || saveTimer) return;
  saveTimer = setTimeout(() => {
    flushPersist();
  }, SAVE_THROTTLE_MS);
}

function scheduleNotify() {
  lastUpdatedAt = Date.now();
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    subscribers.forEach((cb) => {
      try {
        cb();
      } catch {
        // Ignore subscriber errors
      }
    });
  }, NOTIFY_THROTTLE_MS);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', flushPersist);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushPersist();
    }
  });
}

function getTodayBucket(): DailyUsageBucket {
  const key = getQuotaDateKey();
  if (!persisted.days[key]) {
    persisted.days[key] = createEmptyBucket(key);
  }
  return persisted.days[key];
}

function ensureColStats(bucket: DailyUsageBucket, colName: string): CollectionStats {
  if (!bucket.byCollection[colName]) {
    bucket.byCollection[colName] = createEmptyCollectionStats();
  }
  return bucket.byCollection[colName];
}

function estimateValueBytes(val: unknown): number {
  if (val === null || val === undefined) return 0;
  try {
    const str = JSON.stringify(val);
    // Approximate UTF-8 byte size + modest Firestore field-key overhead
    return str ? str.length + 32 : 0;
  } catch {
    return 128;
  }
}

function pushRecentEvent(
  type: FirebaseOpType,
  colName: string,
  count: number,
  fromCache: boolean,
  detail: string
) {
  eventSeq += 1;
  recentEvents.unshift({
    id: `ev_${eventSeq}_${Date.now()}`,
    timestamp: Date.now(),
    type,
    collection: colName,
    count,
    fromCache,
    detail,
  });
  if (recentEvents.length > MAX_RECENT_EVENTS) {
    recentEvents = recentEvents.slice(0, MAX_RECENT_EVENTS);
  }
}

interface TargetInfo {
  collection: string;
  targetType: 'collection' | 'doc' | 'query';
  pathLabel: string;
}

function extractTargetInfo(target: unknown): TargetInfo {
  if (!target || typeof target !== 'object') {
    return { collection: 'unknown', targetType: 'query', pathLabel: 'unknown' };
  }
  const obj = target as {
    type?: string;
    path?: string;
    _query?: { path?: { segments?: string[] } };
  };

  if (typeof obj.path === 'string' && obj.path.length > 0) {
    const segments = obj.path.split('/').filter(Boolean);
    const col = segments[0] || 'unknown';
    const isDoc = obj.type === 'document' || segments.length % 2 === 0;
    return {
      collection: col,
      targetType: isDoc ? 'doc' : 'collection',
      pathLabel: obj.path,
    };
  }

  const querySegments = obj._query?.path?.segments;
  if (Array.isArray(querySegments) && querySegments.length > 0) {
    return {
      collection: querySegments[0] || 'unknown',
      targetType: 'query',
      pathLabel: querySegments.join('/'),
    };
  }

  return { collection: 'unknown', targetType: 'query', pathLabel: 'query' };
}

function resolveCollectionFromSnapshot(fallback: string, snap: unknown): string {
  if (fallback && fallback !== 'unknown') return fallback;
  if (!snap || typeof snap !== 'object') return 'unknown';
  const s = snap as { ref?: { path?: string }; docs?: Array<{ ref?: { path?: string } }> };
  if (s.ref?.path) return s.ref.path.split('/').filter(Boolean)[0] || 'unknown';
  const firstPath = s.docs?.[0]?.ref?.path;
  if (firstPath) return firstPath.split('/').filter(Boolean)[0] || 'unknown';
  return 'unknown';
}

function recordOp(
  op: 'read' | 'write' | 'update' | 'delete' | 'cache',
  colName: string,
  count: number,
  detail: string,
  options?: { isSnapshot?: boolean; bytes?: number; fromCache?: boolean }
) {
  const safeCol = colName || 'unknown';
  const bucket = getTodayBucket();
  const cs = ensureColStats(bucket, safeCol);
  const qty = Math.max(0, Math.round(count));

  if (op === 'read') {
    bucket.reads += qty;
    cs.reads += qty;
  } else if (op === 'write') {
    bucket.writes += qty;
    cs.writes += qty;
  } else if (op === 'update') {
    bucket.updates += qty;
    cs.updates += qty;
  } else if (op === 'delete') {
    bucket.deletes += qty;
    cs.deletes += qty;
  } else if (op === 'cache') {
    bucket.cacheHits += Math.max(1, qty);
    cs.cacheHits += Math.max(1, qty);
  }

  if (options?.isSnapshot) {
    bucket.snapshots += 1;
    cs.snapshots += 1;
  }

  if (typeof options?.bytes === 'number' && options.bytes >= 0) {
    cs.estimatedBytes = options.bytes;
    persisted.collectionBytes[safeCol] = options.bytes;
  }

  const eventType: FirebaseOpType = options?.isSnapshot
    ? op === 'cache'
      ? 'cache'
      : 'realtime'
    : op;

  pushRecentEvent(eventType, safeCol, qty, !!options?.fromCache, detail);
  schedulePersist();
  scheduleNotify();
}

function isQuerySnapshot(snap: unknown): snap is QuerySnapshot<unknown> {
  return !!snap && typeof snap === 'object' && 'docs' in snap && Array.isArray((snap as QuerySnapshot<unknown>).docs);
}

function estimateQuerySnapshotBytes(snap: QuerySnapshot<unknown>): number {
  let total = 0;
  for (let i = 0; i < snap.docs.length; i += 1) {
    const d = snap.docs[i];
    total += estimateValueBytes(d.data());
  }
  return total;
}

// ---------- Public Metrics Read/Control API ----------

export function getFirebaseMetricsSnapshot(): FirebaseMetricsSnapshot {
  const todayKey = getQuotaDateKey();
  if (!persisted.days[todayKey]) {
    persisted.days[todayKey] = createEmptyBucket(todayKey);
  }
  const history = Object.values(persisted.days)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_HISTORY_DAYS);

  let totalEstimatedBytes = 0;
  const collectionBytes: Record<string, number> = {};
  for (const [col, bytes] of Object.entries(persisted.collectionBytes)) {
    collectionBytes[col] = bytes;
    totalEstimatedBytes += bytes;
  }

  return {
    todayKey,
    today: persisted.days[todayKey],
    history,
    activeListeners: Array.from(activeListeners.values()).sort(
      (a, b) => (b.lastEventAt || b.startedAt) - (a.lastEventAt || a.startedAt)
    ),
    recentEvents: [...recentEvents],
    collectionBytes,
    totalEstimatedBytes,
    lastUpdatedAt,
  };
}

export function subscribeToFirebaseMetrics(cb: () => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

export function clearRecentFirebaseEvents(): void {
  recentEvents = [];
  scheduleNotify();
}

export function resetTodayFirebaseMetrics(): void {
  const todayKey = getQuotaDateKey();
  persisted.days[todayKey] = createEmptyBucket(todayKey);
  recentEvents = [];
  flushPersist();
  scheduleNotify();
}

export function resetAllFirebaseMetricsHistory(): void {
  persisted.days = {};
  persisted.collectionBytes = {};
  const todayKey = getQuotaDateKey();
  persisted.days[todayKey] = createEmptyBucket(todayKey);
  recentEvents = [];
  flushPersist();
  scheduleNotify();
}

// ---------- Tracked Firestore SDK Wrappers ----------

export const trackedSetDoc: typeof rawSetDoc = ((
  reference: DocumentReference<unknown>,
  data: unknown,
  options?: unknown
) => {
  const info = extractTargetInfo(reference);
  const promise =
    options !== undefined
      ? (rawSetDoc as (...args: unknown[]) => Promise<void>)(reference, data, options)
      : (rawSetDoc as (...args: unknown[]) => Promise<void>)(reference, data);

  return promise.then((res) => {
    recordOp('write', info.collection, 1, options ? 'كتابة مستند (دمج)' : 'كتابة مستند');
    return res;
  });
}) as typeof rawSetDoc;

export const trackedUpdateDoc: typeof rawUpdateDoc = ((
  reference: DocumentReference<unknown>,
  ...rest: unknown[]
) => {
  const info = extractTargetInfo(reference);
  return (rawUpdateDoc as (...args: unknown[]) => Promise<void>)(reference, ...rest).then((res) => {
    recordOp('update', info.collection, 1, 'تحديث مستند');
    return res;
  });
}) as typeof rawUpdateDoc;

export const trackedDeleteDoc: typeof rawDeleteDoc = ((
  reference: DocumentReference<unknown>
) => {
  const info = extractTargetInfo(reference);
  return rawDeleteDoc(reference).then((res) => {
    recordOp('delete', info.collection, 1, 'حذف مستند');
    return res;
  });
}) as typeof rawDeleteDoc;

export const trackedGetDocs: typeof rawGetDocs = (async (queryRef: Query<unknown>) => {
  const info = extractTargetInfo(queryRef);
  const snap = await rawGetDocs(queryRef);
  const col = resolveCollectionFromSnapshot(info.collection, snap);
  const fromCache = !!snap.metadata?.fromCache;
  const bytes = estimateQuerySnapshotBytes(snap);

  if (fromCache) {
    recordOp('cache', col, snap.size, `قراءة مجموعة من الكاش (${snap.size})`, {
      fromCache: true,
      bytes,
    });
  } else {
    const billed = Math.max(1, snap.size);
    recordOp('read', col, billed, `جلب مجموعة (${snap.size} مستند)`, { bytes });
  }
  return snap;
}) as typeof rawGetDocs;

export const trackedGetDocsFromServer: typeof rawGetDocsFromServer = (async (
  queryRef: Query<unknown>
) => {
  const info = extractTargetInfo(queryRef);
  const snap = await rawGetDocsFromServer(queryRef);
  const col = resolveCollectionFromSnapshot(info.collection, snap);
  const billed = Math.max(1, snap.size);
  const bytes = estimateQuerySnapshotBytes(snap);
  recordOp('read', col, billed, `جلب مباشر من السيرفر (${snap.size} مستند)`, { bytes });
  return snap;
}) as typeof rawGetDocsFromServer;

export const trackedGetDocFromServer: typeof rawGetDocFromServer = (async (
  ref: DocumentReference<unknown>
) => {
  const info = extractTargetInfo(ref);
  const snap = await rawGetDocFromServer(ref);
  const bytes = snap.exists() ? estimateValueBytes(snap.data()) : undefined;
  recordOp('read', info.collection, 1, snap.exists() ? 'قراءة مستند من السيرفر' : 'فحص مستند (غير موجود)', {
    bytes: info.targetType === 'doc' && typeof bytes === 'number' ? Math.max(persisted.collectionBytes[info.collection] || 0, bytes) : undefined,
  });
  return snap;
}) as typeof rawGetDocFromServer;

export const trackedOnSnapshot: typeof rawOnSnapshot = ((
  reference: unknown,
  arg2: unknown,
  arg3?: unknown,
  arg4?: unknown
): Unsubscribe => {
  const info = extractTargetInfo(reference);
  listenerSeq += 1;
  const listenerId = `ls_${listenerSeq}`;

  const listenerRecord: ActiveListenerInfo = {
    id: listenerId,
    collection: info.collection,
    targetType: info.targetType,
    pathLabel: info.pathLabel,
    startedAt: Date.now(),
    lastEventAt: null,
    snapshotCount: 0,
    docsRead: 0,
    cacheHits: 0,
    lastDocCount: 0,
    estimatedBytes: 0,
  };
  activeListeners.set(listenerId, listenerRecord);
  scheduleNotify();

  let hasSeenServerSnapshot = false;

  const isOptionsObj =
    arg2 !== null &&
    typeof arg2 === 'object' &&
    !('next' in arg2) &&
    typeof arg3 === 'function';

  const isObserverObj =
    arg2 !== null &&
    typeof arg2 === 'object' &&
    ('next' in arg2 || 'error' in arg2);

  const handleSnapshot = (snap: unknown) => {
    const now = Date.now();
    listenerRecord.lastEventAt = now;
    listenerRecord.snapshotCount += 1;

    const resolvedCol = resolveCollectionFromSnapshot(info.collection, snap);
    if (resolvedCol !== 'unknown') {
      listenerRecord.collection = resolvedCol;
    }

    if (isQuerySnapshot(snap)) {
      const fromCache = !!snap.metadata?.fromCache;
      const docCount = snap.size;
      const bytes = estimateQuerySnapshotBytes(snap);
      listenerRecord.lastDocCount = docCount;
      listenerRecord.estimatedBytes = bytes;

      if (fromCache) {
        listenerRecord.cacheHits += 1;
        recordOp('cache', listenerRecord.collection, docCount, `ريل تايم من الكاش (${docCount})`, {
          isSnapshot: true,
          fromCache: true,
          bytes,
        });
      } else {
        const changesCount = snap.docChanges().length;
        const billed = !hasSeenServerSnapshot ? Math.max(1, docCount) : changesCount;
        hasSeenServerSnapshot = true;
        listenerRecord.docsRead += billed;

        if (billed > 0) {
          recordOp(
            'read',
            listenerRecord.collection,
            billed,
            listenerRecord.snapshotCount === 1 || changesCount === docCount
              ? `بث مباشر — ${docCount} مستند`
              : `تحديث مباشر — ${changesCount} تغيير`,
            { isSnapshot: true, bytes }
          );
        } else {
          // Metadata-only snapshot: update snapshot counter without billing extra reads
          const bucket = getTodayBucket();
          bucket.snapshots += 1;
          ensureColStats(bucket, listenerRecord.collection).snapshots += 1;
          schedulePersist();
          scheduleNotify();
        }
      }
    } else if (snap && typeof snap === 'object' && 'exists' in snap) {
      const docSnap = snap as DocumentSnapshot<unknown>;
      const fromCache = !!docSnap.metadata?.fromCache;
      const bytes = docSnap.exists() ? estimateValueBytes(docSnap.data()) : 0;
      listenerRecord.lastDocCount = docSnap.exists() ? 1 : 0;
      listenerRecord.estimatedBytes = bytes;

      if (fromCache) {
        listenerRecord.cacheHits += 1;
        recordOp('cache', listenerRecord.collection, docSnap.exists() ? 1 : 0, 'ريل تايم مستند (كاش)', {
          isSnapshot: true,
          fromCache: true,
        });
      } else {
        hasSeenServerSnapshot = true;
        listenerRecord.docsRead += 1;
        recordOp(
          'read',
          listenerRecord.collection,
          1,
          docSnap.exists() ? 'تحديث مباشر لمستند' : 'فحص مستند مباشر (فارغ)',
          { isSnapshot: true }
        );
      }
    }
  };

  let rawUnsub: Unsubscribe;

  if (isOptionsObj) {
    const opts = arg2 as SnapshotListenOptions;
    const onNext = arg3 as (snap: unknown) => void;
    const onError = arg4 as ((err: FirestoreError) => void) | undefined;
    rawUnsub = (rawOnSnapshot as (...args: unknown[]) => Unsubscribe)(
      reference,
      opts,
      (snap: unknown) => {
        handleSnapshot(snap);
        onNext(snap);
      },
      onError
    );
  } else if (isObserverObj) {
    const observer = arg2 as {
      next?: (snap: unknown) => void;
      error?: (err: FirestoreError) => void;
      complete?: () => void;
    };
    rawUnsub = (rawOnSnapshot as (...args: unknown[]) => Unsubscribe)(reference, {
      ...observer,
      next: (snap: unknown) => {
        handleSnapshot(snap);
        observer.next?.(snap);
      },
    });
  } else {
    const onNext = arg2 as (snap: unknown) => void;
    const onError = arg3 as ((err: FirestoreError) => void) | undefined;
    rawUnsub = (rawOnSnapshot as (...args: unknown[]) => Unsubscribe)(
      reference,
      (snap: unknown) => {
        handleSnapshot(snap);
        onNext(snap);
      },
      onError
    );
  }

  return () => {
    activeListeners.delete(listenerId);
    scheduleNotify();
    rawUnsub();
  };
}) as typeof rawOnSnapshot;

export const trackedRunTransaction: typeof rawRunTransaction = (async <T>(
  firestore: Firestore,
  updateFunction: (transaction: Transaction) => Promise<T>,
  options?: TransactionOptions
): Promise<T> => {
  const pendingOps: Array<{ op: 'write' | 'update' | 'delete'; collection: string }> = [];

  const result = await rawRunTransaction(
    firestore,
    async (tx: Transaction) => {
      // Clear pending writes on each transaction retry attempt
      pendingOps.length = 0;

      const wrappedTx = {
        get: async (ref: DocumentReference<unknown>) => {
          const info = extractTargetInfo(ref);
          const snap = await tx.get(ref);
          recordOp('read', info.collection, 1, 'قراءة داخل معاملة (Transaction)');
          return snap;
        },
        set: (ref: DocumentReference<unknown>, data: unknown, opts?: unknown) => {
          const info = extractTargetInfo(ref);
          pendingOps.push({ op: 'write', collection: info.collection });
          if (opts !== undefined) {
            return (tx.set as (...args: unknown[]) => Transaction)(ref, data, opts);
          }
          return (tx.set as (...args: unknown[]) => Transaction)(ref, data);
        },
        update: (ref: DocumentReference<unknown>, ...args: unknown[]) => {
          const info = extractTargetInfo(ref);
          pendingOps.push({ op: 'update', collection: info.collection });
          return (tx.update as (...a: unknown[]) => Transaction)(ref, ...args);
        },
        delete: (ref: DocumentReference<unknown>) => {
          const info = extractTargetInfo(ref);
          pendingOps.push({ op: 'delete', collection: info.collection });
          return tx.delete(ref);
        },
      } as unknown as Transaction;

      return updateFunction(wrappedTx);
    },
    options
  );

  // Record mutations only after transaction commits successfully
  for (const item of pendingOps) {
    const label =
      item.op === 'write'
        ? 'كتابة داخل معاملة (Transaction)'
        : item.op === 'update'
          ? 'تحديث داخل معاملة (Transaction)'
          : 'حذف داخل معاملة (Transaction)';
    recordOp(item.op, item.collection, 1, label);
  }

  return result;
}) as typeof rawRunTransaction;

export const trackedWriteBatch: typeof rawWriteBatch = ((firestore: Firestore): WriteBatch => {
  const batch = rawWriteBatch(firestore);
  const pendingOps: Array<{ op: 'write' | 'update' | 'delete'; collection: string }> = [];

  const wrapped: WriteBatch = {
    set: ((ref: DocumentReference<unknown>, data: unknown, opts?: unknown) => {
      const info = extractTargetInfo(ref);
      pendingOps.push({ op: 'write', collection: info.collection });
      if (opts !== undefined) {
        (batch.set as (...args: unknown[]) => WriteBatch)(ref, data, opts);
      } else {
        (batch.set as (...args: unknown[]) => WriteBatch)(ref, data);
      }
      return wrapped;
    }) as WriteBatch['set'],
    update: ((ref: DocumentReference<unknown>, ...args: unknown[]) => {
      const info = extractTargetInfo(ref);
      pendingOps.push({ op: 'update', collection: info.collection });
      (batch.update as (...a: unknown[]) => WriteBatch)(ref, ...args);
      return wrapped;
    }) as WriteBatch['update'],
    delete: ((ref: DocumentReference<unknown>) => {
      const info = extractTargetInfo(ref);
      pendingOps.push({ op: 'delete', collection: info.collection });
      batch.delete(ref);
      return wrapped;
    }) as WriteBatch['delete'],
    commit: async () => {
      await batch.commit();
      for (const item of pendingOps) {
        const label =
          item.op === 'write'
            ? 'كتابة مجمّعة (Batch)'
            : item.op === 'update'
              ? 'تحديث مجمّع (Batch)'
              : 'حذف مجمّع (Batch)';
        recordOp(item.op, item.collection, 1, label);
      }
      pendingOps.length = 0;
    },
  };

  return wrapped;
}) as typeof rawWriteBatch;
