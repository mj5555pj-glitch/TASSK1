import {
  AllowedTaskType,
  DeductionSettings,
  MaintenanceTask,
  TASK_TYPES,
  TaskTypeDeductionRule,
} from '../types';

const DEFAULT_BASE_RULE: TaskTypeDeductionRule = {
  acceptDelayMinutes: 15,
  acceptDelayDeduction: 5000,
  completionDelayMinutes: 60,
  completionDelayDeduction: 10000,
};

export function sanitizeRuleNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

export function buildDefaultPerTaskTypeRules(
  base: TaskTypeDeductionRule = DEFAULT_BASE_RULE
): Record<AllowedTaskType, TaskTypeDeductionRule> {
  const result = {} as Record<AllowedTaskType, TaskTypeDeductionRule>;
  for (const t of TASK_TYPES) {
    result[t.id] = {
      acceptDelayMinutes: sanitizeRuleNumber(base.acceptDelayMinutes, DEFAULT_BASE_RULE.acceptDelayMinutes),
      acceptDelayDeduction: sanitizeRuleNumber(base.acceptDelayDeduction, DEFAULT_BASE_RULE.acceptDelayDeduction),
      completionDelayMinutes: sanitizeRuleNumber(base.completionDelayMinutes, DEFAULT_BASE_RULE.completionDelayMinutes),
      completionDelayDeduction: sanitizeRuleNumber(base.completionDelayDeduction, DEFAULT_BASE_RULE.completionDelayDeduction),
    };
  }
  return result;
}

export const DEFAULT_DEDUCTION_SETTINGS: DeductionSettings = {
  enabled: true,
  unitLabel: 'د.ع',
  acceptDelayMinutes: DEFAULT_BASE_RULE.acceptDelayMinutes,
  acceptDelayDeduction: DEFAULT_BASE_RULE.acceptDelayDeduction,
  completionDelayMinutes: DEFAULT_BASE_RULE.completionDelayMinutes,
  completionDelayDeduction: DEFAULT_BASE_RULE.completionDelayDeduction,
  perTaskType: buildDefaultPerTaskTypeRules(DEFAULT_BASE_RULE),
};

export function normalizeDeductionSettings(
  raw?: Partial<DeductionSettings> | null
): DeductionSettings {
  const fallbackBase: TaskTypeDeductionRule = {
    acceptDelayMinutes: sanitizeRuleNumber(raw?.acceptDelayMinutes, DEFAULT_BASE_RULE.acceptDelayMinutes),
    acceptDelayDeduction: sanitizeRuleNumber(raw?.acceptDelayDeduction, DEFAULT_BASE_RULE.acceptDelayDeduction),
    completionDelayMinutes: sanitizeRuleNumber(raw?.completionDelayMinutes, DEFAULT_BASE_RULE.completionDelayMinutes),
    completionDelayDeduction: sanitizeRuleNumber(raw?.completionDelayDeduction, DEFAULT_BASE_RULE.completionDelayDeduction),
  };

  const perTaskType = {} as Record<AllowedTaskType, TaskTypeDeductionRule>;
  for (const t of TASK_TYPES) {
    const entry = raw?.perTaskType?.[t.id];
    perTaskType[t.id] = {
      acceptDelayMinutes: sanitizeRuleNumber(entry?.acceptDelayMinutes, fallbackBase.acceptDelayMinutes),
      acceptDelayDeduction: sanitizeRuleNumber(entry?.acceptDelayDeduction, fallbackBase.acceptDelayDeduction),
      completionDelayMinutes: sanitizeRuleNumber(entry?.completionDelayMinutes, fallbackBase.completionDelayMinutes),
      completionDelayDeduction: sanitizeRuleNumber(entry?.completionDelayDeduction, fallbackBase.completionDelayDeduction),
    };
  }

  return {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_DEDUCTION_SETTINGS.enabled,
    unitLabel:
      typeof raw?.unitLabel === 'string' && raw.unitLabel.trim()
        ? raw.unitLabel.trim().slice(0, 30)
        : DEFAULT_DEDUCTION_SETTINGS.unitLabel,
    acceptDelayMinutes: fallbackBase.acceptDelayMinutes,
    acceptDelayDeduction: fallbackBase.acceptDelayDeduction,
    completionDelayMinutes: fallbackBase.completionDelayMinutes,
    completionDelayDeduction: fallbackBase.completionDelayDeduction,
    perTaskType,
    ...(raw?.updatedAt ? { updatedAt: raw.updatedAt } : {}),
    ...(raw?.updatedBy ? { updatedBy: raw.updatedBy } : {}),
  };
}

