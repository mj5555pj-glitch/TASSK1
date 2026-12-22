import React from 'react';
import { TaskSpeedTestRecord } from '../types';
import { formatMbps, getSpeedQualityMeta } from '../utils/speedTest';
import { formatArabicDateTime } from '../utils/time';
import { Gauge, ArrowDown, ArrowUp, Building2 } from 'lucide-react';

interface Props {
  speedTest?: TaskSpeedTestRecord | null;
  compact?: boolean;
}

export const SpeedTestSummaryCard: React.FC<Props> = ({ speedTest, compact = false }) => {
  if (!speedTest) return null;

  const quality = getSpeedQualityMeta(Number(speedTest.downloadMbps) || 0);

  return (
    <div
      className={`rounded-xl border border-sky-200 dark:border-sky-500/30 bg-sky-50/70 dark:bg-sky-950/25 ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      } text-xs`}
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-sky-800 dark:text-sky-300 flex items-center gap-1.5">
          <Gauge className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
          <span>نتيجة فحص سرعة الإنترنت</span>
        </span>
        <div className="flex items-center gap-1.5 flex-wrap">
          {speedTest.serverSource && (
            <span className="px-2 py-0.5 rounded-md border border-sky-200 dark:border-sky-500/30 bg-sky-100/80 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 text-[10px] font-bold" dir="ltr">
              {speedTest.serverSource}
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${quality.badgeClass}`}
          >
            {quality.label}
          </span>
          {speedTest.testedAt && (
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              {formatArabicDateTime(speedTest.testedAt)}
            </span>
          )}
        </div>
      </div>

      {/* Metrics grid: Download & Upload */}
      <div className="grid grid-cols-2 gap-1.5">
        <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-sky-100 dark:border-slate-800 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <ArrowDown className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>سرعة التنزيل</span>
          </div>
          <div
            className="text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums"
            dir="ltr"
          >
            {formatMbps(speedTest.downloadMbps)} <span className="text-[10px] font-semibold">Mbps</span>
          </div>
        </div>

        <div className="rounded-lg bg-white/90 dark:bg-slate-900/80 border border-sky-100 dark:border-slate-800 px-2.5 py-1.5">
          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <ArrowUp className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>سرعة الرفع</span>
          </div>
          <div
            className="text-xs sm:text-sm font-black text-indigo-700 dark:text-indigo-400 tabular-nums"
            dir="ltr"
          >
            {formatMbps(speedTest.uploadMbps)} <span className="text-[10px] font-semibold">Mbps</span>
          </div>
        </div>
      </div>

      {/* ISP detail */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-1 border-t border-sky-200/70 dark:border-sky-500/20 text-slate-700 dark:text-slate-300">
        <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
        <span className="text-slate-500 dark:text-slate-400">الشركة المجهزة:</span>
        <span className="font-bold text-slate-900 dark:text-slate-100">
          {speedTest.ispName || '—'}
        </span>
      </div>
    </div>
  );
};
