import { initializeApp, getApps } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  getDoc,
  query,
  orderBy,
  limit,
  where,
  deleteField,
  Unsubscribe,
} from 'firebase/firestore';
import {
  trackedSetDoc as setDoc,
  trackedGetDocs as getDocs,
  trackedGetDocsFromServer as getDocsFromServer,
  trackedGetDocFromServer as getDocFromServer,
  trackedOnSnapshot as onSnapshot,
  trackedUpdateDoc as updateDoc,
  trackedDeleteDoc as deleteDoc,
  trackedRunTransaction as runTransaction,
  trackedWriteBatch as writeBatch,
} from './utils/firebaseMetrics';
import { getAuth } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import {
  MaintenanceTask,
  AllowedTaskType,
  UserRole,
  DeductionSettings,
  DeductionRecord,
  DeductionReason,
  MaterialItem,
  TechnicianMaterialStock,
  MaterialUsageRecord,
  MaterialBillingType,
  MaterialTransferRecord,
  WarehouseMaterialRequest,
  MaterialRequestItem,
  GeoPointRecord,
  TechnicianLocationLog,
  QuizAttempt,
  TaskReopenHistoryRecord,
  QuizCategoryId,
  WeeklyWinnerRecord,
  FollowUpReviewStatus,
  FollowUpRejectionRecord,
  TaskStatus,
  ActivationRecord,
  ActivationChannel,
  ActivationSettings,
  ActivationCollectedResetLog,
  ActivationOutletSettlement,
  ACTIVATION_OUTLET_CHANNELS,
  CardOrderSettings,
  CollectionCategory,
  CollectionRecord,
  CollectionCycleSettings,
  CollectionCycleResetRecord,
  TaskSpeedTestRecord,
  CompanyRecord,
  SubscriptionPlanId,
  SubscriptionPricingSettings,
  User,
} from './types';
import {
  getActiveCompanyId,
  scopedSettingsDocId,
  scopedLocalKey,
  matchesCompany,
  withCompanyId,
  calculateSubscriptionExpiry,
  normalizeLegacyOwnerUsers,
} from './utils/company';
import { isSingleDeviceRestrictedRole } from './utils/device';
import { getCollectionCategory } from './utils/collections';
import {
  activationPriceToIqd,
  buildOutletCollectionTaskNotes,
  findExistingTaskByBg,
} from './utils/activations';
import { normalizeCardOrderSettings } from './utils/cardOrder';
import { SEVEN_DAYS_MS, isTaskOlderThanOneWeek, calculateDurationSeconds, formatDurationArabic } from './utils/time';
import { DEFAULT_DEDUCTION_SETTINGS, normalizeDeductionSettings } from './utils/deductions';
import { isDemoTechnicianUser } from './utils/storage';
import {
  getRequestItems,
  summarizeRequestItemsTitle,
  calculateUsageReturnAmounts,
} from './utils/warehouse';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
function createFirestoreDb() {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch (err) {
    console.warn('Firestore persistent cache unavailable, falling back to default:', err);
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}
export const db = createFirestoreDb();
export const auth = getAuth(app);

// Test Firestore connection on boot as mandated by SKILL.md
async function testFirestoreConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore offline fallback active:', error.message);
    }
  }
}
testFirestoreConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Initial default tasks: returns empty array (no demo tasks)
export function getInitialDefaultTasks(): MaintenanceTask[] {
  return [];
}

const TASKS_COLLECTION = 'tasks';

const DEMO_TASK_IDS = new Set(['tsk_101', 'tsk_102', 'tsk_103', 'tsk_104']);
const DEMO_SUBSCRIBERS = new Set(['حيدر عبد الرضا', 'سعد جاسم المحمداوي', 'مريم شاكر البصري', 'حسين علي التميمي']);

/**
 * Permanently purge all demo/sample tasks from Firestore
 */
export async function purgeAllDemoTasks(): Promise<number> {
  let purgedCount = 0;
  try {
    const tasksRef = collection(db, TASKS_COLLECTION);
    const snapshot = await getDocs(tasksRef);
    for (const docSnap of snapshot.docs) {
      const data = docSnap.data() as MaintenanceTask;
      if (DEMO_TASK_IDS.has(docSnap.id) || DEMO_SUBSCRIBERS.has(data.subscriberName)) {
        await deleteDoc(doc(db, TASKS_COLLECTION, docSnap.id));
        purgedCount++;
      }
    }
  } catch (err) {
    console.warn('Error purging demo tasks:', err);
  }
  return purgedCount;
}

/**
 * Subscribe to real-time updates from Firebase Firestore with 7-day auto-purge.
 * When `scopeTechnicianId` is passed (for technician accounts), only tasks assigned
 * to that technician or broadcast ('all' / '') are fetched to minimize reads.
 */
export function subscribeToFirestoreTasks(
  onUpdate: (tasks: MaintenanceTask[]) => void,
  onError?: (err: Error) => void,
  options?: { scopeTechnicianId?: string; allowAutoPurge?: boolean; companyId?: string | null }
): Unsubscribe {
  const cid = (options?.companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }

  const tasksRef = collection(db, TASKS_COLLECTION);
  const scopeTechId = options?.scopeTechnicianId?.trim();
  const allowAutoPurge = options?.allowAutoPurge !== false && !scopeTechId;

  // Single-field companyId query avoids composite indexes and strictly isolates companies.
  const q = query(tasksRef, where('companyId', '==', cid), limit(350));

  return onSnapshot(
    q,
    async (snapshot) => {
      if (snapshot.empty) {
        onUpdate([]);
        return;
      }

      const tasks: MaintenanceTask[] = [];
      const expiredTaskIds: string[] = [];
      const now = Date.now();
      const isFromCache = !!snapshot.metadata?.fromCache;

      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MaintenanceTask;
        if (!matchesCompany(data, cid)) return;

        // Auto-purge demo tasks only on server-confirmed staff snapshots
        if (DEMO_TASK_IDS.has(docSnap.id) || DEMO_SUBSCRIBERS.has(data.subscriberName)) {
          if (allowAutoPurge && !isFromCache) {
            deleteDoc(doc(db, TASKS_COLLECTION, docSnap.id)).catch(() => {});
          }
          return;
        }

        const task: MaintenanceTask = {
          ...data,
          id: docSnap.id,
        };

        // Check 7-day retention rule: if older than 7 days, mark for auto-cleanup (staff only)
        if (isTaskOlderThanOneWeek(task.createdAt, now)) {
          if (allowAutoPurge && !isFromCache) {
            expiredTaskIds.push(task.id);
          }
        } else {
          if (
            scopeTechId &&
            task.assignedToId !== scopeTechId &&
            task.assignedToId !== 'all' &&
            task.assignedToId !== ''
          ) {
            return;
          }
          tasks.push(task);
        }
      });

      tasks.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      // Auto delete tasks older than 7 days from Firebase (staff only)
      if (expiredTaskIds.length > 0) {
        for (const id of expiredTaskIds) {
          try {
            await deleteDoc(doc(db, TASKS_COLLECTION, id));
          } catch (e) {
            console.warn('Could not auto-delete expired task:', id, e);
          }
        }
      }

      onUpdate(tasks);
    },
    (error) => {
      console.error('Firestore onSnapshot error:', error);
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.GET, TASKS_COLLECTION);
    }
  );
}

/**
 * Add a new maintenance task to Firebase Firestore
 */
export async function addTaskToFirebase(taskData: {
  taskType: AllowedTaskType;
  subscriberName: string;
  phone: string;
  bg?: string;
  notes: string;
  assignedToId: string;
  assignedToName: string;
  createdBy: string;
  createdById?: string;
  createdByRole?: UserRole;
  initialStatus?: 'ready' | 'pending';
  deductionExempt?: boolean;
  deductionExemptReason?: string;
  collectionAmount?: number;
  dispatchLocation?: GeoPointRecord | null;
}): Promise<MaintenanceTask> {
  const now = new Date();
  const nowIso = now.toISOString();
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  const taskId = `tsk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const isReadyBoard = taskData.initialStatus === 'ready';
  const isBroadcast = !isReadyBoard && (taskData.assignedToId === 'all' || !taskData.assignedToId);
  const cleanCollectionAmount = Math.max(0, Math.round(Number(taskData.collectionAmount) || 0));
  const cleanBg = (taskData.bg || '').trim().slice(0, 120);

  const newTask: MaintenanceTask = {
    id: taskId,
    taskNumber: `#TSK-${randomNum}`,
    taskType: taskData.taskType,
    subscriberName: taskData.subscriberName.trim(),
    phone: taskData.phone.trim(),
    ...(cleanBg ? { bg: cleanBg } : {}),
    notes: taskData.notes.trim(),
    assignedToId: isReadyBoard ? 'board' : taskData.assignedToId,
    assignedToName: isReadyBoard ? 'لوحة المهام (بانتظار التحديد)' : taskData.assignedToName,
    createdBy: taskData.createdBy,
    ...(taskData.createdByRole ? { createdByRole: taskData.createdByRole } : {}),
    dispatchedFromBoard: false,
    ...(!isReadyBoard
      ? {
          ...(taskData.createdById ? { dispatchedById: taskData.createdById } : {}),
          dispatchedBy: taskData.createdBy,
          ...(taskData.createdByRole ? { dispatchedByRole: taskData.createdByRole } : {}),
          dispatchedAt: nowIso,
        }
      : {}),
    createdAt: nowIso,
    acceptedAt: null,
    completedAt: null,
    durationSeconds: null,
    durationFormatted: null,
    expiresAt: new Date(now.getTime() + SEVEN_DAYS_MS).toISOString(),
    status: isReadyBoard ? 'ready' : 'pending',
    originallyBroadcast: isBroadcast,
    deductionExempt: isReadyBoard ? false : !!taskData.deductionExempt,
    deductionExemptReason: isReadyBoard ? '' : (taskData.deductionExemptReason || ''),
    acceptDeductionApplied: false,
    acceptDeductionAmount: 0,
    completionDeductionApplied: false,
    completionDeductionAmount: 0,
    collectionAmount: cleanCollectionAmount,
    collectionSettled: false,
    collectionSettledAt: null,
    collectionSettledBy: '',
    ...(taskData.dispatchLocation ? { dispatchLocation: taskData.dispatchLocation } : {}),
  };

  const scopedTask = withCompanyId(newTask);
  try {
    await setDoc(doc(db, TASKS_COLLECTION, taskId), scopedTask);
    return scopedTask;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${TASKS_COLLECTION}/${taskId}`);
    throw error;
  }
}

/**
 * Dispatch a staged ready task from the Ready Tasks Board to a technician or to all technicians
 */
export async function dispatchReadyTaskFromBoardInFirebase(params: {
  taskId: string;
  assignedToId: string;
  assignedToName: string;
  dispatchedById?: string;
  dispatchedBy?: string;
  dispatchedByRole?: UserRole;
  deductionExempt?: boolean;
  deductionExemptReason?: string;
  dispatchLocation?: GeoPointRecord | null;
}): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const isBroadcast = params.assignedToId === 'all' || !params.assignedToId;

  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, params.taskId);
    await updateDoc(taskDocRef, {
      status: 'pending',
      assignedToId: isBroadcast ? 'all' : params.assignedToId,
      assignedToName: isBroadcast
        ? 'متاحة للكل (يمكن لأي فني نسبها لنفسه)'
        : params.assignedToName,
      dispatchedFromBoard: true,
      ...(params.dispatchedById ? { dispatchedById: params.dispatchedById } : {}),
      ...(params.dispatchedBy ? { dispatchedBy: params.dispatchedBy } : {}),
      ...(params.dispatchedByRole ? { dispatchedByRole: params.dispatchedByRole } : {}),
      dispatchedAt: nowIso,
      createdAt: nowIso,
      expiresAt: new Date(now.getTime() + SEVEN_DAYS_MS).toISOString(),
      lastBroadcastAt: nowIso,
      originallyBroadcast: isBroadcast,
      deductionExempt: isBroadcast ? false : !!params.deductionExempt,
      deductionExemptReason: isBroadcast ? '' : (params.deductionExemptReason || ''),
      ...(params.dispatchLocation ? { dispatchLocation: params.dispatchLocation } : {}),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${params.taskId}`);
    throw error;
  }
}

const USERS_COLLECTION = 'users';
let didCheckBootstrapManager = false;

/**
 * Safely checks Firestore server (never empty cache) and seeds default manager ONLY if no manager exists and user_admin doc does not exist.
 */
async function ensureBootstrapManagerExists(): Promise<import('./types').User | null> {
  if (didCheckBootstrapManager) return null;
  didCheckBootstrapManager = true;

  try {
    const { DEFAULT_USERS } = await import('./utils/storage');
    if (DEFAULT_USERS.length === 0) return null;

    const serverSnapshot = await getDocsFromServer(collection(db, USERS_COLLECTION));
    let hasManagerOnServer = false;
    serverSnapshot.forEach((docSnap) => {
      const data = docSnap.data() as Partial<import('./types').User>;
      if (data.role === 'owner' || data.role === 'manager' || docSnap.id === 'user_admin') {
        hasManagerOnServer = true;
      }
    });

    if (hasManagerOnServer) {
      return null;
    }

    const adminRef = doc(db, USERS_COLLECTION, DEFAULT_USERS[0].id);
    const created = await runTransaction(db, async (tx) => {
      const snap = await tx.get(adminRef);
      if (!snap.exists()) {
        tx.set(adminRef, DEFAULT_USERS[0]);
        return true;
      }
      return false;
    });

    return created ? DEFAULT_USERS[0] : null;
  } catch (err) {
    console.warn('Bootstrap manager server check skipped:', err);
    didCheckBootstrapManager = false;
    return null;
  }
}

/**
 * Permanently purge any leftover demo technician accounts from Firestore
 */
export async function purgeAllDemoTechnicians(): Promise<number> {
  let purgedCount = 0;
  try {
    const usersRef = collection(db, USERS_COLLECTION);
    const snapshot = await getDocs(usersRef);
    for (const docSnap of snapshot.docs) {
      const data = docSnap.data() as import('./types').User;
      const candidate = { ...data, id: docSnap.id };
      if (isDemoTechnicianUser(candidate)) {
        await deleteDoc(doc(db, USERS_COLLECTION, docSnap.id));
        purgedCount++;
      }
    }
  } catch (err) {
    console.warn('Error purging demo technicians:', err);
  }
  return purgedCount;
}

/**
 * Subscribe to users / technicians collection in Firestore with automatic demo technician cleanup
 */
export function subscribeToFirestoreUsers(
  onUpdate: (users: import('./types').User[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const usersRef = collection(db, USERS_COLLECTION);

  return onSnapshot(
    usersRef,
    async (snapshot) => {
      const { getUsers, saveUsersCache } = await import('./utils/storage');

      if (snapshot.empty) {
        // Never overwrite Firestore from an empty local cache snapshot
        if (!snapshot.metadata.fromCache) {
          const seeded = await ensureBootstrapManagerExists();
          if (seeded) {
            saveUsersCache([seeded]);
            onUpdate([seeded]);
            return;
          }
        }
        onUpdate(getUsers());
        return;
      }

      const users: import('./types').User[] = [];
      snapshot.forEach((docSnap) => {
        const userData = {
          ...(docSnap.data() as import('./types').User),
          id: docSnap.id,
        };

        // Permanently exclude and clean up any leftover demo technicians
        if (isDemoTechnicianUser(userData)) {
          deleteDoc(doc(db, USERS_COLLECTION, docSnap.id)).catch(() => {});
          return;
        }

        users.push(userData);
      });

      // Only verify bootstrap owner on server-confirmed snapshots if no owner or legacy manager exists
      const hasManager = users.some(
        (u) => u.role === 'owner' || u.role === 'manager' || u.id === 'user_admin'
      );
      if (!hasManager && !snapshot.metadata.fromCache) {
        const seeded = await ensureBootstrapManagerExists();
        if (seeded && !users.some((u) => u.id === seeded.id)) {
          users.unshift(seeded);
        }
      }

      const normalizedUsers = normalizeLegacyOwnerUsers(users);

      if (normalizedUsers.length > 0) {
        saveUsersCache(normalizedUsers);
      }
      onUpdate(normalizedUsers);
    },
    (error) => {
      console.error('Firestore users onSnapshot error:', error);
      // Fallback to cached users (never overwrite modified manager with DEFAULT_USERS)
      import('./utils/storage').then(({ getUsers }) => {
        onUpdate(getUsers());
      });
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.GET, USERS_COLLECTION);
    }
  );
}

/**
 * Add or update user / technician account in Firestore
 */
export async function saveUserToFirebase(user: import('./types').User): Promise<void> {
  try {
    const cleanUser = Object.fromEntries(
      Object.entries(user).filter(([, value]) => value !== undefined)
    );
    await setDoc(doc(db, USERS_COLLECTION, user.id), cleanUser, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${USERS_COLLECTION}/${user.id}`);
    throw error;
  }
}

/**
 * Enable or disable a user account in Firestore (manager action)
 */
export async function updateUserActiveStatusInFirebase(
  userId: string,
  isActive: boolean,
  actorName?: string
): Promise<void> {
  if (!userId || userId === 'all' || userId === 'board') return;
  try {
    const patch: Record<string, unknown> = {
      isActive,
      disabledAt: isActive ? null : new Date().toISOString(),
      disabledBy: isActive ? '' : actorName || 'المدير',
    };
    if (!isActive) {
      patch.activeSessionId = null;
      patch.activeDeviceId = null;
      patch.activeDeviceLabel = '';
      patch.activeSessionAt = null;
    }
    await updateDoc(doc(db, USERS_COLLECTION, userId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${USERS_COLLECTION}/${userId}`);
    throw error;
  }
}

export async function claimDeviceSessionInFirebase(params: {
  userId: string;
  role: UserRole;
  deviceId: string;
  deviceLabel: string;
  sessionId: string;
}): Promise<{ ok: true; sessionId: string | null } | { ok: false; deviceLabel: string }> {
  // Owner, manager, and supervisor are exempt from single-device restriction
  if (!isSingleDeviceRestrictedRole(params.role)) {
    return { ok: true, sessionId: null };
  }
  const userRef = doc(db, USERS_COLLECTION, params.userId);
  const nowIso = new Date().toISOString();
  return await runTransaction(db, async (tx) => {
    const snap = await tx.get(userRef);
    if (!snap.exists()) {
      return { ok: true as const, sessionId: params.sessionId };
    }
    const data = snap.data() as Partial<User>;
    const existingSession = (data.activeSessionId ?? '').trim();
    const existingDevice = (data.activeDeviceId ?? '').trim();
    if (existingSession && existingDevice && existingDevice !== params.deviceId) {
      return {
        ok: false as const,
        deviceLabel: (data.activeDeviceLabel || '').trim() || 'جهاز آخر',
      };
    }
    tx.update(userRef, {
      activeSessionId: params.sessionId,
      activeDeviceId: params.deviceId,
      activeDeviceLabel: params.deviceLabel,
      activeSessionAt: nowIso,
    });
    return { ok: true as const, sessionId: params.sessionId };
  });
}

export async function releaseDeviceSessionInFirebase(params: {
  userId: string;
  deviceId?: string;
  sessionId?: string | null;
  force?: boolean;
}): Promise<void> {
  if (!params.userId) return;
  const userRef = doc(db, USERS_COLLECTION, params.userId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists()) return;
      const data = snap.data() as Partial<User>;
      const existingDevice = (data.activeDeviceId ?? '').trim();
      const existingSession = (data.activeSessionId ?? '').trim();
      if (
        params.force ||
        !existingDevice ||
        existingDevice === (params.deviceId ?? '').trim() ||
        (params.sessionId && existingSession === params.sessionId.trim())
      ) {
        tx.update(userRef, {
          activeSessionId: null,
          activeDeviceId: null,
          activeDeviceLabel: '',
          activeSessionAt: null,
        });
      }
    });
  } catch (error) {
    console.warn('Could not release device session:', error);
  }
}

/**
 * Delete a user / technician from Firestore
 */
export async function deleteUserFromFirebase(userId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, USERS_COLLECTION, userId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${USERS_COLLECTION}/${userId}`);
    throw error;
  }

  // Also clean up any technician_inventory custody rows belonging to this deleted user
  try {
    const q = query(collection(db, TECH_INVENTORY_COLLECTION), where('technicianId', '==', userId));
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, TECH_INVENTORY_COLLECTION, d.id))));
  } catch (cleanupError) {
    console.warn('Could not clean up technician_inventory for deleted user:', cleanupError);
  }
}

/**
 * Accept task in Firebase (Records accept time and claims task for technician if it was assigned to all)
 */
export async function acceptTaskInFirebase(
  taskId: string,
  technician?: { id: string; fullName: string },
  options?: {
    deductionExempt?: boolean;
    deductionExemptReason?: string;
    acceptLocation?: GeoPointRecord | null;
  }
): Promise<void> {
  const nowIso = new Date().toISOString();
  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, taskId);
    const updatePayload: Record<string, unknown> = {
      acceptedAt: nowIso,
      status: 'in_progress',
      followUpStatus: 'pending_review',
    };
    if (technician) {
      updatePayload.assignedToId = technician.id;
      updatePayload.assignedToName = technician.fullName;
    }
    if (options?.deductionExempt) {
      updatePayload.deductionExempt = true;
      updatePayload.deductionExemptReason =
        options.deductionExemptReason || 'مهمة إضافية — يُطبق الخصم على المهمة الأولى فقط';
    }
    if (options?.acceptLocation) {
      updatePayload.acceptLocation = options.acceptLocation;
    }
    await updateDoc(taskDocRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${taskId}`);
  }
}

/**
 * Reassigns an overdue or unaccepted task to ALL technicians in Firebase
 */
export async function reassignTaskToAllInFirebase(taskId: string): Promise<void> {
  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, taskId);
    await updateDoc(taskDocRef, {
      assignedToId: 'all',
      assignedToName: 'الكل (أي فني متاح)',
      originallyBroadcast: true,
      // Reset createdAt slightly or bump timestamp so all tech push notifications trigger anew
      lastBroadcastAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${taskId}`);
  }
}

/**
 * Pause a task temporarily in Firebase, saving accumulated working seconds
 */
export async function pauseTaskInFirebase(
  task: MaintenanceTask,
  pauseReason?: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const activeStartIso = task.resumedAt || task.acceptedAt || task.createdAt;
  const currentSegmentSecs = calculateDurationSeconds(activeStartIso, nowIso);
  const totalAccumulated = (task.accumulatedSeconds || 0) + currentSegmentSecs;

  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, task.id);
    await updateDoc(taskDocRef, {
      status: 'paused',
      pausedAt: nowIso,
      pauseReason: pauseReason?.trim() || '',
      accumulatedSeconds: totalAccumulated,
      followUpStatus: 'pending_review',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${task.id}`);
  }
}

/**
 * Suspend (put on hold) an accepted task and move it to the "المهام المعلقة" queue
 */
export async function suspendTaskInFirebase(
  task: MaintenanceTask,
  suspendReason?: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const activeStartIso = task.resumedAt || task.acceptedAt || task.createdAt;
  const currentSegmentSecs = calculateDurationSeconds(activeStartIso, nowIso);
  const totalAccumulated = (task.accumulatedSeconds || 0) + currentSegmentSecs;

  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, task.id);
    await updateDoc(taskDocRef, {
      status: 'suspended',
      suspendedAt: nowIso,
      suspendReason: suspendReason?.trim() || '',
      accumulatedSeconds: totalAccumulated,
      followUpStatus: 'pending_review',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${task.id}`);
  }
}

/**
 * Resume a paused or suspended task in Firebase
 */
export async function resumeTaskInFirebase(taskId: string): Promise<void> {
  const nowIso = new Date().toISOString();
  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, taskId);
    await updateDoc(taskDocRef, {
      status: 'in_progress',
      resumedAt: nowIso,
      pausedAt: null,
      suspendedAt: null,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${taskId}`);
  }
}

/**
 * Reject and close a task in Firebase with a mandatory rejection reason
 */
