import React, { useState } from 'react';
import { MaintenanceTask, TaskStatus } from '../types';
import { History, ChevronDown, ChevronUp, X, Clock, User as UserIcon, FileText, CheckCircle2, AlertCircle, RotateCcw } from 'lucide-react';

export function getTaskStatusLabel(status: TaskStatus): string {
  switch (status) {
    case 'ready':
      return 'لوحة المهام (جاهزة)';
    case 'pending':
      return 'بانتظار القبول';
    case 'in_progress':
      return 'قيد التنفيذ';
    case 'paused':
      return 'متوقفة مؤقتاً';
    case 'suspended':
      return 'معلقة';
    case 'rejected':
      return 'مرفوضة / مغلقة';
    case 'completed':
      return 'منجزة';
    default:
      return status;
  }
}

export function getTaskStatusColorClass(status: TaskStatus): string {
  switch (status) {
    case 'completed':
      return 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30';
    case 'in_progress':
      return 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30';
    case 'pending':
      return 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';
    case 'paused':
    case 'suspended':
      return 'bg-orange-50 dark:bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-200 dark:border-orange-500/30';
    case 'rejected':
      return 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30';
    case 'ready':
    default:
      return 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30';
  }
}

export function formatArabicDateTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

interface BgChipProps {
  bg?: string;
  compact?: boolean;
}

export const TaskBgChip: React.FC<BgChipProps> = ({ bg, compact = false }) => {
  const cleanBg = (bg || '').trim();
  if (!cleanBg) return null;

  return (
    <span
      dir="ltr"
      title={`يوزر: ${cleanBg}`}
      className={`inline-flex items-center gap-1 font-mono font-bold rounded-md border bg-sky-50 dark:bg-sky-500/10 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-500/30 ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      }`}
    >
      <span className="text-[9px] font-sans font-black opacity-75">يوزر:</span>
      <span className="truncate max-w-[180px]">{cleanBg}</span>
    </span>
  );
};

interface ReopenHistoryBadgeProps {
  task: MaintenanceTask;
}

export const TaskReopenHistoryBadge: React.FC<ReopenHistoryBadgeProps> = ({ task }) => {
  const [open, setOpen] = useState(false);
  const history = Array.isArray(task.reopenHistory) ? task.reopenHistory : [];
  if (history.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 text-[10px] font-bold transition-colors cursor-pointer"
        title="عرض السجل والملاحظات السابقة قبل إعادة الفتح"
      >
        <History className="w-3 h-3 shrink-0" />
        <span className="tabular-nums">سجل سابق ({history.length})</span>
        {open ? <ChevronUp className="w-3 h-3 shrink-0" /> : <ChevronDown className="w-3 h-3 shrink-0" />}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 dark:bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150"
          dir="rtl"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-amber-50/60 dark:bg-amber-950/20">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                    سجل المهمة السابقة ({task.taskNumber})
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                      {task.subscriberName}
                    </span>
                    <TaskBgChip bg={task.bg} compact />
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              {[...history].reverse().map((item) => (
                <div
                  key={`${task.id}_reopen_${item.round}_${item.reopenedAt}`}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-[10px] tabular-nums">
                        <RotateCcw className="w-3 h-3" />
                        المرة السابقة #{item.round}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${getTaskStatusColorClass(
                          item.previousStatus
                        )}`}
                      >
                        {getTaskStatusLabel(item.previousStatus)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                        {item.previousTaskType}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                      أُعيد فتحها: {formatArabicDateTime(item.reopenedAt)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-slate-500 dark:text-slate-400">الفني السابق:</span>
                      <span className="font-bold truncate">{item.previousAssignedToName}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-slate-500 dark:text-slate-400">تاريخ الإنشاء السابق:</span>
                      <span className="font-semibold tabular-nums">
                        {formatArabicDateTime(item.previousCreatedAt)}
                      </span>
                    </div>
                    {item.previousCompletedAt && (
                      <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>تاريخ الإنجاز:</span>
                        <span className="font-bold tabular-nums">
                          {formatArabicDateTime(item.previousCompletedAt)}
                          {item.previousDurationFormatted ? ` (${item.previousDurationFormatted})` : ''}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <RotateCcw className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="text-slate-500 dark:text-slate-400">أُعيد فتحها بواسطة:</span>
                      <span className="font-bold">{item.reopenedBy}</span>
                    </div>
                  </div>

                  {item.previousNotes && (
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <FileText className="w-3 h-3" />
                        <span>الملاحظات السابقة:</span>
                      </div>
                      <p className="text-[11px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {item.previousNotes}
                      </p>
                    </div>
                  )}

                  {item.previousCompletionNotes && (
                    <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-500/30 space-y-1">
                      <div className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>ملاحظات إنجاز الفني السابقة:</span>
                      </div>
                      <p className="text-[11px] text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap leading-relaxed">
                        {item.previousCompletionNotes}
                      </p>
                    </div>
                  )}

                  {item.previousRejectReason && (
                    <div className="p-2.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-500/30 space-y-1">
                      <div className="text-[10px] font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        <span>
                          سبب الرفض/الإغلاق السابق
                          {item.previousRejectedByName ? ` (${item.previousRejectedByName})` : ''}:
                        </span>
                      </div>
                      <p className="text-[11px] text-rose-900 dark:text-rose-200 whitespace-pre-wrap">
                        {item.previousRejectReason}
                      </p>
                    </div>
                  )}

                  {(item.previousPauseReason || item.previousSuspendReason) && (
                    <div className="p-2.5 rounded-lg bg-orange-50/70 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-500/30 space-y-1">
                      {item.previousPauseReason && (
                        <p className="text-[11px] text-orange-900 dark:text-orange-200">
                          <strong>سبب التوقف المؤقت:</strong> {item.previousPauseReason}
                        </p>
                      )}
                      {item.previousSuspendReason && (
                        <p className="text-[11px] text-orange-900 dark:text-orange-200">
                          <strong>سبب التعليق:</strong> {item.previousSuspendReason}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
