import { MaintenanceTask, User, UserRole } from '../types';

export interface DispatchSourceInfo {
  fromBoard: boolean;
  senderRole: UserRole;
  senderName: string;
  label: string;
  badgeClass: string;
}

/**
 * Infers whether an existing task originated from the Ready Tasks Board (`لوحة المهام`),
 * including older tasks created before `dispatchedFromBoard` was persisted:
 * direct dispatches write `createdAt` at the exact millisecond of `tsk_<ms>_...`,
 * whereas board-dispatched tasks overwrite `createdAt` later when dispatched.
 */
export function inferTaskDispatchedFromBoard(task: MaintenanceTask): boolean {
  if (task.dispatchedFromBoard) return true;
  if (task.status === 'ready') return false;
  if (task.resentCount && task.resentCount > 0) return false;

  const parts = (task.id || '').split('_');
  const idTs = parts.length >= 2 ? Number(parts[1]) : NaN;
  const createdTs = Date.parse(task.createdAt || '');
  if (
    Number.isFinite(idTs) &&
    idTs > 1_000_000_000_000 &&
    Number.isFinite(createdTs) &&
    createdTs - idTs >= 5000
  ) {
    return true;
  }

  return false;
}

export function resolveLocationActorUser(
  task: MaintenanceTask,
  allUsers: User[] = []
): User | undefined {
  if (task.dispatchLocation?.actorId) {
    const byId = allUsers.find((u) => u.id === task.dispatchLocation?.actorId);
    if (byId) return byId;
  }
  if (task.dispatchLocation?.actorName) {
    const cleanName = task.dispatchLocation.actorName.trim();
    const byName = allUsers.find(
      (u) =>
        u.fullName?.trim() === cleanName &&
        (u.role === 'manager' || u.role === 'supervisor')
    );
    if (byName) return byName;
  }
  return undefined;
}

/**
 * Returns older board-originated tasks where no dispatcher identity or supervisor
 * dispatch location was captured at the time of dispatch.
 */
export function getLegacyUnattributedBoardTasks(
  tasks: MaintenanceTask[],
  allUsers: User[] = []
): MaintenanceTask[] {
  return tasks.filter((t) => {
    if (t.status === 'ready') return false;
    if (!inferTaskDispatchedFromBoard(t)) return false;
    if (t.dispatchedByRole || t.dispatchedById || t.dispatchedBy?.trim()) {
      return false;
    }
    const locActor = resolveLocationActorUser(t, allUsers);
    if (locActor && (locActor.role === 'supervisor' || locActor.role === 'manager')) {
      return false;
    }
    if (t.dispatchLocation?.actorId || t.dispatchLocation?.actorName?.trim()) {
      return false;
    }
    return true;
  });
}

export function getTaskDispatchSourceInfo(
  task: MaintenanceTask,
  allUsers: User[] = []
): DispatchSourceInfo {
  const fromBoard = inferTaskDispatchedFromBoard(task);

  const dispatchedUserById = task.dispatchedById
    ? allUsers.find((u) => u.id === task.dispatchedById)
    : undefined;

  const locationActorUser = resolveLocationActorUser(task, allUsers);

  const explicitSenderName = task.dispatchedBy?.trim();
  const locActorName =
    locationActorUser?.fullName?.trim() ||
    task.dispatchLocation?.actorName?.trim();

  const senderName =
    explicitSenderName ||
    (locationActorUser?.role === 'supervisor' ? locActorName : '') ||
    task.createdBy?.trim() ||
    locActorName ||
    'المدير';

  let senderRole: UserRole | undefined =
    task.dispatchedByRole || dispatchedUserById?.role;

  if (!senderRole && !explicitSenderName && locationActorUser?.role === 'supervisor') {
    senderRole = 'supervisor';
  }

  if (!senderRole && senderName) {
    const matchedByName = allUsers.find(
      (u) =>
        u.fullName?.trim() === senderName &&
        (u.role === 'manager' || u.role === 'supervisor')
    );
    if (matchedByName) {
      senderRole = matchedByName.role;
    }
  }

  if (!senderRole && !fromBoard && task.createdByRole) {
    senderRole = task.createdByRole;
  }

  const resolvedRole: UserRole = senderRole || 'manager';

  if (resolvedRole === 'supervisor') {
    return {
      fromBoard,
      senderRole: 'supervisor',
      senderName,
      label: 'مسؤول الصيانات',
      badgeClass:
        'bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-200 dark:border-violet-500/30',
    };
  }

  return {
    fromBoard,
    senderRole: 'manager',
    senderName,
    label: 'المدير',
    badgeClass:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-500/30',
  };
}
