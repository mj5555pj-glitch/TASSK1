import { DeductionSettings, MaintenanceTask, User } from '../types';
import { DEFAULT_DEDUCTION_SETTINGS, getActiveTaskWorkingSeconds } from './deductions';
import { calculateDurationSeconds, formatDurationArabic } from './time';

export type RatingTone = 'emerald' | 'blue' | 'indigo' | 'amber' | 'rose' | 'slate';

export interface TechnicianEvaluation {
  technicianId: string;
  technicianName: string;
  specialty: string;
  completedCount: number;
  activeCount: number;
  rejectedCount: number;
  avgCompletionSeconds: number | null;
  avgCompletionFormatted: string;
  fastestSeconds: number | null;
  fastestFormatted: string;
  onTimeCount: number;
  onTimePercentage: number;
  targetCompletionMinutes: number;
  volumeScore: number; // 0 - 50
  speedScore: number; // 0 - 50
  totalScore: number; // 0 - 100
  stars: number; // 0.0 - 5.0
  ratingLabel: string;
  ratingTone: RatingTone;
  rank: number;
}

function getCompletedTaskDurationSeconds(task: MaintenanceTask): number {
  const working = getActiveTaskWorkingSeconds(task);
  if (working > 0) return working;

  if (task.acceptedAt && task.completedAt) {
    const acceptToDone = calculateDurationSeconds(task.acceptedAt, task.completedAt);
    if (acceptToDone > 0) return acceptToDone;
  }

  if (task.createdAt && task.completedAt) {
    const createToDone = calculateDurationSeconds(task.createdAt, task.completedAt);
    if (createToDone > 0) return createToDone;
  }

  return 0;
}

function getRatingTier(totalScore: number, completedCount: number): {
  label: string;
  tone: RatingTone;
} {
  if (completedCount === 0) {
    return { label: 'بلا مهام منجزة بعد', tone: 'slate' };
  }
  if (totalScore >= 90) {
    return { label: 'أداء ممتاز', tone: 'emerald' };
  }
  if (totalScore >= 75) {
    return { label: 'أداء جيد جداً', tone: 'blue' };
  }
  if (totalScore >= 60) {
    return { label: 'أداء جيد', tone: 'indigo' };
  }
  if (totalScore >= 40) {
    return { label: 'أداء مقبول', tone: 'amber' };
  }
  return { label: 'يحتاج تحسين', tone: 'rose' };
}

