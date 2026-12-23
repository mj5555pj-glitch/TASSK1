import { DeductionSettings, MaintenanceTask, User, WeeklyWinnerRecord } from '../types';
import {
  DEFAULT_DEDUCTION_SETTINGS,
  getActiveTaskWorkingSeconds,
  getDeductionRuleForTaskType,
} from './deductions';
import { calculateDurationSeconds, formatDurationArabic } from './time';

export type RatingTone = 'emerald' | 'blue' | 'indigo' | 'amber' | 'rose' | 'slate';

/**
 * الحد الأدنى لمدة إنجاز المهمة حتى تُحتسب في التقييم (5 دقائق = 300 ثانية).
 * المهام المقفولة بأقل من 5 دقائق لا تُحتسب كمهمة منجزة ولا تدخل في حساب وقت الإنجاز.
 */
export const MIN_EVALUATION_DURATION_SECONDS = 5 * 60; // 300 seconds

export interface EvaluationWeekWindow {
  weekStart: Date;
  weekEndExclusive: Date;
  weekEndDisplay: Date;
  weekLabel: string;
}

/**
 * يرجع حدود الأسبوع التقييمي الحالي: يبدأ كل يوم أحد الساعة 00:00 صباحاً وينتهي ليلة السبت.
 */
export function getCurrentEvaluationWeekWindow(
  referenceDate: Date = new Date()
): EvaluationWeekWindow {
  const weekStart = new Date(referenceDate);
  const dayOfWeek = weekStart.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - dayOfWeek);

  const weekEndExclusive = new Date(weekStart);
  weekEndExclusive.setDate(weekEndExclusive.getDate() + 7);

  const weekEndDisplay = new Date(weekStart);
  weekEndDisplay.setDate(weekEndDisplay.getDate() + 6);

  const fmt = (d: Date) =>
    d.toLocaleDateString('ar-EG', {
      day: 'numeric',
      month: 'short',
    });

  return {
    weekStart,
    weekEndExclusive,
    weekEndDisplay,
    weekLabel: `من الأحد ${fmt(weekStart)} إلى السبت ${fmt(weekEndDisplay)}`,
  };
}

