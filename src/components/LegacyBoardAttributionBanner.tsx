import React, { useState } from 'react';
import { MaintenanceTask, User } from '../types';
import { getLegacyUnattributedBoardTasks } from '../utils/taskSource';
import { getSupervisorLabel } from '../utils/permissions';
import { ShieldCheck, Sparkles } from 'lucide-react';

interface Props {
  tasks: MaintenanceTask[];
  allUsers: User[];
  onAttributeToSupervisor?: (supervisor: User) => Promise<number>;
}

export const LegacyBoardAttributionBanner: React.FC<Props> = ({
  tasks,
  allUsers,
  onAttributeToSupervisor,
}) => {
  const supervisors = allUsers.filter((u) => u.role === 'supervisor');
  const legacyTasks = getLegacyUnattributedBoardTasks(tasks, allUsers);

  const [selectedSupId, setSelectedSupId] = useState<string>(supervisors[0]?.id || '');
  const [isApplying, setIsApplying] = useState(false);

  if (!onAttributeToSupervisor || supervisors.length === 0 || legacyTasks.length === 0) {
    return null;
  }

  const targetSup =
    supervisors.find((s) => s.id === selectedSupId) || supervisors[0];

  const handleApply = async () => {
    if (!targetSup || isApplying) return;
    try {
      setIsApplying(true);
      await onAttributeToSupervisor(targetSup);
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="p-3.5 sm:p-4 rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-500/35 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs shadow-xs">
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-500/30 flex items-center justify-center shrink-0 mt-0.5">
          <Sparkles className="w-4 h-4" />
        </div>
        <div className="space-y-0.5">
          <div className="font-bold text-indigo-950 dark:text-indigo-100">
            توجد ({legacyTasks.length}) مهمة سابقة محوّلة من لوحة المهام قبل التحديث بدون اسم المرسِل
          </div>
          <p className="text-[11px] text-indigo-800/85 dark:text-indigo-300/85 leading-relaxed">
            تظهر حالياً باسم المدير لأنها أُرسلت قبل حفظ هوية المرسِل. إذا كانت محوّلة من قِبل مسؤول الصيانات أو مسؤول الحسابات، اختر الحساب واضغط الزر لحفظ التعديل نهائياً.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {supervisors.length > 1 && (
          <select
            value={targetSup?.id || ''}
            onChange={(e) => setSelectedSupId(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/40 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
          >
            {supervisors.map((s) => (
              <option key={s.id} value={s.id}>
                {getSupervisorLabel(s)}: {s.fullName}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={handleApply}
          disabled={isApplying || !targetSup}
          className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            {isApplying
              ? 'جاري التطبيق على المهام السابقة...'
              : `تطبيق على المهام السابقة (${targetSup.fullName})`}
          </span>
        </button>
      </div>
    </div>
  );
};
