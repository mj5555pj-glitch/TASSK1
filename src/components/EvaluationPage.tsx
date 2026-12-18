import React, { useEffect, useMemo, useState } from 'react';
import { Award, Calendar, CheckCircle2, Clock, Crown, Filter, Search, Trash2, Trophy, Zap } from 'lucide-react';
import { DeductionSettings, MaintenanceTask, User, WeeklyWinnerRecord } from '../types';
import { DEFAULT_DEDUCTION_SETTINGS } from '../utils/deductions';
import {
  evaluateAllTechnicians,
  getCurrentEvaluationWeekWindow,
  getFirstPlaceWinsByTechnician,
} from '../utils/evaluation';
import { StarRatingRow } from './TechnicianEvaluationSection';

function formatWeeksCountArabic(count: number): string {
  if (count <= 0) return '0 أسبوع';
  if (count === 1) return 'أسبوع واحد';
  if (count === 2) return 'أسبوعان';
  if (count <= 10) return `${count} أسابيع`;
  return `${count} أسبوع`;
}

interface Props {
  tasks: MaintenanceTask[];
  technicians: User[];
  deductionSettings?: DeductionSettings;
  weeklyWinners?: WeeklyWinnerRecord[];
  isManager?: boolean;
  onDeleteWeeklyWinner?: (weekId: string) => Promise<void>;
}