export interface TechnicianEvaluation {
  technicianId: string;
  technicianName: string;
  specialty: string;
  completedCount: number;
  excludedUnder5MinCount: number;
  activeCount: number;
  rejectedCount: number;
  avgCompletionSeconds: number | null;
  avgCompletionFormatted: string;
  fastestSeconds: number | null;
  fastestFormatted: string;
  onTimeCount: number;
  onTimePercentage: number;
  targetCompletionMinutes: number;
  weekLabel: string;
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
    return { label: 'بلا مهام محتسبة هذا الأسبوع', tone: 'slate' };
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
  settings: DeductionSettings = DEFAULT_DEDUCTION_SETTINGS,
  referenceDate: Date = new Date()
): TechnicianEvaluation[] {
  const onlyTechs = technicians.filter((u) => u.role === 'technician');
  const targetMinutes = Math.max(
    10,
    settings?.completionDelayMinutes || DEFAULT_DEDUCTION_SETTINGS.completionDelayMinutes
  );
  const targetCompletionSeconds = targetMinutes * 60;

  const weekWindow = getCurrentEvaluationWeekWindow(referenceDate);
  const weekStartMs = weekWindow.weekStart.getTime();
  const weekEndMs = weekWindow.weekEndExclusive.getTime();

  const rawList = onlyTechs.map((tech) => {
    // فقط المهام المنجزة ضمن الأسبوع الحالي (من الأحد 00:00 إلى ما قبل الأحد القادم)
    const weekCompletedTasks = tasks.filter((t) => {
      if (t.assignedToId !== tech.id) return false;
      if (t.status !== 'completed' && !t.completedAt) return false;
      if (!t.completedAt) return false;
      const completedMs = new Date(t.completedAt).getTime();
      if (isNaN(completedMs)) return false;
      return completedMs >= weekStartMs && completedMs < weekEndMs;
    });

    // استبعاد أي مهمة أقفلها الفني بأقل من 5 دقائق (300 ثانية) من عدد المهام ومن وقت الإنجاز
    const validCompletedPairs = weekCompletedTasks
      .map((t) => ({ task: t, durationSecs: getCompletedTaskDurationSeconds(t) }))
      .filter((item) => item.durationSecs >= MIN_EVALUATION_DURATION_SECONDS);

    const excludedUnder5MinCount = weekCompletedTasks.length - validCompletedPairs.length;

    const rejectedCount = tasks.filter((t) => {
      if ((t.status !== 'rejected' && !t.rejectedAt) || t.completedAt) return false;
      if (t.rejectedById !== tech.id && t.assignedToId !== tech.id) return false;
      const refIso = t.rejectedAt || t.createdAt;
      const refMs = new Date(refIso).getTime();
      return !isNaN(refMs) && refMs >= weekStartMs && refMs < weekEndMs;
    }).length;

    const activeCount = tasks.filter(
      (t) =>
        t.assignedToId === tech.id &&
        !t.completedAt &&
        !t.rejectedAt &&
        t.status !== 'rejected' &&
        (t.status === 'in_progress' || t.status === 'paused' || t.status === 'suspended' || !!t.acceptedAt)
    ).length;

    const completedCount = validCompletedPairs.length;
    const durations = validCompletedPairs.map((item) => item.durationSecs);

    const avgCompletionSeconds =
      completedCount > 0
        ? Math.round(durations.reduce((sum, s) => sum + s, 0) / completedCount)
        : null;

    const fastestSeconds =
      completedCount > 0 ? Math.min(...durations) : null;

    const onTimeCount =
      completedCount > 0
        ? validCompletedPairs.filter((item) => {
            const ruleMins = getDeductionRuleForTaskType(settings, item.task.taskType).completionDelayMinutes;
            const limitSecs = (ruleMins > 0 ? ruleMins : targetMinutes) * 60;
            return item.durationSecs <= limitSecs;
          }).length
        : 0;

    const onTimePercentage =
      completedCount > 0 ? Math.round((onTimeCount / completedCount) * 100) : 0;

    return {
      tech,
      completedCount,
      excludedUnder5MinCount,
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
      excludedUnder5MinCount: item.excludedUnder5MinCount,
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
      weekLabel: weekWindow.weekLabel,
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
  settings: DeductionSettings = DEFAULT_DEDUCTION_SETTINGS,
  referenceDate: Date = new Date()
): { evaluation: TechnicianEvaluation; totalTechnicians: number } {
  const peerTechs = allTechnicians.some((u) => u.id === technician.id)
    ? allTechnicians
    : [...allTechnicians, technician];
  const allEvaluations = evaluateAllTechnicians(peerTechs, tasks, settings, referenceDate);
  const found = allEvaluations.find((e) => e.technicianId === technician.id);

  if (found) {
    return { evaluation: found, totalTechnicians: allEvaluations.length };
  }

  const single = evaluateAllTechnicians([technician], tasks, settings, referenceDate)[0];
  return { evaluation: single, totalTechnicians: Math.max(1, allEvaluations.length) };
}

/**
 * يرجع معرّف أسبوع التقييم الثابت بصيغة week_YYYY-MM-DD اعتماداً على تاريخ يوم الأحد بالتوقيت المحلي.
 */
export function getEvaluationWeekId(date: Date): string {
  const win = getCurrentEvaluationWeekWindow(date);
  const y = win.weekStart.getFullYear();
  const m = String(win.weekStart.getMonth() + 1).padStart(2, '0');
  const d = String(win.weekStart.getDate()).padStart(2, '0');
  return `week_${y}-${m}-${d}`;
}

/**
 * يرجع حدود الأسبوع التقييمي السابق المنتهي (الأحد الماضي إلى السبت الماضي).
 */
export function getPreviousEvaluationWeekWindow(
  referenceDate: Date = new Date()
): EvaluationWeekWindow {
  const current = getCurrentEvaluationWeekWindow(referenceDate);
  const prevRef = new Date(current.weekStart);
  prevRef.setDate(prevRef.getDate() - 1); // Saturday of the previous week
  return getCurrentEvaluationWeekWindow(prevRef);
}

/**
 * يجمع كل الأسابيع المنتهية (التي انتهى يوم سبتها ودخل الأحد الذي يليه) من قائمة المهام
 * بالإضافة إلى الأسبوع الماضي مباشرةً، مرتبة من الأقدم للأحدث لتسجيل الفائز بالمركز الأول.
 */
export function getCompletedWeeksFromTasks(
  tasks: MaintenanceTask[],
  referenceDate: Date = new Date()
): EvaluationWeekWindow[] {
  const currentWindow = getCurrentEvaluationWeekWindow(referenceDate);
  const currentStartMs = currentWindow.weekStart.getTime();
  const weekMap = new Map<string, EvaluationWeekWindow>();

  // تضمين الأسبوع الماضي دائماً لفحصه
  const prevWeek = getPreviousEvaluationWeekWindow(referenceDate);
  weekMap.set(getEvaluationWeekId(prevWeek.weekStart), prevWeek);

  for (const task of tasks) {
    if (task.status !== 'completed' && !task.completedAt) continue;
    if (!task.completedAt) continue;
    const completedDate = new Date(task.completedAt);
    if (isNaN(completedDate.getTime())) continue;
    if (completedDate.getTime() >= currentStartMs) continue;

    const win = getCurrentEvaluationWeekWindow(completedDate);
    if (win.weekEndExclusive.getTime() <= currentStartMs) {
      const id = getEvaluationWeekId(win.weekStart);
      if (!weekMap.has(id)) {
        weekMap.set(id, win);
      }
    }
  }

  return Array.from(weekMap.values()).sort(
    (a, b) => a.weekStart.getTime() - b.weekStart.getTime()
  );
}

export interface TechnicianFirstPlaceSummary {
  count: number;
  weeks: WeeklyWinnerRecord[];
}

/**
 * يحسب مجموع الأسابيع التي فاز بها كل فني بالمركز الأول وقائمة تلك الأسابيع مرتبة من الأحدث للأقدم.
 */
export function getFirstPlaceWinsByTechnician(
  winners: WeeklyWinnerRecord[]
): Record<string, TechnicianFirstPlaceSummary> {
  const sorted = [...winners].sort((a, b) => b.weekStartIso.localeCompare(a.weekStartIso));
  const map: Record<string, TechnicianFirstPlaceSummary> = {};

  for (const record of sorted) {
    if (!map[record.technicianId]) {
      map[record.technicianId] = { count: 0, weeks: [] };
    }
    map[record.technicianId].count += 1;
    map[record.technicianId].weeks.push(record);
  }

  return map;
}

