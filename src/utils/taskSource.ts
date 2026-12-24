import { MaintenanceTask, SupervisorType, User, UserRole } from '../types';
import { getSupervisorType } from './permissions';

export type DispatchSourceCategory =
  | 'manager'
  | 'maintenance_supervisor'
  | 'accounts_supervisor'
  | 'follow_up';

export interface DispatchSourceInfo {
  fromBoard: boolean;
  senderRole: UserRole;
  senderCategory: DispatchSourceCategory;
  supervisorType?: SupervisorType;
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
        (u.role === 'manager' || u.role === 'supervisor' || u.role === 'follow_up')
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

  const matchedByName = senderName
    ? allUsers.find(
        (u) =>
          u.fullName?.trim() === senderName &&
          (u.role === 'manager' || u.role === 'supervisor' || u.role === 'follow_up')
      )
    : undefined;

  const matchedSenderUser =
    dispatchedUserById ||
    (!explicitSenderName && locationActorUser?.role === 'supervisor'
      ? locationActorUser
      : undefined) ||
    matchedByName;

  let senderRole: UserRole | undefined =
    task.dispatchedByRole || dispatchedUserById?.role;

  if (!senderRole && !explicitSenderName && locationActorUser?.role === 'supervisor') {
    senderRole = 'supervisor';
  }

  if (!senderRole && matchedByName) {
    senderRole = matchedByName.role;
  }

  if (!senderRole && !fromBoard && task.createdByRole) {
    senderRole = task.createdByRole;
  }

  const resolvedRole: UserRole = senderRole || 'manager';

  if (resolvedRole === 'supervisor') {
    const supType: SupervisorType = getSupervisorType(matchedSenderUser);
    if (supType === 'accounts') {
      return {
        fromBoard,
        senderRole: 'supervisor',
        senderCategory: 'accounts_supervisor',
        supervisorType: 'accounts',
        senderName,
        label: 'مسؤول الحسابات',
        badgeClass:
          'bg-teal-50 dark:bg-teal-500/15 text-teal-800 dark:text-teal-200 border-teal-200 dark:border-teal-500/30',
      };
    }

    return {
      fromBoard,
      senderRole: 'supervisor',
      senderCategory: 'maintenance_supervisor',
      supervisorType: 'maintenance',
      senderName,
      label: 'مسؤول الصيانات',
      badgeClass:
        'bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-200 dark:border-violet-500/30',
    };
  }

  if (resolvedRole === 'follow_up') {
    return {
      fromBoard,
      senderRole: 'follow_up',
      senderCategory: 'follow_up',
      senderName,
      label: 'قسم المتابعة',
      badgeClass:
        'bg-cyan-50 dark:bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border-cyan-200 dark:border-cyan-500/30',
    };
  }

  return {
    fromBoard,
    senderRole: 'manager',
    senderCategory: 'manager',
    senderName,
    label: 'المدير',
    badgeClass:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-500/30',
  };
}