export async function rejectTaskInFirebase(
  task: MaintenanceTask,
  technician: { id: string; fullName: string },
  rejectReason: string
): Promise<void> {
  const cleanReason = rejectReason.trim().slice(0, 500);
  if (!cleanReason) {
    throw new Error('يرجى كتابة سبب رفض المهمة.');
  }

  const nowIso = new Date().toISOString();
  let totalAccumulated = task.accumulatedSeconds || 0;
  if (task.acceptedAt && task.status !== 'paused' && task.status !== 'suspended') {
    const activeStartIso = task.resumedAt || task.acceptedAt;
    totalAccumulated += calculateDurationSeconds(activeStartIso, nowIso);
  }

  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, task.id);
    const updatePayload: Record<string, unknown> = {
      status: 'rejected',
      rejectedAt: nowIso,
      rejectReason: cleanReason,
      rejectedById: technician.id,
      rejectedByName: technician.fullName,
      accumulatedSeconds: totalAccumulated,
      followUpStatus: 'pending_review',
    };
    if (!task.assignedToId || task.assignedToId === 'all') {
      updatePayload.assignedToId = technician.id;
      updatePayload.assignedToName = technician.fullName;
    }
    await updateDoc(taskDocRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${task.id}`);
    throw error;
  }
}

/**
 * Complete task in Firebase (Records completed time, calculated duration across pauses/holds, and status to completed)
 */
export async function completeTaskInFirebase(
  task: MaintenanceTask,
  completionNotes?: string,
  completeLocation?: GeoPointRecord | null,
  speedTest?: TaskSpeedTestRecord | null
): Promise<void> {
  const now = new Date();
  const completedAtIso = now.toISOString();

  let durationSecs = task.accumulatedSeconds || 0;
  if (task.status !== 'paused' && task.status !== 'suspended') {
    const startIso = task.resumedAt || task.acceptedAt || task.createdAt;
    durationSecs += calculateDurationSeconds(startIso, completedAtIso);
  }
  const formattedDuration = formatDurationArabic(durationSecs);
  const trimmedNewNote = (completionNotes || '').trim();
  const hasFollowUpHistory =
    !!task.returnedByFollowUp || (task.followUpRejectionHistory && task.followUpRejectionHistory.length > 0);
  const nextCompletionNotes =
    trimmedNewNote || (hasFollowUpHistory ? (task.completionNotes || '').trim() : '');

  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, task.id);
    const updatePayload: Record<string, unknown> = {
      completedAt: completedAtIso,
      durationSeconds: durationSecs,
      durationFormatted: formattedDuration,
      completionNotes: nextCompletionNotes,
      status: 'completed',
      followUpStatus: 'pending_review',
      returnedByFollowUp: false,
    };
    if (completeLocation) {
      updatePayload.completeLocation = completeLocation;
    }
    if (speedTest) {
      const sanitizedSpeedTest: TaskSpeedTestRecord = {
        downloadMbps: Math.max(0, Math.round(Number(speedTest.downloadMbps) * 100) / 100),
        uploadMbps: Math.max(0, Math.round(Number(speedTest.uploadMbps) * 100) / 100),
        ispName: String(speedTest.ispName || '').trim().slice(0, 150),
        testedAt: String(speedTest.testedAt || completedAtIso).slice(0, 50),
      };
      if (speedTest.publicIp) {
        sanitizedSpeedTest.publicIp = String(speedTest.publicIp).trim().slice(0, 64);
      }
      if (speedTest.serverSource) {
        sanitizedSpeedTest.serverSource = String(speedTest.serverSource).trim().slice(0, 80);
      }
      updatePayload.speedTest = sanitizedSpeedTest;
    }
    await updateDoc(taskDocRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${task.id}`);
  }
}

/**
 * Follow-Up Department reviews and certifies (or rejects/reopens) a completed or technician-acted task.
 * When rejecting a completed task, atomically reopens it back to the technician as 'in_progress'
 * while preserving the technician's previous completion note and the follow-up rejection reason.
 */
export async function reviewTaskByFollowUpInFirebase(params: {
  taskId: string;
  status: Exclude<FollowUpReviewStatus, 'pending_review'>;
  actionSnapshot: TaskStatus;
  reviewer: { id: string; fullName: string };
  note?: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const cleanNote = (params.note || '').trim().slice(0, 500);
  const taskDocRef = doc(db, TASKS_COLLECTION, params.taskId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(taskDocRef);
      if (!snap.exists()) {
        throw new Error('المهمة غير موجودة أو تم حذفها.');
      }
      const taskData = snap.data() as MaintenanceTask;
      const isCompletedTask =
        params.actionSnapshot === 'completed' ||
        taskData.status === 'completed' ||
        !!taskData.completedAt;

      if (params.status === 'rejected' && isCompletedTask) {
        const existingHistory = Array.isArray(taskData.followUpRejectionHistory)
          ? taskData.followUpRejectionHistory
          : [];
        const newRecord: FollowUpRejectionRecord = {
          round: existingHistory.length + 1,
          rejectedAt: nowIso,
          rejectedById: params.reviewer.id,
          rejectedBy: params.reviewer.fullName,
          followUpNote: cleanNote || 'تم رفض المهمة وإعادتها للفني للمراجعة والاستكمال',
          previousCompletionNotes: (taskData.completionNotes || '').trim(),
          previousCompletedAt: taskData.completedAt || null,
        };
        const updatedHistory = [...existingHistory, newRecord].slice(-20);
        const preservedAccumulated =
          typeof taskData.durationSeconds === 'number' && taskData.durationSeconds >= 0
            ? taskData.durationSeconds
            : taskData.accumulatedSeconds || 0;

        tx.update(taskDocRef, {
          status: 'in_progress',
          completedAt: null,
          durationSeconds: null,
          durationFormatted: null,
          resumedAt: nowIso,
          pausedAt: null,
          suspendedAt: null,
          accumulatedSeconds: preservedAccumulated,
          followUpStatus: 'rejected',
          followUpActionSnapshot: 'completed',
          followUpReviewedById: params.reviewer.id,
          followUpReviewedBy: params.reviewer.fullName,
          followUpReviewedAt: nowIso,
          followUpNote: newRecord.followUpNote,
          returnedByFollowUp: true,
          followUpRejectionHistory: updatedHistory,
        });
        return;
      }

      if (params.status === 'approved') {
        if (taskData.returnedByFollowUp && taskData.status === 'in_progress') {
          throw new Error('المهمة مُعادة حالياً للفني، بانتظار إعادة إنجازها قبل التصديق.');
        }
        tx.update(taskDocRef, {
          followUpStatus: 'approved',
          followUpActionSnapshot: params.actionSnapshot,
          followUpReviewedById: params.reviewer.id,
          followUpReviewedBy: params.reviewer.fullName,
          followUpReviewedAt: nowIso,
          followUpNote: cleanNote,
          returnedByFollowUp: false,
        });
        return;
      }

      tx.update(taskDocRef, {
        followUpStatus: params.status,
        followUpActionSnapshot: params.actionSnapshot,
        followUpReviewedById: params.reviewer.id,
        followUpReviewedBy: params.reviewer.fullName,
        followUpReviewedAt: nowIso,
        followUpNote: cleanNote,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${params.taskId}`);
    throw error;
  }
}

/**
 * Records that the Follow-Up Department sent a WhatsApp follow-up message for this task
 */
export async function markFollowUpWhatsAppSentInFirebase(
  taskId: string,
  senderName: string
): Promise<void> {
  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, taskId);
    await updateDoc(taskDocRef, {
      followUpWhatsAppSentAt: new Date().toISOString(),
      followUpWhatsAppSentBy: senderName.trim().slice(0, 120),
    });
  } catch (error) {
    console.warn('Could not mark follow-up WhatsApp sent:', error);
  }
}

/**
 * Update task information or switch assigned technician in Firebase Firestore
 */
export async function updateTaskInFirebase(
  taskId: string,
  updates: Partial<MaintenanceTask>
): Promise<void> {
  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, taskId);
    await updateDoc(taskDocRef, updates as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${taskId}`);
    throw error;
  }
}

/**
 * Batch-updates dispatch source fields (dispatchedFromBoard, dispatchedById, dispatchedBy, dispatchedByRole)
 * on historical tasks in Firestore.
 */
export async function backfillTaskDispatchSourcesInFirebase(
  entries: Array<{ taskId: string; data: Partial<MaintenanceTask> }>
): Promise<number> {
  if (entries.length === 0) return 0;

  let updatedCount = 0;
  const CHUNK_SIZE = 400;

  try {
    for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
      const chunk = entries.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const ref = doc(db, TASKS_COLLECTION, item.taskId);
        batch.update(ref, item.data as Record<string, unknown>);
      }
      await batch.commit();
      updatedCount += chunk.length;
    }
    return updatedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, TASKS_COLLECTION);
    throw error;
  }
}

/**
 * Resend an existing pending, paused, or suspended task to the selected technician(s) as a fresh pending dispatch
 */
export async function resendExistingTaskInFirebase(
  task: MaintenanceTask,
  overrides: {
    taskType: AllowedTaskType;
    subscriberName: string;
    phone: string;
    bg?: string;
    notes: string;
    assignedToId: string;
    assignedToName: string;
    dispatchedById?: string;
    dispatchedBy?: string;
    dispatchedByRole?: UserRole;
    deductionExempt?: boolean;
    deductionExemptReason?: string;
    collectionAmount?: number;
    dispatchLocation?: GeoPointRecord | null;
  }
): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const isBroadcast = overrides.assignedToId === 'all' || !overrides.assignedToId;
  const cleanCollectionAmount = Math.max(
    0,
    Math.round(Number(overrides.collectionAmount ?? task.collectionAmount) || 0)
  );
  const cleanBg =
    overrides.bg !== undefined
      ? overrides.bg.trim().slice(0, 120)
      : (task.bg || '').trim().slice(0, 120);

  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, task.id);
    await updateDoc(taskDocRef, {
      taskType: overrides.taskType,
      subscriberName: overrides.subscriberName.trim(),
      phone: overrides.phone.trim(),
      bg: cleanBg,
      notes: overrides.notes.trim(),
      assignedToId: overrides.assignedToId,
      assignedToName: overrides.assignedToName,
      ...(overrides.dispatchedById ? { dispatchedById: overrides.dispatchedById } : {}),
      ...(overrides.dispatchedBy ? { dispatchedBy: overrides.dispatchedBy } : {}),
      ...(overrides.dispatchedByRole ? { dispatchedByRole: overrides.dispatchedByRole } : {}),
      dispatchedAt: nowIso,
      status: 'pending',
      createdAt: nowIso,
      lastBroadcastAt: nowIso,
      acceptedAt: null,
      pausedAt: null,
      suspendedAt: null,
      rejectedAt: null,
      resumedAt: null,
      pauseReason: '',
      suspendReason: '',
      rejectReason: '',
      rejectedById: '',
      rejectedByName: '',
      accumulatedSeconds: 0,
      completedAt: null,
      durationSeconds: null,
      durationFormatted: null,
      expiresAt: new Date(now.getTime() + SEVEN_DAYS_MS).toISOString(),
      resentCount: (task.resentCount || 0) + 1,
      originallyBroadcast: isBroadcast,
      deductionExempt: !!overrides.deductionExempt,
      deductionExemptReason: overrides.deductionExemptReason || '',
      acceptDeductionApplied: false,
      acceptDeductionAmount: 0,
      completionDeductionApplied: false,
      completionDeductionAmount: 0,
      collectionAmount: cleanCollectionAmount,
      collectionSettled: false,
      collectionSettledAt: null,
      collectionSettledBy: '',
      ...(overrides.dispatchLocation ? { dispatchLocation: overrides.dispatchLocation } : {}),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${task.id}`);
    throw error;
  }
}

/**
 * Reopens an existing task that shares the same BG instead of creating a duplicate.
 * Preserves the full previous cycle snapshot in reopenHistory and retains old notes.
 */
export async function reopenTaskByBgInFirebase(
  task: MaintenanceTask,
  payload: {
    taskType: AllowedTaskType;
    subscriberName: string;
    phone: string;
    bg: string;
    notes: string;
    assignedToId: string;
    assignedToName: string;
    reopenedById?: string;
    reopenedBy: string;
    reopenedByRole?: UserRole;
    initialStatus?: 'ready' | 'pending';
    deductionExempt?: boolean;
    deductionExemptReason?: string;
    collectionAmount?: number;
    dispatchLocation?: GeoPointRecord | null;
  }
): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const isReadyBoard = payload.initialStatus === 'ready';
  const isBroadcast = !isReadyBoard && (payload.assignedToId === 'all' || !payload.assignedToId);
  const cleanBg = (payload.bg || task.bg || '').trim().slice(0, 120);
  const oldNotes = (task.notes || '').trim();
  const incomingNotes = (payload.notes || '').trim();

  const dateLabel = new Intl.DateTimeFormat('ar-IQ', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);

  let mergedNotes = oldNotes;
  if (incomingNotes && incomingNotes !== oldNotes) {
    mergedNotes = oldNotes
      ? `${oldNotes}\n\n--- [إعادة فتح: ${dateLabel} — ${payload.reopenedBy}] ---\n${incomingNotes}`
      : incomingNotes;
  }

  const existingHistory = Array.isArray(task.reopenHistory) ? task.reopenHistory : [];
  const nextRound = existingHistory.length + 1;

  const snapshot: TaskReopenHistoryRecord = {
    round: nextRound,
    reopenedAt: nowIso,
    ...(payload.reopenedById ? { reopenedById: payload.reopenedById } : {}),
    reopenedBy: payload.reopenedBy,
    ...(payload.reopenedByRole ? { reopenedByRole: payload.reopenedByRole } : {}),
    previousStatus: task.status,
    previousTaskType: task.taskType,
    previousAssignedToId: task.assignedToId,
    previousAssignedToName: task.assignedToName,
    previousCreatedAt: task.createdAt,
    ...(task.acceptedAt ? { previousAcceptedAt: task.acceptedAt } : {}),
    ...(task.completedAt ? { previousCompletedAt: task.completedAt } : {}),
    ...(task.durationFormatted ? { previousDurationFormatted: task.durationFormatted } : {}),
    ...(oldNotes ? { previousNotes: oldNotes } : {}),
    ...(task.completionNotes ? { previousCompletionNotes: task.completionNotes } : {}),
    ...(task.pauseReason ? { previousPauseReason: task.pauseReason } : {}),
    ...(task.suspendReason ? { previousSuspendReason: task.suspendReason } : {}),
    ...(task.rejectReason ? { previousRejectReason: task.rejectReason } : {}),
    ...(task.rejectedByName ? { previousRejectedByName: task.rejectedByName } : {}),
    ...(typeof task.collectionAmount === 'number' && task.collectionAmount > 0
      ? { previousCollectionAmount: task.collectionAmount }
      : {}),
    ...(task.dispatchedBy || task.createdBy
      ? { previousDispatchedBy: task.dispatchedBy || task.createdBy }
      : {}),
    ...(incomingNotes ? { newNotes: incomingNotes } : {}),
  };

  const nextHistory = [...existingHistory, snapshot].slice(-25);

  const incomingCollection = Math.max(0, Math.round(Number(payload.collectionAmount) || 0));
  const preservedUnsettledCollection =
    task.collectionSettled ? 0 : Math.max(0, Math.round(Number(task.collectionAmount) || 0));
  const finalCollection =
    incomingCollection > 0 ? incomingCollection : preservedUnsettledCollection;

  try {
    const taskDocRef = doc(db, TASKS_COLLECTION, task.id);
    await updateDoc(taskDocRef, {
      taskType: payload.taskType,
      subscriberName: payload.subscriberName.trim() || task.subscriberName,
      phone: payload.phone.trim() || task.phone,
      bg: cleanBg,
      notes: mergedNotes,
      assignedToId: isReadyBoard ? 'board' : payload.assignedToId,
      assignedToName: isReadyBoard ? 'لوحة المهام (بانتظار التحديد)' : payload.assignedToName,
      status: isReadyBoard ? 'ready' : 'pending',
      createdAt: nowIso,
      lastBroadcastAt: nowIso,
      dispatchedFromBoard: false,
      ...(isReadyBoard
        ? {}
        : {
            ...(payload.reopenedById ? { dispatchedById: payload.reopenedById } : {}),
            dispatchedBy: payload.reopenedBy,
            ...(payload.reopenedByRole ? { dispatchedByRole: payload.reopenedByRole } : {}),
            dispatchedAt: nowIso,
          }),
      acceptedAt: null,
      pausedAt: null,
      suspendedAt: null,
      rejectedAt: null,
      resumedAt: null,
      pauseReason: '',
      suspendReason: '',
      rejectReason: '',
      rejectedById: '',
      rejectedByName: '',
      accumulatedSeconds: 0,
      completedAt: null,
      durationSeconds: null,
      durationFormatted: null,
      completionNotes: '',
      expiresAt: new Date(now.getTime() + SEVEN_DAYS_MS).toISOString(),
      resentCount: (task.resentCount || 0) + 1,
      reopenedCount: (task.reopenedCount || 0) + 1,
      lastReopenedAt: nowIso,
      lastReopenedBy: payload.reopenedBy,
      ...(payload.reopenedByRole ? { lastReopenedByRole: payload.reopenedByRole } : {}),
      reopenHistory: nextHistory,
      originallyBroadcast: isBroadcast,
      deductionExempt: isReadyBoard ? false : !!payload.deductionExempt,
      deductionExemptReason: isReadyBoard ? '' : (payload.deductionExemptReason || ''),
      acceptDeductionApplied: false,
      acceptDeductionAmount: 0,
      completionDeductionApplied: false,
      completionDeductionAmount: 0,
      collectionAmount: finalCollection,
      ...(incomingCollection > 0
        ? {
            collectionSettled: false,
            collectionSettledAt: null,
            collectionSettledBy: '',
          }
        : {}),
      followUpStatus: deleteField(),
      followUpReviewedAt: deleteField(),
      followUpReviewedBy: deleteField(),
      followUpReviewedById: deleteField(),
      followUpNote: deleteField(),
      returnedByFollowUp: false,
      ...(payload.dispatchLocation ? { dispatchLocation: payload.dispatchLocation } : {}),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${TASKS_COLLECTION}/${task.id}`);
    throw error;
  }
}

/**
 * Delete a task from Firebase Firestore
 */
export async function deleteTaskFromFirebase(taskId: string): Promise<void> {
  try {
    const colSnap = await getDocs(
      query(collection(db, COLLECTION_RECORDS_COLLECTION), where('taskId', '==', taskId))
    );
    const batch = writeBatch(db);
    batch.delete(doc(db, TASKS_COLLECTION, taskId));
    colSnap.forEach((docSnap) => {
      batch.delete(doc(db, COLLECTION_RECORDS_COLLECTION, docSnap.id));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${TASKS_COLLECTION}/${taskId}`);
    throw error;
  }
}

/**
 * Purge tasks older than 7 days from Firebase
 */
export async function purgeExpiredTasksFromFirebase(tasks: MaintenanceTask[]): Promise<number> {
  const now = Date.now();
  let purgedCount = 0;

  for (const task of tasks) {
    if (isTaskOlderThanOneWeek(task.createdAt, now)) {
      try {
        await deleteDoc(doc(db, TASKS_COLLECTION, task.id));
        purgedCount++;
      } catch (e) {
        console.warn('Failed to delete expired task:', task.id, e);
      }
    }
  }

  return purgedCount;
}

const SETTINGS_COLLECTION = 'settings';
const WHATSAPP_TEMPLATE_DOC_ID = 'whatsapp';
const WHATSAPP_TEMPLATE_LOCAL_KEY = 'isp_whatsapp_template_v1';

/**
 * Subscribe to the manager-configured global WhatsApp message template in Firestore
 */
export function subscribeToWhatsAppTemplate(
  onUpdate: (template: string) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  const docId = scopedSettingsDocId(WHATSAPP_TEMPLATE_DOC_ID, cid);
  const localKey = scopedLocalKey(WHATSAPP_TEMPLATE_LOCAL_KEY, cid);

  // Immediately load cached template if available
  try {
    const cached = localStorage.getItem(localKey);
    if (cached && cached.trim().length > 0) {
      onUpdate(cached);
    }
  } catch {
    // Ignore storage errors
  }

  const docRef = doc(db, SETTINGS_COLLECTION, docId);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as import('./types').WhatsAppTemplateSettings;
        if (typeof data.template === 'string' && data.template.trim().length > 0) {
          try {
            localStorage.setItem(localKey, data.template);
          } catch {
            // Ignore
          }
          onUpdate(data.template);
        }
      }
    },
    (error) => {
      console.warn('Could not subscribe to WhatsApp template settings:', error);
    }
  );
}

/**
 * Save manager-edited WhatsApp message template to Firestore
 */
export async function saveWhatsAppTemplateToFirebase(
  settings: import('./types').WhatsAppTemplateSettings
): Promise<void> {
  const docId = scopedSettingsDocId(WHATSAPP_TEMPLATE_DOC_ID);
  const localKey = scopedLocalKey(WHATSAPP_TEMPLATE_LOCAL_KEY);
  try {
    localStorage.setItem(localKey, settings.template);
  } catch {
    // Ignore
  }

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, docId), settings, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COLLECTION}/${docId}`);
    throw error;
  }
}

const FOLLOW_UP_WHATSAPP_TEMPLATE_DOC_ID = 'whatsapp_follow_up';
const FOLLOW_UP_WHATSAPP_TEMPLATE_LOCAL_KEY = 'isp_follow_up_whatsapp_template_v1';

/**
 * Subscribe to the manager-configured Follow-Up Department WhatsApp message template in Firestore
 */
export function subscribeToFollowUpWhatsAppTemplate(
  onUpdate: (template: string) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  const docId = scopedSettingsDocId(FOLLOW_UP_WHATSAPP_TEMPLATE_DOC_ID, cid);
  const localKey = scopedLocalKey(FOLLOW_UP_WHATSAPP_TEMPLATE_LOCAL_KEY, cid);

  try {
    const cached = localStorage.getItem(localKey);
    if (cached && cached.trim().length > 0) {
      onUpdate(cached);
    }
  } catch {
    // Ignore storage errors
  }

  const docRef = doc(db, SETTINGS_COLLECTION, docId);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as import('./types').WhatsAppTemplateSettings;
        if (typeof data.template === 'string' && data.template.trim().length > 0) {
          try {
            localStorage.setItem(localKey, data.template);
          } catch {
            // Ignore
          }
          onUpdate(data.template);
        }
      }
    },
    (error) => {
      console.warn('Could not subscribe to follow-up WhatsApp template settings:', error);
    }
  );
}

/**
 * Save manager-edited Follow-Up Department WhatsApp message template to Firestore
 */
export async function saveFollowUpWhatsAppTemplateToFirebase(
  settings: import('./types').WhatsAppTemplateSettings
): Promise<void> {
  const docId = scopedSettingsDocId(FOLLOW_UP_WHATSAPP_TEMPLATE_DOC_ID);
  const localKey = scopedLocalKey(FOLLOW_UP_WHATSAPP_TEMPLATE_LOCAL_KEY);
  try {
    localStorage.setItem(localKey, settings.template);
  } catch {
    // Ignore
  }

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, docId), settings, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COLLECTION}/${docId}`);
    throw error;
  }
}

const DEDUCTION_SETTINGS_DOC_ID = 'deductions';
const DEDUCTION_SETTINGS_LOCAL_KEY = 'isp_deduction_settings_v1';
const DEDUCTIONS_COLLECTION = 'deductions';

/**
 * Subscribe to the manager-configured deduction settings in Firestore
 */
export function subscribeToDeductionSettings(
  onUpdate: (settings: DeductionSettings) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  const docId = scopedSettingsDocId(DEDUCTION_SETTINGS_DOC_ID, cid);
  const localKey = scopedLocalKey(DEDUCTION_SETTINGS_LOCAL_KEY, cid);

  try {
    const cached = localStorage.getItem(localKey);
    if (cached) {
      const parsed = JSON.parse(cached) as Partial<DeductionSettings>;
      onUpdate(normalizeDeductionSettings(parsed));
    }
  } catch {
    // Ignore storage errors
  }

  const docRef = doc(db, SETTINGS_COLLECTION, docId);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as Partial<DeductionSettings>;
        const merged = normalizeDeductionSettings(data);
        try {
          localStorage.setItem(localKey, JSON.stringify(merged));
        } catch {
          // Ignore
        }
        onUpdate(merged);
      } else {
        onUpdate(normalizeDeductionSettings(DEFAULT_DEDUCTION_SETTINGS));
      }
    },
    (error) => {
      console.warn('Could not subscribe to deduction settings:', error);
    }
  );
}

/**
 * Save deduction rules settings to Firestore
 */
export async function saveDeductionSettingsToFirebase(
  settings: DeductionSettings
): Promise<void> {
  const docId = scopedSettingsDocId(DEDUCTION_SETTINGS_DOC_ID);
  const localKey = scopedLocalKey(DEDUCTION_SETTINGS_LOCAL_KEY);
  const normalized = normalizeDeductionSettings({
    ...settings,
    updatedAt: settings.updatedAt || new Date().toISOString(),
    updatedBy: settings.updatedBy || 'المدير',
  });
  const payload: DeductionSettings = {
    ...normalized,
    updatedAt: normalized.updatedAt || new Date().toISOString(),
    updatedBy: normalized.updatedBy || 'المدير',
  };

  try {
    localStorage.setItem(localKey, JSON.stringify(payload));
  } catch {
    // Ignore
  }

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, docId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COLLECTION}/${docId}`);
    throw error;
  }
}

/**
 * Subscribe to real-time deduction ledger entries.
 * Strictly isolated by companyId.
 */
export function subscribeToDeductions(
  onUpdate: (records: DeductionRecord[]) => void,
  options?: { scopeUserId?: string; companyId?: string | null }
): Unsubscribe {
  const cid = (options?.companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const dedRef = collection(db, DEDUCTIONS_COLLECTION);
  const scopeUserId = options?.scopeUserId?.trim();
  const q = query(dedRef, where('companyId', '==', cid), limit(400));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: DeductionRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as DeductionRecord;
        if (!matchesCompany(data, cid)) return;
        if (scopeUserId && data.userId !== scopeUserId) return;
        records.push({ ...data, id: docSnap.id });
      });
      records.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(records);
    },
    (error) => {
      console.error('Firestore deductions onSnapshot error:', error);
      handleFirestoreError(error, OperationType.GET, DEDUCTIONS_COLLECTION);
    }
  );
}

/**
 * Atomically apply a single delay deduction (accept or completion) on a task and increment the technician's deductionBalance.
 * Uses deterministic deduction document ID `${task.id}_${reason}` so duplicate deductions are impossible across clients.
 */