export const EvaluationPage: React.FC<Props> = ({
  tasks,
  technicians,
  deductionSettings = DEFAULT_DEDUCTION_SETTINGS,
  weeklyWinners = [],
  isManager = false,
  onDeleteWeeklyWinner,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // تحديث تلقائي كل دقيقة لضمان بدء التقييم من جديد عند دخول يوم الأحد
  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 60000);
    return () => clearInterval(interval);
  }, []);

  const referenceDate = useMemo(() => new Date(nowMs), [nowMs]);
  const weekWindow = useMemo(
    () => getCurrentEvaluationWeekWindow(referenceDate),
    [referenceDate]
  );

  const evaluations = useMemo(
    () => evaluateAllTechnicians(technicians, tasks, deductionSettings, referenceDate),
    [technicians, tasks, deductionSettings, referenceDate]
  );

  const firstPlaceWinsMap = useMemo(
    () => getFirstPlaceWinsByTechnician(weeklyWinners),
    [weeklyWinners]
  );

  const sortedWeeklyWinners = useMemo(
    () => [...weeklyWinners].sort((a, b) => b.weekStartIso.localeCompare(a.weekStartIso)),
    [weeklyWinners]
  );

  const allTimeChampion = useMemo(() => {
    const entries = Object.entries(firstPlaceWinsMap);
    if (entries.length === 0) return null;

    entries.sort((a, b) => {
      if (b[1].count !== a[1].count) return b[1].count - a[1].count;
      const latestA = a[1].weeks[0]?.weekStartIso || '';
      const latestB = b[1].weeks[0]?.weekStartIso || '';
      return latestB.localeCompare(latestA);
    });

    const [techId, summary] = entries[0];
    const currentUser = technicians.find((t) => t.id === techId);
    return {
      technicianId: techId,
      technicianName: currentUser?.fullName || summary.weeks[0]?.technicianName || 'فني',
      count: summary.count,
    };
  }, [firstPlaceWinsMap, technicians]);

  const filteredEvaluations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return evaluations;
    return evaluations.filter(
      (ev) =>
        ev.technicianName.toLowerCase().includes(q) ||
        ev.specialty.toLowerCase().includes(q) ||
        ev.ratingLabel.toLowerCase().includes(q)
    );
  }, [evaluations, searchQuery]);

  const topTech = evaluations.find((e) => e.completedCount > 0) || null;
  const totalCompletedByTeam = evaluations.reduce((sum, e) => sum + e.completedCount, 0);
  const totalExcludedUnder5Min = evaluations.reduce((sum, e) => sum + e.excludedUnder5MinCount, 0);
  const targetMinutes = Math.max(
    10,
    deductionSettings?.completionDelayMinutes || DEFAULT_DEDUCTION_SETTINGS.completionDelayMinutes
  );

  const handleConfirmDelete = async (weekId: string) => {
    if (!onDeleteWeeklyWinner) return;
    setDeletingId(weekId);
    try {
      await onDeleteWeeklyWinner(weekId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const getToneClasses = (tone: string) => {
    switch (tone) {
      case 'emerald':
        return {
          badge: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
          border: 'border-emerald-200 dark:border-emerald-500/35',
          scoreText: 'text-emerald-700 dark:text-emerald-400',
        };
      case 'blue':
        return {
          badge: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
          border: 'border-blue-200 dark:border-blue-500/35',
          scoreText: 'text-blue-700 dark:text-blue-400',
        };
      case 'indigo':
        return {
          badge: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
          border: 'border-indigo-200 dark:border-indigo-500/35',
          scoreText: 'text-indigo-700 dark:text-indigo-400',
        };
      case 'amber':
        return {
          badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
          border: 'border-amber-200 dark:border-amber-500/35',
          scoreText: 'text-amber-700 dark:text-amber-400',
        };
      case 'rose':
        return {
          badge: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
          border: 'border-rose-200 dark:border-rose-500/35',
          scoreText: 'text-rose-700 dark:text-rose-400',
        };
      case 'slate':
      default:
        return {
          badge: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
          border: 'border-slate-200 dark:border-slate-800',
          scoreText: 'text-slate-500 dark:text-slate-400',
        };
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* ملخص التقييم الأسبوعي العام للفريق */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300 block mb-0.5 truncate">
              أفضل فني هذا الأسبوع
            </span>
            <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
              {topTech ? topTech.technicianName : 'لا يوجد بعد'}
            </div>
            <span className="text-[11px] text-amber-700 dark:text-amber-400 font-bold block mt-0.5 tabular-nums">
              {topTech ? `${topTech.stars.toFixed(1)} ★ (${topTech.totalScore}/100)` : 'بانتظار مهام منجزة'}
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-orange-800 dark:text-orange-300 block mb-0.5 truncate">
              أكثر فوزاً بالمركز الأول
            </span>
            <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
              {allTimeChampion ? allTimeChampion.technicianName : 'لا يوجد سجل بعد'}
            </div>
            <span className="text-[11px] text-orange-700 dark:text-orange-400 font-bold block mt-0.5 tabular-nums">
              {allTimeChampion
                ? `مجموع: ${formatWeeksCountArabic(allTimeChampion.count)}`
                : 'يُسجّل تلقائياً بنهاية الأسبوع'}
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-500/20 flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 block mb-0.5 truncate">
              الطلبات المحتسبة هذا الأسبوع
            </span>
            <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
              {totalCompletedByTeam} <span className="text-xs font-normal text-slate-500">طلب</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
              {totalExcludedUnder5Min > 0
                ? `مستبعد (<5 د): ${totalExcludedUnder5Min}`
                : 'بمدة 5 دقائق فأكثر'}
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-indigo-800 dark:text-indigo-300 block mb-0.5 truncate">
              الأسابيع المسجلة في السجل
            </span>
            <div className="text-xl sm:text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
              {sortedWeeklyWinners.length} <span className="text-xs font-normal text-slate-500">أسبوع</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate tabular-nums">
              {evaluations.length} فني · المهلة {targetMinutes} دقيقة
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* شريط البحث وشرح معايير التقييم الأسبوعي */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  تقييم الفنيين الأسبوعي (عدد الطلبات وسرعة الإنجاز)
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                  <Calendar className="w-3 h-3" />
                  <span>{weekWindow.weekLabel}</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                يبدأ التقييم من جديد كل يوم أحد ويُسجّل تلقائياً صاحب المركز الأول للأسبوع المنتهي · المهام أقل من 5 دقائق غير محتسبة
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute right-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم الفني أو التخصص..."
              className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* بطاقات تقييم الفنيين */}
      {filteredEvaluations.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {evaluations.length === 0
            ? 'لا يوجد فنيون مسجلون حالياً لعرض تقييمهم.'
            : 'لا توجد نتائج مطابقة لبحثك.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredEvaluations.map((ev) => {
            const tone = getToneClasses(ev.ratingTone);
            const winsCount = firstPlaceWinsMap[ev.technicianId]?.count || 0;

            return (
              <div
                key={ev.technicianId}
                className={`p-5 rounded-2xl bg-white dark:bg-slate-900 border ${tone.border} shadow-sm dark:shadow-lg flex flex-col justify-between gap-4 transition-all`}
              >
                <div className="space-y-3.5">
                  {/* Rank, Name, Tier */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shrink-0 border ${
                          ev.completedCount > 0 && ev.rank === 1
                            ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                            : ev.completedCount > 0 && ev.rank === 2
                            ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                            : ev.completedCount > 0 && ev.rank === 3
                            ? 'bg-orange-100 dark:bg-orange-500/20 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-500/40'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        #{ev.rank}
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                          {ev.technicianName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {ev.specialty}
                        </div>
                      </div>
                    </div>

                    <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 ${tone.badge}`}>
                      {ev.ratingLabel}
                    </span>
                  </div>

                  {/* Total 1st-place weeks count */}
                  <div
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                      winsCount > 0
                        ? 'bg-amber-50 dark:bg-amber-500/12 border-amber-200 dark:border-amber-500/35 text-amber-900 dark:text-amber-200'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-bold">
                      <Trophy
                        className={`w-4 h-4 shrink-0 ${
                          winsCount > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <span>مجموع أسابيع المركز الأول</span>
                    </span>
                    <span
                      className={`font-black tabular-nums ${
                        winsCount > 0
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatWeeksCountArabic(winsCount)}
                    </span>
                  </div>

                  {/* Stars & Score */}
                  <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <StarRatingRow stars={ev.stars} size="md" />
                      <span className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 tabular-nums" dir="ltr">
                        {ev.stars.toFixed(1)} / 5
                      </span>
                    </div>
                    <div className={`text-base font-black tabular-nums ${tone.scoreText}`} dir="ltr">
                      {ev.totalScore} / 100
                    </div>
                  </div>

                  {/* Key KPIs */}
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>الطلبات المحتسبة</span>
                      </div>
                      <div className="text-base font-black text-slate-900 dark:text-white tabular-nums">
                        {ev.completedCount} <span className="text-[11px] font-semibold text-slate-500">طلب</span>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">
                        <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>متوسط سرعة الإنجاز</span>
                      </div>
                      <div className="font-black text-slate-900 dark:text-white text-xs sm:text-sm truncate" title={ev.avgCompletionFormatted}>
                        {ev.avgCompletionFormatted}
                      </div>
                    </div>
                  </div>

                  {ev.excludedUnder5MinCount > 0 && (
                    <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300">
                      <span className="flex items-center gap-1 font-semibold">
                        <Filter className="w-3 h-3 shrink-0" />
                        <span>مهام مقفولة بأقل من 5 دقائق (غير محتسبة)</span>
                      </span>
                      <span className="font-black tabular-nums">{ev.excludedUnder5MinCount}</span>
                    </div>
                  )}

                  {/* Progress Bars */}
                  <div className="space-y-2.5 pt-1 text-xs">
                    <div>
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 mb-1">
                        <span>نقاط عدد الطلبات المنجزة</span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums" dir="ltr">
                          {ev.volumeScore} / 50
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                          style={{ width: `${(ev.volumeScore / 50) * 100}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 mb-1">
                        <span>نقاط سرعة الإنجاز</span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums" dir="ltr">
                          {ev.speedScore} / 50
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-500 transition-all duration-500"
                          style={{ width: `${(ev.speedScore / 50) * 100}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer details */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1 truncate">
                    <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>أسرع إنجاز: <strong className="text-slate-800 dark:text-slate-200">{ev.fastestFormatted}</strong></span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    ضمن المهلة: <strong className="text-slate-800 dark:text-slate-200">{ev.onTimePercentage}%</strong>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* سجل أبطال الأسابيع المنتهية (المركز الأول) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                سجل أبطال الأسابيع (المركز الأول)
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                يُحفظ تلقائياً اسم الفني الحاصل على المركز الأول فور انتهاء الأسبوع (مع بداية يوم الأحد) ويبقى محفوظاً بشكل دائم
              </p>
            </div>
          </div>

          <span className="self-start sm:self-center px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-bold tabular-nums">
            {sortedWeeklyWinners.length} سجل
          </span>
        </div>

        {sortedWeeklyWinners.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            لا توجد أسابيع منتهية مسجلة بعد. فور انتهاء الأسبوع الحالي ودخول يوم الأحد سيتم تسجيل صاحب المركز الأول تلقائياً هنا.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-right border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[11px] font-bold">
                  <th className="py-2.5 px-3">الأسبوع</th>
                  <th className="py-2.5 px-3">صاحب المركز الأول</th>
                  <th className="py-2.5 px-3 text-center">الدرجة</th>
                  <th className="py-2.5 px-3 text-center">الطلبات المنجزة</th>
                  <th className="py-2.5 px-3">متوسط السرعة</th>
                  {isManager && onDeleteWeeklyWinner && (
                    <th className="py-2.5 px-3 text-center">إجراء</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sortedWeeklyWinners.map((record) => (
                  <tr
                    key={record.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-3 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {record.weekLabel}
                    </td>
                    <td className="py-3 px-3 font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>{record.technicianName}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center font-black text-amber-700 dark:text-amber-300 tabular-nums whitespace-nowrap" dir="ltr">
                      {record.totalScore} / 100
                    </td>
                    <td className="py-3 px-3 text-center font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {record.completedCount} طلب
                    </td>
                    <td className="py-3 px-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {record.avgCompletionFormatted}
                    </td>
                    {isManager && onDeleteWeeklyWinner && (
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {confirmDeleteId === record.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === record.id}
                              onClick={() => handleConfirmDelete(record.id)}
                              className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {deletingId === record.id ? 'جاري...' : 'تأكيد'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(record.id)}
                            title="حذف السجل"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

