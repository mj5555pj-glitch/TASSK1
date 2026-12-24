import React, { useMemo, useState } from 'react';
import { FollowUpReviewStatus, MaintenanceTask, TaskStatus, User } from '../types';
import {
  getEffectiveFollowUpStatus,
  getFollowUpActionLabel,
  getFollowUpActionTimestamp,
  getFollowUpTechnicianNote,
  hasTechnicianAction,
  resolveFollowUpTaskAction,
} from '../utils/followUp';
import { formatArabicDateTime } from '../utils/time';
import { getTelUrl } from '../utils/whatsapp';
import { WhatsAppPreviewModal } from './WhatsAppPreviewModal';
import { SpeedTestSummaryCard } from './SpeedTestSummaryCard';
import { ActionSignatureFooter, buildTaskSignatureItems } from './ActionSignatureFooter';
import { TaskBgChip, TaskReopenHistoryBadge } from './TaskBgAndHistoryBadge';
import {
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  Clock,
  PauseCircle,
  PlayCircle,
  AlertTriangle,
  Search,
  Phone,
  MessageSquare,
  Check,
  RotateCcw,
  Settings2,
  BadgeCheck,
  UserCheck,
  Send,
  History,
} from 'lucide-react';

interface Props {
  currentUser: User;
  tasks: MaintenanceTask[];
  technicians: User[];
  allUsers?: User[];
  followUpWhatsAppTemplate: string;
  onReviewTask: (params: {
    taskId: string;
    status: Exclude<FollowUpReviewStatus, 'pending_review'>;
    actionSnapshot: TaskStatus;
    note?: string;
  }) => Promise<void>;
  onMarkWhatsAppSent: (taskId: string) => Promise<void>;
  onOpenFollowUpTemplate?: () => void;
}

type ReviewFilter = 'pending_review' | 'completed_pending' | 'approved' | 'rejected' | 'all';
type ActionFilter = 'all' | 'completed' | 'rejected' | 'suspended' | 'paused';

function getActionBadgeClasses(action: TaskStatus): string {
  switch (action) {
    case 'completed':
      return 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30';
    case 'rejected':
      return 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30';
    case 'suspended':
      return 'bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/30';
    case 'paused':
      return 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';
    default:
      return 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30';
  }
}

function getActionIcon(action: TaskStatus) {
  switch (action) {
    case 'completed':
      return <CheckCircle2 className="w-3.5 h-3.5" />;
    case 'rejected':
      return <XCircle className="w-3.5 h-3.5" />;
    case 'suspended':
      return <AlertTriangle className="w-3.5 h-3.5" />;
    case 'paused':
      return <PauseCircle className="w-3.5 h-3.5" />;
    default:
      return <PlayCircle className="w-3.5 h-3.5" />;
  }
}