export async function applyTaskDeductionTransaction(params: {
  taskId: string;
  taskNumber: string;
  userId: string;
  userName: string;
  reason: DeductionReason;
  delayMinutes: number;
  allowedMinutes: number;
  amount: number;
  unitLabel: string;
  note?: string;
}): Promise<boolean> {
  if (params.amount <= 0 || !params.userId || params.userId === 'all') {
    return false;
  }

  const dedId = `${params.taskId}_${params.reason === 'accept_delay' ? 'accept' : 'complete'}`;
  const dedRef = doc(db, DEDUCTIONS_COLLECTION, dedId);
  const taskRef = doc(db, TASKS_COLLECTION, params.taskId);
  const userRef = doc(db, USERS_COLLECTION, params.userId);

  try {
    const applied = await runTransaction(db, async (transaction) => {
      const [dedSnap, taskSnap, userSnap] = await Promise.all([
        transaction.get(dedRef),
        transaction.get(taskRef),
        transaction.get(userRef),
      ]);

      if (dedSnap.exists()) {
        return false;
      }
      if (!taskSnap.exists()) {
        return false;
      }

      const taskData = taskSnap.data() as MaintenanceTask;
      if (taskData.deductionExempt) {
        return false;
      }
      if (params.reason === 'accept_delay' && taskData.acceptDeductionApplied) {
        return false;
      }
      if (params.reason === 'completion_delay' && taskData.completionDeductionApplied) {
        return false;
      }

      const newRecord: DeductionRecord = {
        id: dedId,
        userId: params.userId,
        userName: params.userName,
        taskId: params.taskId,
        taskNumber: params.taskNumber,
        reason: params.reason,
        delayMinutes: Math.max(0, Math.round(params.delayMinutes)),
        allowedMinutes: Math.max(0, Math.round(params.allowedMinutes)),
        amount: params.amount,
        unitLabel: params.unitLabel,
        createdAt: new Date().toISOString(),
        note: params.note || '',
      };

      transaction.set(dedRef, withCompanyId(newRecord));

      if (params.reason === 'accept_delay') {
        transaction.update(taskRef, {
          acceptDeductionApplied: true,
          acceptDeductionAmount: params.amount,
        });
      } else {
        transaction.update(taskRef, {
          completionDeductionApplied: true,
          completionDeductionAmount: params.amount,
        });
      }

      if (userSnap.exists()) {
        const userData = userSnap.data() as import('./types').User;
        const currentBalance = typeof userData.deductionBalance === 'number' ? userData.deductionBalance : 0;
        transaction.update(userRef, {
          deductionBalance: Math.max(0, Number((currentBalance + params.amount).toFixed(2))),
        });
      }

      return true;
    });

    return applied;
  } catch (error) {
    console.warn('Could not apply task deduction transaction:', error);
    return false;
  }
}

/**
 * Waive (cancel) a specific deduction record and subtract its amount from the technician's deductionBalance.
 * Keeps the task's applied flag true with amount 0 so the automated check will not re-charge a waived deduction.
 */
export async function waiveDeductionRecordInFirebase(record: DeductionRecord): Promise<void> {
  const dedRef = doc(db, DEDUCTIONS_COLLECTION, record.id);
  const taskRef = doc(db, TASKS_COLLECTION, record.taskId);
  const userRef = doc(db, USERS_COLLECTION, record.userId);

  try {
    await runTransaction(db, async (transaction) => {
      const [dedSnap, taskSnap, userSnap] = await Promise.all([
        transaction.get(dedRef),
        transaction.get(taskRef),
        transaction.get(userRef),
      ]);

      if (dedSnap.exists()) {
        transaction.delete(dedRef);
      }

      if (taskSnap.exists()) {
        if (record.reason === 'accept_delay') {
          transaction.update(taskRef, {
            acceptDeductionApplied: true,
            acceptDeductionAmount: 0,
          });
        } else {
          transaction.update(taskRef, {
            completionDeductionApplied: true,
            completionDeductionAmount: 0,
          });
        }
      }

      if (userSnap.exists()) {
        const userData = userSnap.data() as import('./types').User;
        const currentBalance = typeof userData.deductionBalance === 'number' ? userData.deductionBalance : 0;
        const nextBalance = Math.max(0, Number((currentBalance - record.amount).toFixed(2)));
        transaction.update(userRef, {
          deductionBalance: nextBalance,
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${DEDUCTIONS_COLLECTION}/${record.id}`);
    throw error;
  }
}

/**
 * Reset an employee's deduction balance to 0 and clear their deduction records after settlement.
 */
export async function resetEmployeeDeductionBalanceInFirebase(
  userId: string,
  employeeRecords: DeductionRecord[]
): Promise<void> {
  try {
    await updateDoc(doc(db, USERS_COLLECTION, userId), {
      deductionBalance: 0,
    });

    for (const rec of employeeRecords) {
      try {
        await deleteDoc(doc(db, DEDUCTIONS_COLLECTION, rec.id));
      } catch (e) {
        console.warn('Could not delete settled deduction record:', rec.id, e);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${USERS_COLLECTION}/${userId}`);
    throw error;
  }
}

// ============================================================================
// Warehouse, Technician Material Custody & IQD Debt Liability Management
// (No demo/sample materials are ever seeded)
// ============================================================================

const MATERIALS_COLLECTION = 'materials';
const TECH_INVENTORY_COLLECTION = 'technician_inventory';
const MATERIAL_USAGES_COLLECTION = 'material_usages';
const MATERIAL_TRANSFERS_COLLECTION = 'material_transfers';

const MATERIALS_LOCAL_KEY = 'isp_materials_cache_v1';

export function subscribeToMaterials(
  onUpdate: (materials: MaterialItem[]) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const localKey = scopedLocalKey(MATERIALS_LOCAL_KEY, cid);
  try {
    const cached = localStorage.getItem(localKey);
    if (cached) {
      const parsed = JSON.parse(cached) as MaterialItem[];
      if (Array.isArray(parsed)) {
        onUpdate(parsed.filter((m) => matchesCompany(m, cid)));
      }
    }
  } catch {
    // Ignore storage errors
  }

  const matRef = collection(db, MATERIALS_COLLECTION);
  const q = query(matRef, where('companyId', '==', cid), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: MaterialItem[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MaterialItem;
        if (!matchesCompany(data, cid)) return;
        items.push({ ...data, id: docSnap.id });
      });
      items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      try {
        localStorage.setItem(localKey, JSON.stringify(items));
      } catch {
        // Ignore storage errors
      }
      onUpdate(items);
    },
    (error) => {
      console.error('Firestore materials onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, MATERIALS_COLLECTION);
    }
  );
}

export async function saveMaterialToFirebase(params: {
  id?: string;
  name: string;
  unit: string;
  stockQuantity: number;
  unitPrice: number;
  notes?: string;
  existingCreatedAt?: string;
}): Promise<MaterialItem> {
  const cleanName = params.name.trim().slice(0, 150);
  if (!cleanName) {
    throw new Error('يرجى إدخال اسم المادة.');
  }

  const cleanUnit = (params.unit || 'قطعة').trim().slice(0, 50) || 'قطعة';
  const stockQty = Math.max(0, Number(params.stockQuantity) || 0);
  const price = Math.max(0, Math.round(Number(params.unitPrice) || 0));
  const cleanNotes = (params.notes || '').trim().slice(0, 500);
  const nowIso = new Date().toISOString();
  const id = params.id || `mat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

  const payload: MaterialItem = withCompanyId({
    id,
    name: cleanName,
    unit: cleanUnit,
    stockQuantity: stockQty,
    unitPrice: price,
    notes: cleanNotes,
    createdAt: params.existingCreatedAt || nowIso,
    updatedAt: nowIso,
  });

  try {
    await setDoc(doc(db, MATERIALS_COLLECTION, id), payload, { merge: true });
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${MATERIALS_COLLECTION}/${id}`);
    throw error;
  }
}

export async function deleteMaterialFromFirebase(materialId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, MATERIALS_COLLECTION, materialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${MATERIALS_COLLECTION}/${materialId}`);
    throw error;
  }

  // Also clean up any technician_inventory custody rows referencing this deleted material
  try {
    const q = query(collection(db, TECH_INVENTORY_COLLECTION), where('materialId', '==', materialId));
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, TECH_INVENTORY_COLLECTION, d.id))));
  } catch (cleanupError) {
    console.warn('Could not clean up technician_inventory for deleted material:', cleanupError);
  }
}

export async function deleteTechnicianStockFromFirebase(stockId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, TECH_INVENTORY_COLLECTION, stockId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${TECH_INVENTORY_COLLECTION}/${stockId}`);
    throw error;
  }
}

export function subscribeToTechnicianInventories(
  onUpdate: (stocks: TechnicianMaterialStock[]) => void,
  options?: { scopeTechnicianId?: string; companyId?: string | null }
): Unsubscribe {
  const cid = (options?.companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const ref = collection(db, TECH_INVENTORY_COLLECTION);
  const scopeTechId = options?.scopeTechnicianId?.trim();
  const q = query(ref, where('companyId', '==', cid), limit(400));

  return onSnapshot(
    q,
    (snapshot) => {
      const stocks: TechnicianMaterialStock[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as TechnicianMaterialStock;
        if (!matchesCompany(data, cid)) return;
        if (scopeTechId && data.technicianId !== scopeTechId) return;
        stocks.push({ ...data, id: docSnap.id });
      });
      onUpdate(stocks);
    },
    (error) => {
      console.error('Firestore technician_inventory onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, TECH_INVENTORY_COLLECTION);
    }
  );
}

export async function issueMaterialToTechnicianTransaction(params: {
  materialId: string;
  technicianId: string;
  technicianName: string;
  quantity: number;
  performedBy: string;
  note?: string;
}): Promise<void> {
  const qty = Number(params.quantity);
  if (!params.materialId || !params.technicianId || isNaN(qty) || qty <= 0) {
    throw new Error('يرجى اختيار المادة والفني وإدخال كمية صحيحة أكبر من صفر.');
  }

  const matRef = doc(db, MATERIALS_COLLECTION, params.materialId);
  const stockId = `${params.technicianId}_${params.materialId}`;
  const stockRef = doc(db, TECH_INVENTORY_COLLECTION, stockId);
  const transferId = `tr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const transferRef = doc(db, MATERIAL_TRANSFERS_COLLECTION, transferId);
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (transaction) => {
      const [matSnap, stockSnap] = await Promise.all([
        transaction.get(matRef),
        transaction.get(stockRef),
      ]);

      if (!matSnap.exists()) {
        throw new Error('المادة غير موجودة في المخزن.');
      }

      const matData = matSnap.data() as MaterialItem;
      const available = Number(matData.stockQuantity) || 0;
      if (qty > available) {
        throw new Error(`الكمية المطلوبة (${qty}) أكبر من المتوفر بالمخزن (${available}).`);
      }

      const nextWarehouseQty = Number((available - qty).toFixed(3));
      transaction.update(matRef, {
        stockQuantity: nextWarehouseQty,
        updatedAt: nowIso,
      });

      if (stockSnap.exists()) {
        const prev = stockSnap.data() as TechnicianMaterialStock;
        transaction.update(stockRef, {
          technicianName: params.technicianName,
          materialName: matData.name,
          unit: matData.unit,
          unitPrice: matData.unitPrice,
          quantity: Number(((Number(prev.quantity) || 0) + qty).toFixed(3)),
          totalReceived: Number(((Number(prev.totalReceived) || 0) + qty).toFixed(3)),
          updatedAt: nowIso,
        });
      } else {
        const newStock: TechnicianMaterialStock = {
          id: stockId,
          technicianId: params.technicianId,
          technicianName: params.technicianName,
          materialId: matData.id,
          materialName: matData.name,
          unit: matData.unit,
          unitPrice: matData.unitPrice,
          quantity: Number(qty.toFixed(3)),
          totalReceived: Number(qty.toFixed(3)),
          totalUsed: 0,
          updatedAt: nowIso,
        };
        transaction.set(stockRef, withCompanyId(newStock));
      }

      const transfer: MaterialTransferRecord = {
        id: transferId,
        type: 'issue_to_tech',
        technicianId: params.technicianId,
        technicianName: params.technicianName,
        materialId: matData.id,
        materialName: matData.name,
        unit: matData.unit,
        quantity: qty,
        performedBy: params.performedBy,
        note: (params.note || '').trim().slice(0, 300),
        createdAt: nowIso,
      };
      transaction.set(transferRef, withCompanyId(transfer));
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('المادة غير موجودة') ||
      error.message.includes('الكمية المطلوبة')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${TECH_INVENTORY_COLLECTION}/${stockId}`);
    throw error;
  }
}

export async function returnMaterialFromTechnicianTransaction(params: {
  stockId: string;
  materialId: string;
  technicianId: string;
  technicianName: string;
  quantity: number;
  performedBy: string;
  note?: string;
}): Promise<void> {
  const qty = Number(params.quantity);
  if (isNaN(qty) || qty <= 0) {
    throw new Error('يرجى إدخال كمية صحيحة للإرجاع.');
  }

  const matRef = doc(db, MATERIALS_COLLECTION, params.materialId);
  const stockRef = doc(db, TECH_INVENTORY_COLLECTION, params.stockId);
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (transaction) => {
      const [matSnap, stockSnap] = await Promise.all([
        transaction.get(matRef),
        transaction.get(stockRef),
      ]);

      if (!stockSnap.exists()) {
        throw new Error('سجل عهدة الفني غير موجود.');
      }

      const stockData = stockSnap.data() as TechnicianMaterialStock;
      const heldQty = Number(stockData.quantity) || 0;
      if (qty > heldQty) {
        throw new Error(`الكمية المراد إرجاعها (${qty}) أكبر من المتوفر بعهدة الفني (${heldQty}).`);
      }

      const nextHeldQty = Number((heldQty - qty).toFixed(3));
      transaction.update(stockRef, {
        quantity: nextHeldQty,
        totalReceived: Number(Math.max(0, (Number(stockData.totalReceived) || 0) - qty).toFixed(3)),
        updatedAt: nowIso,
      });

      if (matSnap.exists()) {
        const matData = matSnap.data() as MaterialItem;
        transaction.update(matRef, {
          stockQuantity: Number(((Number(matData.stockQuantity) || 0) + qty).toFixed(3)),
          updatedAt: nowIso,
        });
      }

      const transferId = `tr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const transfer: MaterialTransferRecord = {
        id: transferId,
        type: 'return_to_warehouse',
        technicianId: params.technicianId,
        technicianName: params.technicianName,
        materialId: params.materialId,
        materialName: stockData.materialName,
        unit: stockData.unit,
        quantity: qty,
        performedBy: params.performedBy,
        note: (params.note || 'إرجاع من عهدة الفني إلى المخزن').slice(0, 300),
        createdAt: nowIso,
      };
      transaction.set(doc(db, MATERIAL_TRANSFERS_COLLECTION, transferId), withCompanyId(transfer));
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('سجل عهدة') ||
      error.message.includes('الكمية المراد')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${TECH_INVENTORY_COLLECTION}/${params.stockId}`);
    throw error;
  }
}

export function subscribeToMaterialUsages(
  onUpdate: (usages: MaterialUsageRecord[]) => void,
  options?: { scopeTechnicianId?: string; companyId?: string | null }
): Unsubscribe {
  const cid = (options?.companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const ref = collection(db, MATERIAL_USAGES_COLLECTION);
  const scopeTechId = options?.scopeTechnicianId?.trim();
  const q = query(ref, where('companyId', '==', cid), limit(350));

  return onSnapshot(
    q,
    (snapshot) => {
      const usages: MaterialUsageRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MaterialUsageRecord;
        if (!matchesCompany(data, cid)) return;
        if (scopeTechId && data.technicianId !== scopeTechId) return;
        usages.push({ ...data, id: docSnap.id });
      });
      usages.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(usages);
    },
    (error) => {
      console.error('Firestore material_usages onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, MATERIAL_USAGES_COLLECTION);
    }
  );
}

export function subscribeToMaterialTransfers(
  onUpdate: (transfers: MaterialTransferRecord[]) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const ref = collection(db, MATERIAL_TRANSFERS_COLLECTION);
  const q = query(ref, where('companyId', '==', cid), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const transfers: MaterialTransferRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as MaterialTransferRecord;
        if (!matchesCompany(data, cid)) return;
        transfers.push({ ...data, id: docSnap.id });
      });
      transfers.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(transfers);
    },
    (error) => {
      console.error('Firestore material_transfers onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, MATERIAL_TRANSFERS_COLLECTION);
    }
  );
}

export async function consumeMaterialOnTaskTransaction(params: {
  task: MaintenanceTask;
  technician: { id: string; fullName: string };
  materialId: string;
  quantity: number;
  billingType: MaterialBillingType;
  totalAmountIqd: number;
  note?: string;
}): Promise<MaterialUsageRecord> {
  const qty = Number(params.quantity);
  if (!params.materialId || isNaN(qty) || qty <= 0) {
    throw new Error('يرجى اختيار المادة وتحديد كمية صحيحة.');
  }

  const totalAmount =
    params.billingType === 'free'
      ? 0
      : Math.max(0, Math.round(Number(params.totalAmountIqd) || 0));

  if (params.billingType === 'paid' && totalAmount <= 0) {
    throw new Error('يرجى إدخال مبلغ البيع بالدينار العراقي أكبر من صفر، أو اختيار "مجاني".');
  }

  const stockId = `${params.technician.id}_${params.materialId}`;
  const stockRef = doc(db, TECH_INVENTORY_COLLECTION, stockId);
  const userRef = doc(db, USERS_COLLECTION, params.technician.id);
  const usageId = `use_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const usageRef = doc(db, MATERIAL_USAGES_COLLECTION, usageId);
  const nowIso = new Date().toISOString();

  try {
    const createdUsage = await runTransaction(db, async (transaction) => {
      const [stockSnap, userSnap] = await Promise.all([
        transaction.get(stockRef),
        transaction.get(userRef),
      ]);

      if (!stockSnap.exists()) {
        throw new Error('هذه المادة غير متوفرة في عهدتك الحالية.');
      }

      const stockData = stockSnap.data() as TechnicianMaterialStock;
      const available = Number(stockData.quantity) || 0;
      if (qty > available) {
        throw new Error(`الكمية المصروفة (${qty}) تتجاوز المتوفر في عهدتك (${available}).`);
      }

      const saleUnitPrice = params.billingType === 'free' ? 0 : Math.round(totalAmount / qty);

      const newUsage: MaterialUsageRecord = {
        id: usageId,
        taskId: params.task.id,
        taskNumber: params.task.taskNumber,
        subscriberName: params.task.subscriberName,
        technicianId: params.technician.id,
        technicianName: params.technician.fullName,
        materialId: stockData.materialId,
        materialName: stockData.materialName,
        unit: stockData.unit,
        quantity: Number(qty.toFixed(3)),
        referenceUnitPrice: Number(stockData.unitPrice) || 0,
        billingType: params.billingType,
        saleUnitPrice,
        totalAmount,
        isSettled: params.billingType === 'free' || totalAmount === 0,
        settledAt: params.billingType === 'free' ? nowIso : null,
        settledBy: '',
        note: (params.note || '').trim().slice(0, 300),
        createdAt: nowIso,
      };

      transaction.update(stockRef, {
        quantity: Number((available - qty).toFixed(3)),
        totalUsed: Number(((Number(stockData.totalUsed) || 0) + qty).toFixed(3)),
        updatedAt: nowIso,
      });

      transaction.set(usageRef, withCompanyId(newUsage));

      if (params.billingType === 'paid' && totalAmount > 0 && userSnap.exists()) {
        const userData = userSnap.data() as import('./types').User;
        const currentDebt = typeof userData.materialDebtBalance === 'number' ? userData.materialDebtBalance : 0;
        transaction.update(userRef, {
          materialDebtBalance: Math.max(0, Math.round(currentDebt + totalAmount)),
        });
      }

      return newUsage;
    });

    return createdUsage;
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('غير متوفرة') ||
      error.message.includes('تتجاوز المتوفر')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${MATERIAL_USAGES_COLLECTION}/${usageId}`);
    throw error;
  }
}

export interface MaterialDebtReturnInput {
  usageId: string;
  returnQuantity: number;
}

export interface SettleDebtResult {
  clearedCashAmount: number;
  returnedValueAmount: number;
  returnedItemsCount: number;
}

