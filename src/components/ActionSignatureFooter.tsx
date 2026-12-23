import React from 'react';
import { PenLine } from 'lucide-react';
import { MaintenanceTask, UserRole } from '../types';

export interface ActionSignatureItem {
  label: string;
  name?: string | null;
  role?: UserRole | string;
  tone?: 'slate' | 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'cyan' | 'violet';
}

export function buildTaskSignatureItems(task: MaintenanceTask): ActionSignatureItem[] {
  const items: ActionSignatureItem[] = [];

  if (task.createdBy && task.createdBy.trim()) {
    items.push({
      label: task.dispatchedFromBoard ? 'رُفعت بواسطة' : 'أُرسلت بواسطة',
      name: task.createdBy,
      role: task.createdByRole,
      tone: 'blue',
    });
  }

  if (
    task.dispatchedBy &&
    task.dispatchedBy.trim() &&
    (task.dispatchedFromBoard || task.dispatchedBy.trim() !== (task.createdBy || '').trim())
  ) {
    items.push({
      label: 'توجيه المهمة',
      name: task.dispatchedBy,
      role: task.dispatchedByRole,
      tone: 'indigo',
    });
  }

  if (
    task.status === 'completed' &&
    task.assignedToName &&
    task.assignedToId &&
    task.assignedToId !== 'all' &&
    task.assignedToId !== 'board'
  ) {
    items.push({
      label: 'الإنجاز',
      name: task.assignedToName,
      role: 'technician',
      tone: 'emerald',
    });
  }

  if ((task.status === 'rejected' || task.rejectedAt) && task.rejectedByName) {
    items.push({
      label: 'الرفض',
      name: task.rejectedByName,
      role: 'technician',
      tone: 'rose',
    });
  }

  if (task.followUpReviewedBy) {
    items.push({
      label: task.followUpStatus === 'approved' ? 'موافقة المتابعة' : 'مراجعة المتابعة',
      name: task.followUpReviewedBy,
      tone: task.followUpStatus === 'approved' ? 'cyan' : 'rose',
    });
  }

  if (task.followUpWhatsAppSentBy) {
    items.push({
      label: 'واتساب المتابعة',
      name: task.followUpWhatsAppSentBy,
      tone: 'emerald',
    });
  }

  if (task.collectionSettled && task.collectionSettledBy) {
    items.push({
      label: 'تصفير التحصيل',
      name: task.collectionSettledBy,
      tone: 'emerald',
    });
  }

  return items;
}

interface Props {
  items: ActionSignatureItem[];
  className?: string;
  compact?: boolean;
}

export function getSignatureRoleLabel(role?: UserRole | string): string {
  switch (role) {
    case 'manager':
      return 'المدير';
    case 'supervisor':
      return 'مشرف';
    case 'follow_up':
      return 'متابعة';
    case 'technician':
      return 'فني';
    default:
      return '';
  }
}

const TONE_CLASSES: Record<NonNullable<ActionSignatureItem['tone']>, string> = {
  slate: 'text-slate-700 dark:text-slate-300',
  blue: 'text-blue-700 dark:text-blue-300',
  emerald: 'text-emerald-700 dark:text-emerald-300',
  amber: 'text-amber-700 dark:text-amber-300',
  rose: 'text-rose-700 dark:text-rose-300',
  indigo: 'text-indigo-700 dark:text-indigo-300',
  cyan: 'text-cyan-700 dark:text-cyan-300',
  violet: 'text-violet-700 dark:text-violet-300',
};

export const ActionSignatureFooter: React.FC<Props> = ({
  items,
  className = '',
  compact = false,
}) => {
  const validItems = items
    .map((item) => ({
      ...item,
      cleanName: typeof item.name === 'string' ? item.name.trim() : '',
    }))
    .filter((item) => item.cleanName.length > 0);

  if (validItems.length === 0) return null;

  return (
    <div
      className={`border-t border-slate-200/70 dark:border-slate-800/80 ${
        compact ? 'pt-1.5 mt-1.5 text-[10px]' : 'pt-2 mt-2 text-[10px] sm:text-[11px]'
      } flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-500 dark:text-slate-400 ${className}`}
    >
      <PenLine className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
      {validItems.map((item, idx) => {
        const roleLabel = getSignatureRoleLabel(item.role);
        const toneClass = TONE_CLASSES[item.tone || 'slate'];
        return (
          <React.Fragment key={`${item.label}_${idx}`}>
            {idx > 0 && (
              <span className="text-slate-300 dark:text-slate-700 select-none" aria-hidden="true">
                •
              </span>
            )}
            <span className="inline-flex items-center gap-1 min-w-0">
              <span>{item.label}:</span>
              <strong className={`font-bold ${toneClass} truncate max-w-[160px]`}>
                {item.cleanName}
              </strong>
              {roleLabel && (
                <span className="text-[9px] sm:text-[10px] text-slate-400 dark:text-slate-500">
                  ({roleLabel})
                </span>
              )}
            </span>
          </React.Fragment>
        );
      })}
    </div>
  );
};
