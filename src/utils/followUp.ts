import { FollowUpReviewStatus, MaintenanceTask, TaskStatus } from '../types';

/**
 * Resolves the latest technician-driven action status on a task.
 * Returns null if no technician has acted on the task yet (ready/pending).
 */
export function resolveFollowUpTaskAction(task: MaintenanceTask): TaskStatus | null {
  if (task.status === 'ready') return null;
  if (task.status === 'completed' || !!task.completedAt) return 'completed';
  if (task.status === 'rejected' || !!task.rejectedAt) return 'rejected';
  if (task.status === 'suspended' || !!task.suspendedAt) return 'suspended';
  if (task.status === 'paused' || !!task.pausedAt) return 'paused';
  // In-progress tasks (including tasks returned by Follow-Up) stay hidden until completed
  return null;
}

export function hasTechnicianAction(task: MaintenanceTask): boolean {
  return resolveFollowUpTaskAction(task) !== null;
}

export function getFollowUpActionLabel(status: TaskStatus): string {
  switch (status) {
    case 'completed':
      return 'مكتملة';
    case 'rejected':
      return 'مرفوضة / مغلقة';
    case 'suspended':
      return 'معلقة';
    case 'paused':
      return 'متوقفة مؤقتاً';
    case 'in_progress':
      return 'قيد التنفيذ';
    case 'pending':
      return 'بانتظار القبول';
    default:
      return 'جاهزة';
  }
}

/**
 * Computes the effective follow-up review status for the task's CURRENT technician action.
 * If the task was previously reviewed on a different action (e.g., suspended -> completed),
 * it automatically re-enters 'pending_review'.
 */
export function getEffectiveFollowUpStatus(task: MaintenanceTask): FollowUpReviewStatus {
  const currentAction = resolveFollowUpTaskAction(task);
  if (task.returnedByFollowUp && task.status === 'in_progress') {
    return 'rejected';
  }
  if (!task.followUpStatus || task.followUpStatus === 'pending_review') {
    return 'pending_review';
  }
  if (task.followUpActionSnapshot && currentAction && task.followUpActionSnapshot !== currentAction) {
    return 'pending_review';
  }
  return task.followUpStatus;
}

export function isTaskPendingFollowUpReview(task: MaintenanceTask): boolean {
  return hasTechnicianAction(task) && getEffectiveFollowUpStatus(task) === 'pending_review';
}

export function getFollowUpPendingCount(tasks: MaintenanceTask[]): number {
  return tasks.reduce((count, task) => count + (isTaskPendingFollowUpReview(task) ? 1 : 0), 0);
}

export function getFollowUpActionTimestamp(task: MaintenanceTask): string | null {
  const action = resolveFollowUpTaskAction(task);
  switch (action) {
    case 'completed':
      return task.completedAt || task.createdAt;
    case 'rejected':
      return task.rejectedAt || task.createdAt;
    case 'suspended':
      return task.suspendedAt || task.createdAt;
    case 'paused':
      return task.pausedAt || task.createdAt;
    case 'in_progress':
      return task.resumedAt || task.acceptedAt || task.createdAt;
    default:
      return null;
  }
}

export function getFollowUpTechnicianNote(task: MaintenanceTask): { label: string; text: string } | null {
  const action = resolveFollowUpTaskAction(task);
  if (action === 'completed' && task.completionNotes?.trim()) {
    return { label: 'ملاحظات الإنجاز', text: task.completionNotes.trim() };
  }
  if (action === 'rejected' && task.rejectReason?.trim()) {
    return { label: 'سبب الرفض / الإغلاق', text: task.rejectReason.trim() };
  }
  if (action === 'suspended' && task.suspendReason?.trim()) {
    return { label: 'سبب التعليق', text: task.suspendReason.trim() };
  }
  if (action === 'paused' && task.pauseReason?.trim()) {
    return { label: 'سبب التوقف المؤقت', text: task.pauseReason.trim() };
  }
  return null;
}
