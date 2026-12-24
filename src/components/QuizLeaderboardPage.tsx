import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  GraduationCap,
  Medal,
  Search,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { QuizAttempt, User } from '../types';
import {
  buildQuizLeaderboard,
  formatQuizDuration,
  QuizLeaderboardSort,
} from '../utils/quizRanking';
import { formatArabicDateTime } from '../utils/time';

interface Props {
  currentUser: User;
  technicians: User[];
  attempts: QuizAttempt[];
  onDeleteAttempt?: (attemptId: string) => Promise<void>;
}

export const QuizLeaderboardPage: React.FC<Props> = ({
  currentUser,
  technicians,
  attempts,
  onDeleteAttempt,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<QuizLeaderboardSort>('best_points');
  const [expandedTechId, setExpandedTechId] = useState<string | null>(null);
  const [deletingAttemptId, setDeletingAttemptId] = useState<string | null>(null);

  const isManager = currentUser.role === 'manager';

  const rankings = useMemo(
    () => buildQuizLeaderboard(technicians, attempts, sortBy),
    [technicians, attempts, sortBy]
  );

  const filteredRankings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rankings;
    return rankings.filter(
      (r) =>
        r.technicianName.toLowerCase().includes(q) ||
        r.specialty.toLowerCase().includes(q) ||
        r.tierLabel.toLowerCase().includes(q)
    );
  }, [rankings, searchQuery]);

  const participants = rankings.filter((r) => r.attemptsCount > 0);
  const topThree = participants.slice(0, 3);
  const topTech = participants[0] || null;
  const teamAvgAccuracy =
    attempts.length > 0
      ? Math.round(
          attempts.reduce((sum, a) => sum + (Number(a.percentage) || 0), 0) / attempts.length
        )
      : 0;

  const getTierTextClass = (tone: string) => {
    switch (tone) {
      case 'emerald':
        return 'text-emerald-700 dark:text-emerald-400';
      case 'blue':
        return 'text-blue-700 dark:text-blue-400';
      case 'indigo':
        return 'text-indigo-700 dark:text-indigo-400';
      case 'amber':
        return 'text-amber-700 dark:text-amber-400';
      default:
        return 'text-slate-500 dark:text-slate-400';
    }
  };

  const handleDelete = async (attemptId: string) => {
    if (!onDeleteAttempt) return;
    try {
      setDeletingAttemptId(attemptId);
      await onDeleteAttempt(attemptId);
    } finally {
      setDeletingAttemptId(null);
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300 block truncate">
              الأول في اختبارات الفنيين
            </span>
            <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate mt-0.5">
              {topTech ? topTech.technicianName : 'لا توجد نتائج بعد'}
            </div>
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 tabular-nums block mt-0.5">
              {topTech ? `${topTech.bestPoints} نقطة (دقة ${topTech.bestPercentage}%)` : 'بانتظار أول اختبار'}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/25 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400 block truncate">
              الفنيون المختبرون
            </span>
            <div className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
              {participants.length}{' '}
              <span className="text-xs font-semibold text-slate-500">من {rankings.length}</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
              مشاركة الفريق
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-500/25 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400 block truncate">
              إجمالي الاختبارات المنجزة
            </span>
            <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {attempts.length}{' '}
              <span className="text-xs font-semibold text-slate-500">محاولة</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
              مسجلة وموثقة بالنظام
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400 block truncate">
              متوسط الدقة العام
            </span>
            <div className="text-xl sm:text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums mt-0.5">
              {teamAvgAccuracy}%
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
              متوسط إجابات الفنيين الصحيحة
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/25 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Top 3 Podium */}
      {topThree.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {topThree.map((tech, idx) => {
            const medalStyles =
              idx === 0
                ? 'border-amber-300 dark:border-amber-500/45 bg-amber-50/40 dark:bg-amber-950/20'
                : idx === 1
                  ? 'border-slate-300 dark:border-slate-600 bg-slate-50/70 dark:bg-slate-900'
                  : 'border-orange-300 dark:border-orange-500/40 bg-orange-50/35 dark:bg-orange-950/15';
            const rankBadge =
              idx === 0
                ? 'bg-amber-500 text-slate-950'
                : idx === 1
                  ? 'bg-slate-400 text-slate-950'
                  : 'bg-orange-500 text-white';

            return (
              <div
                key={tech.technicianId}
                className={`rounded-2xl border p-4 shadow-xs flex flex-col justify-between gap-3 ${medalStyles}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl font-black text-sm flex items-center justify-center shrink-0 tabular-nums ${rankBadge}`}
                    >
                      #{tech.rank}
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                        {tech.technicianName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {tech.tierLabel} · {tech.attemptsCount} اختبار
                      </div>
                    </div>
                  </div>
                  <Medal
                    className={`w-5 h-5 shrink-0 ${
                      idx === 0
                        ? 'text-amber-500'
                        : idx === 1
                          ? 'text-slate-400'
                          : 'text-orange-500'
                    }`}
                  />
                </div>

                <div className="flex items-baseline justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800/80 tabular-nums">
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      أعلى نقاط
                    </span>
                    <span className="text-xl font-black text-slate-900 dark:text-white">
                      {tech.bestPoints}{' '}
                      <span className="text-xs font-semibold text-slate-500">نقطة</span>
                    </span>
                  </div>
                  <div className="text-left">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      مجموع النقاط / الدقة
                    </span>
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {tech.totalPoints} نقطة · {tech.bestPercentage}%
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Search & Sort Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              ترتيب الفنيين حسب أفضل النقاط في اختبارات الشبكات والإنترنت
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              يظهر هذا الترتيب للمدير ومسؤولي الصيانات والحسابات فقط لمتابعة المستوى الفني في مشاكل الراوتر والأونيو والكيبل الضوئي والدخوليات
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sort Segmented Control */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setSortBy('best_points')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  sortBy === 'best_points'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                أعلى نقاط
              </button>
              <button
                type="button"
                onClick={() => setSortBy('total_points')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  sortBy === 'total_points'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                مجموع النقاط
              </button>
              <button
                type="button"
                onClick={() => setSortBy('best_percentage')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  sortBy === 'best_percentage'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                نسبة الدقة
              </button>
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 absolute right-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث باسم الفني..."
                className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Full Leaderboard Table / Expandable Rows */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        {filteredRankings.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            لا يوجد فنيون مطابقون لنتائج البحث.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredRankings.map((row) => {
              const isExpanded = expandedTechId === row.technicianId;
              return (
                <div key={row.technicianId} className="transition-colors">
                  <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    {/* Rank + Technician Identity */}
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl border font-black text-sm flex items-center justify-center shrink-0 tabular-nums ${
                          row.attemptsCount > 0 && row.rank === 1
                            ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                            : row.attemptsCount > 0 && row.rank === 2
                              ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                              : row.attemptsCount > 0 && row.rank === 3
                                ? 'bg-orange-100 dark:bg-orange-500/20 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-500/40'
                                : 'bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        #{row.rank}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                            {row.technicianName}
                          </span>
                          <span className={`text-xs font-bold ${getTierTextClass(row.tierTone)}`}>
                            · {row.tierLabel}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap mt-0.5 tabular-nums">
                          <span>{row.specialty}</span>
                          {row.lastAttemptAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>آخر اختبار: {formatArabicDateTime(row.lastAttemptAt)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Metrics + Expand Toggle */}
                    <div className="flex flex-wrap items-center justify-between md:justify-end gap-4 sm:gap-6 tabular-nums">
                      <div className="text-right md:text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          أفضل نقاط
                        </div>
                        <div className="text-base font-black text-blue-600 dark:text-blue-400">
                          {row.bestPoints}
                          {row.bestMaxPoints > 0 && (
                            <span className="text-[11px] font-semibold text-slate-400">
                              /{row.bestMaxPoints}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right md:text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          مجموع النقاط
                        </div>
                        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {row.totalPoints}
                        </div>
                      </div>

                      <div className="text-right md:text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          أعلى دقة
                        </div>
                        <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                          {row.bestPercentage}%
                        </div>
                      </div>

                      <div className="text-right md:text-center">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          المحاولات
                        </div>
                        <div className="text-sm font-extrabold text-slate-800 dark:text-slate-200">
                          {row.attemptsCount}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={row.attemptsCount === 0}
                        onClick={() =>
                          setExpandedTechId((prev) =>
                            prev === row.technicianId ? null : row.technicianId
                          )
                        }
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        <span>{isExpanded ? 'إخفاء السجل' : 'السجل'}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Attempt Details */}
                  {isExpanded && row.attempts.length > 0 && (
                    <div className="px-4 pb-4 pt-2 bg-slate-50/80 dark:bg-slate-950/60 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
                      <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        تفاصيل اختبارات الفني {row.technicianName} ({row.attempts.length}):
                      </div>
                      <div className="space-y-1.5">
                        {row.attempts.map((att) => (
                          <div
                            key={att.id}
                            className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="space-y-0.5">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {att.categoryLabel}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  <span>
                                    صحيح: {att.correctCount} / {att.totalQuestions}
                                  </span>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                                  <span>{formatQuizDuration(att.durationSeconds)}</span>
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{formatArabicDateTime(att.completedAt)}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 tabular-nums">
                              <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                                {att.percentage}%
                              </span>
                              <span className="font-black text-blue-700 dark:text-blue-400">
                                {att.points} / {att.maxPoints} نقطة
                              </span>
                              {isManager && onDeleteAttempt && (
                                <button
                                  type="button"
                                  disabled={deletingAttemptId === att.id}
                                  onClick={() => void handleDelete(att.id)}
                                  title="حذف هذه المحاولة"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