export const FollowUpPage: React.FC<Props> = ({
  tasks,
  technicians,
  allUsers = [],
  followUpWhatsAppTemplate,
  onReviewTask,
  onMarkWhatsAppSent,
  onOpenFollowUpTemplate,
}) => {
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('pending_review');
  const [actionFilter, setActionFilter] = useState<ActionFilter>('all');
  const [selectedTechId, setSelectedTechId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [whatsAppTask, setWhatsAppTask] = useState<MaintenanceTask | null>(null);
  const [noteOpenTaskId, setNoteOpenTaskId] = useState<string | null>(null);
  const [pendingDecision, setPendingDecision] = useState<'approved' | 'rejected'>('rejected');
  const [noteText, setNoteText] = useState<string>('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Include completed tasks + ANY task where a technician has taken an action
  const actedTasks = useMemo(() => {
    return tasks
      .filter(hasTechnicianAction)
      .sort((a, b) => {
        const aTime = new Date(getFollowUpActionTimestamp(a) || a.createdAt).getTime();
        const bTime = new Date(getFollowUpActionTimestamp(b) || b.createdAt).getTime();
        return bTime - aTime;
      });
  }, [tasks]);

  const stats = useMemo(() => {
    let pendingAll = 0;
    let completedPending = 0;
    let approved = 0;
    let rejected = 0;

    actedTasks.forEach((task) => {
      const reviewStatus = getEffectiveFollowUpStatus(task);
      const action = resolveFollowUpTaskAction(task);
      if (reviewStatus === 'pending_review') {
        pendingAll += 1;
        if (action === 'completed') completedPending += 1;
      } else if (reviewStatus === 'approved') {
        approved += 1;
      } else if (reviewStatus === 'rejected') {
        rejected += 1;
      }
    });

    return { pendingAll, completedPending, approved, rejected };
  }, [actedTasks]);

  const actionCounts = useMemo(() => {
    const counts: Record<ActionFilter, number> = {
      all: actedTasks.length,
      completed: 0,
      rejected: 0,
      suspended: 0,
      paused: 0,
    };
    actedTasks.forEach((t) => {
      const act = resolveFollowUpTaskAction(t);
      if (act === 'completed' || act === 'rejected' || act === 'suspended' || act === 'paused') {
        counts[act] += 1;
      }
    });
    return counts;
  }, [actedTasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return actedTasks.filter((task) => {
      const action = resolveFollowUpTaskAction(task);
      const reviewStatus = getEffectiveFollowUpStatus(task);

      if (reviewFilter === 'pending_review' && reviewStatus !== 'pending_review') return false;
      if (reviewFilter === 'completed_pending' && (reviewStatus !== 'pending_review' || action !== 'completed')) return false;
      if (reviewFilter === 'approved' && reviewStatus !== 'approved') return false;
      if (reviewFilter === 'rejected' && reviewStatus !== 'rejected') return false;

      if (actionFilter !== 'all' && action !== actionFilter) return false;

      if (selectedTechId !== 'all') {
        const matchesTech =
          task.assignedToId === selectedTechId || task.rejectedById === selectedTechId;
        if (!matchesTech) return false;
      }

      if (q) {
        const hay = [
          task.taskNumber,
          task.subscriberName,
          task.bg || '',
          task.phone,
          task.taskType,
          task.assignedToName,
          task.rejectedByName || '',
          task.notes || '',
          task.completionNotes || '',
          task.rejectReason || '',
          task.suspendReason || '',
          task.pauseReason || '',
          task.followUpNote || '',
          task.speedTest?.ispName || '',
          ...(task.followUpRejectionHistory || []).flatMap((h) => [
            h.followUpNote || '',
            h.previousCompletionNotes || '',
            h.rejectedBy || '',
          ]),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [actedTasks, reviewFilter, actionFilter, selectedTechId, searchQuery]);

  const handleSubmitReview = async (
    task: MaintenanceTask,
    decision: 'approved' | 'rejected',
    note?: string
  ) => {
    const actionSnapshot = resolveFollowUpTaskAction(task);
    if (!actionSnapshot) return;

    const cleanNote = (note || '').trim();
    const isRejectingCompleted = decision === 'rejected' && actionSnapshot === 'completed';
    if (isRejectingCompleted && !cleanNote) {
      setNoteError('يرجى كتابة سبب رفض المهمة ليظهر للفني ويُحفظ في سجل المتابعة.');
      return;
    }

    try {
      setNoteError(null);
      setSavingTaskId(task.id);
      await onReviewTask({
        taskId: task.id,
        status: decision,
        actionSnapshot,
        note: cleanNote,
      });
      setNoteOpenTaskId(null);
      setNoteText('');
      setFeedback(
        decision === 'approved'
          ? actionSnapshot === 'completed'
            ? `تم تصديق المهمة المكتملة (${task.taskNumber}) بنجاح.`
            : `تمت الموافقة وتوثيق مراجعة المهمة (${task.taskNumber}).`
          : isRejectingCompleted
          ? `تم رفض المهمة (${task.taskNumber}) وإعادتها للفني (جارية) مع حفظ الملاحظات السابقة.`
          : `تم تسجيل ملاحظة / رفض مراجعة المهمة (${task.taskNumber}).`
      );
      setTimeout(() => setFeedback(null), 4000);
    } catch (err) {
      console.error('Failed to submit follow-up review:', err);
      setNoteError(err instanceof Error ? err.message : 'تعذر حفظ القرار، يرجى المحاولة مرة أخرى.');
    } finally {
      setSavingTaskId(null);
    }
  };

  const openNoteBox = (task: MaintenanceTask, decision: 'approved' | 'rejected') => {
    setNoteOpenTaskId(task.id);
    setPendingDecision(decision);
    setNoteError(null);
    const action = resolveFollowUpTaskAction(task);
    // Start fresh when rejecting a completed task so reviewer writes the specific new rejection reason
    if (decision === 'rejected' && action === 'completed') {
      setNoteText('');
    } else {
      setNoteText(task.followUpNote || '');
    }
  };

  const whatsAppTaskStatusLabel = whatsAppTask
    ? getFollowUpActionLabel(resolveFollowUpTaskAction(whatsAppTask) || whatsAppTask.status)
    : undefined;

  return (
    <div className="space-y-5" dir="rtl">
      {/* Page Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm dark:shadow-none">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-500/25 flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-white truncate">
              قسم المتابعة — مراجعة وتصديق المهام
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
              مراجعة وتصديق المهام المكتملة أو أي مهمة اتخذ الفني إجراءً عليها، ومراسلة المشترك عبر الواتساب
            </p>
          </div>
        </div>

        {onOpenFollowUpTemplate && (
          <button
            type="button"
            onClick={onOpenFollowUpTemplate}
            className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30 text-xs font-bold transition-colors shrink-0 cursor-pointer"
          >
            <Settings2 className="w-4 h-4" />
            <span>تعديل رسالة واتساب المتابعة</span>
          </button>
        )}
      </div>

      {/* Feedback Toast */}
      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2 animate-in fade-in">
          <BadgeCheck className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* 4 Interactive KPI Filter Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setReviewFilter('pending_review')}
          className={`text-right p-4 rounded-2xl border transition-all cursor-pointer ${
            reviewFilter === 'pending_review'
              ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-md shadow-amber-500/20'
              : 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-500/25 hover:border-amber-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-bold ${
                reviewFilter === 'pending_review' ? 'text-slate-900' : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              بانتظار المراجعة
            </span>
            <Clock
              className={`w-4 h-4 ${
                reviewFilter === 'pending_review' ? 'text-slate-900' : 'text-amber-600 dark:text-amber-400'
              }`}
            />
          </div>
          <div className="text-2xl sm:text-3xl font-black mt-1 tabular-nums">{stats.pendingAll}</div>
          <div
            className={`text-[11px] mt-0.5 ${
              reviewFilter === 'pending_review' ? 'text-slate-800 font-semibold' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            مهام بإجراءات فنية غير مراجَعة
          </div>
        </button>

        <button
          type="button"
          onClick={() => setReviewFilter('completed_pending')}
          className={`text-right p-4 rounded-2xl border transition-all cursor-pointer ${
            reviewFilter === 'completed_pending'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20'
              : 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-500/25 hover:border-emerald-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-bold ${
                reviewFilter === 'completed_pending' ? 'text-emerald-50' : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              مكتملة بانتظار التصديق
            </span>
            <CheckCircle2
              className={`w-4 h-4 ${
                reviewFilter === 'completed_pending' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
          </div>
          <div className="text-2xl sm:text-3xl font-black mt-1 tabular-nums">{stats.completedPending}</div>
          <div
            className={`text-[11px] mt-0.5 ${
              reviewFilter === 'completed_pending' ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            بانتظار اعتماد الإنجاز
          </div>
        </button>

        <button
          type="button"
          onClick={() => setReviewFilter('approved')}
          className={`text-right p-4 rounded-2xl border transition-all cursor-pointer ${
            reviewFilter === 'approved'
              ? 'bg-sky-600 text-white border-sky-600 shadow-md shadow-sky-600/20'
              : 'bg-white dark:bg-slate-900 border-sky-200 dark:border-sky-500/25 hover:border-sky-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-bold ${
                reviewFilter === 'approved' ? 'text-sky-50' : 'text-sky-700 dark:text-sky-300'
              }`}
            >
              تمت الموافقة والتصديق
            </span>
            <BadgeCheck
              className={`w-4 h-4 ${
                reviewFilter === 'approved' ? 'text-white' : 'text-sky-600 dark:text-sky-400'
              }`}
            />
          </div>
          <div className="text-2xl sm:text-3xl font-black mt-1 tabular-nums">{stats.approved}</div>
          <div
            className={`text-[11px] mt-0.5 ${
              reviewFilter === 'approved' ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            مهام مصدّقة ومعتمدة
          </div>
        </button>

        <button
          type="button"
          onClick={() => setReviewFilter('rejected')}
          className={`text-right p-4 rounded-2xl border transition-all cursor-pointer ${
            reviewFilter === 'rejected'
              ? 'bg-rose-600 text-white border-rose-600 shadow-md shadow-rose-600/20'
              : 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-500/25 hover:border-rose-400'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-bold ${
                reviewFilter === 'rejected' ? 'text-rose-50' : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              مرفوضة / عليها ملاحظة
            </span>
            <XCircle
              className={`w-4 h-4 ${
                reviewFilter === 'rejected' ? 'text-white' : 'text-rose-600 dark:text-rose-400'
              }`}
            />
          </div>
          <div className="text-2xl sm:text-3xl font-black mt-1 tabular-nums">{stats.rejected}</div>
          <div
            className={`text-[11px] mt-0.5 ${
              reviewFilter === 'rejected' ? 'text-rose-100' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            تحتاج متابعة أو إعادة مراجعة
          </div>
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm dark:shadow-none">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute right-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث برقم المهمة، اسم المشترك، الهاتف، الفني أو الملاحظات..."
              className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedTechId}
              onChange={(e) => setSelectedTechId(e.target.value)}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 cursor-pointer"
            >
              <option value="all">جميع الفنيين</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setReviewFilter('all')}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                reviewFilter === 'all'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              عرض الكل ({actedTasks.length})
            </button>
          </div>
        </div>

        {/* Action Type Filter Chips */}
        <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800">
          {(
            [
              { id: 'all', label: 'كل الإجراءات' },
              { id: 'completed', label: 'مكتملة' },
              { id: 'rejected', label: 'مرفوضة / مغلقة' },
              { id: 'suspended', label: 'معلقة' },
              { id: 'paused', label: 'متوقفة مؤقتاً' },
            ] as { id: ActionFilter; label: string }[]
          ).map((chip) => {
            const active = actionFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActionFilter(chip.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-500/40'
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                    active
                      ? 'bg-white/25 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {actionCounts[chip.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Task Review List */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2 shadow-sm dark:shadow-none">
          <ClipboardCheck className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
            لا توجد مهام مطابقة للفلتر المحدد حالياً
          </p>
          {(reviewFilter !== 'all' || actionFilter !== 'all' || selectedTechId !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setReviewFilter('all');
                setActionFilter('all');
                setSelectedTechId('all');
                setSearchQuery('');
              }}
              className="mt-1 text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              إعادة ضبط الفلاتر وعرض جميع المهام
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredTasks.map((task) => {
            const action = resolveFollowUpTaskAction(task) || task.status;
            const actionLabel = getFollowUpActionLabel(action);
            const reviewStatus = getEffectiveFollowUpStatus(task);
            const techNote = getFollowUpTechnicianNote(task);
            const actionTime = getFollowUpActionTimestamp(task);
            const isSaving = savingTaskId === task.id;
            const isNoteOpen = noteOpenTaskId === task.id;
            const techName =
              action === 'rejected'
                ? task.rejectedByName || task.assignedToName
                : task.assignedToName;
            const rejectionHistory = Array.isArray(task.followUpRejectionHistory)
              ? task.followUpRejectionHistory
              : [];
            const isReturnedInProgress = !!task.returnedByFollowUp && action === 'in_progress';
            const isRecompletedAfterRejection =
              action === 'completed' && rejectionHistory.length > 0 && reviewStatus === 'pending_review';

            return (
              <div
                key={task.id}
                className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-sm dark:shadow-none transition-all ${
                  reviewStatus === 'approved'
                    ? 'border-sky-300 dark:border-sky-500/40'
                    : reviewStatus === 'rejected'
                    ? 'border-rose-300 dark:border-rose-500/40'
                    : isRecompletedAfterRejection
                    ? 'border-amber-400 dark:border-amber-500/50 ring-1 ring-amber-200 dark:ring-amber-500/20'
                    : action === 'completed'
                    ? 'border-emerald-300 dark:border-emerald-500/35'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-black text-blue-600 dark:text-blue-400" dir="ltr">
                        {task.taskNumber}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                        {task.taskType}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1 ${getActionBadgeClasses(action)}`}
                      >
                        {getActionIcon(action)}
                        <span>{actionLabel}</span>
                      </span>
                      {isRecompletedAfterRejection && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-black bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 inline-flex items-center gap-1">
                          <History className="w-3 h-3" />
                          <span>أُعيد إنجازها بعد رفض المتابعة ({rejectionHistory.length})</span>
                        </span>
                      )}
                      {isReturnedInProgress && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-black bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 inline-flex items-center gap-1">
                          <RotateCcw className="w-3 h-3" />
                          <span>بانتظار إعادة إنجاز الفني</span>
                        </span>
                      )}
                    </div>

                    {/* Certification Status Badge */}
                    {reviewStatus === 'approved' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
                        <BadgeCheck className="w-3.5 h-3.5" />
                        <span>{action === 'completed' ? 'مكتملة ومصدّقة' : 'تمت المراجعة والموافقة'}</span>
                      </span>
                    ) : reviewStatus === 'rejected' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{isReturnedInProgress ? 'مرفوضة ومُعادة للفني' : 'مرفوضة / ملاحظة'}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{isRecompletedAfterRejection ? 'إعادة مراجعة' : 'بانتظار المراجعة'}</span>
                      </span>
                    )}
                  </div>

                  {/* Subscriber & Technician Box */}
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">المشترك:</span>
                      <div className="flex flex-wrap items-center gap-1.5 justify-end">
                        <span className="font-bold text-slate-900 dark:text-white">{task.subscriberName}</span>
                        <TaskBgChip bg={task.bg} compact />
                        <TaskReopenHistoryBadge task={task} />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80 dark:border-slate-800/80">
                      <span className="text-slate-500 dark:text-slate-400">الهاتف:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">
                          {task.phone}
                        </span>
                        <a
                          href={getTelUrl(task.phone)}
                          className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white transition-colors"
                          title="اتصال هاتفي بالمشترك"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80 dark:border-slate-800/80">
                      <span className="text-slate-500 dark:text-slate-400">
                        {action === 'rejected' ? 'الفني الذي أغلقها:' : 'الفني المنفذ:'}
                      </span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{techName}</span>
                      </span>
                    </div>
                  </div>

                  {/* Task Notes & Technician Action Notes */}
                  {task.notes && (
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-bold text-slate-500 dark:text-slate-400 block mb-0.5">
                        تفاصيل البلاغ:
                      </span>
                      {task.notes}
                    </div>
                  )}

                  {techNote && !isReturnedInProgress && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs ${
                        action === 'completed'
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                          : action === 'rejected'
                          ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200 dark:border-rose-500/30 text-rose-900 dark:text-rose-200'
                          : 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200'
                      }`}
                    >
                      <span className="font-bold block mb-0.5">
                        {action === 'completed' && rejectionHistory.length > 0
                          ? 'ملاحظة الفني الجديدة (بعد الإعادة):'
                          : `${techNote.label}:`}
                      </span>
                      {techNote.text}
                    </div>
                  )}

                  {task.speedTest && (
                    <SpeedTestSummaryCard speedTest={task.speedTest} compact />
                  )}

                  {/* Full Rejection & Prior Completion Notes History */}
                  {rejectionHistory.length > 0 && (
                    <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-500/35 space-y-2.5 text-xs">
                      <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-300 font-black">
                        <History className="w-3.5 h-3.5 shrink-0" />
                        <span>سجل الرفض والملاحظات السابقة ({rejectionHistory.length})</span>
                      </div>
                      <div className="space-y-2">
                        {rejectionHistory.map((entry, idx) => (
                          <div
                            key={`${entry.rejectedAt}-${idx}`}
                            className="p-2.5 rounded-lg bg-white/85 dark:bg-slate-900/80 border border-rose-200/80 dark:border-rose-500/25 space-y-1.5 text-[11px]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 text-slate-600 dark:text-slate-400">
                              <span className="font-bold text-rose-700 dark:text-rose-300">
                                الرفض رقم {entry.round || idx + 1} — بواسطة {entry.rejectedBy || 'قسم المتابعة'}
                              </span>
                              <span className="text-[10px]">{formatArabicDateTime(entry.rejectedAt)}</span>
                            </div>
                            <div className="text-rose-900 dark:text-rose-200">
                              <span className="font-bold">سبب رفض المتابعة: </span>
                              {entry.followUpNote}
                            </div>
                            <div className="text-emerald-900 dark:text-emerald-200 pt-1 border-t border-slate-100 dark:border-slate-800">
                              <span className="font-bold">
                                ملاحظة الفني {entry.round === 1 || idx === 0 ? 'الأولى' : 'السابقة'}:{' '}
                              </span>
                              {entry.previousCompletionNotes?.trim() ? (
                                <span>{entry.previousCompletionNotes}</span>
                              ) : (
                                <span className="text-slate-500 dark:text-slate-400 italic">بدون ملاحظة</span>
                              )}
                              {entry.previousCompletedAt && (
                                <span className="block text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  وقت الإنجاز السابق: {formatArabicDateTime(entry.previousCompletedAt)}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Timestamps */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">وقت الإرسال:</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        {formatArabicDateTime(task.createdAt)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">
                        {action === 'completed' ? 'وقت الإنجاز:' : 'وقت الإجراء:'}
                      </span>
                      <span className="text-slate-800 dark:text-slate-200 font-semibold">
                        {formatArabicDateTime(actionTime)}
                      </span>
                    </div>
                    {task.durationFormatted && (
                      <div>
                        <span className="text-slate-500 block">مدة التنفيذ:</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {task.durationFormatted}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Existing Follow-Up Decision & WhatsApp Sent Status */}
                  {(reviewStatus !== 'pending_review' || task.followUpWhatsAppSentAt) && (
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-[11px]">
                      {reviewStatus !== 'pending_review' && task.followUpReviewedAt && (
                        <div className="flex flex-wrap items-center justify-between gap-1 text-slate-600 dark:text-slate-400">
                          <span>
                            قرار المتابعة:{' '}
                            <strong className={reviewStatus === 'approved' ? 'text-sky-700 dark:text-sky-300' : 'text-rose-700 dark:text-rose-300'}>
                              {reviewStatus === 'approved' ? 'موافقة وتصديق' : 'مرفوض / ملاحظة'}
                            </strong>{' '}
                            بواسطة <strong className="text-slate-800 dark:text-slate-200">{task.followUpReviewedBy || 'قسم المتابعة'}</strong>
                          </span>
                          <span className="text-[10px]">{formatArabicDateTime(task.followUpReviewedAt)}</span>
                        </div>
                      )}
                      {reviewStatus !== 'pending_review' && task.followUpNote && (
                        <div className="text-slate-700 dark:text-slate-300 pt-0.5">
                          <span className="font-bold">ملاحظة المتابعة: </span>
                          {task.followUpNote}
                        </div>
                      )}
                      {task.followUpWhatsAppSentAt && (
                        <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold pt-0.5">
                          <Send className="w-3 h-3" />
                          <span>
                            تم إرسال رسالة واتساب المتابعة ({formatArabicDateTime(task.followUpWhatsAppSentAt)})
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Inline Decision Note Input */}
                  {isNoteOpen && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-sky-300 dark:border-sky-500/40 space-y-2 animate-in fade-in">
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        {pendingDecision === 'approved'
                          ? 'ملاحظة التصديق والموافقة (اختياري):'
                          : action === 'completed'
                          ? 'سبب الرفض (مطلوب) — ستُعاد المهمة للفني جارية مع حفظ الملاحظة السابقة:'
                          : 'سبب الرفض أو الملاحظة المطلوبة:'}
                      </label>
                      <textarea
                        value={noteText}
                        onChange={(e) => {
                          setNoteText(e.target.value);
                          if (noteError) setNoteError(null);
                        }}
                        rows={2}
                        placeholder={
                          pendingDecision === 'rejected' && action === 'completed'
                            ? 'مثال: لم يتم حل المشكلة بالكامل أو المشترك أفاد باستمرار الانقطاع...'
                            : 'اكتب ملاحظة قسم المتابعة هنا...'
                        }
                        className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500 resize-none"
                      />
                      {noteError && (
                        <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          {noteError}
                        </p>
                      )}
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setNoteOpenTaskId(null);
                            setNoteText('');
                            setNoteError(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleSubmitReview(task, pendingDecision, noteText)}
                          className={`px-3.5 py-1.5 rounded-lg text-white text-xs font-bold flex items-center gap-1 disabled:opacity-50 cursor-pointer ${
                            pendingDecision === 'approved'
                              ? 'bg-emerald-600 hover:bg-emerald-500'
                              : 'bg-rose-600 hover:bg-rose-500'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {isSaving
                              ? 'جاري الحفظ...'
                              : pendingDecision === 'approved'
                              ? 'تأكيد الموافقة والتصديق'
                              : action === 'completed'
                              ? 'تأكيد الرفض وإعادتها للفني'
                              : 'حفظ الملاحظة / الرفض'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <ActionSignatureFooter items={buildTaskSignatureItems(task, allUsers)} compact />

                {/* Action Footer */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWhatsAppTask(task)}
                    className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-600 dark:bg-emerald-500/15 dark:hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-500/30 text-xs font-bold transition-colors cursor-pointer"
                    title="إرسال رسالة واتساب المتابعة للمشترك"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>واتساب المتابعة</span>
                  </button>

                  {isReturnedInProgress ? (
                    <div className="flex-1 flex items-center justify-center px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] font-bold text-amber-800 dark:text-amber-300 text-center">
                      المهمة مُعادة حالياً للفني (جارية) — ستظهر للمراجعة تلقائياً عند إعادة إنجازها
                    </div>
                  ) : reviewStatus === 'pending_review' ? (
                    <>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSubmitReview(task, 'approved')}
                        className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 active:bg-sky-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <BadgeCheck className="w-4 h-4" />
                        <span>
                          {isSaving
                            ? 'جاري التصديق...'
                            : action === 'completed'
                            ? 'موافقة وتصديق المهمة'
                            : 'موافقة وتوثيق المراجعة'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => openNoteBox(task, 'rejected')}
                        className="flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 dark:bg-rose-500/15 dark:hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-500/30 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{action === 'completed' ? 'رفض وإعادة للفني' : 'رفض / ملاحظة'}</span>
                      </button>
                    </>
                  ) : (
                    <div className="flex-1 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() =>
                          openNoteBox(task, reviewStatus === 'approved' ? 'rejected' : 'approved')
                        }
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>
                          {reviewStatus === 'approved' && action === 'completed'
                            ? 'رفض وإعادة للفني'
                            : 'تعديل القرار'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Follow-Up WhatsApp Modal */}
      {whatsAppTask && (
        <WhatsAppPreviewModal
          task={whatsAppTask}
          technicianName={whatsAppTask.rejectedByName || whatsAppTask.assignedToName}
          customTemplate={followUpWhatsAppTemplate}
          mode="follow_up"
          taskStatusLabel={whatsAppTaskStatusLabel}
          onMessageSent={() => {
            void onMarkWhatsAppSent(whatsAppTask.id);
          }}
          onEditGlobalTemplate={onOpenFollowUpTemplate}
          onClose={() => setWhatsAppTask(null)}
        />
      )}
    </div>
  );
};