export async function returnUnusedMaterialUsageTransaction(params: {
  usageId: string;
  returnQuantity: number;
  performedBy: string;
  note?: string;
}): Promise<{
  refundAmount: number;
  returnedQty: number;
  remainingQty: number;
  remainingAmount: number;
  isFullReturn: boolean;
  materialName: string;
  unit: string;
}> {
  const usageRef = doc(db, MATERIAL_USAGES_COLLECTION, params.usageId);
  const nowIso = new Date().toISOString();

  try {
    return await runTransaction(db, async (transaction) => {
      const usageSnap = await transaction.get(usageRef);
      if (!usageSnap.exists()) {
        throw new Error('سجل المادة غير موجود.');
      }

      const usage = usageSnap.data() as MaterialUsageRecord;
      if (usage.isSettled) {
        throw new Error('تمت تصفية هذه المادة مسبقاً ولا يمكن إرجاعها.');
      }

      const requestedReturn = Number(params.returnQuantity);
      if (isNaN(requestedReturn) || requestedReturn <= 0) {
        throw new Error('يرجى إدخال كمية إرجاع صحيحة أكبر من صفر.');
      }
      if (requestedReturn > (Number(usage.quantity) || 0) + 0.0005) {
        throw new Error(`الكمية المراد إرجاعها (${requestedReturn}) أكبر من كمية السجل (${usage.quantity}).`);
      }

      const calc = calculateUsageReturnAmounts(usage, requestedReturn);
      const userRef = doc(db, USERS_COLLECTION, usage.technicianId);
      const hasLinkedMat = !!usage.materialId && usage.materialId !== 'custom_request';
      const matRef = hasLinkedMat ? doc(db, MATERIALS_COLLECTION, usage.materialId) : null;
      const stockId = hasLinkedMat ? `${usage.technicianId}_${usage.materialId}` : null;
      const stockRef = stockId ? doc(db, TECH_INVENTORY_COLLECTION, stockId) : null;

      const [userSnap, matSnap, stockSnap] = await Promise.all([
        transaction.get(userRef),
        matRef ? transaction.get(matRef) : Promise.resolve(null),
        stockRef ? transaction.get(stockRef) : Promise.resolve(null),
      ]);

      // 1. Return unused quantity back to warehouse stock if linked
      if (matRef && matSnap && matSnap.exists()) {
        const matData = matSnap.data() as MaterialItem;
        transaction.update(matRef, {
          stockQuantity: Number(((Number(matData.stockQuantity) || 0) + calc.validReturnQty).toFixed(3)),
          updatedAt: nowIso,
        });
      }

      // 2. Adjust technician inventory stats (totalUsed / totalReceived)
      if (stockRef && stockSnap && stockSnap.exists()) {
        const stockData = stockSnap.data() as TechnicianMaterialStock;
        transaction.update(stockRef, {
          totalUsed: Number(Math.max(0, (Number(stockData.totalUsed) || 0) - calc.validReturnQty).toFixed(3)),
          totalReceived: Number(Math.max(0, (Number(stockData.totalReceived) || 0) - calc.validReturnQty).toFixed(3)),
          updatedAt: nowIso,
        });
      }

      // 3. Update usage record (full return closes it at 0 IQD; partial return reduces qty & amount)
      const prevReturned = Number(usage.returnedQuantity) || 0;
      const newReturnedTotal = Number((prevReturned + calc.validReturnQty).toFixed(3));
      const returnNoteText = calc.isFullReturn
        ? `تم إرجاع الكمية كاملة غير المستخدمة (${calc.validReturnQty} ${usage.unit}) للمخزن`
        : `تم إرجاع ${calc.validReturnQty} ${usage.unit} غير مستخدمة للمخزن`;
      const mergedNote = [usage.note?.trim(), params.note?.trim(), returnNoteText]
        .filter(Boolean)
        .join(' — ')
        .slice(0, 300);

      if (calc.isFullReturn) {
        transaction.update(usageRef, {
          totalAmount: 0,
          returnedQuantity: newReturnedTotal,
          isSettled: true,
          settledAt: nowIso,
          settledBy: params.performedBy,
          note: mergedNote,
        });
      } else {
        transaction.update(usageRef, {
          quantity: calc.remainingQty,
          totalAmount: calc.remainingAmount,
          returnedQuantity: newReturnedTotal,
          note: mergedNote,
        });
      }

      // 4. Reduce technician financial debt balance by the returned value
      if (calc.refundAmount > 0 && userSnap.exists()) {
        const userData = userSnap.data() as import('./types').User;
        const currentDebt =
          typeof userData.materialDebtBalance === 'number' ? userData.materialDebtBalance : 0;
        transaction.update(userRef, {
          materialDebtBalance: Math.max(0, Math.round(currentDebt - calc.refundAmount)),
        });
      }

      return {
        refundAmount: calc.refundAmount,
        returnedQty: calc.validReturnQty,
        remainingQty: calc.remainingQty,
        remainingAmount: calc.remainingAmount,
        isFullReturn: calc.isFullReturn,
        materialName: usage.materialName,
        unit: usage.unit,
      };
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('سجل المادة') ||
      error.message.includes('تمت تصفية') ||
      error.message.includes('كمية إرجاع') ||
      error.message.includes('الكمية المراد')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${MATERIAL_USAGES_COLLECTION}/${params.usageId}`);
    throw error;
  }
}

export async function settleTechnicianMaterialDebtTransaction(params: {
  technicianId: string;
  technicianName: string;
  unsettledUsageIds: string[];
  returns?: MaterialDebtReturnInput[];
  performedBy: string;
  note?: string;
}): Promise<SettleDebtResult> {
  const userRef = doc(db, USERS_COLLECTION, params.technicianId);
  const nowIso = new Date().toISOString();

  const returnMap = new Map<string, number>();
  (params.returns || []).forEach((r) => {
    const qty = Number(r.returnQuantity);
    if (r.usageId && !isNaN(qty) && qty > 0) {
      returnMap.set(r.usageId, qty);
    }
  });

  try {
    return await runTransaction(db, async (transaction) => {
      // Phase 1: Read user + all unsettled usages
      const userSnap = await transaction.get(userRef);
      const usageRefs = params.unsettledUsageIds.map((id) => doc(db, MATERIAL_USAGES_COLLECTION, id));
      const usageSnaps = await Promise.all(usageRefs.map((r) => transaction.get(r)));

      // Collect deduplicated linked warehouse materials & tech inventory docs that need reads
      const linkedMatIds = new Set<string>();
      usageSnaps.forEach((snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as MaterialUsageRecord;
        const retQty = returnMap.get(data.id) || 0;
        if (
          !data.isSettled &&
          retQty > 0 &&
          data.materialId &&
          data.materialId !== 'custom_request'
        ) {
          linkedMatIds.add(data.materialId);
        }
      });

      const matIdList = Array.from(linkedMatIds);
      const matSnapsList = await Promise.all(
        matIdList.map((matId) => transaction.get(doc(db, MATERIALS_COLLECTION, matId)))
      );
      const stockSnapsList = await Promise.all(
        matIdList.map((matId) =>
          transaction.get(doc(db, TECH_INVENTORY_COLLECTION, `${params.technicianId}_${matId}`))
        )
      );

      const matSnapById = new Map<string, (typeof matSnapsList)[number]>();
      const stockSnapById = new Map<string, (typeof stockSnapsList)[number]>();
      matIdList.forEach((matId, idx) => {
        matSnapById.set(matId, matSnapsList[idx]);
        stockSnapById.set(matId, stockSnapsList[idx]);
      });

      // Phase 2: Compute totals & aggregate warehouse returns before writing
      let totalFromRecordsBeforeReturns = 0;
      let totalReturnedValue = 0;
      let totalRemainingCashFromRecords = 0;
      let returnedItemsCount = 0;
      const matReturnQtyAgg = new Map<string, number>();

      usageSnaps.forEach((snap, idx) => {
        if (!snap.exists()) return;
        const data = snap.data() as MaterialUsageRecord;
        if (data.isSettled || data.billingType !== 'paid' || (Number(data.totalAmount) || 0) <= 0) {
          return;
        }

        totalFromRecordsBeforeReturns += Number(data.totalAmount) || 0;
        const requestedReturn = returnMap.get(data.id) || 0;

        if (requestedReturn > 0) {
          const calc = calculateUsageReturnAmounts(data, requestedReturn);
          if (calc.validReturnQty > 0) {
            returnedItemsCount += 1;
            totalReturnedValue += calc.refundAmount;
            totalRemainingCashFromRecords += calc.remainingAmount;

            const hasLinkedMat = !!data.materialId && data.materialId !== 'custom_request';
            if (hasLinkedMat) {
              matReturnQtyAgg.set(
                data.materialId,
                Number(((matReturnQtyAgg.get(data.materialId) || 0) + calc.validReturnQty).toFixed(3))
              );
            }

            const prevReturned = Number(data.returnedQuantity) || 0;
            const returnNoteText = calc.isFullReturn
              ? `تم إرجاع الكمية كاملة غير المستخدمة (${calc.validReturnQty} ${data.unit}) للمخزن عند التصفير`
              : `تم إرجاع ${calc.validReturnQty} ${data.unit} غير مستخدمة للمخزن عند التصفير`;
            const mergedNote = [data.note?.trim(), returnNoteText]
              .filter(Boolean)
              .join(' — ')
              .slice(0, 300);

            if (calc.isFullReturn) {
              transaction.update(snap.ref, {
                totalAmount: 0,
                returnedQuantity: Number((prevReturned + calc.validReturnQty).toFixed(3)),
                isSettled: true,
                settledAt: nowIso,
                settledBy: params.performedBy,
                note: mergedNote,
              });
            } else {
              transaction.update(snap.ref, {
                quantity: calc.remainingQty,
                totalAmount: calc.remainingAmount,
                returnedQuantity: Number((prevReturned + calc.validReturnQty).toFixed(3)),
                isSettled: true,
                settledAt: nowIso,
                settledBy: params.performedBy,
                note: mergedNote,
              });
            }
            return;
          }
        }

        // No return on this usage record -> mark fully settled as cash
        totalRemainingCashFromRecords += Number(data.totalAmount) || 0;
        transaction.update(snap.ref, {
          isSettled: true,
          settledAt: nowIso,
          settledBy: params.performedBy,
        });
      });

      // Phase 3: Write aggregated warehouse stock & tech inventory updates once per materialId
      matReturnQtyAgg.forEach((addQty, matId) => {
        const matSnap = matSnapById.get(matId);
        if (matSnap && matSnap.exists()) {
          const matData = matSnap.data() as MaterialItem;
          transaction.update(matSnap.ref, {
            stockQuantity: Number(((Number(matData.stockQuantity) || 0) + addQty).toFixed(3)),
            updatedAt: nowIso,
          });
        }
        const stockSnap = stockSnapById.get(matId);
        if (stockSnap && stockSnap.exists()) {
          const stockData = stockSnap.data() as TechnicianMaterialStock;
          transaction.update(stockSnap.ref, {
            totalUsed: Number(Math.max(0, (Number(stockData.totalUsed) || 0) - addQty).toFixed(3)),
            totalReceived: Number(Math.max(0, (Number(stockData.totalReceived) || 0) - addQty).toFixed(3)),
            updatedAt: nowIso,
          });
        }
      });

      const userDebt = userSnap.exists()
        ? Number((userSnap.data() as import('./types').User).materialDebtBalance) || 0
        : 0;
      const effectiveTotalBeforeReturns = Math.max(totalFromRecordsBeforeReturns, userDebt);
      const effectiveCashCleared = Math.max(
        0,
        Math.round(
          Math.max(totalRemainingCashFromRecords, effectiveTotalBeforeReturns - totalReturnedValue)
        )
      );

      if (userSnap.exists()) {
        transaction.update(userRef, {
          materialDebtBalance: 0,
        });
      }

      return {
        clearedCashAmount: effectiveCashCleared,
        returnedValueAmount: Math.round(totalReturnedValue),
        returnedItemsCount,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${USERS_COLLECTION}/${params.technicianId}`);
    throw error;
  }
}

export async function settleSingleMaterialUsageTransaction(params: {
  usageId: string;
  performedBy: string;
}): Promise<void> {
  const usageRef = doc(db, MATERIAL_USAGES_COLLECTION, params.usageId);
  const nowIso = new Date().toISOString();

  try {
    await runTransaction(db, async (transaction) => {
      const usageSnap = await transaction.get(usageRef);
      if (!usageSnap.exists()) return;

      const usage = usageSnap.data() as MaterialUsageRecord;
      if (usage.isSettled || usage.billingType === 'free' || usage.totalAmount <= 0) {
        return;
      }

      const userRef = doc(db, USERS_COLLECTION, usage.technicianId);
      const userSnap = await transaction.get(userRef);

      transaction.update(usageRef, {
        isSettled: true,
        settledAt: nowIso,
        settledBy: params.performedBy,
      });

      if (userSnap.exists()) {
        const userData = userSnap.data() as import('./types').User;
        const currentDebt = typeof userData.materialDebtBalance === 'number' ? userData.materialDebtBalance : 0;
        const nextDebt = Math.max(0, Math.round(currentDebt - usage.totalAmount));
        transaction.update(userRef, {
          materialDebtBalance: nextDebt,
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${MATERIAL_USAGES_COLLECTION}/${params.usageId}`);
    throw error;
  }
}

const COLLECTION_RECORDS_COLLECTION = 'collection_records';

const ALLOWED_COLLECTION_TASK_TYPES = new Set<AllowedTaskType>([
  'صيانة',
  'تنصيب',
  'ضعف',
  'دلفري',
  'مشاكل اخرى',
]);

function sanitizeRecordId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `col_${Date.now()}`;
}

function buildCollectionRecordPayload(params: {
  recordId: string;
  task: MaintenanceTask;
  amount: number;
  settledAt: string;
  settledBy: string;
  note?: string;
}): CollectionRecord {
  const safeTaskType: AllowedTaskType = ALLOWED_COLLECTION_TASK_TYPES.has(params.task.taskType)
    ? params.task.taskType
    : 'مشاكل اخرى';
  const safeNote = params.note ? params.note.trim().slice(0, 400) : '';
  const payload: CollectionRecord = {
    id: params.recordId,
    taskId: String(params.task.id || params.recordId).slice(0, 128),
    taskNumber: (params.task.taskNumber || 'TASK').trim().slice(0, 50) || 'TASK',
    taskType: safeTaskType,
    category: getCollectionCategory(safeTaskType),
    subscriberName: (params.task.subscriberName || 'مشترك').trim().slice(0, 120) || 'مشترك',
    technicianId: (params.task.assignedToId || 'unknown').trim().slice(0, 128) || 'unknown',
    technicianName: (params.task.assignedToName || 'فني').trim().slice(0, 120) || 'فني',
    amount: Math.min(100000000, Math.max(1, Math.round(params.amount))),
    settledAt: params.settledAt.slice(0, 50),
    settledBy: (params.settledBy || 'المدير').trim().slice(0, 120) || 'المدير',
  };
  if (safeNote) {
    payload.note = safeNote;
  }
  return withCompanyId(payload, params.task.companyId);
}

/**
 * Subscribe to the permanent ledger of settled task collections (separated from warehouse materials)
 */
export function subscribeToCollectionRecords(
  onUpdate: (records: CollectionRecord[]) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const ref = collection(db, COLLECTION_RECORDS_COLLECTION);
  const q = query(ref, where('companyId', '==', cid), limit(500));

  return onSnapshot(
    q,
    (snapshot) => {
      const records: CollectionRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as CollectionRecord;
        if (!matchesCompany(data, cid)) return;
        records.push({ ...data, id: docSnap.id });
      });
      records.sort((a, b) => (b.settledAt || '').localeCompare(a.settledAt || ''));
      onUpdate(records);
    },
    (error) => {
      console.error('Firestore collection_records onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, COLLECTION_RECORDS_COLLECTION);
    }
  );
}

/**
 * Settle (clear) a single task's subscriber collection amount held by a technician
 * Stored in the dedicated collection_records ledger (completely separate from warehouse material_transfers)
 */
export async function settleTaskCollectionInFirebase(params: {
  taskId: string;
  performedBy: string;
  note?: string;
}): Promise<number> {
  const taskRef = doc(db, TASKS_COLLECTION, params.taskId);
  const nowIso = new Date().toISOString();
  const stamp = Date.now();

  try {
    const cleared = await runTransaction(db, async (transaction) => {
      // Phase 1: Reads
      const taskSnap = await transaction.get(taskRef);
      if (!taskSnap.exists()) return 0;

      const task = { ...(taskSnap.data() as MaintenanceTask), id: taskSnap.id };
      const amount = Math.max(0, Math.round(Number(task.collectionAmount) || 0));
      if (task.collectionSettled || amount <= 0) {
        return 0;
      }

      const linkedActIds = Array.isArray(task.activationIds)
        ? Array.from(new Set(task.activationIds.map((id) => String(id).trim()).filter(Boolean))).slice(0, 400)
        : [];
      const actSnaps = linkedActIds.length > 0
        ? await Promise.all(linkedActIds.map((id) => transaction.get(doc(db, ACTIVATIONS_COLLECTION, id))))
        : [];

      // Phase 2: Writes
      transaction.update(taskRef, {
        collectionSettled: true,
        collectionSettledAt: nowIso,
        collectionSettledBy: params.performedBy,
      });

      const recordId = sanitizeRecordId(
        `col_${stamp}_${Math.random().toString(36).substring(2, 7)}`
      );
      const recordRef = doc(db, COLLECTION_RECORDS_COLLECTION, recordId);
      const record = buildCollectionRecordPayload({
        recordId,
        task,
        amount,
        settledAt: nowIso,
        settledBy: params.performedBy,
        note: params.note,
      });
      transaction.set(recordRef, record);

      // Auto-sync settlement back to Activations for any linked unsettled activations
      const unsettledActs: ActivationRecord[] = [];
      actSnaps.forEach((snap) => {
        if (!snap.exists()) return;
        const act = { ...(snap.data() as ActivationRecord), id: snap.id };
        if (act.outletCollectionStatus !== 'settled') {
          unsettledActs.push(act);
        }
      });

      if (unsettledActs.length > 0) {
        const settlementId = sanitizeRecordId(
          `oset_${stamp}_${Math.random().toString(36).slice(2, 7)}`
        );
        const outlets = Array.from(
          new Set(
            unsettledActs
              .map((a) => (a.channel || task.activationOutletChannel || 'منفذ').trim())
              .filter(Boolean)
          )
        ).slice(0, 10);
        if (outlets.length === 0) outlets.push('منفذ');
        const actTotal = unsettledActs.reduce((sum, a) => sum + Math.max(0, Number(a.price) || 0), 0);
        const collectedAt = unsettledActs.find((a) => a.outletCollectedAt)?.outletCollectedAt || undefined;

        for (const act of unsettledActs) {
          transaction.update(doc(db, ACTIVATIONS_COLLECTION, act.id), {
            outletCollectionStatus: 'settled',
            outletSettledAt: nowIso,
            outletSettledBy: params.performedBy.trim().slice(0, 120) || 'المدير',
            outletSettlementId: settlementId,
          });
        }

        if (actTotal > 0) {
          const settlement: ActivationOutletSettlement = {
            id: settlementId,
            technicianId: (task.assignedToId || unsettledActs[0].outletCollectorTechId || 'unknown').trim().slice(0, 128),
            technicianName: (task.assignedToName || unsettledActs[0].outletCollectorTechName || 'فني').trim().slice(0, 120),
            outlets,
            totalAmount: actTotal,
            recordsCount: unsettledActs.length,
            activationIds: unsettledActs.map((a) => a.id).slice(0, 450),
            settledAt: nowIso,
            settledBy: params.performedBy.trim().slice(0, 120) || 'المدير',
            note: (params.note?.trim()
              ? `${params.note.trim()} — تصفير تلقائي من المخزن (${task.taskNumber})`
              : `تم التصفير تلقائياً من المخزن (${task.taskNumber})`
            ).slice(0, 400),
          };
          if (collectedAt && collectedAt.trim()) {
            settlement.collectedAt = collectedAt.trim().slice(0, 50);
          }
          transaction.set(doc(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION, settlementId), withCompanyId(settlement, task.companyId));
        }
      }

      return amount;
    });

    return cleared;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTION_RECORDS_COLLECTION}/${params.taskId}`);
    throw error;
  }
}

/**
 * Settle specified unsettled task collection custody amounts for a specific technician
 * Writes one permanent CollectionRecord per settled task into collection_records (separate from warehouse material_transfers)
 * Automatically syncs linked activation outlet records & creates matching ActivationOutletSettlement entries
 */
export async function settleTechnicianCollectionsTransaction(params: {
  technicianId: string;
  technicianName: string;
  taskIds: string[];
  performedBy: string;
  note?: string;
}): Promise<number> {
  if (params.taskIds.length === 0) return 0;
  const nowIso = new Date().toISOString();
  const batchStamp = Date.now();

  try {
    const clearedTotal = await runTransaction(db, async (transaction) => {
      // Phase 1: Read all tasks first
      const taskRefs = params.taskIds.map((id) => doc(db, TASKS_COLLECTION, id));
      const taskSnaps = await Promise.all(taskRefs.map((r) => transaction.get(r)));

      const eligibleTasks: Array<{ snapRef: typeof taskRefs[number]; data: MaintenanceTask; amount: number; linkedActIds: string[] }> = [];
      const allActIdsToRead = new Set<string>();

      taskSnaps.forEach((snap) => {
        if (!snap.exists()) return;
        const data = { ...(snap.data() as MaintenanceTask), id: snap.id };
        const amount = Math.max(0, Math.round(Number(data.collectionAmount) || 0));
        const isCompleted = data.status === 'completed' || !!data.completedAt;
        if (isCompleted && !data.collectionSettled && amount > 0) {
          const linkedActIds = Array.isArray(data.activationIds)
            ? Array.from(new Set(data.activationIds.map((id) => String(id).trim()).filter(Boolean))).slice(0, 400)
            : [];
          linkedActIds.forEach((id) => {
            if (allActIdsToRead.size < 450) allActIdsToRead.add(id);
          });
          eligibleTasks.push({ snapRef: snap.ref, data, amount, linkedActIds });
        }
      });

      // Phase 1b: Read all linked activations before any writes
      const actIdList = Array.from(allActIdsToRead);
      const actSnaps = actIdList.length > 0
        ? await Promise.all(actIdList.map((id) => transaction.get(doc(db, ACTIVATIONS_COLLECTION, id))))
        : [];
      const actMap = new Map<string, ActivationRecord>();
      actSnaps.forEach((snap) => {
        if (snap.exists()) {
          actMap.set(snap.id, { ...(snap.data() as ActivationRecord), id: snap.id });
        }
      });

      // Phase 2: All writes
      let total = 0;
      const unsettledActsToSettle = new Map<string, ActivationRecord>();
      const settledTaskNumbersForActs: string[] = [];

      eligibleTasks.forEach(({ snapRef, data, amount, linkedActIds }, idx) => {
        total += amount;
        transaction.update(snapRef, {
          collectionSettled: true,
          collectionSettledAt: nowIso,
          collectionSettledBy: params.performedBy,
        });

        const recordId = sanitizeRecordId(
          `col_${batchStamp}_${idx}_${Math.random().toString(36).substring(2, 6)}`
        );
        const recordRef = doc(db, COLLECTION_RECORDS_COLLECTION, recordId);
        const record = buildCollectionRecordPayload({
          recordId,
          task: {
            ...data,
            assignedToId: data.assignedToId || params.technicianId,
            assignedToName: data.assignedToName || params.technicianName,
          },
          amount,
          settledAt: nowIso,
          settledBy: params.performedBy,
          note: params.note,
        });
        transaction.set(recordRef, record);

        let hadLinkedAct = false;
        linkedActIds.forEach((actId) => {
          const act = actMap.get(actId);
          if (act && act.outletCollectionStatus !== 'settled') {
            unsettledActsToSettle.set(act.id, act);
            hadLinkedAct = true;
          }
        });
        if (hadLinkedAct && data.taskNumber) {
          settledTaskNumbersForActs.push(data.taskNumber);
        }
      });

      if (unsettledActsToSettle.size > 0) {
        const unsettledList = Array.from(unsettledActsToSettle.values());
        const settlementId = sanitizeRecordId(
          `oset_${batchStamp}_${Math.random().toString(36).slice(2, 7)}`
        );
        const outlets = Array.from(
          new Set(unsettledList.map((a) => (a.channel || 'منفذ').trim()).filter(Boolean))
        ).slice(0, 10);
        if (outlets.length === 0) outlets.push('منفذ');
        const actTotal = unsettledList.reduce((sum, a) => sum + Math.max(0, Number(a.price) || 0), 0);
        const collectedAt = unsettledList.find((a) => a.outletCollectedAt)?.outletCollectedAt || undefined;

        for (const act of unsettledList) {
          transaction.update(doc(db, ACTIVATIONS_COLLECTION, act.id), {
            outletCollectionStatus: 'settled',
            outletSettledAt: nowIso,
            outletSettledBy: params.performedBy.trim().slice(0, 120) || 'المدير',
            outletSettlementId: settlementId,
          });
        }

        if (actTotal > 0) {
          const tasksHint = settledTaskNumbersForActs.length > 0
            ? ` (${settledTaskNumbersForActs.slice(0, 5).join('، ')})`
            : '';
          const settlement: ActivationOutletSettlement = {
            id: settlementId,
            technicianId: params.technicianId.trim().slice(0, 128),
            technicianName: params.technicianName.trim().slice(0, 120),
            outlets,
            totalAmount: actTotal,
            recordsCount: unsettledList.length,
            activationIds: unsettledList.map((a) => a.id).slice(0, 450),
            settledAt: nowIso,
            settledBy: params.performedBy.trim().slice(0, 120) || 'المدير',
            note: `تم التصفير تلقائياً من المخزن${tasksHint}`.slice(0, 400),
          };
          if (collectedAt && collectedAt.trim()) {
            settlement.collectedAt = collectedAt.trim().slice(0, 50);
          }
          transaction.set(doc(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION, settlementId), withCompanyId(settlement));
        }
      }

      return Math.round(total);
    });

    return clearedTotal;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTION_RECORDS_COLLECTION}/batch_settle`);
    throw error;
  }
}

// ============================================================================
// Technician GPS Location Tracking (Dispatch, Accept, Complete, & Live Check)
// ============================================================================

const TECH_LOCATIONS_COLLECTION = 'technician_locations';

/**
 * Subscribe to the most recent 200 technician location captures ordered by capturedAt descending
 */
export function subscribeToTechnicianLocations(
  onUpdate: (logs: TechnicianLocationLog[]) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const ref = collection(db, TECH_LOCATIONS_COLLECTION);
  const q = query(ref, where('companyId', '==', cid), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const logs: TechnicianLocationLog[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as TechnicianLocationLog;
        if (!matchesCompany(data, cid)) return;
        logs.push({ ...data, id: docSnap.id });
      });
      logs.sort((a, b) => (b.capturedAt || '').localeCompare(a.capturedAt || ''));
      onUpdate(logs);
    },
    (error) => {
      console.error('Firestore technician_locations onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, TECH_LOCATIONS_COLLECTION);
    }
  );
}

/**
 * Update a user's most recent known GPS location on their user profile document
 */
export async function updateUserLastLocationInFirebase(
  userId: string,
  location: GeoPointRecord
): Promise<void> {
  if (!userId || userId === 'all' || userId === 'board') return;
  try {
    await updateDoc(doc(db, USERS_COLLECTION, userId), {
      lastLocation: location,
    });
  } catch (error) {
    console.warn('Could not update user lastLocation:', userId, error);
  }
}

/**
 * Enable or disable GPS location tracking inclusion for an employee
 */
export async function updateUserLocationTrackingInFirebase(
  userId: string,
  enabled: boolean
): Promise<void> {
  if (!userId || userId === 'all' || userId === 'board') return;
  await updateDoc(doc(db, USERS_COLLECTION, userId), {
    locationTrackingEnabled: enabled,
  });
}

/**
 * Record a GPS capture event in /technician_locations and update the relevant technician's lastLocation when applicable
 */
export async function recordTechnicianLocationEventInFirebase(params: {
  eventType: import('./types').LocationEventType;
  point: GeoPointRecord;
  technicianId: string;
  technicianName: string;
  actorId?: string;
  actorName?: string;
  taskId?: string;
  taskNumber?: string;
  subscriberName?: string;
  updateUserDocId?: string;
}): Promise<void> {
  const logId = `loc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const entry: TechnicianLocationLog = {
    id: logId,
    eventType: params.eventType,
    lat: params.point.lat,
    lng: params.point.lng,
    capturedAt: params.point.capturedAt || new Date().toISOString(),
    technicianId: params.technicianId,
    technicianName: params.technicianName,
  };

  if (typeof params.point.accuracy === 'number') {
    entry.accuracy = params.point.accuracy;
  }
  if (params.actorId) entry.actorId = params.actorId;
  if (params.actorName) entry.actorName = params.actorName;
  if (params.taskId) entry.taskId = params.taskId;
  if (params.taskNumber) entry.taskNumber = params.taskNumber;
  if (params.subscriberName) entry.subscriberName = params.subscriberName;

  try {
    await setDoc(doc(db, TECH_LOCATIONS_COLLECTION, logId), withCompanyId(entry));
    if (params.updateUserDocId) {
      const lastPoint: GeoPointRecord = {
        lat: entry.lat,
        lng: entry.lng,
        capturedAt: entry.capturedAt,
        eventType: entry.eventType,
      };
      if (typeof entry.accuracy === 'number') lastPoint.accuracy = entry.accuracy;
      if (entry.taskId) lastPoint.taskId = entry.taskId;
      if (entry.taskNumber) lastPoint.taskNumber = entry.taskNumber;
      if (entry.subscriberName) lastPoint.subscriberName = entry.subscriberName;
      if (entry.actorId) lastPoint.actorId = entry.actorId;
      if (entry.actorName) lastPoint.actorName = entry.actorName;
      await updateUserLastLocationInFirebase(params.updateUserDocId, lastPoint);
    }
  } catch (error) {
    console.warn('Could not persist location log:', error);
  }
}

// ============================================================================
// Task Warehouse Material Requests (Technician -> Maintenance Supervisor -> Manager -> Technician Debt)
// ============================================================================

const MATERIAL_REQUESTS_COLLECTION = 'material_requests';

export function subscribeToMaterialRequests(
  onUpdate: (requests: WarehouseMaterialRequest[]) => void,
  options?: { scopeTechnicianId?: string; companyId?: string | null }
): Unsubscribe {
  const cid = (options?.companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const ref = collection(db, MATERIAL_REQUESTS_COLLECTION);
  const scopeTechId = options?.scopeTechnicianId?.trim();
  const q = query(ref, where('companyId', '==', cid), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: WarehouseMaterialRequest[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as WarehouseMaterialRequest;
        if (!matchesCompany(data, cid)) return;
        if (scopeTechId && data.technicianId !== scopeTechId) return;
        list.push({ ...data, id: docSnap.id });
      });
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(list);
    },
    (error) => {
      console.error('Firestore material_requests onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, MATERIAL_REQUESTS_COLLECTION);
    }
  );
}

export async function createMaterialRequestInFirebase(params: {
  task: MaintenanceTask;
  technician: { id: string; fullName: string };
  items?: MaterialRequestItem[];
  materialId?: string;
  materialName?: string;
  unit?: string;
  quantity?: number;
  disbursementPrice?: number;
  note?: string;
}): Promise<WarehouseMaterialRequest> {
  const rawItems: MaterialRequestItem[] =
    Array.isArray(params.items) && params.items.length > 0
      ? params.items
      : [
          {
            ...(params.materialId ? { materialId: params.materialId } : {}),
            materialName: params.materialName || '',
            unit: params.unit || 'قطعة',
            quantity: Number(params.quantity) || 0,
            disbursementPrice: Number(params.disbursementPrice) || 0,
          },
        ];

  if (rawItems.length === 0) {
    throw new Error('يرجى إضافة غرض واحد على الأقل للطلب.');
  }
  if (rawItems.length > 30) {
    throw new Error('الحد الأقصى هو 30 غرضاً في الطلب الواحد.');
  }

  const sanitizedItems: MaterialRequestItem[] = rawItems.map((item) => {
    const cleanName = (item.materialName || '').trim().slice(0, 150);
    if (!cleanName) {
      throw new Error('يرجى تحديد اسم كل غرض مطلوب من المخزن.');
    }
    const qty = Number(item.quantity);
    if (isNaN(qty) || qty <= 0) {
      throw new Error(`يرجى إدخال كمية صحيحة أكبر من صفر للغرض "${cleanName}".`);
    }
    const price = Math.max(0, Math.round(Number(item.disbursementPrice) || 0));
    const cleanUnit = (item.unit || 'قطعة').trim().slice(0, 50) || 'قطعة';
    return {
      ...(item.materialId && item.materialId !== '__custom__'
        ? { materialId: item.materialId.slice(0, 128) }
        : {}),
      materialName: cleanName,
      unit: cleanUnit,
      quantity: Number(qty.toFixed(3)),
      disbursementPrice: price,
    };
  });

  const totalQty = Number(
    sanitizedItems.reduce((sum, it) => sum + it.quantity, 0).toFixed(3)
  );
  const totalDisbursementPrice = Math.max(
    0,
    Math.round(sanitizedItems.reduce((sum, it) => sum + it.disbursementPrice, 0))
  );
  const firstItem = sanitizedItems[0];
  const summaryName = summarizeRequestItemsTitle(sanitizedItems);
  const summaryUnit = sanitizedItems.length === 1 ? firstItem.unit : 'بنود';

  const cleanNote = (params.note || '').trim().slice(0, 400);
  const nowIso = new Date().toISOString();
  const id = `mreq_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const payload: WarehouseMaterialRequest = {
    id,
    taskId: params.task.id.slice(0, 128),
    taskNumber: (params.task.taskNumber || '').slice(0, 50),
    subscriberName: (params.task.subscriberName || '').slice(0, 120),
    technicianId: params.technician.id.slice(0, 128),
    technicianName: params.technician.fullName.slice(0, 120),
    ...(sanitizedItems.length === 1 && firstItem.materialId
      ? { materialId: firstItem.materialId }
      : {}),
    materialName: summaryName,
    unit: summaryUnit,
    quantity: totalQty,
    disbursementPrice: totalDisbursementPrice,
    items: sanitizedItems,
    note: cleanNote,
    status: 'pending_supervisor',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Verify live server stock availability for every linked warehouse material before submitting
  const requestedByMatId = new Map<string, { name: string; qty: number }>();
  sanitizedItems.forEach((it) => {
    if (!it.materialId || it.materialId === 'custom_request') return;
    const prev = requestedByMatId.get(it.materialId);
    requestedByMatId.set(it.materialId, {
      name: prev?.name || it.materialName,
      qty: Number((((prev?.qty || 0) + it.quantity)).toFixed(3)),
    });
  });

  if (requestedByMatId.size > 0) {
    const entries = Array.from(requestedByMatId.entries());
    const matSnaps = await Promise.all(
      entries.map(([matId]) => getDocFromServer(doc(db, MATERIALS_COLLECTION, matId)))
    );
    entries.forEach(([, info], idx) => {
      const snap = matSnaps[idx];
      if (!snap.exists()) {
        throw new Error(`المادة "${info.name}" غير موجودة في المخزن حالياً.`);
      }
      const matData = snap.data() as MaterialItem;
      const available = Number(matData.stockQuantity) || 0;
      if (available <= 0) {
        throw new Error(
          `المادة "${matData.name}" غير متوفرة بالمخزن حالياً (0 ${matData.unit}) — لا يمكن طلبها.`
        );
      }
      if (info.qty > available) {
        throw new Error(
          `الكمية المطلوبة من "${matData.name}" (${info.qty} ${matData.unit}) تتجاوز المتوفر بالمخزن حالياً (${available} ${matData.unit}).`
        );
      }
    });
  }

  const scopedPayload = withCompanyId(payload, params.task.companyId);
  try {
    await setDoc(doc(db, MATERIAL_REQUESTS_COLLECTION, id), scopedPayload);
    return scopedPayload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${MATERIAL_REQUESTS_COLLECTION}/${id}`);
    throw error;
  }
}

export async function reviewMaterialRequestBySupervisorInFirebase(params: {
  requestId: string;
  supervisor: { id: string; fullName: string };
  approve: boolean;
  note?: string;
}): Promise<void> {
  const reqRef = doc(db, MATERIAL_REQUESTS_COLLECTION, params.requestId);
  const nowIso = new Date().toISOString();
  const cleanNote = (params.note || '').trim().slice(0, 400);

  try {
    await runTransaction(db, async (transaction) => {
      const reqSnap = await transaction.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('طلب المخزن غير موجود.');
      }
      const reqData = reqSnap.data() as WarehouseMaterialRequest;
      if (reqData.status !== 'pending_supervisor') {
        throw new Error('تمت معالجة هذا الطلب مسبقاً.');
      }

      transaction.update(reqRef, {
        status: params.approve ? 'pending_manager' : 'rejected_supervisor',
        supervisorReviewedById: params.supervisor.id.slice(0, 128),
        supervisorReviewedBy: params.supervisor.fullName.slice(0, 120),
        supervisorReviewedAt: nowIso,
        supervisorNote: cleanNote,
        updatedAt: nowIso,
      });
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('غير موجود') ||
      error.message.includes('معالجة هذا الطلب')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `${MATERIAL_REQUESTS_COLLECTION}/${params.requestId}`);
    throw error;
  }
}

export async function approveMaterialRequestByManagerTransaction(params: {
  requestId: string;
  manager: { id: string; fullName: string };
  note?: string;
  allowFromPendingSupervisor?: boolean;
}): Promise<void> {
  const reqRef = doc(db, MATERIAL_REQUESTS_COLLECTION, params.requestId);
  const nowIso = new Date().toISOString();
  const cleanNote = (params.note || '').trim().slice(0, 400);

  try {
    await runTransaction(db, async (transaction) => {
      const reqSnap = await transaction.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('طلب المخزن غير موجود.');
      }

      const reqData = reqSnap.data() as WarehouseMaterialRequest;
      const isDirectFromStage1 =
        reqData.status === 'pending_supervisor' && !!params.allowFromPendingSupervisor;
      if (reqData.status !== 'pending_manager' && !isDirectFromStage1) {
        throw new Error(
          reqData.status === 'pending_supervisor'
            ? 'هذا الطلب لا يزال بانتظار موافقة مسؤول الصيانات أولاً.'
            : 'تمت معالجة هذا الطلب مسبقاً.'
        );
      }

      const items = getRequestItems(reqData);
      const userRef = doc(db, USERS_COLLECTION, reqData.technicianId);

      // Deduplicate linked material IDs and aggregate requested qty per warehouse item
      const aggQtyByMatId = new Map<string, number>();
      items.forEach((it) => {
        const hasLinkedMat = !!it.materialId && it.materialId !== 'custom_request';
        if (hasLinkedMat) {
          const prev = aggQtyByMatId.get(it.materialId!) || 0;
          aggQtyByMatId.set(
            it.materialId!,
            Number((prev + (Number(it.quantity) || 0)).toFixed(3))
          );
        }
      });

      const linkedMatIds = Array.from(aggQtyByMatId.keys());
      const [userSnap, matSnapsList, stockSnapsList] = await Promise.all([
        transaction.get(userRef),
        Promise.all(
          linkedMatIds.map((matId) => transaction.get(doc(db, MATERIALS_COLLECTION, matId)))
        ),
        Promise.all(
          linkedMatIds.map((matId) =>
            transaction.get(doc(db, TECH_INVENTORY_COLLECTION, `${reqData.technicianId}_${matId}`))
          )
        ),
      ]);

      const matSnapById = new Map<string, (typeof matSnapsList)[number]>();
      const stockSnapById = new Map<string, (typeof stockSnapsList)[number]>();
      const refUnitPriceByMatId = new Map<string, number>();

      linkedMatIds.forEach((matId, idx) => {
        const matSnap = matSnapsList[idx];
        const stockSnap = stockSnapsList[idx];
        matSnapById.set(matId, matSnap);
        stockSnapById.set(matId, stockSnap);

        if (matSnap && matSnap.exists()) {
          const matData = matSnap.data() as MaterialItem;
          const available = Number(matData.stockQuantity) || 0;
          const needed = aggQtyByMatId.get(matId) || 0;
          if (needed > available) {
            throw new Error(
              `الكمية المطلوبة من "${matData.name}" (${needed} ${matData.unit}) أكبر من المتوفر بالمخزن حالياً (${available} ${matData.unit}).`
            );
          }
          refUnitPriceByMatId.set(matId, Number(matData.unitPrice) || 0);
        }
      });

      // Phase 2: Deduct aggregated warehouse stock & keep issued items IN technician custody (both paid and free)
      linkedMatIds.forEach((matId) => {
        const matSnap = matSnapById.get(matId);
        const stockSnap = stockSnapById.get(matId);
        const needed = aggQtyByMatId.get(matId) || 0;

        if (matSnap && matSnap.exists()) {
          const matData = matSnap.data() as MaterialItem;
          const available = Number(matData.stockQuantity) || 0;
          transaction.update(matSnap.ref, {
            stockQuantity: Number((available - needed).toFixed(3)),
            updatedAt: nowIso,
          });

          const stockId = `${reqData.technicianId}_${matId}`;
          const stockRef = doc(db, TECH_INVENTORY_COLLECTION, stockId);
          if (stockSnap && stockSnap.exists()) {
            const prevStock = stockSnap.data() as TechnicianMaterialStock;
            transaction.update(stockRef, {
              technicianName: reqData.technicianName,
              materialName: matData.name,
              unit: matData.unit,
              unitPrice: matData.unitPrice,
              quantity: Number(((Number(prevStock.quantity) || 0) + needed).toFixed(3)),
              totalReceived: Number(((Number(prevStock.totalReceived) || 0) + needed).toFixed(3)),
              updatedAt: nowIso,
            });
          } else {
            const newStock: TechnicianMaterialStock = {
              id: stockId,
              technicianId: reqData.technicianId,
              technicianName: reqData.technicianName,
              materialId: matData.id,
              materialName: matData.name,
              unit: matData.unit,
              unitPrice: matData.unitPrice,
              quantity: Number(needed.toFixed(3)),
              totalReceived: Number(needed.toFixed(3)),
              totalUsed: 0,
              updatedAt: nowIso,
            };
            transaction.set(stockRef, withCompanyId(newStock, reqData.companyId));
          }
        }
      });

      // Phase 3: Log MaterialTransferRecord (issue_to_tech) — actual consumption & debt happen after task completion
      let firstTransferId = '';

      items.forEach((it, idx) => {
        const qty = Number(it.quantity) || 1;
        const itemAmount = Math.max(0, Math.round(Number(it.disbursementPrice) || 0));
        const priceLabel = itemAmount > 0 ? `${itemAmount.toLocaleString('en-US')} د.ع` : 'مجاني';

        const transferId = `tr_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
        if (idx === 0) {
          firstTransferId = transferId;
        }

        const transfer: MaterialTransferRecord = {
          id: transferId,
          type: 'issue_to_tech',
          technicianId: reqData.technicianId,
          technicianName: reqData.technicianName,
          materialId: it.materialId || 'custom_request',
          materialName: it.materialName,
          unit: it.unit,
          quantity: Number(qty.toFixed(3)),
          performedBy: params.manager.fullName,
          note: `تسليم بذمة الفني لطلب المهمة ${reqData.taskNumber} (${priceLabel}) — بانتظار إتمام المهمة وتحديد المصروف والإرجاع`.slice(0, 300),
          createdAt: nowIso,
        };
        transaction.set(doc(db, MATERIAL_TRANSFERS_COLLECTION, transferId), withCompanyId(transfer, reqData.companyId));
      });

      // Mark request approved and held in technician custody (free & paid stay in custody until task completion reconciliation)
      const updatePayload: Record<string, unknown> = {
        status: 'approved',
        custodyStatus: 'in_custody',
        managerReviewedById: params.manager.id.slice(0, 128),
        managerReviewedBy: params.manager.fullName.slice(0, 120),
        managerReviewedAt: nowIso,
        managerNote: cleanNote,
        transferRecordId: firstTransferId,
        updatedAt: nowIso,
      };
      if (isDirectFromStage1) {
        updatePayload.supervisorReviewedById = params.manager.id.slice(0, 128);
        updatePayload.supervisorReviewedBy = params.manager.fullName.slice(0, 120);
        updatePayload.supervisorReviewedAt = nowIso;
        updatePayload.supervisorNote = reqData.supervisorNote || cleanNote;
      }
      transaction.update(reqRef, updatePayload);
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('غير موجود') ||
      error.message.includes('بانتظار موافقة') ||
      error.message.includes('معالجة هذا الطلب') ||
      error.message.includes('أكبر من المتوفر')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${MATERIAL_REQUESTS_COLLECTION}/${params.requestId}`);
    throw error;
  }
}

export interface TaskRequestItemUsageInput {
  requestId: string;
  itemIndex: number;
  usedQuantity: number;
}

export interface TaskExtraStockActionInput {
  stockId: string;
  materialId: string;
  usedQuantity: number;
  returnQuantity: number;
  billingType: MaterialBillingType;
  totalAmountIqd: number;
}

export interface ReconcileTaskMaterialsResult {
  usedRecordsCount: number;
  pendingReturnItemsCount: number;
  totalPendingReturnQty: number;
  addedDebtAmount: number;
}

export async function reconcileTaskMaterialsTransaction(params: {
  task: MaintenanceTask;
  technician: { id: string; fullName: string };
  requestItemUsages: TaskRequestItemUsageInput[];
  extraStockActions?: TaskExtraStockActionInput[];
  note?: string;
}): Promise<ReconcileTaskMaterialsResult> {
  const nowIso = new Date().toISOString();
  const cleanNote = (params.note || '').trim().slice(0, 400);
  const requestIds = Array.from(new Set(params.requestItemUsages.map((u) => u.requestId).filter(Boolean)));
  const extraActions = (params.extraStockActions || []).filter(
    (a) => (Number(a.usedQuantity) || 0) > 0
  );

  // Lookup map: `${requestId}::${itemIndex}` -> usedQuantity
  const usedByReqItem = new Map<string, number>();
  params.requestItemUsages.forEach((entry) => {
    const q = Math.max(0, Number(entry.usedQuantity) || 0);
    usedByReqItem.set(`${entry.requestId}::${entry.itemIndex}`, Number(q.toFixed(3)));
  });

  try {
    return await runTransaction(db, async (transaction) => {
      // Phase 1: Read user, all relevant material requests
      const userRef = doc(db, USERS_COLLECTION, params.technician.id);
      const reqRefs = requestIds.map((id) => doc(db, MATERIAL_REQUESTS_COLLECTION, id));
      const [userSnap, reqSnaps] = await Promise.all([
        transaction.get(userRef),
        Promise.all(reqRefs.map((r) => transaction.get(r))),
      ]);

      // Collect all linked warehouse material IDs across requests + extra stock actions
      const linkedMatIds = new Set<string>();
      const validReqDocs: Array<{ ref: (typeof reqRefs)[number]; data: WarehouseMaterialRequest }> = [];

      reqSnaps.forEach((snap, idx) => {
        if (!snap.exists()) return;
        const data = snap.data() as WarehouseMaterialRequest;
        if (data.status !== 'approved' || data.custodyStatus !== 'in_custody') return;
        validReqDocs.push({ ref: reqRefs[idx], data });
        getRequestItems(data).forEach((it) => {
          if (it.materialId && it.materialId !== 'custom_request') {
            linkedMatIds.add(it.materialId);
          }
        });
      });

      extraActions.forEach((act) => {
        if (act.materialId && act.materialId !== 'custom_request') {
          linkedMatIds.add(act.materialId);
        }
      });

      const matIdList = Array.from(linkedMatIds);
      const [matSnapsList, stockSnapsList] = await Promise.all([
        Promise.all(matIdList.map((matId) => transaction.get(doc(db, MATERIALS_COLLECTION, matId)))),
        Promise.all(
          matIdList.map((matId) =>
            transaction.get(doc(db, TECH_INVENTORY_COLLECTION, `${params.technician.id}_${matId}`))
          )
        ),
      ]);

      const matSnapById = new Map<string, (typeof matSnapsList)[number]>();
      const stockSnapById = new Map<string, (typeof stockSnapsList)[number]>();
      matIdList.forEach((matId, idx) => {
        matSnapById.set(matId, matSnapsList[idx]);
        stockSnapById.set(matId, stockSnapsList[idx]);
      });

      // Phase 2: Compute ONLY consumed deltas.
      // Any unspent quantity (even if FREE) STAYS in technician custody until physically returned & cleared by warehouse!
      const stockDeltaByMatId = new Map<string, { consumedSub: number; usedAdd: number }>();
      const ensureDelta = (matId: string) => {
        let d = stockDeltaByMatId.get(matId);
        if (!d) {
          d = { consumedSub: 0, usedAdd: 0 };
          stockDeltaByMatId.set(matId, d);
        }
        return d;
      };

      let usedRecordsCount = 0;
      let pendingReturnItemsCount = 0;
      let totalPendingReturnQty = 0;
      let addedDebtAmount = 0;

      const usagesToCreate: MaterialUsageRecord[] = [];
      const firstUsageIdByReqId = new Map<string, string>();
      const pendingReturnByReqId = new Map<string, MaterialRequestItem[]>();

      validReqDocs.forEach(({ data: reqData }) => {
        const items = getRequestItems(reqData);
        const unspentList: MaterialRequestItem[] = [];

        items.forEach((it, idx) => {
          const issuedQty = Math.max(0, Number(it.quantity) || 0);
          const rawUsed = usedByReqItem.get(`${reqData.id}::${idx}`);
          const usedQty = Number(
            Math.max(0, Math.min(issuedQty, rawUsed === undefined ? issuedQty : rawUsed)).toFixed(3)
          );
          const unspentQty = Number(Math.max(0, issuedQty - usedQty).toFixed(3));
          const origPrice = Math.max(0, Math.round(Number(it.disbursementPrice) || 0));
          const usedAmount =
            issuedQty > 0 && origPrice > 0
              ? usedQty >= issuedQty - 0.0005
                ? origPrice
                : Math.min(origPrice, Math.round((origPrice * usedQty) / issuedQty))
              : 0;
          const unspentPrice = Math.max(0, origPrice - usedAmount);
          const billingType: MaterialBillingType = origPrice > 0 ? 'paid' : 'free';
          const hasLinkedMat = !!it.materialId && it.materialId !== 'custom_request';

          // Only deduct the CONSUMED portion from technician custody; unspent stays in custody!
          if (hasLinkedMat && usedQty > 0) {
            const d = ensureDelta(it.materialId!);
            d.consumedSub = Number((d.consumedSub + usedQty).toFixed(3));
            d.usedAdd = Number((d.usedAdd + usedQty).toFixed(3));
          }

          if (usedQty > 0) {
            const matSnap = hasLinkedMat ? matSnapById.get(it.materialId!) : undefined;
            const refUnitPrice =
              matSnap && matSnap.exists()
                ? Number((matSnap.data() as MaterialItem).unitPrice) || 0
                : origPrice > 0 && issuedQty > 0
                  ? Math.round(origPrice / issuedQty)
                  : 0;
            const saleUnitPrice =
              billingType === 'paid' && usedQty > 0 ? Math.round(usedAmount / usedQty) : 0;

            const usageId = `use_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`;
            if (!firstUsageIdByReqId.has(reqData.id)) {
              firstUsageIdByReqId.set(reqData.id, usageId);
            }

            const noteParts = [
              cleanNote || reqData.note?.trim(),
              `صرف فعلي للمهمة ${params.task.taskNumber}`,
              unspentQty > 0 ? `متبقٍ بذمة الفني بانتظار الإرجاع: ${unspentQty} ${it.unit}` : '',
            ]
              .filter(Boolean)
              .join(' — ')
              .slice(0, 300);

            usagesToCreate.push({
              id: usageId,
              taskId: params.task.id,
              taskNumber: params.task.taskNumber,
              subscriberName: params.task.subscriberName,
              technicianId: params.technician.id,
              technicianName: params.technician.fullName,
              materialId: it.materialId || 'custom_request',
              materialName: it.materialName,
              unit: it.unit,
              quantity: usedQty,
              referenceUnitPrice: refUnitPrice,
              billingType,
              saleUnitPrice,
              totalAmount: usedAmount,
              isSettled: billingType === 'free' || usedAmount === 0,
              settledAt: billingType === 'free' || usedAmount === 0 ? nowIso : null,
              settledBy: billingType === 'free' || usedAmount === 0 ? params.technician.fullName : '',
              note: noteParts,
              createdAt: nowIso,
            });
            usedRecordsCount += 1;
            if (billingType === 'paid' && usedAmount > 0) {
              addedDebtAmount += usedAmount;
            }
          }

          if (unspentQty > 0) {
            pendingReturnItemsCount += 1;
            totalPendingReturnQty = Number((totalPendingReturnQty + unspentQty).toFixed(3));
            unspentList.push({
              ...(it.materialId ? { materialId: it.materialId } : {}),
              materialName: it.materialName,
              unit: it.unit,
              quantity: unspentQty,
              disbursementPrice: unspentPrice,
            });
          }
        });

        pendingReturnByReqId.set(reqData.id, unspentList);
      });

      // Validate and process extra custody stock consumption only (returns are confirmed by warehouse)
      extraActions.forEach((act, idx) => {
        const stockSnap = stockSnapById.get(act.materialId);
        if (!stockSnap || !stockSnap.exists()) return;
        const stockData = stockSnap.data() as TechnicianMaterialStock;
        const prevDelta = ensureDelta(act.materialId);
        const remainingAvailable = Math.max(0, (Number(stockData.quantity) || 0) - prevDelta.consumedSub);

        const usedQty = Number(Math.max(0, Number(act.usedQuantity) || 0).toFixed(3));
        if (usedQty <= 0) return;
        if (usedQty > remainingAvailable + 0.0005) {
          throw new Error(
            `الكمية المصروفة (${usedQty}) للمادة "${stockData.materialName}" تتجاوز المتبقي بعهدتك (${remainingAvailable}).`
          );
        }

        prevDelta.consumedSub = Number((prevDelta.consumedSub + usedQty).toFixed(3));
        prevDelta.usedAdd = Number((prevDelta.usedAdd + usedQty).toFixed(3));

        const isPaid = act.billingType === 'paid';
        const amount = isPaid ? Math.max(0, Math.round(Number(act.totalAmountIqd) || 0)) : 0;
        if (isPaid && amount <= 0) {
          throw new Error(`يرجى إدخال مبلغ الصرف للمادة "${stockData.materialName}" أو اختيار «مجاني».`);
        }
        const usageId = `use_${Date.now()}_ex${idx}_${Math.random().toString(36).substring(2, 6)}`;
        usagesToCreate.push({
          id: usageId,
          taskId: params.task.id,
          taskNumber: params.task.taskNumber,
          subscriberName: params.task.subscriberName,
          technicianId: params.technician.id,
          technicianName: params.technician.fullName,
          materialId: stockData.materialId,
          materialName: stockData.materialName,
          unit: stockData.unit,
          quantity: usedQty,
          referenceUnitPrice: Number(stockData.unitPrice) || 0,
          billingType: isPaid ? 'paid' : 'free',
          saleUnitPrice: isPaid && usedQty > 0 ? Math.round(amount / usedQty) : 0,
          totalAmount: amount,
          isSettled: !isPaid || amount === 0,
          settledAt: !isPaid || amount === 0 ? nowIso : null,
          settledBy: !isPaid || amount === 0 ? params.technician.fullName : '',
          note: [cleanNote, `صرف من العهدة بعد إتمام المهمة ${params.task.taskNumber}`]
            .filter(Boolean)
            .join(' — ')
            .slice(0, 300),
          createdAt: nowIso,
        });
        usedRecordsCount += 1;
        if (isPaid && amount > 0) {
          addedDebtAmount += amount;
        }
      });

      // Phase 3: Apply all writes atomically
      stockDeltaByMatId.forEach((delta, matId) => {
        if (delta.consumedSub <= 0) return;
        const stockSnap = stockSnapById.get(matId);
        if (stockSnap && stockSnap.exists()) {
          const prevStock = stockSnap.data() as TechnicianMaterialStock;
          transaction.update(stockSnap.ref, {
            quantity: Number(Math.max(0, (Number(prevStock.quantity) || 0) - delta.consumedSub).toFixed(3)),
            totalUsed: Number(((Number(prevStock.totalUsed) || 0) + delta.usedAdd).toFixed(3)),
            updatedAt: nowIso,
          });
        }
      });

      usagesToCreate.forEach((usage) => {
        transaction.set(doc(db, MATERIAL_USAGES_COLLECTION, usage.id), withCompanyId(usage, params.task.companyId));
      });

      if (addedDebtAmount > 0 && userSnap.exists()) {
        const userData = userSnap.data() as import('./types').User;
        const currentDebt =
          typeof userData.materialDebtBalance === 'number' ? userData.materialDebtBalance : 0;
        transaction.update(userRef, {
          materialDebtBalance: Math.max(0, Math.round(currentDebt + addedDebtAmount)),
        });
      }

      validReqDocs.forEach(({ ref, data }) => {
        const firstUsageId = firstUsageIdByReqId.get(data.id);
        const unspentList = pendingReturnByReqId.get(data.id) || [];
        const hasPendingReturn = unspentList.length > 0;

        if (hasPendingReturn) {
          const summaryText = unspentList
            .map((it) => `${it.materialName} (${it.quantity} ${it.unit}${it.disbursementPrice === 0 ? ' - مجاني' : ''})`)
            .join('، ');
          transaction.update(ref, {
            custodyStatus: 'pending_return',
            pendingReturnItems: unspentList.slice(0, 30),
            custodyReconciledAt: nowIso,
            custodyReconciledBy: params.technician.fullName.slice(0, 120),
            custodyReconciledNote: (
              cleanNote
                ? `${cleanNote} — بانتظار الإرجاع للمخزن: ${summaryText}`
                : `لم يُصرف — يبقى بذمة الفني بانتظار الإرجاع للمخزن وتصفير الذمة: ${summaryText}`
            ).slice(0, 400),
            ...(firstUsageId ? { usageRecordId: firstUsageId } : {}),
            updatedAt: nowIso,
          });
        } else {
          transaction.update(ref, {
            custodyStatus: 'reconciled',
            pendingReturnItems: deleteField(),
            custodyReconciledAt: nowIso,
            custodyReconciledBy: params.technician.fullName.slice(0, 120),
            custodyReconciledNote: cleanNote || 'تم صرف كامل الكمية على المهمة',
            ...(firstUsageId ? { usageRecordId: firstUsageId } : {}),
            updatedAt: nowIso,
          });
        }
      });

      return {
        usedRecordsCount,
        pendingReturnItemsCount,
        totalPendingReturnQty,
        addedDebtAmount,
      };
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('يتجاوز المتبقي') ||
      error.message.includes('مبلغ الصرف')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${MATERIAL_REQUESTS_COLLECTION}/reconcile`);
    throw error;
  }
}

export async function confirmReturnPendingRequestTransaction(params: {
  requestId: string;
  performedBy: string;
  note?: string;
}): Promise<{ returnedItemsCount: number; totalReturnedQty: number; alreadyReturnedCount: number }> {
  const reqRef = doc(db, MATERIAL_REQUESTS_COLLECTION, params.requestId);
  const nowIso = new Date().toISOString();
  const cleanNote = (params.note || '').trim().slice(0, 300);

  try {
    return await runTransaction(db, async (transaction) => {
      const reqSnap = await transaction.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('طلب المواد غير موجود.');
      }
      const reqData = reqSnap.data() as WarehouseMaterialRequest;
      if (reqData.status !== 'approved' || reqData.custodyStatus !== 'pending_return') {
        throw new Error('هذا الطلب ليس بانتظار الإرجاع للمخزن.');
      }

      const itemsToReturn =
        Array.isArray(reqData.pendingReturnItems) && reqData.pendingReturnItems.length > 0
          ? reqData.pendingReturnItems
          : getRequestItems(reqData);

      const linkedMatIds = Array.from(
        new Set(
          itemsToReturn
            .map((it) => it.materialId)
            .filter((id): id is string => !!id && id !== 'custom_request')
        )
      );

      const [matSnaps, stockSnaps] = await Promise.all([
        Promise.all(linkedMatIds.map((mid) => transaction.get(doc(db, MATERIALS_COLLECTION, mid)))),
        Promise.all(
          linkedMatIds.map((mid) =>
            transaction.get(doc(db, TECH_INVENTORY_COLLECTION, `${reqData.technicianId}_${mid}`))
          )
        ),
      ]);

      const matById = new Map<string, (typeof matSnaps)[number]>();
      const stockById = new Map<string, (typeof stockSnaps)[number]>();
      const remainingHeldByMatId = new Map<string, number>();
      linkedMatIds.forEach((mid, i) => {
        matById.set(mid, matSnaps[i]);
        stockById.set(mid, stockSnaps[i]);
        const sSnap = stockSnaps[i];
        const held = sSnap && sSnap.exists()
          ? Number(Math.max(0, Number((sSnap.data() as TechnicianMaterialStock).quantity) || 0).toFixed(3))
          : 0;
        remainingHeldByMatId.set(mid, held);
      });

      const returnQtyByMatId = new Map<string, number>();
      let returnedItemsCount = 0;
      let alreadyReturnedCount = 0;
      let totalReturnedQty = 0;
      const transfers: MaterialTransferRecord[] = [];

      itemsToReturn.forEach((it, idx) => {
        const reqQty = Number(Math.max(0, Number(it.quantity) || 0).toFixed(3));
        if (reqQty <= 0) return;

        const isLinked = !!it.materialId && it.materialId !== 'custom_request';
        let actualQty = reqQty;

        if (isLinked) {
          const matId = it.materialId!;
          const heldLeft = remainingHeldByMatId.get(matId) || 0;
          actualQty = Number(Math.min(reqQty, heldLeft).toFixed(3));
          remainingHeldByMatId.set(matId, Number(Math.max(0, heldLeft - actualQty).toFixed(3)));

          if (actualQty > 0) {
            returnQtyByMatId.set(
              matId,
              Number(((returnQtyByMatId.get(matId) || 0) + actualQty).toFixed(3))
            );
          } else {
            alreadyReturnedCount += 1;
            return;
          }
        }

        returnedItemsCount += 1;
        totalReturnedQty = Number((totalReturnedQty + actualQty).toFixed(3));
        const transferId = `tr_${Date.now()}_pr${idx}_${Math.random().toString(36).substring(2, 6)}`;
        transfers.push({
          id: transferId,
          type: 'return_to_warehouse',
          technicianId: reqData.technicianId,
          technicianName: reqData.technicianName,
          materialId: it.materialId || 'custom_request',
          materialName: it.materialName,
          unit: it.unit,
          quantity: actualQty,
          performedBy: params.performedBy.slice(0, 120),
          note: (
            cleanNote ||
            `استلام مرتجع من ذمة الفني للمهمة ${reqData.taskNumber}${it.disbursementPrice === 0 ? ' (مجاني)' : ''}`
          ).slice(0, 300),
          createdAt: nowIso,
        });
      });

      returnQtyByMatId.forEach((qty, matId) => {
        if (qty <= 0) return;
        const stockSnap = stockById.get(matId);
        if (stockSnap && stockSnap.exists()) {
          const prev = stockSnap.data() as TechnicianMaterialStock;
          transaction.update(stockSnap.ref, {
            quantity: Number(Math.max(0, (Number(prev.quantity) || 0) - qty).toFixed(3)),
            totalReceived: Number(Math.max(0, (Number(prev.totalReceived) || 0) - qty).toFixed(3)),
            updatedAt: nowIso,
          });
        }
        const matSnap = matById.get(matId);
        if (matSnap && matSnap.exists()) {
          const prevMat = matSnap.data() as MaterialItem;
          transaction.update(matSnap.ref, {
            stockQuantity: Number(((Number(prevMat.stockQuantity) || 0) + qty).toFixed(3)),
            updatedAt: nowIso,
          });
        }
      });

      transfers.forEach((t) => {
        transaction.set(doc(db, MATERIAL_TRANSFERS_COLLECTION, t.id), withCompanyId(t, reqData.companyId));
      });

      const defaultReconcileNote =
        alreadyReturnedCount > 0 && returnedItemsCount === 0
          ? `تم تصفير الطلب بواسطة ${params.performedBy} (المواد كانت مُرجعة للمخزن مسبقاً من عهدة الفني)`
          : alreadyReturnedCount > 0
            ? `تم استلام الكمية المتبقية وإرجاعها للمخزن وتصفير الذمة بواسطة ${params.performedBy}`
            : `تم استلام المرتجع للمخزن وتصفير الذمة بواسطة ${params.performedBy}`;

      transaction.update(reqRef, {
        custodyStatus: 'reconciled',
        pendingReturnItems: deleteField(),
        custodyReconciledAt: nowIso,
        custodyReconciledBy: params.performedBy.slice(0, 120),
        custodyReconciledNote: (cleanNote || defaultReconcileNote).slice(0, 400),
        updatedAt: nowIso,
      });

      return { returnedItemsCount, totalReturnedQty, alreadyReturnedCount };
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('طلب المواد') ||
      error.message.includes('بانتظار الإرجاع')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${MATERIAL_REQUESTS_COLLECTION}/${params.requestId}`);
    throw error;
  }
}

export async function rejectMaterialRequestByManagerInFirebase(params: {
  requestId: string;
  manager: { id: string; fullName: string };
  note?: string;
}): Promise<void> {
  const reqRef = doc(db, MATERIAL_REQUESTS_COLLECTION, params.requestId);
  const nowIso = new Date().toISOString();
  const cleanNote = (params.note || '').trim().slice(0, 400);

  try {
    await runTransaction(db, async (transaction) => {
      const reqSnap = await transaction.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('طلب المخزن غير موجود.');
      }
      const reqData = reqSnap.data() as WarehouseMaterialRequest;
      if (reqData.status !== 'pending_manager') {
        throw new Error('تمت معالجة هذا الطلب مسبقاً.');
      }

      transaction.update(reqRef, {
        status: 'rejected_manager',
        managerReviewedById: params.manager.id.slice(0, 128),
        managerReviewedBy: params.manager.fullName.slice(0, 120),
        managerReviewedAt: nowIso,
        managerNote: cleanNote,
        updatedAt: nowIso,
      });
    });
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('غير موجود') ||
      error.message.includes('معالجة هذا الطلب')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `${MATERIAL_REQUESTS_COLLECTION}/${params.requestId}`);
    throw error;
  }
}

// ============================================================================
// Technician ISP Troubleshooting Quizzes & Leaderboard Attempts
// ============================================================================

const QUIZ_ATTEMPTS_COLLECTION = 'quiz_attempts';

export function subscribeToQuizAttempts(
  onUpdate: (attempts: QuizAttempt[]) => void,
  options?: { scopeTechnicianId?: string; companyId?: string | null }
): Unsubscribe {
  const cid = (options?.companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const attemptsRef = collection(db, QUIZ_ATTEMPTS_COLLECTION);
  const scopeTechId = options?.scopeTechnicianId?.trim();
  const q = query(attemptsRef, where('companyId', '==', cid), limit(300));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: QuizAttempt[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as QuizAttempt;
        if (!matchesCompany(data, cid)) return;
        if (scopeTechId && data.technicianId !== scopeTechId) return;
        list.push({ ...data, id: docSnap.id });
      });
      list.sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
      onUpdate(list);
    },
    (error) => {
      console.error('Firestore quiz_attempts onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, QUIZ_ATTEMPTS_COLLECTION);
    }
  );
}

export async function saveQuizAttemptToFirebase(params: {
  technicianId: string;
  technicianName: string;
  category: QuizCategoryId;
  categoryLabel: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  points: number;
  maxPoints: number;
  percentage: number;
  durationSeconds: number;
}): Promise<QuizAttempt> {
  const id = `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const safeTotal = Math.max(1, Math.min(100, Math.round(params.totalQuestions)));
  const safeCorrect = Math.max(0, Math.min(safeTotal, Math.round(params.correctCount)));
  const safeWrong = Math.max(0, Math.min(safeTotal, Math.round(params.wrongCount)));
  const safeMaxPoints = Math.max(1, Math.min(5000, Math.round(params.maxPoints)));
  const safePoints = Math.max(0, Math.min(5000, Math.round(params.points)));
  const safePercentage = Math.max(0, Math.min(100, Math.round(params.percentage)));
  const safeDuration = Math.max(0, Math.min(86400, Math.round(params.durationSeconds)));

  const record: QuizAttempt = withCompanyId({
    id,
    technicianId: params.technicianId.trim().slice(0, 128),
    technicianName: params.technicianName.trim().slice(0, 120),
    category: params.category,
    categoryLabel: params.categoryLabel.trim().slice(0, 100),
    totalQuestions: safeTotal,
    correctCount: safeCorrect,
    wrongCount: safeWrong,
    points: safePoints,
    maxPoints: safeMaxPoints,
    percentage: safePercentage,
    durationSeconds: safeDuration,
    completedAt: new Date().toISOString(),
  });

  try {
    await setDoc(doc(db, QUIZ_ATTEMPTS_COLLECTION, id), record);
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${QUIZ_ATTEMPTS_COLLECTION}/${id}`);
    throw error;
  }
}

export async function deleteQuizAttemptFromFirebase(attemptId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, QUIZ_ATTEMPTS_COLLECTION, attemptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${QUIZ_ATTEMPTS_COLLECTION}/${attemptId}`);
    throw error;
  }
}

// ============================================================================
// Weekly Evaluation 1st-Place Champions Record
// ============================================================================

const WEEKLY_WINNERS_COLLECTION = 'weekly_winners';

export function subscribeToWeeklyWinners(
  onUpdate: (winners: WeeklyWinnerRecord[]) => void,
  onLoaded?: () => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    if (onLoaded) onLoaded();
    return () => {};
  }
  const winnersRef = collection(db, WEEKLY_WINNERS_COLLECTION);
  const q = query(winnersRef, where('companyId', '==', cid), limit(260));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: WeeklyWinnerRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as WeeklyWinnerRecord;
        if (!matchesCompany(data, cid)) return;
        list.push({ ...data, id: docSnap.id });
      });
      list.sort((a, b) => (b.weekStartIso || '').localeCompare(a.weekStartIso || ''));
      onUpdate(list);
      if (onLoaded) onLoaded();
    },
    (error) => {
      console.error('Firestore weekly_winners onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, WEEKLY_WINNERS_COLLECTION);
      if (onLoaded) onLoaded();
    }
  );
}

export async function recordWeeklyWinnerTransaction(params: {
  weekId: string;
  weekStartIso: string;
  weekEndIso: string;
  weekLabel: string;
  technicianId: string;
  technicianName: string;
  totalScore: number;
  stars: number;
  completedCount: number;
  avgCompletionFormatted: string;
}): Promise<boolean> {
  const cid = getActiveCompanyId();
  const baseWeekId = params.weekId.trim().slice(0, 32);
  const safeId = (cid ? `${cid}_${baseWeekId}` : baseWeekId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const winnerRef = doc(db, WEEKLY_WINNERS_COLLECTION, safeId);

  const safeScore = Math.max(0, Math.min(100, Math.round(params.totalScore)));
  const safeStars = Math.max(0, Math.min(5, Math.round(params.stars * 10) / 10));
  const safeCompleted = Math.max(1, Math.min(10000, Math.round(params.completedCount)));

  const record: WeeklyWinnerRecord = withCompanyId({
    id: safeId,
    weekStartIso: params.weekStartIso.trim().slice(0, 50),
    weekEndIso: params.weekEndIso.trim().slice(0, 50),
    weekLabel: params.weekLabel.trim().slice(0, 120),
    technicianId: params.technicianId.trim().slice(0, 128),
    technicianName: params.technicianName.trim().slice(0, 120),
    totalScore: safeScore,
    stars: safeStars,
    completedCount: safeCompleted,
    avgCompletionFormatted: (params.avgCompletionFormatted || '—').trim().slice(0, 80),
    recordedAt: new Date().toISOString(),
  });

  try {
    return await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(winnerRef);
      if (existing.exists()) {
        return false;
      }
      transaction.set(winnerRef, record);
      return true;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${WEEKLY_WINNERS_COLLECTION}/${safeId}`);
    throw error;
  }
}

