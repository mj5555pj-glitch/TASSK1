import React, { useEffect, useMemo, useState } from 'react';
import { Award, Calendar, CheckCircle2, Clock, Filter, Search, Trophy, Users, Zap } from 'lucide-react';
import { DeductionSettings, MaintenanceTask, User } from '../types';
import { DEFAULT_DEDUCTION_SETTINGS } from '../utils/deductions';
import { evaluateAllTechnicians, getCurrentEvaluationWeekWindow } from '../utils/evaluation';
import { StarRatingRow } from './TechnicianEvaluationSection';

interface Props {
  tasks: MaintenanceTask[];
  technicians: User[];
  deductionSettings?: DeductionSettings;
}

export const EvaluationPage: React.FC<Props> = ({
  tasks,
  technicians,
  deductionSettings = DEFAULT_DEDUCTION_SETTINGS,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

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

        <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-blue-800 dark:text-blue-300 block mb-0.5 truncate">
              المهلة المستهدفة للسرعة
            </span>
            <div className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400 tabular-nums">
              {targetMinutes} <span className="text-xs font-normal text-slate-500">دقيقة</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
              تُستبعد المهام أقل من 5 دقائق
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-indigo-800 dark:text-indigo-300 block mb-0.5 truncate">
              الفنيون الخاضعون للتقييم
            </span>
            <div className="text-xl sm:text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
              {evaluations.length} <span className="text-xs font-normal text-slate-500">فني</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
              يتجدد التقييم كل يوم أحد
            </span>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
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
                يبدأ التقييم من جديد كل يوم أحد · المهام التي يُقفلها الفني بأقل من 5 دقائق لا تُحتسب كمهمة ولا تُحتسب وقت إنجاز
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
    </div>
  );
};