export function getDeductionRuleForTaskType(
  settings: DeductionSettings | undefined | null,
  taskType?: AllowedTaskType | string
): TaskTypeDeductionRule {
  const safe = settings || DEFAULT_DEDUCTION_SETTINGS;
  const fallbackBase: TaskTypeDeductionRule = {
    acceptDelayMinutes: sanitizeRuleNumber(safe.acceptDelayMinutes, DEFAULT_BASE_RULE.acceptDelayMinutes),
    acceptDelayDeduction: sanitizeRuleNumber(safe.acceptDelayDeduction, DEFAULT_BASE_RULE.acceptDelayDeduction),
    completionDelayMinutes: sanitizeRuleNumber(safe.completionDelayMinutes, DEFAULT_BASE_RULE.completionDelayMinutes),
    completionDelayDeduction: sanitizeRuleNumber(safe.completionDelayDeduction, DEFAULT_BASE_RULE.completionDelayDeduction),
  };

  if (taskType && safe.perTaskType) {
    const entry = safe.perTaskType[taskType as AllowedTaskType];
    if (entry) {
      return {
        acceptDelayMinutes: sanitizeRuleNumber(entry.acceptDelayMinutes, fallbackBase.acceptDelayMinutes),
        acceptDelayDeduction: sanitizeRuleNumber(entry.acceptDelayDeduction, fallbackBase.acceptDelayDeduction),
        completionDelayMinutes: sanitizeRuleNumber(entry.completionDelayMinutes, fallbackBase.completionDelayMinutes),
        completionDelayDeduction: sanitizeRuleNumber(entry.completionDelayDeduction, fallbackBase.completionDelayDeduction),
      };
    }
  }

  return fallbackBase;
}

export function formatDeductionAmount(amount: number, unitLabel: string = 'د.ع'): string {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const formattedNumber = safeAmount.toLocaleString('en-US', {
    maximumFractionDigits: 2,
  });
  if (unitLabel === '%') {
    return `${formattedNumber}%`;
  }
  return `${formattedNumber} ${unitLabel}`;
}

/**
 * Determines whether a task is secondary/exempt from delay deductions because
 * the same employee already had an earlier active (non-completed) task when this
 * task was assigned/dispatched to them ("يُطبق على المهمة الأولى فقط ولا يطبق على المهام الثانية").
 */
export function isTaskSecondaryOrExempt(
  task: MaintenanceTask,
  allTasks: MaintenanceTask[]
): boolean {
  if (task.deductionExempt) return true;
  if (!task.assignedToId || task.assignedToId === 'all') return false;

  const taskCreatedMs = new Date(task.createdAt).getTime();
  if (isNaN(taskCreatedMs)) return false;

  return allTasks.some((other) => {
    if (other.id === task.id) return false;
    if (other.assignedToId !== task.assignedToId) return false;

    const otherCreatedMs = new Date(other.createdAt).getTime();
    if (isNaN(otherCreatedMs)) return false;

    // Earlier task (or same timestamp with lexicographically smaller ID)
    const isEarlier =
      otherCreatedMs < taskCreatedMs ||
      (otherCreatedMs === taskCreatedMs && other.id < task.id);

    if (!isEarlier) return false;

    // Was the earlier task still active (neither completed nor rejected/closed) when this task was created?
    if (other.status === 'rejected' || other.rejectedAt) {
      const otherRejectedMs = other.rejectedAt ? new Date(other.rejectedAt).getTime() : NaN;
      return !isNaN(otherRejectedMs) && otherRejectedMs > taskCreatedMs;
    }
    if (!other.completedAt) return true;
    const otherCompletedMs = new Date(other.completedAt).getTime();
    return !isNaN(otherCompletedMs) && otherCompletedMs > taskCreatedMs;
  });
}

/**
 * Calculates total active working seconds (excluding paused, suspended & rejected periods).
 */
export function getActiveTaskWorkingSeconds(
  task: MaintenanceTask,
  referenceTimeMs: number = Date.now()
): number {
  if (task.status === 'completed' && typeof task.durationSeconds === 'number') {
    return Math.max(0, task.durationSeconds);
  }
  if (!task.acceptedAt) return 0;

  if (task.status === 'paused' || task.status === 'suspended' || task.status === 'rejected') {
    return Math.max(0, task.accumulatedSeconds || 0);
  }

  const activeStartIso = task.resumedAt || task.acceptedAt;
  const startMs = new Date(activeStartIso).getTime();
  const segmentSeconds = isNaN(startMs)
    ? 0
    : Math.max(0, Math.floor((referenceTimeMs - startMs) / 1000));

  return Math.max(0, (task.accumulatedSeconds || 0) + segmentSeconds);
}

export function getDeductionReasonLabel(reason: 'accept_delay' | 'completion_delay'): string {
  return reason === 'accept_delay' ? 'تأخير قبول المهمة' : 'تأخير إنجاز المهمة';
}
