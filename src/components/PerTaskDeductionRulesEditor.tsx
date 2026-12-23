import React from 'react';
import { AllowedTaskType, TASK_TYPES, TaskTypeDeductionRule } from '../types';
import {
  Wrench,
  PlusCircle,
  Activity,
  Truck,
  HelpCircle,
  Clock,
  ShieldAlert,
  Copy,
} from 'lucide-react';

interface Props {
  rules: Record<AllowedTaskType, TaskTypeDeductionRule>;
  unitLabel: string;
  onChangeRule: (
    taskType: AllowedTaskType,
    field: keyof TaskTypeDeductionRule,
    value: number
  ) => void;
  onApplyFirstToAll: () => void;
}

const getTaskMeta = (type: AllowedTaskType) => {
  switch (type) {
    case 'صيانة':
      return {
        icon: Wrench,
        border: 'border-blue-200 dark:border-blue-500/30',
        badge:
          'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
      };
    case 'تنصيب':
      return {
        icon: PlusCircle,
        border: 'border-emerald-200 dark:border-emerald-500/30',
        badge:
          'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
      };
    case 'ضعف':
      return {
        icon: Activity,
        border: 'border-amber-200 dark:border-amber-500/30',
        badge:
          'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
      };
    case 'دلفري':
      return {
        icon: Truck,
        border: 'border-cyan-200 dark:border-cyan-500/30',
        badge:
          'bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-500/30',
      };
    case 'مشاكل اخرى':
      return {
        icon: HelpCircle,
        border: 'border-purple-200 dark:border-purple-500/30',
        badge:
          'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30',
      };
  }
};

export const PerTaskDeductionRulesEditor: React.FC<Props> = ({
  rules,
  unitLabel,
  onChangeRule,
  onApplyFirstToAll,
}) => {
  const safeUnit = unitLabel.trim() || 'د.ع';

  const handleNumberInput = (
    taskType: AllowedTaskType,
    field: keyof TaskTypeDeductionRule,
    raw: string
  ) => {
    const parsed = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onChangeRule(taskType, field, parsed);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
            الوقت المسموح ونسبة الخصم لكل نوع مهمة
          </h4>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            اضبط مهلة القبول ومهلة الإنجاز والخصم لكل نوع مهمة بشكل مستقل (وضع 0 يعطّل الخصم لذلك الحقل).
          </p>
        </div>

        <button
          type="button"
          onClick={onApplyFirstToAll}
          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          title="نسخ إعدادات مهمة الصيانة وتطبيقها على باقي أنواع المهام"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>نسخ قيم «صيانة» للكل</span>
        </button>
      </div>

      <div className="space-y-2.5">
        {TASK_TYPES.map((t) => {
          const meta = getTaskMeta(t.id);
          const Icon = meta.icon;
          const rule = rules[t.id];

          return (
            <div
              key={t.id}
              className={`p-3 sm:p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border ${meta.border} space-y-2.5`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${meta.badge}`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.label}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* Accept delay */}
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-500/25 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>تأخير القبول</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        المسموح (دقيقة)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={rule.acceptDelayMinutes}
                        onChange={(e) =>
                          handleNumberInput(t.id, 'acceptDelayMinutes', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-1 truncate">
                        الخصم ({safeUnit})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={rule.acceptDelayDeduction}
                        onChange={(e) =>
                          handleNumberInput(t.id, 'acceptDelayDeduction', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-rose-600 dark:text-rose-300 font-mono font-bold tabular-nums focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Completion delay */}
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-500/25 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>تأخير الإنجاز</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        المسموح (دقيقة)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={rule.completionDelayMinutes}
                        onChange={(e) =>
                          handleNumberInput(t.id, 'completionDelayMinutes', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white font-mono tabular-nums focus:outline-none focus:border-rose-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-400 mb-1 truncate">
                        الخصم ({safeUnit})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={rule.completionDelayDeduction}
                        onChange={(e) =>
                          handleNumberInput(t.id, 'completionDelayDeduction', e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-rose-600 dark:text-rose-300 font-mono font-bold tabular-nums focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
