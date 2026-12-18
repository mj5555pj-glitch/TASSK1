import React, { useState } from 'react';
import { Award, Calendar, CheckCircle2, ChevronDown, ChevronUp, Clock, Filter, Gauge, Star, Trophy, Zap } from 'lucide-react';
import { WeeklyWinnerRecord } from '../types';
import { RatingTone, TechnicianEvaluation, TechnicianFirstPlaceSummary } from '../utils/evaluation';

function formatWeeksCountArabic(count: number): string {
  if (count <= 0) return '0 أسبوع';
  if (count === 1) return 'أسبوع واحد';
  if (count === 2) return 'أسبوعان';
  if (count <= 10) return `${count} أسابيع`;
  return `${count} أسبوع`;
}

function getToneClasses(tone: RatingTone) {
  switch (tone) {
    case 'emerald':
      return {
        badge: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
        border: 'border-emerald-200 dark:border-emerald-500/35',
        scoreText: 'text-emerald-700 dark:text-emerald-400',
        bar: 'bg-emerald-500',
      };
    case 'blue':
      return {
        badge: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
        border: 'border-blue-200 dark:border-blue-500/35',
        scoreText: 'text-blue-700 dark:text-blue-400',
        bar: 'bg-blue-500',
      };
    case 'indigo':
      return {
        badge: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
        border: 'border-indigo-200 dark:border-indigo-500/35',
        scoreText: 'text-indigo-700 dark:text-indigo-400',
        bar: 'bg-indigo-500',
      };
    case 'amber':
      return {
        badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
        border: 'border-amber-200 dark:border-amber-500/35',
        scoreText: 'text-amber-700 dark:text-amber-400',
        bar: 'bg-amber-500',
      };
    case 'rose':
      return {
        badge: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
        border: 'border-rose-200 dark:border-rose-500/35',
        scoreText: 'text-rose-700 dark:text-rose-400',
        bar: 'bg-rose-500',
      };
    case 'slate':
    default:
      return {
        badge: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
        border: 'border-slate-200 dark:border-slate-800',
        scoreText: 'text-slate-500 dark:text-slate-400',
        bar: 'bg-slate-400',
      };
  }
}

export const StarRatingRow: React.FC<{ stars: number; size?: 'sm' | 'md' }> = ({
  stars,
  size = 'sm',
}) => {
  const iconCls = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const filledCount = Math.round(stars);

  return (
    <div className="flex items-center gap-0.5" aria-label={`تقييم ${stars} من 5`}>
      {[1, 2, 3, 4, 5].map((idx) => (
        <Star
          key={idx}
          className={`${iconCls} ${
            idx <= filledCount
              ? 'text-amber-500 fill-amber-400 dark:text-amber-400 dark:fill-amber-400'
              : 'text-slate-300 dark:text-slate-700'
          }`}
        />
      ))}
    </div>
  );
};

interface ManagerEvaluationProps {
  evaluations: TechnicianEvaluation[];
  firstPlaceWinsMap?: Record<string, TechnicianFirstPlaceSummary>;
}