export async function deleteWeeklyWinnerFromFirebase(weekId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, WEEKLY_WINNERS_COLLECTION, weekId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${WEEKLY_WINNERS_COLLECTION}/${weekId}`);
    throw error;
  }
}

const ACTIVATIONS_COLLECTION = 'activations';
const ACTIVATION_SETTINGS_DOC_ID = 'activations';
const ACTIVATION_SETTINGS_LOCAL_KEY = 'isp_activation_settings_v1';

export function subscribeToActivationSettings(
  onUpdate: (settings: ActivationSettings) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  const docId = scopedSettingsDocId(ACTIVATION_SETTINGS_DOC_ID, cid);
  const localKey = scopedLocalKey(ACTIVATION_SETTINGS_LOCAL_KEY, cid);
  try {
    const cached = localStorage.getItem(localKey);
    if (cached) {
      const parsed = JSON.parse(cached) as ActivationSettings;
      if (parsed && typeof parsed.whatsappPhone === 'string') {
        onUpdate(parsed);
      }
    }
  } catch {
    // Ignore storage errors
  }

  const docRef = doc(db, SETTINGS_COLLECTION, docId);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as ActivationSettings;
        const rawPhones =
          data.outletPhones && typeof data.outletPhones === 'object' ? data.outletPhones : undefined;
        const cleanPhones: Record<string, string> = {};
        if (rawPhones) {
          Object.entries(rawPhones).forEach(([k, v]) => {
            if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
              cleanPhones[k.trim().slice(0, 80)] = v.trim().slice(0, 40);
            }
          });
        }
        const cleanHistory: ActivationCollectedResetLog[] = Array.isArray(data.collectedResetHistory)
          ? data.collectedResetHistory
              .filter(
                (item): item is ActivationCollectedResetLog =>
                  Boolean(item && typeof item.id === 'string' && typeof item.resetAt === 'string')
              )
              .slice(-20)
          : [];
        const normalized: ActivationSettings = {
          whatsappPhone: typeof data.whatsappPhone === 'string' ? data.whatsappPhone : '',
          whatsappTemplate:
            typeof data.whatsappTemplate === 'string' ? data.whatsappTemplate : undefined,
          ...(Object.keys(cleanPhones).length > 0 ? { outletPhones: cleanPhones } : {}),
          ...(typeof data.collectedResetAt === 'string' && data.collectedResetAt
            ? { collectedResetAt: data.collectedResetAt }
            : {}),
          ...(typeof data.collectedResetById === 'string' && data.collectedResetById
            ? { collectedResetById: data.collectedResetById }
            : {}),
          ...(typeof data.collectedResetByName === 'string' && data.collectedResetByName
            ? { collectedResetByName: data.collectedResetByName }
            : {}),
          ...(typeof data.collectedResetDateKey === 'string' && data.collectedResetDateKey
            ? { collectedResetDateKey: data.collectedResetDateKey }
            : {}),
          ...(cleanHistory.length > 0 ? { collectedResetHistory: cleanHistory } : {}),
          updatedAt: data.updatedAt,
          updatedBy: data.updatedBy,
        };
        try {
          localStorage.setItem(localKey, JSON.stringify(normalized));
        } catch {
          // Ignore
        }
        onUpdate(normalized);
      } else {
        onUpdate({ whatsappPhone: '' });
      }
    },
    (error) => {
      console.warn('Could not subscribe to activation settings:', error);
    }
  );
}

export async function saveActivationSettingsToFirebase(
  settings: ActivationSettings
): Promise<void> {
  const docId = scopedSettingsDocId(ACTIVATION_SETTINGS_DOC_ID);
  const localKey = scopedLocalKey(ACTIVATION_SETTINGS_LOCAL_KEY);
  const cleanPhones: Record<string, string> = {};
  if (settings.outletPhones && typeof settings.outletPhones === 'object') {
    Object.entries(settings.outletPhones).forEach(([k, v]) => {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        cleanPhones[k.trim().slice(0, 80)] = v.trim().slice(0, 40);
      }
    });
  }
  const payload: ActivationSettings = {
    whatsappPhone: settings.whatsappPhone.trim().slice(0, 40),
    ...(typeof settings.whatsappTemplate === 'string'
      ? { whatsappTemplate: settings.whatsappTemplate.trim().slice(0, 3500) }
      : {}),
    ...(settings.outletPhones !== undefined ? { outletPhones: cleanPhones } : {}),
    updatedAt: settings.updatedAt || new Date().toISOString(),
    updatedBy: (settings.updatedBy || '').trim().slice(0, 120),
  };

  try {
    const cachedRaw = localStorage.getItem(localKey);
    const cached = cachedRaw ? (JSON.parse(cachedRaw) as Partial<ActivationSettings>) : {};
    localStorage.setItem(
      localKey,
      JSON.stringify({ ...cached, ...payload })
    );
  } catch {
    // Ignore
  }

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, docId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COLLECTION}/${docId}`);
    throw error;
  }
}

