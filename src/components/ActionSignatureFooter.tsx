import React from 'react';
import { PenLine } from 'lucide-react';
import { MaintenanceTask, User, UserRole } from '../types';
import { getAccountRoleLabel } from '../utils/permissions';

export interface ActionSignatureItem {
  label: string;
  name?: string | null;
  userId?: string | null;
  role?: UserRole | string;
  roleLabel?: string;
  tone?: 'slate' | 'blue' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'cyan' | 'violet';
}

function findUserForSignature(
  allUsers: User[] | undefined,
  userId?: string | null,
  name?: string | null
): User | undefined {
  if (!allUsers || allUsers.length === 0) return undefined;
  if (userId) {
    const byId = allUsers.find((u) => u.id === userId);
    if (byId) return byId;
  }
  const cleanName = (name || '').trim();
  if (cleanName) {
    return allUsers.find((u) => (u.fullName || '').trim() === cleanName);
  }
  return undefined;
}

export function buildTaskSignatureItems(
  task: MaintenanceTask,
  allUsers?: User[]
): ActionSignatureItem[] {
  const items: ActionSignatureItem[] = [];

  if (task.createdBy && task.createdBy.trim()) {
    const matchedCreator = findUserForSignature(allUsers, undefined, task.createdBy);
    items.push({
      label: task.dispatchedFromBoard ? 'رُفعت بواسطة' : 'أُرسلت بواسطة',
      name: task.createdBy,
      role: task.createdByRole || matchedCreator?.role,
      roleLabel: getAccountRoleLabel(task.createdByRole || matchedCreator?.role, matchedCreator),
      tone: 'blue',
    });
  }

  if (
    task.dispatchedBy &&
    task.dispatchedBy.trim() &&
    (task.dispatchedFromBoard || task.dispatchedBy.trim() !== (task.createdBy || '').trim())
  ) {
    const matchedDispatcher = findUserForSignature(
      allUsers,
      task.dispatchedById,
      task.dispatchedBy
    );
    items.push({
      label: 'توجيه المهمة',
      name: task.dispatchedBy,
      userId: task.dispatchedById,
      role: task.dispatchedByRole || matchedDispatcher?.role,
      roleLabel: getAccountRoleLabel(
        task.dispatchedByRole || matchedDispatcher?.role,
        matchedDispatcher
      ),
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
      userId: task.assignedToId,
      role: 'technician',
      tone: 'emerald',
    });
  }

  if ((task.status === 'rejected' || task.rejectedAt) && task.rejectedByName) {
    items.push({
      label: 'الرفض',
      name: task.rejectedByName,
      userId: task.rejectedById,
      role: 'technician',
      tone: 'rose',
    });
  }

  if (task.followUpReviewedBy) {
    const matchedReviewer = findUserForSignature(
      allUsers,
      task.followUpReviewedById,
      task.followUpReviewedBy
    );
    items.push({
      label: task.followUpStatus === 'approved' ? 'موافقة المتابعة' : 'مراجعة المتابعة',
      name: task.followUpReviewedBy,
      userId: task.followUpReviewedById,
      role: matchedReviewer?.role,
      roleLabel: matchedReviewer
        ? getAccountRoleLabel(matchedReviewer.role, matchedReviewer)
        : undefined,
      tone: task.followUpStatus === 'approved' ? 'cyan' : 'rose',
    });
  }

  if (task.followUpWhatsAppSentBy) {
    const matchedSender = findUserForSignature(allUsers, undefined, task.followUpWhatsAppSentBy);
    items.push({
      label: 'واتساب المتابعة',
      name: task.followUpWhatsAppSentBy,
      role: matchedSender?.role,
      roleLabel: matchedSender
        ? getAccountRoleLabel(matchedSender.role, matchedSender)
        : undefined,
      tone: 'emerald',
    });
  }

  if (task.collectionSettled && task.collectionSettledBy) {
    const matchedSettler = findUserForSignature(allUsers, undefined, task.collectionSettledBy);
    items.push({
      label: 'تصفير التحصيل',
      name: task.collectionSettledBy,
      role: matchedSettler?.role,
      roleLabel: matchedSettler
        ? getAccountRoleLabel(matchedSettler.role, matchedSettler)
        : undefined,
      tone: 'emerald',
    });
  }

  return items;
}

interface Props {
  items: ActionSignatureItem[];
  allUsers?: User[];
  className?: string;
  compact?: boolean;
}

export function getSignatureRoleLabel(
  role?: UserRole | string,
  user?: Pick<User, 'supervisorType' | 'specialty'> | null
): string {
  return getAccountRoleLabel(role, user);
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
  allUsers,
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
        const matchedUser =
          !item.roleLabel && allUsers
            ? findUserForSignature(allUsers, item.userId, item.cleanName)
            : undefined;
        const roleLabel =
          item.roleLabel ||
          getSignatureRoleLabel(item.role || matchedUser?.role, matchedUser);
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