export function evaluateAllTechnicians(
  technicians: User[],
  tasks: MaintenanceTask[],
  settings: DeductionSettings = DEFAULT_DEDUCTION_SETTINGS
): TechnicianEvaluation[] {
  const onlyTechs = technicians.filter((u) => u.role === 'technician');
  const targetMinutes = Math.max(
    10,
    settings?.completionDelayMinutes || DEFAULT_DEDUCTION_SETTINGS.completionDelayMinutes
  );
  const targetCompletionSeconds = targetMinutes * 60;

  const rawList = onlyTechs.map((tech) => {
    const completedTasks = tasks.filter(
      (t) => t.assignedToId === tech.id && (t.status === 'completed' || !!t.completedAt)
    );
    const rejectedCount = tasks.filter(
      (t) =>
        (t.status === 'rejected' || !!t.rejectedAt) &&
        !t.completedAt &&
        (t.rejectedById === tech.id || t.assignedToId === tech.id)
    ).length;
    const activeCount = tasks.filter(
      (t) =>
        t.assignedToId === tech.id &&
        !t.completedAt &&
        !t.rejectedAt &&
        t.status !== 'rejected' &&
        (t.status === 'in_progress' || t.status === 'paused' || t.status === 'suspended' || !!t.acceptedAt)
    ).length;

    const completedCount = completedTasks.length;
    const durations = completedTasks.map(getCompletedTaskDurationSeconds);

    const avgCompletionSeconds =
      completedCount > 0
        ? Math.round(durations.reduce((sum, s) => sum + s, 0) / completedCount)
        : null;

    const fastestSeconds =
      completedCount > 0 ? Math.min(...durations) : null;

    const onTimeCount =
      completedCount > 0
        ? durations.filter((s) => s <= targetCompletionSeconds).length
        : 0;

    const onTimePercentage =
      completedCount > 0 ? Math.round((onTimeCount / completedCount) * 100) : 0;

    return {
      tech,
      completedCount,
      activeCount,
      rejectedCount,
      avgCompletionSeconds,
      fastestSeconds,
      onTimeCount,
      onTimePercentage,
    };
  });

  const maxCompleted = Math.max(0, ...rawList.map((item) => item.completedCount));

  const evaluated: TechnicianEvaluation[] = rawList.map((item) => {
    let volumeScore = 0;
    let speedScore = 0;

    if (item.completedCount > 0) {
      volumeScore = Math.round((item.completedCount / Math.max(1, maxCompleted)) * 50);

      const avgSecs = item.avgCompletionSeconds ?? targetCompletionSeconds;
      const halfTarget = targetCompletionSeconds * 0.5;

      if (avgSecs <= halfTarget) {
        speedScore = 50;
      } else if (avgSecs <= targetCompletionSeconds) {
        const ratio = (avgSecs - halfTarget) / Math.max(1, targetCompletionSeconds - halfTarget);
        speedScore = Math.round(50 - ratio * 10);
      } else {
        speedScore = Math.max(10, Math.round(40 * (targetCompletionSeconds / avgSecs)));
      }
    }

    const totalScore = item.completedCount > 0 ? Math.min(100, Math.max(0, volumeScore + speedScore)) : 0;
    const stars = item.completedCount > 0 ? Number(((totalScore / 100) * 5).toFixed(1)) : 0;
    const { label, tone } = getRatingTier(totalScore, item.completedCount);

    return {
      technicianId: item.tech.id,
      technicianName: item.tech.fullName,
      specialty: item.tech.specialty || 'صيانة شبكات',
      completedCount: item.completedCount,
      activeCount: item.activeCount,
      rejectedCount: item.rejectedCount,
      avgCompletionSeconds: item.avgCompletionSeconds,
      avgCompletionFormatted:
        item.avgCompletionSeconds !== null ? formatDurationArabic(item.avgCompletionSeconds) : '—',
      fastestSeconds: item.fastestSeconds,
      fastestFormatted:
        item.fastestSeconds !== null ? formatDurationArabic(item.fastestSeconds) : '—',
      onTimeCount: item.onTimeCount,
      onTimePercentage: item.onTimePercentage,
      targetCompletionMinutes: targetMinutes,
      volumeScore,
      speedScore,
      totalScore,
      stars,
      ratingLabel: label,
      ratingTone: tone,
      rank: 0,
    };
  });

  evaluated.sort((a, b) => {
    if ((a.completedCount > 0) !== (b.completedCount > 0)) {
      return b.completedCount > 0 ? 1 : -1;
    }
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.completedCount !== a.completedCount) return b.completedCount - a.completedCount;

    const aSpeed = a.avgCompletionSeconds ?? Number.MAX_SAFE_INTEGER;
    const bSpeed = b.avgCompletionSeconds ?? Number.MAX_SAFE_INTEGER;
    if (aSpeed !== bSpeed) return aSpeed - bSpeed;

    return a.technicianName.localeCompare(b.technicianName, 'ar');
  });

  return evaluated.map((ev, index) => ({
    ...ev,
    rank: index + 1,
  }));
}

export function evaluateSingleTechnician(
  technician: User,
  allTechnicians: User[],
  tasks: MaintenanceTask[],
  settings: DeductionSettings = DEFAULT_DEDUCTION_SETTINGS
): { evaluation: TechnicianEvaluation; totalTechnicians: number } {
  const peerTechs = allTechnicians.some((u) => u.id === technician.id)
    ? allTechnicians
    : [...allTechnicians, technician];
  const allEvaluations = evaluateAllTechnicians(peerTechs, tasks, settings);
  const found = allEvaluations.find((e) => e.technicianId === technician.id);

  if (found) {
    return { evaluation: found, totalTechnicians: allEvaluations.length };
  }

  const single = evaluateAllTechnicians([technician], tasks, settings)[0];
  return { evaluation: single, totalTechnicians: Math.max(1, allEvaluations.length) };
}