export async function resetActivationCollectedTotalsInFirebase(params: {
  dateKey: string;
  resetById: string;
  resetByName: string;
  previousCollectedAmount: number;
  previousCollectedCount: number;
  shopAmount: number;
  deliveryAmount: number;
  settledOutletsAmount: number;
  existingHistory?: ActivationCollectedResetLog[];
}): Promise<ActivationCollectedResetLog> {
  const docId = scopedSettingsDocId(ACTIVATION_SETTINGS_DOC_ID);
  const localKey = scopedLocalKey(ACTIVATION_SETTINGS_LOCAL_KEY);
  const nowIso = new Date().toISOString();
  const entry: ActivationCollectedResetLog = {
    id: `act_rst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    dateKey: params.dateKey.trim().slice(0, 10),
    resetAt: nowIso,
    resetById: params.resetById.trim().slice(0, 128),
    resetByName: params.resetByName.trim().slice(0, 120),
    previousCollectedAmount: Math.max(0, Number(params.previousCollectedAmount) || 0),
    previousCollectedCount: Math.max(0, Math.round(Number(params.previousCollectedCount) || 0)),
    shopAmount: Math.max(0, Number(params.shopAmount) || 0),
    deliveryAmount: Math.max(0, Number(params.deliveryAmount) || 0),
    settledOutletsAmount: Math.max(0, Number(params.settledOutletsAmount) || 0),
  };

  const nextHistory = [
    ...(Array.isArray(params.existingHistory) ? params.existingHistory : []),
    entry,
  ].slice(-20);

  const patch: Partial<ActivationSettings> = {
    collectedResetAt: nowIso,
    collectedResetById: entry.resetById,
    collectedResetByName: entry.resetByName,
    collectedResetDateKey: entry.dateKey,
    collectedResetHistory: nextHistory,
    updatedAt: nowIso,
    updatedBy: entry.resetByName,
  };

  try {
    const cachedRaw = localStorage.getItem(localKey);
    const cached = cachedRaw ? (JSON.parse(cachedRaw) as Partial<ActivationSettings>) : {};
    localStorage.setItem(
      localKey,
      JSON.stringify({ ...cached, ...patch })
    );
  } catch {
    // Ignore
  }

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, docId), patch, { merge: true });
    return entry;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COLLECTION}/${docId}`);
    throw error;
  }
}

let lastActivationCleanupAt = 0;

export function subscribeToActivations(
  onUpdate: (records: ActivationRecord[]) => void,
  onLoaded?: () => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    if (onLoaded) onLoaded();
    return () => {};
  }
  const colRef = collection(db, ACTIVATIONS_COLLECTION);
  const q = query(colRef, where('companyId', '==', cid), limit(400));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const list: ActivationRecord[] = [];
      const expiredIdsToDelete: string[] = [];

      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as ActivationRecord;
        if (!matchesCompany(data, cid)) return;
        const isExpired = isTaskOlderThanOneWeek(data.createdAt, now);
        // Never auto-delete unsettled outlet/delivery balances so owed money is never lost
        const isUnsettledDebt =
          data.outletCollectionStatus === 'pending_outlet' ||
          data.outletCollectionStatus === 'with_technician' ||
          (data.channel === 'دلفري' && data.outletCollectionStatus !== 'settled');

        if (isExpired && !isUnsettledDebt) {
          expiredIdsToDelete.push(docSnap.id);
          return;
        }
        list.push({ ...data, id: docSnap.id });
      });

      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(list);
      if (onLoaded) onLoaded();

      // Throttled automatic 7-day cleanup (at most once per hour per session)
      if (expiredIdsToDelete.length > 0 && now - lastActivationCleanupAt > 60 * 60 * 1000) {
        lastActivationCleanupAt = now;
        const chunk = expiredIdsToDelete.slice(0, 400);
        const batch = writeBatch(db);
        chunk.forEach((id) => batch.delete(doc(db, ACTIVATIONS_COLLECTION, id)));
        void batch.commit().catch((err) => {
          console.warn('Auto cleanup of expired activations skipped:', err);
        });
      }
    },
    (error) => {
      console.error('Firestore activations onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, ACTIVATIONS_COLLECTION);
      if (onLoaded) onLoaded();
    }
  );
}

