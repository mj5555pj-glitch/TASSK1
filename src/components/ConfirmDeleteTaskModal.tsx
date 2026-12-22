import React, { useState } from 'react';
import { MaintenanceTask } from '../types';
import { formatIQD } from '../utils/warehouse';
import { Trash2, AlertTriangle, X } from 'lucide-react';

interface Props {
  task: MaintenanceTask;
  onConfirm: (taskId: string) => Promise<void> | void;
  onClose: () => void;
}

export const ConfirmDeleteTaskModal: React.FC<Props> = ({ task, onConfirm, onClose }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    try {
      setBusy(true);
      setError(null);
      await onConfirm(task.id);
      onClose();
    } catch (err) {
      console.error('Failed to delete task:', err);
      setError(err instanceof Error ? err.message : 'تعذر حذف المهمة، يرجى المحاولة مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 dark:bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-150"
      dir="rtl"
    >
      <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 space-y-4 animate-in zoom-in-95 duration-150">
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                تأكيد حذف المهمة
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                {task.taskNumber}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900 dark:text-white truncate">
              {task.subscriberName}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold shrink-0">
              {task.taskType}
            </span>
          </div>
          {task.assignedToName && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              الفني: <span className="font-bold text-slate-700 dark:text-slate-300">{task.assignedToName}</span>
            </div>
          )}
          {Number(task.collectionAmount) > 0 && (
            <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300 tabular-nums">
              مبلغ التحصيل: {formatIQD(Number(task.collectionAmount))}
            </div>
          )}
        </div>

        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-[11px] font-bold text-rose-800 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>سيتم حذف المهمة نهائياً من قاعدة البيانات ولا يمكن التراجع عن ذلك.</span>
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-black shadow-sm cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{busy ? 'جاري الحذف...' : 'تأكيد الحذف'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
