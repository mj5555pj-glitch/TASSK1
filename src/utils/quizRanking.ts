import { QuizAttempt, User } from '../types';

export type QuizLeaderboardSort = 'best_points' | 'total_points' | 'best_percentage';

export interface TechnicianQuizRank {
  rank: number;
  technicianId: string;
  technicianName: string;
  specialty: string;
  attemptsCount: number;
  bestPoints: number;
  bestMaxPoints: number;
  totalPoints: number;
  bestPercentage: number;
  avgPercentage: number;
  totalCorrect: number;
  totalQuestionsAnswered: number;
  lastAttemptAt: string | null;
  lastCategoryLabel: string | null;
  attempts: QuizAttempt[];
  tierLabel: string;
  tierTone: 'emerald' | 'blue' | 'indigo' | 'amber' | 'slate';
}

function getTierInfo(
  attemptsCount: number,
  bestPercentage: number
): { label: string; tone: TechnicianQuizRank['tierTone'] } {
  if (attemptsCount === 0) {
    return { label: 'لم يختبر بعد', tone: 'slate' };
  }
  if (bestPercentage >= 90) {
    return { label: 'خبير شبكات', tone: 'emerald' };
  }
  if (bestPercentage >= 75) {
    return { label: 'فني متقدم', tone: 'blue' };
  }
  if (bestPercentage >= 60) {
    return { label: 'جيد جداً', tone: 'indigo' };
  }
  return { label: 'يحتاج تدريب', tone: 'amber' };
}

export function buildQuizLeaderboard(
  technicians: User[],
  attempts: QuizAttempt[],
  sortBy: QuizLeaderboardSort = 'best_points'
): TechnicianQuizRank[] {
  const map = new Map<
    string,
    {
      technicianId: string;
      technicianName: string;
      specialty: string;
      attempts: QuizAttempt[];
    }
  >();

  // Seed with all registered technicians so staff see who has and hasn't taken the exam
  technicians.forEach((tech) => {
    map.set(tech.id, {
      technicianId: tech.id,
      technicianName: tech.fullName,
      specialty: tech.specialty || 'فني صيانة شبكات',
      attempts: [],
    });
  });

  // Group attempts by technician
  attempts.forEach((att) => {
    const existing = map.get(att.technicianId);
    if (existing) {
      existing.attempts.push(att);
    } else {
      map.set(att.technicianId, {
        technicianId: att.technicianId,
        technicianName: att.technicianName,
        specialty: 'فني صيانة شبكات',
        attempts: [att],
      });
    }
  });

  const rows: TechnicianQuizRank[] = [];

  map.forEach((entry) => {
    const sortedAttempts = [...entry.attempts].sort(
      (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
    );
    const attemptsCount = sortedAttempts.length;

    let bestAttempt: QuizAttempt | null = null;
    let totalPoints = 0;
    let bestPercentage = 0;
    let totalPercentage = 0;
    let totalCorrect = 0;
    let totalQuestionsAnswered = 0;

    for (const a of sortedAttempts) {
      totalPoints += Number(a.points) || 0;
      totalPercentage += Number(a.percentage) || 0;
      totalCorrect += Number(a.correctCount) || 0;
      totalQuestionsAnswered += Number(a.totalQuestions) || 0;
      if ((Number(a.percentage) || 0) > bestPercentage) {
        bestPercentage = Number(a.percentage) || 0;
      }
      if (
        !bestAttempt ||
        (Number(a.points) || 0) > (Number(bestAttempt.points) || 0) ||
        ((Number(a.points) || 0) === (Number(bestAttempt.points) || 0) &&
          (Number(a.percentage) || 0) > (Number(bestAttempt.percentage) || 0))
      ) {
        bestAttempt = a;
      }
    }

    const bestPoints = bestAttempt ? Number(bestAttempt.points) || 0 : 0;
    const bestMaxPoints = bestAttempt ? Number(bestAttempt.maxPoints) || 0 : 0;
    const avgPercentage = attemptsCount > 0 ? Math.round(totalPercentage / attemptsCount) : 0;
    const tier = getTierInfo(attemptsCount, bestPercentage);

    rows.push({
      rank: 0,
      technicianId: entry.technicianId,
      technicianName: entry.technicianName,
      specialty: entry.specialty,
      attemptsCount,
      bestPoints,
      bestMaxPoints,
      totalPoints,
      bestPercentage: Math.round(bestPercentage),
      avgPercentage,
      totalCorrect,
      totalQuestionsAnswered,
      lastAttemptAt: sortedAttempts[0]?.completedAt || null,
      lastCategoryLabel: sortedAttempts[0]?.categoryLabel || null,
      attempts: sortedAttempts,
      tierLabel: tier.label,
      tierTone: tier.tone,
    });
  });

  rows.sort((a, b) => {
    // Always put technicians with >= 1 attempt ahead of 0 attempts
    if (a.attemptsCount > 0 && b.attemptsCount === 0) return -1;
    if (a.attemptsCount === 0 && b.attemptsCount > 0) return 1;

    if (sortBy === 'total_points') {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.bestPoints !== a.bestPoints) return b.bestPoints - a.bestPoints;
      return b.bestPercentage - a.bestPercentage;
    }

    if (sortBy === 'best_percentage') {
      if (b.bestPercentage !== a.bestPercentage) return b.bestPercentage - a.bestPercentage;
      if (b.bestPoints !== a.bestPoints) return b.bestPoints - a.bestPoints;
      return b.totalPoints - a.totalPoints;
    }

    // Default: best_points (أفضل نقاط)
    if (b.bestPoints !== a.bestPoints) return b.bestPoints - a.bestPoints;
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.bestPercentage !== a.bestPercentage) return b.bestPercentage - a.bestPercentage;
    return b.attemptsCount - a.attemptsCount;
  });

  return rows.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));
}

export function formatQuizDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs} ثانية`;
  return `${mins} د ${secs < 10 ? '0' : ''}${secs} ث`;
}