export interface AddActivationResult {
  record: ActivationRecord;
  linkedTask?: {
    id: string;
    taskNumber: string;
    taskType: string;
    assignedToName: string;
  };
}

export async function addActivationToFirebase(params: {
  subscriberName: string;
  bg: string;
  price: number;
  channel: ActivationChannel;
  receiptNumber?: string;
  deliveryTechnicianId?: string;
  deliveryTechnicianName?: string;
  notes?: string;
  dateKey: string;
  createdById: string;
  createdByName: string;
  markWhatsAppSent?: boolean;
  existingTasks?: MaintenanceTask[];
}): Promise<AddActivationResult> {
  const nowIso = new Date().toISOString();
  const id = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const cleanPrice = Number(params.price);
  if (!Number.isFinite(cleanPrice) || cleanPrice <= 0 || cleanPrice > 10000000) {
    throw new Error('يرجى تحديد سعر صحيح للتفعيل.');
  }

  const record: ActivationRecord = {
    id,
    subscriberName: params.subscriberName.trim().slice(0, 120),
    bg: params.bg.trim().slice(0, 120),
    price: cleanPrice,
    channel: params.channel,
    dateKey: params.dateKey.trim().slice(0, 10),
    createdAt: nowIso,
    createdById: params.createdById.trim().slice(0, 128),
    createdByName: params.createdByName.trim().slice(0, 120),
    whatsappSentAt: params.markWhatsAppSent ? nowIso : null,
  };

  const cleanReceipt = (params.receiptNumber || '').trim().slice(0, 60);
  if (cleanReceipt) record.receiptNumber = cleanReceipt;

  let matchedTask: MaintenanceTask | null = null;
  if (params.channel === 'دلفري') {
    const techId = (params.deliveryTechnicianId || '').trim().slice(0, 128);
    const techName = (params.deliveryTechnicianName || '').trim().slice(0, 120);
    if (techId) record.deliveryTechnicianId = techId;
    if (techName) record.deliveryTechnicianName = techName;
    if (techId && techName) {
      record.outletCollectionStatus = 'with_technician';
      record.outletCollectorTechId = techId;
      record.outletCollectorTechName = techName;
      record.outletCollectedAt = nowIso;
      record.outletCollectedBy = record.createdByName;
    }

    if (Array.isArray(params.existingTasks) && params.existingTasks.length > 0) {
      matchedTask = findExistingTaskByBg(params.existingTasks, record.bg, techId);
    }
  }

  const cleanNotes = (params.notes || '').trim().slice(0, 500);
  if (cleanNotes) record.notes = cleanNotes;

  if (ACTIVATION_OUTLET_CHANNELS.includes(params.channel)) {
    record.outletCollectionStatus = 'pending_outlet';
  }

  try {
    const actRef = doc(db, ACTIVATIONS_COLLECTION, id);

    if (matchedTask) {
      const taskRef = doc(db, TASKS_COLLECTION, matchedTask.id);
      const scopedRecord = withCompanyId(record);
      const txResult = await runTransaction(db, async (transaction) => {
        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          transaction.set(actRef, scopedRecord);
          return null;
        }
        const taskData = { ...(taskSnap.data() as MaintenanceTask), id: taskSnap.id };
        if (taskData.status === 'rejected') {
          transaction.set(actRef, scopedRecord);
          return null;
        }

        const existingIds = Array.isArray(taskData.activationIds)
          ? Array.from(new Set(taskData.activationIds.map((x) => String(x).trim()).filter(Boolean)))
          : [];
        if (!existingIds.includes(id)) {
          existingIds.push(id);
        }

        const taskUpdates: Record<string, unknown> = {
          activationIds: existingIds.slice(0, 450),
        };

        const existingAmount = Math.max(0, Math.round(Number(taskData.collectionAmount) || 0));
        if (!taskData.collectionSettled && existingAmount <= 0) {
          taskUpdates.collectionAmount = activationPriceToIqd(cleanPrice);
          taskUpdates.collectionSettled = false;
          taskUpdates.collectionSettledAt = null;
          taskUpdates.collectionSettledBy = '';
        }

        const linkedRecord: ActivationRecord = withCompanyId({
          ...scopedRecord,
          outletCollectionTaskId: taskData.id,
        });

        transaction.update(taskRef, taskUpdates);
        transaction.set(actRef, linkedRecord);

        return {
          record: linkedRecord,
          linkedTask: {
            id: taskData.id,
            taskNumber: taskData.taskNumber,
            taskType: taskData.taskType,
            assignedToName: taskData.assignedToName,
          },
        };
      });

      if (txResult) {
        return txResult;
      }
      return { record: scopedRecord };
    }

    const scopedRecord = withCompanyId(record);
    await setDoc(actRef, scopedRecord);
    return { record: scopedRecord };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${ACTIVATIONS_COLLECTION}/${id}`);
    throw error;
  }
}

export async function markActivationWhatsAppSentInFirebase(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, ACTIVATIONS_COLLECTION, id), {
      whatsappSentAt: new Date().toISOString(),
    });
  } catch (error) {
    console.warn('Could not mark activation WhatsApp sent:', error);
  }
}

export async function updateActivationInFirebase(params: {
  existing: ActivationRecord;
  subscriberName: string;
  bg: string;
  price: number;
  channel: ActivationChannel;
  receiptNumber?: string;
  deliveryTechnicianId?: string;
  deliveryTechnicianName?: string;
  notes?: string;
  updatedBy: string;
}): Promise<void> {
  const { existing } = params;
  const isSettled = existing.outletCollectionStatus === 'settled';
  const nowIso = new Date().toISOString();

  const cleanName = params.subscriberName.trim().slice(0, 120);
  const cleanBg = params.bg.trim().slice(0, 120);
  const cleanReceipt = (params.receiptNumber || '').trim().slice(0, 60);
  const cleanNotes = (params.notes || '').trim().slice(0, 500);

  if (!cleanName) throw new Error('يرجى إدخال اسم المشترك.');
  if (!cleanBg) throw new Error('يرجى إدخال يوزر المشترك.');

  const updates: Record<string, unknown> = {
    subscriberName: cleanName,
    bg: cleanBg,
    receiptNumber: cleanReceipt ? cleanReceipt : deleteField(),
    notes: cleanNotes ? cleanNotes : deleteField(),
  };

  if (!isSettled) {
    const cleanPrice = Number(params.price);
    if (!Number.isFinite(cleanPrice) || cleanPrice <= 0 || cleanPrice > 10000000) {
      throw new Error('يرجى تحديد سعر صحيح للتفعيل.');
    }
    updates.price = cleanPrice;
    updates.channel = params.channel;

    if (params.channel === 'دلفري') {
      const techId = (params.deliveryTechnicianId || '').trim().slice(0, 128);
      const techName = (params.deliveryTechnicianName || '').trim().slice(0, 120);
      if (!techId || !techName) {
        throw new Error('عند اختيار الدلفري يجب تحديد الفني المستلم للمبلغ.');
      }
      updates.deliveryTechnicianId = techId;
      updates.deliveryTechnicianName = techName;
      updates.outletCollectionStatus = 'with_technician';
      updates.outletCollectorTechId = techId;
      updates.outletCollectorTechName = techName;
      updates.outletCollectedAt =
        existing.channel === 'دلفري' && existing.outletCollectorTechId === techId && existing.outletCollectedAt
          ? existing.outletCollectedAt
          : nowIso;
      updates.outletCollectedBy = params.updatedBy.trim().slice(0, 120) || existing.createdByName;
      updates.outletCollectionBatchId = deleteField();
    } else if (params.channel === 'الشوب') {
      updates.deliveryTechnicianId = deleteField();
      updates.deliveryTechnicianName = deleteField();
      updates.outletCollectionStatus = deleteField();
      updates.outletCollectorTechId = deleteField();
      updates.outletCollectorTechName = deleteField();
      updates.outletCollectedAt = deleteField();
      updates.outletCollectedBy = deleteField();
      updates.outletCollectionBatchId = deleteField();
    } else {
      // Outlet channel
      updates.deliveryTechnicianId = deleteField();
      updates.deliveryTechnicianName = deleteField();
      const keepCollectedSameOutlet =
        existing.channel === params.channel && existing.outletCollectionStatus === 'with_technician';
      if (!keepCollectedSameOutlet) {
        updates.outletCollectionStatus = 'pending_outlet';
        updates.outletCollectorTechId = deleteField();
        updates.outletCollectorTechName = deleteField();
        updates.outletCollectedAt = deleteField();
        updates.outletCollectedBy = deleteField();
        updates.outletCollectionBatchId = deleteField();
      }
    }
  }

  try {
    await updateDoc(doc(db, ACTIVATIONS_COLLECTION, existing.id), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ACTIVATIONS_COLLECTION}/${existing.id}`);
    throw error;
  }
}

export async function deleteActivationFromFirebase(record: ActivationRecord): Promise<void> {
  const actRef = doc(db, ACTIVATIONS_COLLECTION, record.id);

  try {
    // Phase 1: Read latest activation doc + find all linked tasks and settlement records
    const [freshActSnap, tasksByActSnap, settlementsByActSnap] = await Promise.all([
      getDocFromServer(actRef),
      getDocs(
        query(collection(db, TASKS_COLLECTION), where('activationIds', 'array-contains', record.id))
      ),
      getDocs(
        query(
          collection(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION),
          where('activationIds', 'array-contains', record.id)
        )
      ),
    ]);

    const effectiveRecord: ActivationRecord = freshActSnap.exists()
      ? { ...(freshActSnap.data() as ActivationRecord), id: freshActSnap.id }
      : record;
    const recordPrice = Number(effectiveRecord.price) || 0;
    const recordPriceIqd = activationPriceToIqd(recordPrice);
    const directTaskId = (
      effectiveRecord.outletCollectionTaskId ||
      record.outletCollectionTaskId ||
      ''
    ).trim();
    const directSettlementId = (
      effectiveRecord.outletSettlementId ||
      record.outletSettlementId ||
      ''
    ).trim();

    const taskMap = new Map<string, MaintenanceTask>();
    tasksByActSnap.forEach((docSnap) => {
      taskMap.set(docSnap.id, { ...(docSnap.data() as MaintenanceTask), id: docSnap.id });
    });

    const settlementMap = new Map<string, ActivationOutletSettlement>();
    settlementsByActSnap.forEach((docSnap) => {
      settlementMap.set(docSnap.id, {
        ...(docSnap.data() as ActivationOutletSettlement),
        id: docSnap.id,
      });
    });

    const extraReads: Array<Promise<void>> = [];
    if (directTaskId && !taskMap.has(directTaskId)) {
      extraReads.push(
        getDocFromServer(doc(db, TASKS_COLLECTION, directTaskId)).then((snap) => {
          if (snap.exists()) {
            taskMap.set(snap.id, { ...(snap.data() as MaintenanceTask), id: snap.id });
          }
        })
      );
    }
    if (directSettlementId && !settlementMap.has(directSettlementId)) {
      extraReads.push(
        getDocFromServer(doc(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION, directSettlementId)).then(
          (snap) => {
            if (snap.exists()) {
              settlementMap.set(snap.id, {
                ...(snap.data() as ActivationOutletSettlement),
                id: snap.id,
              });
            }
          }
        )
      );
    }
    if (extraReads.length > 0) {
      await Promise.all(extraReads);
    }

    // Fetch any warehouse collection_records tied to the linked tasks
    const taskIds = Array.from(taskMap.keys());
    const collectionRecordsByTask = new Map<string, Array<{ id: string; data: CollectionRecord }>>();
    if (taskIds.length > 0) {
      const colSnaps = await Promise.all(
        taskIds.map((tid) =>
          getDocs(query(collection(db, COLLECTION_RECORDS_COLLECTION), where('taskId', '==', tid)))
        )
      );
      colSnaps.forEach((snap, idx) => {
        const list: Array<{ id: string; data: CollectionRecord }> = [];
        snap.forEach((d) => {
          list.push({ id: d.id, data: d.data() as CollectionRecord });
        });
        if (list.length > 0) {
          collectionRecordsByTask.set(taskIds[idx], list);
        }
      });
    }

    // Phase 2: One atomic batch deleting activation + linked tasks, settlement logs, and collection logs
    const batch = writeBatch(db);
    batch.delete(actRef);

    taskMap.forEach((task) => {
      const taskRef = doc(db, TASKS_COLLECTION, task.id);
      const linkedIds = Array.isArray(task.activationIds) ? task.activationIds : [];
      const containsRecord = linkedIds.includes(record.id);
      const remainingIds = linkedIds.filter((id) => id !== record.id);
      const nextAmount = containsRecord
        ? Math.max(0, Math.round((Number(task.collectionAmount) || 0) - recordPriceIqd))
        : Math.max(0, Math.round(Number(task.collectionAmount) || 0));
      const shouldDeleteTask =
        linkedIds.length === 0 || remainingIds.length === 0 || (containsRecord && nextAmount <= 0);

      const linkedColRecords = collectionRecordsByTask.get(task.id) || [];

      if (shouldDeleteTask) {
        batch.delete(taskRef);
        linkedColRecords.forEach((colRec) => {
          batch.delete(doc(db, COLLECTION_RECORDS_COLLECTION, colRec.id));
        });
      } else if (containsRecord) {
        batch.update(taskRef, {
          activationIds: remainingIds,
          collectionAmount: nextAmount,
        });
        linkedColRecords.forEach((colRec) => {
          batch.update(doc(db, COLLECTION_RECORDS_COLLECTION, colRec.id), {
            amount: nextAmount,
          });
        });
      }
    });

    settlementMap.forEach((settlement) => {
      const settlementRef = doc(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION, settlement.id);
      const linkedIds = Array.isArray(settlement.activationIds) ? settlement.activationIds : [];
      const containsRecord = linkedIds.includes(record.id);
      const remainingIds = linkedIds.filter((id) => id !== record.id);
      const nextTotalAmount = containsRecord
        ? Math.max(0, Number(((Number(settlement.totalAmount) || 0) - recordPrice).toFixed(2)))
        : Math.max(0, Number(settlement.totalAmount) || 0);

      if (linkedIds.length === 0 || remainingIds.length === 0 || (containsRecord && nextTotalAmount <= 0)) {
        batch.delete(settlementRef);
      } else if (containsRecord) {
        batch.update(settlementRef, {
          activationIds: remainingIds,
          recordsCount: remainingIds.length,
          totalAmount: nextTotalAmount,
        });
      }
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${ACTIVATIONS_COLLECTION}/${record.id}`);
    throw error;
  }
}

const ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION = 'activation_outlet_settlements';
let lastOutletSettlementCleanupAt = 0;

export function subscribeToActivationOutletSettlements(
  onUpdate: (settlements: ActivationOutletSettlement[]) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const colRef = collection(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION);
  const q = query(colRef, where('companyId', '==', cid), limit(250));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const list: ActivationOutletSettlement[] = [];
      const expiredIdsToDelete: string[] = [];

      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as ActivationOutletSettlement;
        if (!matchesCompany(data, cid)) return;
        if (isTaskOlderThanOneWeek(data.settledAt, now)) {
          expiredIdsToDelete.push(docSnap.id);
          return;
        }
        list.push({ ...data, id: docSnap.id });
      });

      list.sort((a, b) => (b.settledAt || '').localeCompare(a.settledAt || ''));
      onUpdate(list);

      // Throttled automatic 7-day cleanup (at most once per hour per session)
      if (expiredIdsToDelete.length > 0 && now - lastOutletSettlementCleanupAt > 60 * 60 * 1000) {
        lastOutletSettlementCleanupAt = now;
        const chunk = expiredIdsToDelete.slice(0, 400);
        const batch = writeBatch(db);
        chunk.forEach((id) => batch.delete(doc(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION, id)));
        void batch.commit().catch((err) => {
          console.warn('Auto cleanup of expired outlet settlements skipped:', err);
        });
      }
    },
    (error) => {
      console.error('Firestore activation_outlet_settlements onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION);
    }
  );
}

export async function collectOutletActivationsToTechnicianBatch(params: {
  activationIds: string[];
  technicianId: string;
  technicianName: string;
  collectedBy: string;
  collectedById?: string;
  collectedByRole?: UserRole;
  outletChannel?: ActivationChannel;
  outletPhone?: string;
  records?: ActivationRecord[];
}): Promise<{ batchId: string; collectedAt: string; taskId?: string; taskNumber?: string; collectionAmountIqd: number }> {
  const uniqueIds = Array.from(new Set(params.activationIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new Error('لا توجد تفعيلات معلقة لتحصيلها.');
  }

  const techId = params.technicianId.trim().slice(0, 128);
  const techName = params.technicianName.trim().slice(0, 120);
  if (!techId || !techName) {
    throw new Error('يرجى اختيار الفني المستلم لمبلغ الوصولات.');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const batchId = `ocb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const collectedBy = (params.collectedBy || '').trim().slice(0, 120) || 'المدير';

  const sourceRecords =
    Array.isArray(params.records) && params.records.length > 0 ? params.records : [];
  const outletName = (params.outletChannel || sourceRecords[0]?.channel || '').trim();
  const outletPhone = (params.outletPhone || '').trim().slice(0, 40);
  const collectionAmountIqd = sourceRecords.reduce(
    (sum, rec) => sum + activationPriceToIqd(rec.price),
    0
  );

  // Create linked delivery task for the technician automatically when collecting from an outlet
  let createdTaskId: string | undefined;
  let createdTaskNumber: string | undefined;
  let newTask: MaintenanceTask | undefined;
  if (outletName) {
    createdTaskId = `tsk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    createdTaskNumber = `#TSK-${Math.floor(1000 + Math.random() * 9000)}`;
    const notesText = buildOutletCollectionTaskNotes(sourceRecords);

    newTask = {
      id: createdTaskId,
      taskNumber: createdTaskNumber,
      taskType: 'دلفري',
      subscriberName: outletName.slice(0, 120),
      phone: outletPhone,
      notes: notesText,
      assignedToId: techId,
      assignedToName: techName,
      createdBy: collectedBy,
      ...(params.collectedByRole ? { createdByRole: params.collectedByRole } : {}),
      dispatchedFromBoard: false,
      ...(params.collectedById ? { dispatchedById: params.collectedById } : {}),
      dispatchedBy: collectedBy,
      ...(params.collectedByRole ? { dispatchedByRole: params.collectedByRole } : {}),
      dispatchedAt: nowIso,
      createdAt: nowIso,
      acceptedAt: null,
      completedAt: null,
      durationSeconds: null,
      durationFormatted: null,
      expiresAt: new Date(now.getTime() + SEVEN_DAYS_MS).toISOString(),
      status: 'pending',
      originallyBroadcast: false,
      deductionExempt: false,
      deductionExemptReason: '',
      acceptDeductionApplied: false,
      acceptDeductionAmount: 0,
      completionDeductionApplied: false,
      completionDeductionAmount: 0,
      collectionAmount: collectionAmountIqd,
      collectionSettled: false,
      collectionSettledAt: null,
      collectionSettledBy: '',
      activationOutletChannel: outletName.slice(0, 120),
      activationCollectionBatchId: batchId,
      activationIds: uniqueIds.slice(0, 450),
    };
  }

  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const actId of chunk) {
        const updatePayload: Record<string, unknown> = {
          outletCollectionStatus: 'with_technician',
          outletCollectorTechId: techId,
          outletCollectorTechName: techName,
          outletCollectedAt: nowIso,
          outletCollectedBy: collectedBy,
          outletCollectionBatchId: batchId,
        };
        if (createdTaskId) {
          updatePayload.outletCollectionTaskId = createdTaskId;
        }
        batch.update(doc(db, ACTIVATIONS_COLLECTION, actId), updatePayload);
      }
      if (i === 0 && newTask && createdTaskId) {
        batch.set(doc(db, TASKS_COLLECTION, createdTaskId), withCompanyId(newTask));
      }
      await batch.commit();
    }
    return {
      batchId,
      collectedAt: nowIso,
      ...(createdTaskId ? { taskId: createdTaskId, taskNumber: createdTaskNumber } : {}),
      collectionAmountIqd,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, ACTIVATIONS_COLLECTION);
    throw error;
  }
}

export async function settleTechnicianOutletDebtBatch(params: {
  activationIds: string[];
  linkedTaskIds?: string[];
  technicianId: string;
  technicianName: string;
  outlets: string[];
  totalAmount: number;
  collectedAt?: string;
  settledBy: string;
  note?: string;
}): Promise<ActivationOutletSettlement & { syncedTasksCount?: number }> {
  const uniqueIds = Array.from(new Set(params.activationIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new Error('لا توجد مبالغ في ذمة هذا الفني لتصفيرها.');
  }

  const cleanTotal = Number(params.totalAmount);
  if (!Number.isFinite(cleanTotal) || cleanTotal <= 0) {
    throw new Error('المبلغ المراد تصفيره غير صالح.');
  }

  const techId = params.technicianId.trim().slice(0, 128);
  const techName = params.technicianName.trim().slice(0, 120);
  const cleanOutlets = Array.from(new Set(params.outlets.map((o) => o.trim()).filter(Boolean))).slice(0, 10);
  if (cleanOutlets.length === 0) {
    cleanOutlets.push('منفذ');
  }

  const nowIso = new Date().toISOString();
  const stamp = Date.now();
  const settlementId = `oset_${stamp}_${Math.random().toString(36).slice(2, 8)}`;
  const settledBy = (params.settledBy || '').trim().slice(0, 120) || 'المدير';

  const settlement: ActivationOutletSettlement = {
    id: settlementId,
    technicianId: techId,
    technicianName: techName,
    outlets: cleanOutlets,
    totalAmount: cleanTotal,
    recordsCount: uniqueIds.length,
    activationIds: uniqueIds.slice(0, 450),
    settledAt: nowIso,
    settledBy,
  };

  if (params.collectedAt && params.collectedAt.trim()) {
    settlement.collectedAt = params.collectedAt.trim().slice(0, 50);
  }
  const cleanNote = (params.note || '').trim().slice(0, 400);
  if (cleanNote) {
    settlement.note = cleanNote;
  }

  // Read any linked warehouse delivery tasks so we can auto-settle them and create CollectionRecord entries
  const uniqueTaskIds = Array.from(
    new Set((params.linkedTaskIds || []).map((id) => id.trim()).filter(Boolean))
  ).slice(0, 100);
  const tasksToSettle: Array<{ task: MaintenanceTask; amount: number }> = [];

  try {
    if (uniqueTaskIds.length > 0) {
      const snaps = await Promise.all(uniqueTaskIds.map((tid) => getDocFromServer(doc(db, TASKS_COLLECTION, tid))));
      snaps.forEach((snap) => {
        if (!snap.exists()) return;
        const task = { ...(snap.data() as MaintenanceTask), id: snap.id };
        const amount = Math.max(0, Math.round(Number(task.collectionAmount) || 0));
        if (!task.collectionSettled && amount > 0) {
          tasksToSettle.push({ task, amount });
        }
      });
    }

    const CHUNK_SIZE = 350;
    for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
      const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const actId of chunk) {
        batch.update(doc(db, ACTIVATIONS_COLLECTION, actId), {
          outletCollectionStatus: 'settled',
          outletSettledAt: nowIso,
          outletSettledBy: settledBy,
          outletSettlementId: settlementId,
        });
      }
      if (i === 0) {
        batch.set(doc(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION, settlementId), withCompanyId(settlement));
        tasksToSettle.forEach(({ task, amount }, idx) => {
          batch.update(doc(db, TASKS_COLLECTION, task.id), {
            collectionSettled: true,
            collectionSettledAt: nowIso,
            collectionSettledBy: settledBy,
          });
          const recordId = sanitizeRecordId(
            `col_${stamp}_${idx}_${Math.random().toString(36).substring(2, 6)}`
          );
          const record = buildCollectionRecordPayload({
            recordId,
            task: {
              ...task,
              assignedToId: task.assignedToId || techId,
              assignedToName: task.assignedToName || techName,
            },
            amount,
            settledAt: nowIso,
            settledBy,
            note: (cleanNote
              ? `${cleanNote} — تصفير تلقائي من التفعيلات (${cleanOutlets.join('، ')})`
              : `تم التصفير تلقائياً من التفعيلات (${cleanOutlets.join('، ')})`
            ).slice(0, 400),
          });
          batch.set(doc(db, COLLECTION_RECORDS_COLLECTION, recordId), record);
        });
      }
      await batch.commit();
    }
    return {
      ...settlement,
      syncedTasksCount: tasksToSettle.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION);
    throw error;
  }
}