export const ManagerTechnicianEvaluationSection: React.FC<ManagerEvaluationProps> = ({
  evaluations,
  firstPlaceWinsMap,
}) => {
  const [expanded, setExpanded] = useState(true);
  const topTech = evaluations.find((e) => e.completedCount > 0) || null;
  const totalCompletedByTeam = evaluations.reduce((sum, e) => sum + e.completedCount, 0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg space-y-4 transition-colors">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                تقييم وترتيب الفنيين (حسب عدد الطلبات وسرعة الإنجاز)
              </h2>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 tabular-nums">
                {evaluations.length} فني · {totalCompletedByTeam} طلب منجز
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              يُحسب التقييم تلقائياً من 100 نقطة (50% لعدد الطلبات المنجزة و50% لسرعة الإنجاز مقارنة بالمهلة المحددة)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center flex-wrap">
          {topTech && (
            <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>الأفضل: {topTech.technicianName}</span>
              <span className="font-mono tabular-nums">({topTech.stars} ★)</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            <span>{expanded ? 'طي التقييم' : 'عرض تقييم الفنيين'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        evaluations.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
            لا يوجد فنيون مسجلون لعرض تقييمهم حالياً.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-1">
            {evaluations.map((ev) => {
              const tone = getToneClasses(ev.ratingTone);

              return (
                <div
                  key={ev.technicianId}
                  className={`p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border ${tone.border} flex flex-col justify-between gap-3 transition-all`}
                >
                  <div className="space-y-3">
                    {/* Top Row: Rank, Name, Tier */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 border ${
                            ev.completedCount > 0 && ev.rank === 1
                              ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                              : ev.completedCount > 0 && ev.rank === 2
                              ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                              : ev.completedCount > 0 && ev.rank === 3
                              ? 'bg-orange-100 dark:bg-orange-500/20 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-500/40'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          #{ev.rank}
                        </div>
                        <div className="min-w-0">
                          <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                            {ev.technicianName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {ev.specialty}
                          </div>
                        </div>
                      </div>

                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 ${tone.badge}`}>
                        {ev.ratingLabel}
                      </span>
                    </div>

                    {/* Stars & Total Score */}
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <StarRatingRow stars={ev.stars} />
                        <span className="text-xs font-black text-slate-800 dark:text-slate-200 tabular-nums" dir="ltr">
                          {ev.stars.toFixed(1)} / 5
                        </span>
                      </div>
                      <div className={`text-sm font-black tabular-nums ${tone.scoreText}`} dir="ltr">
                        {ev.totalScore} / 100
                      </div>
                    </div>

                    {/* Key Metrics: Completed Count & Completion Speed */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span>الطلبات المنجزة</span>
                        </div>
                        <div className="font-black text-slate-900 dark:text-white tabular-nums">
                          {ev.completedCount} <span className="text-[10px] font-semibold text-slate-500">طلب</span>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">
                          <Clock className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                          <span>متوسط الإنجاز</span>
                        </div>
                        <div className="font-black text-slate-900 dark:text-white text-[11px] truncate" title={ev.avgCompletionFormatted}>
                          {ev.avgCompletionFormatted}
                        </div>
                      </div>
                    </div>

                    {/* Breakdown Bars */}
                    <div className="space-y-2 pt-1 text-[11px]">
                      <div>
                        <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 mb-1">
                          <span>نقاط عدد الطلبات المنجزة</span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200 tabular-nums" dir="ltr">
                            {ev.volumeScore} / 50
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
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
                        <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-500 transition-all duration-500"
                            style={{ width: `${(ev.speedScore / 50) * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Footer summary */}
                  <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    {firstPlaceWinsMap && (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 text-[11px]">
                        <span className="flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300">
                          <Trophy className="w-3.5 h-3.5 shrink-0" />
                          <span>مجموع أسابيع المركز الأول</span>
                        </span>
                        <span className="font-black text-amber-700 dark:text-amber-300 tabular-nums">
                          {formatWeeksCountArabic(firstPlaceWinsMap[ev.technicianId]?.count || 0)}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="flex items-center gap-1 truncate">
                        <Zap className="w-3 h-3 text-amber-500 shrink-0" />
                        <span>أسرع إنجاز: <strong className="text-slate-700 dark:text-slate-300">{ev.fastestFormatted}</strong></span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        ضمن المهلة: <strong className="text-slate-700 dark:text-slate-300">{ev.onTimePercentage}%</strong>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
};

interface TechnicianOwnCardProps {
  evaluation: TechnicianEvaluation;
  totalTechnicians: number;
  firstPlaceWeeksCount?: number;
  wonWeeks?: WeeklyWinnerRecord[];
}

export const TechnicianOwnEvaluationCard: React.FC<TechnicianOwnCardProps> = ({
  evaluation,
  totalTechnicians,
  firstPlaceWeeksCount = 0,
  wonWeeks = [],
}) => {
  const [expanded, setExpanded] = useState(true);
  const tone = getToneClasses(evaluation.ratingTone);

  return (
    <div className={`bg-white dark:bg-slate-900 border ${tone.border} rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg space-y-3.5 transition-colors`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
            <Gauge className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                تقييم أدائك الأسبوعي
              </span>
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${tone.badge}`}>
                {evaluation.ratingLabel}
              </span>
              {evaluation.completedCount > 0 && totalTechnicians > 1 && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                  الترتيب #{evaluation.rank} من {totalTechnicians}
                </span>
              )}
              {firstPlaceWeeksCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 tabular-nums">
                  <Trophy className="w-3 h-3" />
                  <span>المركز الأول: {formatWeeksCountArabic(firstPlaceWeeksCount)}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                <Calendar className="w-3 h-3" />
                <span>{evaluation.weekLabel}</span>
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              يتجدد التقييم كل يوم أحد · المهام المقفولة بأقل من 5 دقائق لا تُحتسب كمهمة ولا في وقت الإنجاز
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center flex-wrap">
          <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
            <StarRatingRow stars={evaluation.stars} size="md" />
            <span className={`text-xs sm:text-sm font-black tabular-nums ${tone.scoreText}`} dir="ltr">
              {evaluation.totalScore} / 100
            </span>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1 border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            <span>{expanded ? 'إخفاء التفاصيل' : 'عرض التفاصيل'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-0.5">الطلبات المحتسبة</span>
              <span className="text-base font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                {evaluation.completedCount} طلب
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-0.5">متوسط سرعة الإنجاز</span>
              <span className="text-xs sm:text-sm font-black text-blue-700 dark:text-blue-400 block truncate">
                {evaluation.avgCompletionFormatted}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-0.5">أسرع مهمة منجزة</span>
              <span className="text-xs sm:text-sm font-black text-amber-700 dark:text-amber-400 block truncate">
                {evaluation.fastestFormatted}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block mb-0.5">
                ضمن المهلة ({evaluation.targetCompletionMinutes} د)
              </span>
              <span className="text-base font-black text-indigo-700 dark:text-indigo-400 tabular-nums">
                {evaluation.onTimePercentage}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-bold text-slate-700 dark:text-slate-300">نقاط عدد الطلبات المنجزة</span>
                <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums" dir="ltr">
                  {evaluation.volumeScore} / 50
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${(evaluation.volumeScore / 50) * 100}%` }}
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-bold text-slate-700 dark:text-slate-300">نقاط سرعة الإنجاز</span>
                <span className="font-mono font-black text-blue-700 dark:text-blue-400 tabular-nums" dir="ltr">
                  {evaluation.speedScore} / 50
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-blue-500 transition-all duration-500"
                  style={{ width: `${(evaluation.speedScore / 50) * 100}%` }}
                />
              </div>
            </div>
          </div>
          {evaluation.excludedUnder5MinCount > 0 && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
              <span className="flex items-center gap-1.5 font-semibold">
                <Filter className="w-3.5 h-3.5 shrink-0" />
                <span>تم استبعاد {evaluation.excludedUnder5MinCount} مهمة مقفولة بأقل من 5 دقائق من العدد ووقت الإنجاز</span>
              </span>
            </div>
          )}

          {/* مجموع وسجل الأسابيع التي حصل فيها الفني على المركز الأول */}
          <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-300/80 dark:border-amber-500/35 flex items-center justify-center shrink-0">
                  <Trophy className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-amber-900 dark:text-amber-200">
                    مجموع أسابيع المركز الأول
                  </div>
                  <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                    يُسجّل الأسبوع تلقائياً بعد انتهائه إذا حصلت على المركز الأول
                  </div>
                </div>
              </div>
              <div className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 text-sm font-black text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                {formatWeeksCountArabic(firstPlaceWeeksCount)}
              </div>
            </div>

            {wonWeeks.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {wonWeeks.map((week) => (
                  <div
                    key={week.id}
                    className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-500/25 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {week.weekLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {week.completedCount} طلب · {week.avgCompletionFormatted}
                      </div>
                    </div>
                    <span className="font-black text-amber-700 dark:text-amber-300 tabular-nums shrink-0" dir="ltr">
                      {week.totalScore}/100
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-amber-900/75 dark:text-amber-200/75 bg-white/70 dark:bg-slate-900/50 border border-amber-200/60 dark:border-amber-500/20 rounded-lg px-3 py-2">
                لا توجد أسابيع مسجلة لك بالمركز الأول بعد — واصل الإنجاز السريع لتتصدر هذا الأسبوع.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