export async function deleteOutletSettlementFromFirebase(settlementId: string): Promise<void> {
  const cleanId = (settlementId || '').trim();
  if (!cleanId) return;
  try {
    await deleteDoc(doc(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION, cleanId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION}/${cleanId}`
    );
    throw error;
  }
}

export async function pruneOutletSettlementFromFirebase(params: {
  settlementId: string;
  remainingActivationIds: string[];
  totalAmount: number;
}): Promise<void> {
  const cleanId = (params.settlementId || '').trim();
  if (!cleanId) return;
  const remaining = Array.from(
    new Set(params.remainingActivationIds.map((id) => id.trim()).filter(Boolean))
  ).slice(0, 450);
  const nextTotal = Math.max(0, Number(Number(params.totalAmount).toFixed(2)));
  const settlementRef = doc(db, ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION, cleanId);

  try {
    if (remaining.length === 0 || nextTotal <= 0) {
      await deleteDoc(settlementRef);
    } else {
      await updateDoc(settlementRef, {
        activationIds: remaining,
        recordsCount: remaining.length,
        totalAmount: nextTotal,
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION}/${cleanId}`
    );
    throw error;
  }
}

const CARD_ORDER_SETTINGS_DOC_ID = 'card_order';
const CARD_ORDER_LOCAL_KEY = 'isp_card_order_settings_v1';

export function subscribeToCardOrderSettings(
  onUpdate: (settings: CardOrderSettings) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  const docId = scopedSettingsDocId(CARD_ORDER_SETTINGS_DOC_ID, cid);
  const localKey = scopedLocalKey(CARD_ORDER_LOCAL_KEY, cid);
  try {
    const cached = localStorage.getItem(localKey);
    if (cached) {
      const parsed = JSON.parse(cached) as Partial<CardOrderSettings>;
      onUpdate(normalizeCardOrderSettings(parsed));
    }
  } catch {
    // Ignore storage errors
  }

  const docRef = doc(db, SETTINGS_COLLECTION, docId);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const normalized = normalizeCardOrderSettings(snapshot.data() as Partial<CardOrderSettings>);
        try {
          localStorage.setItem(localKey, JSON.stringify(normalized));
        } catch {
          // Ignore
        }
        onUpdate(normalized);
      }
    },
    (error) => {
      console.warn('Could not subscribe to card order settings:', error);
    }
  );
}

export async function saveCardOrderSettingsToFirebase(
  settings: CardOrderSettings
): Promise<void> {
  const docId = scopedSettingsDocId(CARD_ORDER_SETTINGS_DOC_ID);
  const localKey = scopedLocalKey(CARD_ORDER_LOCAL_KEY);
  const normalized = normalizeCardOrderSettings({
    navOrder: settings.navOrder,
    techCardsOrder: settings.techCardsOrder,
    updatedAt: settings.updatedAt || new Date().toISOString(),
    updatedBy: (settings.updatedBy || '').trim().slice(0, 120),
  });

  try {
    localStorage.setItem(localKey, JSON.stringify(normalized));
  } catch {
    // Ignore
  }

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, docId), normalized, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SETTINGS_COLLECTION}/${docId}`);
    throw error;
  }
}

const COLLECTION_CYCLES_DOC_ID = 'collection_cycles';
const COLLECTION_CYCLES_LOCAL_KEY = 'isp_collection_cycles_cache_v1';
const COLLECTION_CYCLE_RESETS_COLLECTION = 'collection_cycle_resets';

export function subscribeToCollectionCycleSettings(
  onUpdate: (settings: CollectionCycleSettings) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  const docId = scopedSettingsDocId(COLLECTION_CYCLES_DOC_ID, cid);
  const localKey = scopedLocalKey(COLLECTION_CYCLES_LOCAL_KEY, cid);
  try {
    const cached = localStorage.getItem(localKey);
    if (cached) {
      onUpdate(JSON.parse(cached) as CollectionCycleSettings);
    }
  } catch {
    // Ignore storage errors
  }

  const docRef = doc(db, SETTINGS_COLLECTION, docId);
  return onSnapshot(
    docRef,
    (snapshot) => {
      const next = snapshot.exists() ? (snapshot.data() as CollectionCycleSettings) : {};
      try {
        localStorage.setItem(localKey, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      onUpdate(next);
    },
    (error) => {
      console.warn('Could not subscribe to collection cycle settings:', error);
    }
  );
}

export function subscribeToCollectionCycleResets(
  onUpdate: (resets: CollectionCycleResetRecord[]) => void,
  companyId?: string | null
): Unsubscribe {
  const cid = (companyId ?? getActiveCompanyId() ?? '').trim();
  if (!cid) {
    onUpdate([]);
    return () => {};
  }
  const colRef = collection(db, COLLECTION_CYCLE_RESETS_COLLECTION);
  const q = query(colRef, where('companyId', '==', cid), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CollectionCycleResetRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as CollectionCycleResetRecord;
        if (!matchesCompany(data, cid)) return;
        list.push({ ...data, id: docSnap.id });
      });
      list.sort((a, b) => (b.resetAt || '').localeCompare(a.resetAt || ''));
      onUpdate(list);
    },
    (error) => {
      console.error('Firestore collection_cycle_resets onSnapshot error:', error);
      handleFirestoreError(error, OperationType.LIST, COLLECTION_CYCLE_RESETS_COLLECTION);
    }
  );
}

export async function resetCollectionCycleInFirebase(params: {
  category: CollectionCategory;
  totalAmount: number;
  recordsCount: number;
  periodStartAt?: string;
  resetBy: string;
  note?: string;
}): Promise<CollectionCycleResetRecord> {
  const docId = scopedSettingsDocId(COLLECTION_CYCLES_DOC_ID);
  const nowIso = new Date().toISOString();
  const safeId = sanitizeRecordId(
    `cyc_${params.category}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
  );
  const safeResetBy = (params.resetBy || 'المدير').trim().slice(0, 120) || 'المدير';
  const safeNote = params.note ? params.note.trim().slice(0, 400) : '';

  const resetRecord: CollectionCycleResetRecord = withCompanyId({
    id: safeId,
    category: params.category,
    totalAmount: Math.min(1000000000, Math.max(0, Math.round(params.totalAmount))),
    recordsCount: Math.min(100000, Math.max(0, Math.round(params.recordsCount))),
    resetAt: nowIso.slice(0, 50),
    resetBy: safeResetBy,
  });
  if (params.periodStartAt) {
    resetRecord.periodStartAt = params.periodStartAt.slice(0, 50);
  }
  if (safeNote) {
    resetRecord.note = safeNote;
  }

  const settingsPatch: Partial<CollectionCycleSettings> = {
    updatedAt: nowIso,
  };
  if (params.category === 'installation') {
    settingsPatch.installationResetAt = nowIso;
    settingsPatch.installationResetBy = safeResetBy;
  } else if (params.category === 'delivery') {
    settingsPatch.deliveryResetAt = nowIso;
    settingsPatch.deliveryResetBy = safeResetBy;
  } else {
    settingsPatch.otherResetAt = nowIso;
    settingsPatch.otherResetBy = safeResetBy;
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTION_CYCLE_RESETS_COLLECTION, safeId), resetRecord);
    batch.set(doc(db, SETTINGS_COLLECTION, docId), settingsPatch, { merge: true });
    await batch.commit();
    return resetRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTION_CYCLE_RESETS_COLLECTION}/${safeId}`);
    throw error;
  }
}

// ============================================================================
// Multi-Company Tenant Management (Owner Dashboard)
// ============================================================================

const COMPANIES_COLLECTION = 'companies';

const TENANT_COLLECTIONS_FOR_MIGRATION = [
  TASKS_COLLECTION,
  DEDUCTIONS_COLLECTION,
  MATERIALS_COLLECTION,
  TECH_INVENTORY_COLLECTION,
  MATERIAL_USAGES_COLLECTION,
  MATERIAL_TRANSFERS_COLLECTION,
  TECH_LOCATIONS_COLLECTION,
  MATERIAL_REQUESTS_COLLECTION,
  QUIZ_ATTEMPTS_COLLECTION,
  WEEKLY_WINNERS_COLLECTION,
  ACTIVATIONS_COLLECTION,
  ACTIVATION_OUTLET_SETTLEMENTS_COLLECTION,
  COLLECTION_RECORDS_COLLECTION,
  COLLECTION_CYCLE_RESETS_COLLECTION,
];

export function subscribeToCompanies(
  onUpdate: (companies: CompanyRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = collection(db, COMPANIES_COLLECTION);
  const q = query(colRef, limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CompanyRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as CompanyRecord;
        list.push({ ...data, id: docSnap.id });
      });
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(list);
    },
    (error) => {
      console.error('Firestore companies onSnapshot error:', error);
      if (onError) onError(error);
    }
  );
}

export function subscribeToCompany(
  companyId: string,
  onUpdate: (company: CompanyRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanId = (companyId || '').trim();
  if (!cleanId) {
    onUpdate(null);
    return () => {};
  }
  const docRef = doc(db, COMPANIES_COLLECTION, cleanId);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate({ ...(snapshot.data() as CompanyRecord), id: snapshot.id });
    },
    (error) => {
      console.warn('Could not subscribe to company doc:', cleanId, error);
      if (onError) onError(error);
    }
  );
}

export async function promoteUserToOwnerInFirebase(userId: string): Promise<void> {
  if (!userId) return;
  try {
    await updateDoc(doc(db, USERS_COLLECTION, userId), {
      role: 'owner',
      companyId: deleteField(),
      companyName: deleteField(),
    });
  } catch (error) {
    console.warn('Could not promote legacy manager to owner:', error);
  }
}

export async function createCompanyWithManagerInFirebase(params: {
  companyName: string;
  managerFullName: string;
  managerUsername: string;
  managerPassword: string;
  managerPhone: string;
  subscriptionPlan: SubscriptionPlanId;
  maxEmployees?: number | null;
  isTrial?: boolean;
  createdBy: string;
}): Promise<{ company: CompanyRecord; manager: User }> {
  const now = new Date();
  const nowIso = now.toISOString();
  const stamp = Date.now();
  const rand = Math.random().toString(36).slice(2, 6);
  const companyId = `comp_${stamp}_${rand}`;
  const managerId = `mgr_${stamp}_${rand}`;
  const cleanCompanyName = params.companyName.trim().slice(0, 120);
  const cleanFullName = params.managerFullName.trim().slice(0, 120);
  const cleanUsername = params.managerUsername.trim().toLowerCase().slice(0, 80);
  const cleanPassword = params.managerPassword.trim().slice(0, 120);
  const cleanPhone = params.managerPhone.trim().slice(0, 40);
  const expiresAt = calculateSubscriptionExpiry(params.subscriptionPlan, now);
  const cleanMaxEmployees =
    typeof params.maxEmployees === 'number' && Number.isFinite(params.maxEmployees) && params.maxEmployees > 0
      ? Math.min(10000, Math.floor(params.maxEmployees))
      : null;

  const company: CompanyRecord = {
    id: companyId,
    name: cleanCompanyName,
    managerId,
    managerName: cleanFullName,
    subscriptionPlan: params.subscriptionPlan,
    subscriptionStartedAt: nowIso,
    subscriptionExpiresAt: expiresAt,
    isActive: true,
    maxEmployees: cleanMaxEmployees,
    ...(params.isTrial ? { isTrial: true } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: params.createdBy.trim().slice(0, 120),
    disabledAt: null,
    disabledBy: '',
  };

  const manager: User = {
    id: managerId,
    username: cleanUsername,
    password: cleanPassword,
    fullName: cleanFullName,
    role: 'manager',
    phone: cleanPhone || '—',
    specialty: 'مدير الشركة',
    status: 'available',
    isActive: true,
    disabledAt: null,
    disabledBy: '',
    companyId,
    companyName: cleanCompanyName,
    credentialsUpdatedAt: nowIso,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, COMPANIES_COLLECTION, companyId), company);
    batch.set(doc(db, USERS_COLLECTION, managerId), manager);
    await batch.commit();
    return { company, manager };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COMPANIES_COLLECTION}/${companyId}`);
    throw error;
  }
}

export async function updateCompanyNameInFirebase(params: {
  companyId: string;
  companyName: string;
  managerId?: string;
  managerName?: string;
}): Promise<void> {
  const cleanId = params.companyId.trim();
  const cleanName = params.companyName.trim().slice(0, 120);
  if (!cleanId) return;

  const nowIso = new Date().toISOString();
  try {
    const usersSnap = await getDocs(
      query(collection(db, USERS_COLLECTION), where('companyId', '==', cleanId))
    );
    const batch = writeBatch(db);
    const companyPatch: Record<string, unknown> = {
      name: cleanName,
      updatedAt: nowIso,
    };
    if (params.managerName) {
      companyPatch.managerName = params.managerName.trim().slice(0, 120);
    }
    batch.update(doc(db, COMPANIES_COLLECTION, cleanId), companyPatch);

    usersSnap.forEach((docSnap) => {
      batch.update(doc(db, USERS_COLLECTION, docSnap.id), { companyName: cleanName });
    });
    if (params.managerId && !usersSnap.docs.some((d) => d.id === params.managerId)) {
      batch.update(doc(db, USERS_COLLECTION, params.managerId), { companyName: cleanName });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COMPANIES_COLLECTION}/${cleanId}`);
    throw error;
  }
}

export async function updateCompanyMaxEmployeesInFirebase(params: {
  companyId: string;
  maxEmployees: number | null;
}): Promise<void> {
  const cleanId = params.companyId.trim();
  if (!cleanId) return;
  const cleanMax =
    typeof params.maxEmployees === 'number' && Number.isFinite(params.maxEmployees) && params.maxEmployees > 0
      ? Math.min(10000, Math.floor(params.maxEmployees))
      : null;
  try {
    await updateDoc(doc(db, COMPANIES_COLLECTION, cleanId), {
      maxEmployees: cleanMax,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COMPANIES_COLLECTION}/${cleanId}`);
    throw error;
  }
}

export async function updateCompanyDisabledPagesInFirebase(params: {
  companyId: string;
  disabledPages: string[];
}): Promise<string[]> {
  const cleanId = params.companyId.trim();
  if (!cleanId) return [];
  const uniquePages = Array.from(
    new Set(
      params.disabledPages
        .map((p) => p.trim())
        .filter((p) => p.length > 0 && p !== 'technician_queue')
    )
  ).slice(0, 30);
  try {
    await updateDoc(doc(db, COMPANIES_COLLECTION, cleanId), {
      disabledPages: uniquePages,
      updatedAt: new Date().toISOString(),
    });
    return uniquePages;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COMPANIES_COLLECTION}/${cleanId}`);
    throw error;
  }
}

export async function updateCompanyUsernameExampleInFirebase(params: {
  companyId: string;
  usernameExample: string;
}): Promise<string> {
  const cleanId = params.companyId.trim();
  const cleanExample = params.usernameExample.trim().slice(0, 120);
  if (!cleanId) return '';
  try {
    await updateDoc(doc(db, COMPANIES_COLLECTION, cleanId), {
      usernameExample: cleanExample,
      updatedAt: new Date().toISOString(),
    });
    return cleanExample;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COMPANIES_COLLECTION}/${cleanId}`);
    throw error;
  }
}

export async function updateCompanySubscriptionInFirebase(params: {
  company: CompanyRecord;
  plan: SubscriptionPlanId;
  mode: 'extend' | 'reset';
}): Promise<{ subscriptionStartedAt: string; subscriptionExpiresAt: string }> {
  const now = new Date();
  const nowIso = now.toISOString();
  const currentExpMs = params.company.subscriptionExpiresAt
    ? new Date(params.company.subscriptionExpiresAt).getTime()
    : 0;
  const shouldExtend =
    params.mode === 'extend' && Number.isFinite(currentExpMs) && currentExpMs > now.getTime();
  const baseDate = shouldExtend ? new Date(currentExpMs) : now;
  const subscriptionStartedAt = shouldExtend ? params.company.subscriptionStartedAt : nowIso;
  const subscriptionExpiresAt = calculateSubscriptionExpiry(params.plan, baseDate);

  try {
    await updateDoc(doc(db, COMPANIES_COLLECTION, params.company.id), {
      subscriptionPlan: params.plan,
      subscriptionStartedAt,
      subscriptionExpiresAt,
      updatedAt: nowIso,
    });
    return { subscriptionStartedAt, subscriptionExpiresAt };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${COMPANIES_COLLECTION}/${params.company.id}`
    );
    throw error;
  }
}

export async function updateCompanyActiveStatusInFirebase(params: {
  companyId: string;
  managerId: string;
  isActive: boolean;
  actorName?: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const actor = params.isActive ? '' : (params.actorName || 'المالك').trim().slice(0, 120);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, COMPANIES_COLLECTION, params.companyId), {
      isActive: params.isActive,
      disabledAt: params.isActive ? null : nowIso,
      disabledBy: actor,
      updatedAt: nowIso,
    });
    if (params.managerId) {
      batch.update(doc(db, USERS_COLLECTION, params.managerId), {
        isActive: params.isActive,
        disabledAt: params.isActive ? null : nowIso,
        disabledBy: actor,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${COMPANIES_COLLECTION}/${params.companyId}`
    );
    throw error;
  }
}

export async function deleteCompanyAndUsersInFirebase(companyId: string): Promise<void> {
  const cleanId = (companyId || '').trim();
  if (!cleanId) return;

  try {
    const usersSnap = await getDocs(
      query(collection(db, USERS_COLLECTION), where('companyId', '==', cleanId))
    );
    const batch = writeBatch(db);
    batch.delete(doc(db, COMPANIES_COLLECTION, cleanId));
    usersSnap.forEach((docSnap) => {
      batch.delete(doc(db, USERS_COLLECTION, docSnap.id));
    });
    await batch.commit();

    // Clean up company settings docs (best-effort)
    const settingBases = [
      WHATSAPP_TEMPLATE_DOC_ID,
      FOLLOW_UP_WHATSAPP_TEMPLATE_DOC_ID,
      DEDUCTION_SETTINGS_DOC_ID,
      ACTIVATION_SETTINGS_DOC_ID,
      CARD_ORDER_SETTINGS_DOC_ID,
      COLLECTION_CYCLES_DOC_ID,
    ];
    await Promise.all(
      settingBases.map((base) =>
        deleteDoc(doc(db, SETTINGS_COLLECTION, scopedSettingsDocId(base, cleanId))).catch(() => {})
      )
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COMPANIES_COLLECTION}/${cleanId}`);
    throw error;
  }
}

export async function assignLegacyDataToCompanyInFirebase(params: {
  companyId: string;
  companyName: string;
}): Promise<{ usersMoved: number; recordsMoved: number }> {
  const cleanId = params.companyId.trim();
  const cleanName = params.companyName.trim().slice(0, 120);
  if (!cleanId) return { usersMoved: 0, recordsMoved: 0 };

  let usersMoved = 0;
  let recordsMoved = 0;

  // 1) Move unassigned non-owner users
  const usersSnap = await getDocs(collection(db, USERS_COLLECTION));
  const legacyUsers = usersSnap.docs.filter((d) => {
    const data = d.data() as Partial<User>;
    if (data.role === 'owner' || d.id === 'user_admin') return false;
    return !(data.companyId ?? '').trim();
  });

  for (let i = 0; i < legacyUsers.length; i += 400) {
    const chunk = legacyUsers.slice(i, i + 400);
    const batch = writeBatch(db);
    chunk.forEach((d) => {
      batch.update(doc(db, USERS_COLLECTION, d.id), {
        companyId: cleanId,
        companyName: cleanName,
      });
    });
    await batch.commit();
    usersMoved += chunk.length;
  }

  // 2) Move unassigned documents across all tenant collections
  for (const colName of TENANT_COLLECTIONS_FOR_MIGRATION) {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(500)));
      const legacyDocs = snap.docs.filter((d) => {
        const data = d.data() as { companyId?: string };
        return !(data.companyId ?? '').trim();
      });
      for (let i = 0; i < legacyDocs.length; i += 400) {
        const chunk = legacyDocs.slice(i, i + 400);
        const batch = writeBatch(db);
        chunk.forEach((d) => {
          batch.update(doc(db, colName, d.id), { companyId: cleanId });
        });
        await batch.commit();
        recordsMoved += chunk.length;
      }
    } catch (err) {
      console.warn(`Legacy migration skipped for ${colName}:`, err);
    }
  }

  // 3) Copy legacy un-scoped settings documents into the target company namespace
  const settingBases = [
    WHATSAPP_TEMPLATE_DOC_ID,
    FOLLOW_UP_WHATSAPP_TEMPLATE_DOC_ID,
    DEDUCTION_SETTINGS_DOC_ID,
    ACTIVATION_SETTINGS_DOC_ID,
    CARD_ORDER_SETTINGS_DOC_ID,
    COLLECTION_CYCLES_DOC_ID,
  ];
  for (const base of settingBases) {
    try {
      const legacySnap = await getDoc(doc(db, SETTINGS_COLLECTION, base));
      if (!legacySnap.exists()) continue;
      const scopedRef = doc(db, SETTINGS_COLLECTION, scopedSettingsDocId(base, cleanId));
      const scopedSnap = await getDoc(scopedRef);
      if (!scopedSnap.exists()) {
        await setDoc(scopedRef, legacySnap.data(), { merge: true });
        recordsMoved += 1;
      }
    } catch (err) {
      console.warn(`Legacy settings copy skipped for ${base}:`, err);
    }
  }

  return { usersMoved, recordsMoved };
}

const SUBSCRIPTION_PRICING_DOC_ID = 'platform_subscription_pricing';
const SUBSCRIPTION_PRICING_LOCAL_KEY = 'snaptask_subscription_pricing_v1';

export const DEFAULT_SUBSCRIPTION_PRICING: SubscriptionPricingSettings = {
  prices: {},
  currency: 'د.ع',
  contactPhone: '',
};

function normalizeSubscriptionPricing(
  raw?: Partial<SubscriptionPricingSettings> | null
): SubscriptionPricingSettings {
  const rawPrices = raw?.prices && typeof raw.prices === 'object' ? raw.prices : {};
  const normalizedPrices: Partial<Record<SubscriptionPlanId, number | null>> = {};
  const planKeys: SubscriptionPlanId[] = ['1w', '1m', '6m', '1y', '3y'];
  for (const key of planKeys) {
    const val = rawPrices[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      normalizedPrices[key] = val;
    } else if (typeof val === 'string' && String(val).trim() !== '') {
      const parsed = Number(String(val).replace(/,/g, '').trim());
      normalizedPrices[key] = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } else {
      normalizedPrices[key] = null;
    }
  }
  return {
    prices: normalizedPrices,
    currency: (raw?.currency || '').trim() || 'د.ع',
    contactPhone: (raw?.contactPhone || '').trim(),
    pricesUpdatedAt: raw?.pricesUpdatedAt,
    pricesUpdatedBy: raw?.pricesUpdatedBy,
    contactUpdatedAt: raw?.contactUpdatedAt,
    contactUpdatedBy: raw?.contactUpdatedBy,
  };
}

export function subscribeToSubscriptionPricing(
  onUpdate: (settings: SubscriptionPricingSettings) => void
): Unsubscribe {
  try {
    const cached = localStorage.getItem(SUBSCRIPTION_PRICING_LOCAL_KEY);
    if (cached) {
      onUpdate(normalizeSubscriptionPricing(JSON.parse(cached) as Partial<SubscriptionPricingSettings>));
    }
  } catch {
    // Ignore local cache parse errors
  }

  const docRef = doc(db, SETTINGS_COLLECTION, SUBSCRIPTION_PRICING_DOC_ID);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const normalized = normalizeSubscriptionPricing(
          snapshot.data() as Partial<SubscriptionPricingSettings>
        );
        try {
          localStorage.setItem(SUBSCRIPTION_PRICING_LOCAL_KEY, JSON.stringify(normalized));
        } catch {
          // Ignore storage errors
        }
        onUpdate(normalized);
      } else {
        onUpdate(DEFAULT_SUBSCRIPTION_PRICING);
      }
    },
    (error) => {
      console.warn('Could not subscribe to subscription pricing settings:', error);
    }
  );
}

export async function saveSubscriptionPricesToFirebase(params: {
  prices: Partial<Record<SubscriptionPlanId, number | null>>;
  currency: string;
  contactPhone: string;
  updatedBy: string;
}): Promise<void> {
  const cleanCurrency = params.currency.trim() || 'د.ع';
  const cleanPhone = params.contactPhone.trim();
  const cleanUpdatedBy = params.updatedBy.trim() || 'المالك';
  const nowIso = new Date().toISOString();
  const normalizedPrices: Partial<Record<SubscriptionPlanId, number | null>> = {};
  const planKeys: SubscriptionPlanId[] = ['1w', '1m', '6m', '1y', '3y'];
  for (const key of planKeys) {
    const val = params.prices[key];
    normalizedPrices[key] =
      typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
  }
  const payload = {
    prices: normalizedPrices,
    currency: cleanCurrency,
    contactPhone: cleanPhone,
    pricesUpdatedAt: nowIso,
    pricesUpdatedBy: cleanUpdatedBy,
    contactUpdatedAt: nowIso,
    contactUpdatedBy: cleanUpdatedBy,
  };
  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, SUBSCRIPTION_PRICING_DOC_ID), payload, {
      merge: true,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `${SETTINGS_COLLECTION}/${SUBSCRIPTION_PRICING_DOC_ID}`
    );
    throw error;
  }
}










