import React, { useState } from 'react';
import { MaintenanceTask, User, MaterialUsageRecord } from '../types';
import { formatArabicDateTime, getRetentionCountdown } from '../utils/time';
import { getTelUrl } from '../utils/whatsapp';
import { formatIQD, formatQuantity } from '../utils/warehouse';
import { getTaskDispatchSourceInfo, DispatchSourceCategory } from '../utils/taskSource';
import { getEffectiveFollowUpStatus } from '../utils/followUp';
import { WhatsAppPreviewModal } from './WhatsAppPreviewModal';
import { TaskEditModal, TaskModalMode, TaskEditPayload } from './TaskEditModal';
import { LegacyBoardAttributionBanner } from './LegacyBoardAttributionBanner';
import { ConfirmDeleteTaskModal } from './ConfirmDeleteTaskModal';
import { SpeedTestSummaryCard } from './SpeedTestSummaryCard';
import { ActionSignatureFooter, buildTaskSignatureItems } from './ActionSignatureFooter';
import { TaskBgChip, TaskReopenHistoryBadge } from './TaskBgAndHistoryBadge';
import {
  CheckCircle2,
  Calendar,
  Trash2,
  Download,
  Search,
  Phone,
  MessageSquare,
  Clock,
  Edit3,
  RotateCw,
  PauseCircle,
  XCircle,
  Play,
  Filter,
  X,
  Package,
  Coins,
  RotateCcw,
  Shield,
  ShieldCheck,
  BadgeCheck,
  Calculator,
} from 'lucide-react';

type ArchiveStatusFilter =
  | 'all'
  | 'suspended'
  | 'rejected'
  | 'completed'
  | 'paused'
  | 'in_progress'
  | 'pending';

interface Props {
  tasks: MaintenanceTask[];
  technicians: User[];
  allUsers?: User[];
  materialUsages?: MaterialUsageRecord[];
  whatsappTemplate?: string;
  onOpenWhatsAppTemplate?: () => void;
  onDeleteTask: (taskId: string) => Promise<void>;
  onUpdateTask: (taskId: string, updates: Partial<MaintenanceTask>) => Promise<void>;
  onResendCompletedTask: (data: TaskEditPayload) => Promise<void>;
  onResendExistingTask?: (task: MaintenanceTask, overrides: TaskEditPayload) => Promise<void>;
  onSettleTaskCollection?: (taskId: string) => Promise<void>;
  onPurgeExpired: () => Promise<number>;
  onAttributeLegacyBoardTasks?: (supervisor: User) => Promise<number>;
}

const resolveArchiveTaskStatus = (
  task: MaintenanceTask
): Exclude<ArchiveStatusFilter, 'all'> => {
  if (task.status === 'completed' || !!task.completedAt) return 'completed';
  if (task.status === 'rejected' || !!task.rejectedAt) return 'rejected';
  if (task.status === 'suspended') return 'suspended';
  if (task.status === 'paused') return 'paused';
  if (task.status === 'in_progress' || !!task.acceptedAt) return 'in_progress';
  return 'pending';
};

export const ArchivePage: React.FC<Props> = ({
  tasks,
  technicians,
  allUsers = [],
  materialUsages = [],
  whatsappTemplate,
  onOpenWhatsAppTemplate,
  onDeleteTask,
  onUpdateTask,
  onResendCompletedTask,
  onResendExistingTask,
  onSettleTaskCollection,
  onPurgeExpired,
  onAttributeLegacyBoardTasks,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ArchiveStatusFilter>('all');
  const [selectedTechId, setSelectedTechId] = useState<string>('all');
  const [senderFilter, setSenderFilter] = useState<'all' | DispatchSourceCategory>('all');
  const [selectedWhatsAppTask, setSelectedWhatsAppTask] = useState<MaintenanceTask | null>(null);
  const [editingTaskState, setEditingTaskState] = useState<{ task: MaintenanceTask; mode: TaskModalMode } | null>(null);
  const [settlingTaskId, setSettlingTaskId] = useState<string | null>(null);
  const [isPurging, setIsPurging] = useState(false);
  const [pendingDeleteTask, setPendingDeleteTask] = useState<MaintenanceTask | null>(null);

  const archiveTasks = tasks.filter((t) => t.status !== 'ready');

  const completedTasks = archiveTasks.filter((t) => resolveArchiveTaskStatus(t) === 'completed');
  const suspendedTasks = archiveTasks.filter((t) => resolveArchiveTaskStatus(t) === 'suspended');
  const rejectedTasks = archiveTasks.filter((t) => resolveArchiveTaskStatus(t) === 'rejected');
  const pausedTasks = archiveTasks.filter((t) => resolveArchiveTaskStatus(t) === 'paused');
  const inProgressTasks = archiveTasks.filter((t) => resolveArchiveTaskStatus(t) === 'in_progress');
  const pendingTasks = archiveTasks.filter((t) => resolveArchiveTaskStatus(t) === 'pending');

  const selectedTechObj =
    selectedTechId !== 'all' && selectedTechId !== 'all_broadcast'
      ? technicians.find((tech) => tech.id === selectedTechId)
      : undefined;

  const matchesTechnicianSelection = (t: MaintenanceTask) => {
    if (selectedTechId === 'all') return true;
    if (selectedTechId === 'all_broadcast') {
      return t.assignedToId === 'all' || !t.assignedToId;
    }
    return (
      t.assignedToId === selectedTechId ||
      t.rejectedById === selectedTechId ||
      (!!selectedTechObj && t.assignedToName?.trim() === selectedTechObj.fullName?.trim())
    );
  };

  const archiveMatchingSearchAndTech = archiveTasks.filter((t) => {
    const q = searchQuery.toLowerCase();
    const dispatchInfo = getTaskDispatchSourceInfo(t, allUsers);
    const matchSearch =
      !q ||
      t.subscriberName.toLowerCase().includes(q) ||
      (t.bg || '').toLowerCase().includes(q) ||
      t.phone.includes(searchQuery) ||
      t.taskNumber.toLowerCase().includes(q) ||
      t.taskType.toLowerCase().includes(q) ||
      t.assignedToName.toLowerCase().includes(q) ||
      (t.dispatchedBy || '').toLowerCase().includes(q) ||
      (t.createdBy || '').toLowerCase().includes(q) ||
      dispatchInfo.label.toLowerCase().includes(q) ||
      (t.rejectedByName || '').toLowerCase().includes(q) ||
      (t.rejectReason || '').toLowerCase().includes(q) ||
      (t.suspendReason || '').toLowerCase().includes(q) ||
      (t.pauseReason || '').toLowerCase().includes(q);
    return matchSearch && matchesTechnicianSelection(t);
  });

  const maintenanceSupervisorSentCount = archiveMatchingSearchAndTech.filter(
    (t) => getTaskDispatchSourceInfo(t, allUsers).senderCategory === 'maintenance_supervisor'
  ).length;
  const accountsSupervisorSentCount = archiveMatchingSearchAndTech.filter(
    (t) => getTaskDispatchSourceInfo(t, allUsers).senderCategory === 'accounts_supervisor'
  ).length;
  const managerSentCount = archiveMatchingSearchAndTech.filter(
    (t) => getTaskDispatchSourceInfo(t, allUsers).senderCategory === 'manager'
  ).length;

  const filteredTasks = archiveMatchingSearchAndTech.filter((t) => {
    const taskStatus = resolveArchiveTaskStatus(t);
    const matchStatus = statusFilter === 'all' || taskStatus === statusFilter;
    const dispatchInfo = getTaskDispatchSourceInfo(t, allUsers);
    const matchSender =
      senderFilter === 'all' || dispatchInfo.senderCategory === senderFilter;
    return matchStatus && matchSender;
  });

  const hasAnyActiveFilter =
    statusFilter !== 'all' ||
    selectedTechId !== 'all' ||
    senderFilter !== 'all' ||
    searchQuery.trim() !== '';

  const getStatusLabel = (status: Exclude<ArchiveStatusFilter, 'all'>) => {
    switch (status) {
      case 'completed':
        return 'مكتملة';
      case 'rejected':
        return 'مرفوضة / مغلقة';
      case 'suspended':
        return 'معلقة';
      case 'paused':
        return 'متوقفة مؤقتاً';
      case 'in_progress':
        return 'قيد التنفيذ';
      case 'pending':
      default:
        return 'بانتظار القبول';
    }
  };

  const getCardAppearance = (status: Exclude<ArchiveStatusFilter, 'all'>) => {
    switch (status) {
      case 'rejected':
        return {
          border: 'border-rose-300 dark:border-rose-500/40',
          badge: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
          icon: <XCircle className="w-3.5 h-3.5" />,
        };
      case 'suspended':
        return {
          border: 'border-orange-300 dark:border-orange-500/40',
          badge: 'bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/30',
          icon: <PauseCircle className="w-3.5 h-3.5" />,
        };
      case 'paused':
        return {
          border: 'border-yellow-300 dark:border-yellow-500/40',
          badge: 'bg-yellow-50 dark:bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border-yellow-300 dark:border-yellow-500/30',
          icon: <Clock className="w-3.5 h-3.5" />,
        };
      case 'in_progress':
        return {
          border: 'border-blue-300 dark:border-blue-500/40',
          badge: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
          icon: <Play className="w-3.5 h-3.5" />,
        };
      case 'pending':
        return {
          border: 'border-amber-300 dark:border-amber-500/40',
          badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
          icon: <Clock className="w-3.5 h-3.5" />,
        };
      case 'completed':
      default:
        return {
          border: 'border-slate-200 dark:border-slate-800',
          badge: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20',
          icon: <CheckCircle2 className="w-3.5 h-3.5" />,
        };
    }
  };

  const handlePurge = async () => {
    try {
      setIsPurging(true);
      const count = await onPurgeExpired();
      if (count > 0) {
        alert(`تم حذف ${count} مهمة منتهية تجاوزت مدة الحفظ (7 أيام).`);
      } else {
        alert('كافة المهام المسجلة حالياً ضمن فترة الأسبوع المسموح بها.');
      }
    } finally {
      setIsPurging(false);
    }
  };

  const handleExportCSV = () => {
    const headers = [
      'رقم المهمة',
      'الحالة',
      'نوع المهمة',
      'المشترك',
      'يوزر',
      'الهاتف',
      'الفني',
      'مصدر الإرسال',
      'وقت الإرسال',
      'وقت القبول',
      'وقت الانتهاء / الإغلاق',
      'الوقت المستغرق',
      'مبلغ التحصيل (د.ع)',
      'حالة التصفير',
      'السبب (رفض/تعليق/إيقاف)',
      'التنزيل (Mbps)',
      'الرفع (Mbps)',
      'الشركة المجهزة',
      'ملاحظات',
    ];
    const rows = filteredTasks.map((t) => {
      const status = resolveArchiveTaskStatus(t);
      const dispatchInfo = getTaskDispatchSourceInfo(t, allUsers);
      const reason = t.rejectReason || t.suspendReason || t.pauseReason || '';
      const endTime = t.completedAt || t.rejectedAt || t.suspendedAt || t.pausedAt || '';
      const collectAmt = Math.max(0, Number(t.collectionAmount) || 0);
      const settleLabel =
        collectAmt <= 0
          ? 'بدون تحصيل'
          : status === 'rejected'
            ? 'مغلقة (غير محتسب)'
            : status === 'completed'
              ? t.collectionSettled
                ? 'تم التصفير'
                : 'بذمة الفني'
              : 'بانتظار الإنجاز';
      return [
        t.taskNumber,
        `"${getStatusLabel(status)}"`,
        `"${t.taskType}"`,
        `"${t.subscriberName}"`,
        `"${t.bg || ''}"`,
        `"${t.phone}"`,
        `"${t.rejectedByName || t.assignedToName}"`,
        `"${dispatchInfo.label}"`,
        `"${t.createdAt}"`,
        `"${t.acceptedAt || ''}"`,
        `"${endTime}"`,
        `"${t.durationFormatted || ''}"`,
        `${collectAmt}`,
        `"${settleLabel}"`,
        `"${reason}"`,
        t.speedTest ? `${t.speedTest.downloadMbps}` : '',
        t.speedTest ? `${t.speedTest.uploadMbps}` : '',
        `"${(t.speedTest?.ispName || '').replace(/"/g, '""')}"`,
        `"${t.completionNotes || t.notes || ''}"`,
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `سجل_جميع_المهام_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Retention Policy Banner & Quick Actions */}
      <div className="p-4 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300 shadow-xs dark:shadow-none">
        <div className="flex items-center gap-2.5">
          <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>
            <strong className="text-slate-900 dark:text-white">سجل وأرشيف جميع المهام (7 أيام):</strong> يعرض كافة التاسكات المكتملة، المعلقة، المرفوضة/المغلقة، والجارية قبل حذفها تلقائياً بعد أسبوع.
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto shrink-0">
          <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{completedTasks.length} منجزة</span>
          </span>

          <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-500/20">
            <PauseCircle className="w-3.5 h-3.5" />
            <span>{suspendedTasks.length} معلقة</span>
          </span>

          <span className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20">
            <XCircle className="w-3.5 h-3.5" />
            <span>{rejectedTasks.length} مرفوضة</span>
          </span>

          <button
            type="button"
            onClick={handlePurge}
            disabled={isPurging}
            className="flex-1 sm:flex-none px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            title="فحص وحذف المهام الأقدم من 7 أيام"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="truncate">{isPurging ? 'جاري الفحص...' : 'فحص سجلات 7 أيام'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>تصدير CSV</span>
          </button>
        </div>
      </div>

      <LegacyBoardAttributionBanner
        tasks={tasks}
        allUsers={allUsers}
        onAttributeToSupervisor={onAttributeLegacyBoardTasks}
      />

      {/* Search & Status Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute right-3 top-3 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث في السجل والأرشيف باسم المشترك، الهاتف، رقم المهمة، الفني، أو سبب الرفض/التعليق..."
              className="w-full pr-9 pl-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs text-slate-600 dark:text-slate-400 shrink-0">الفني:</span>
            <select
              value={selectedTechId}
              onChange={(e) => setSelectedTechId(e.target.value)}
              className={`p-2.5 rounded-xl text-xs focus:outline-none sm:min-w-[170px] border transition-colors ${
                selectedTechId !== 'all'
                  ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-400 dark:border-blue-500/60 text-blue-900 dark:text-blue-200 font-bold'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-200'
              }`}
            >
              <option value="all">جميع الفنيين</option>
              {technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.fullName}
                </option>
              ))}
              <option value="all_broadcast">متاحة للكل (غير محددة لفني)</option>
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 font-bold ml-1">
            <Filter className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>تصفية السجل:</span>
          </div>

          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              statusFilter === 'all'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 border-slate-900 dark:border-white shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
            }`}
          >
            <span>جميع التاسكات</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-black/10 dark:bg-white/15 tabular-nums">
              {tasks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('suspended')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              statusFilter === 'suspended'
                ? 'bg-orange-600 text-white border-orange-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/25 hover:border-orange-400/70'
            }`}
          >
            <PauseCircle className="w-3.5 h-3.5" />
            <span>المعلقة</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-orange-500/15 tabular-nums">
              {suspendedTasks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('rejected')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              statusFilter === 'rejected'
                ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/25 hover:border-rose-400/70'
            }`}
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>المرفوضة / المغلقة</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-rose-500/15 tabular-nums">
              {rejectedTasks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('completed')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              statusFilter === 'completed'
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/25 hover:border-emerald-400/70'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>المكتملة</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-emerald-500/15 tabular-nums">
              {completedTasks.length}
            </span>
          </button>

          {pausedTasks.length > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('paused')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
                statusFilter === 'paused'
                  ? 'bg-yellow-500 text-slate-950 border-yellow-400 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-950 text-yellow-800 dark:text-yellow-300 border-yellow-300 dark:border-yellow-500/25'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>الموقوفة مؤقتاً</span>
              <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-yellow-500/15 tabular-nums">
                {pausedTasks.length}
              </span>
            </button>
          )}

          {inProgressTasks.length > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('in_progress')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
                statusFilter === 'in_progress'
                  ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-950 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/25'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>الجارية</span>
              <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-blue-500/15 tabular-nums">
                {inProgressTasks.length}
              </span>
            </button>
          )}

          {pendingTasks.length > 0 && (
            <button
              type="button"
              onClick={() => setStatusFilter('pending')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
                statusFilter === 'pending'
                  ? 'bg-amber-600 text-white border-amber-500 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-950 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/25'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>بانتظار القبول</span>
              <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-amber-500/15 tabular-nums">
                {pendingTasks.length}
              </span>
            </button>
          )}

          {statusFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="mr-auto text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/70"
            >
              <X className="w-3.5 h-3.5" />
              <span>إلغاء فرز الحالة</span>
            </button>
          )}
        </div>

        {/* شريط فرز المهام حسب مصدر الإرسال */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 font-bold ml-1">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>فرز حسب مصدر الإرسال:</span>
          </div>

          <button
            type="button"
            onClick={() => setSenderFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              senderFilter === 'all'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 border-slate-900 dark:border-white shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
            }`}
          >
            <span>الكل</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-black/10 dark:bg-white/15 tabular-nums">
              {archiveMatchingSearchAndTech.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSenderFilter((prev) =>
                prev === 'maintenance_supervisor' ? 'all' : 'maintenance_supervisor'
              )
            }
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              senderFilter === 'maintenance_supervisor'
                ? 'bg-violet-600 text-white border-violet-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-500/25 hover:border-violet-400/70'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>مسؤول الصيانات</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-violet-500/15 tabular-nums">
              {maintenanceSupervisorSentCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSenderFilter((prev) =>
                prev === 'accounts_supervisor' ? 'all' : 'accounts_supervisor'
              )
            }
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              senderFilter === 'accounts_supervisor'
                ? 'bg-teal-600 text-white border-teal-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/25 hover:border-teal-400/70'
            }`}
          >
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span>مسؤول الحسابات</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-teal-500/15 tabular-nums">
              {accountsSupervisorSentCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSenderFilter((prev) => (prev === 'manager' ? 'all' : 'manager'))
            }
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              senderFilter === 'manager'
                ? 'bg-amber-600 text-white border-amber-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/25 hover:border-amber-400/70'
            }`}
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span>المدير</span>
            <span className="px-1.5 py-0.5 rounded-md text-[10px] bg-amber-500/15 tabular-nums">
              {managerSentCount}
            </span>
          </button>

          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedTechId('all');
                setSenderFilter('all');
                setStatusFilter('all');
              }}
              className="mr-auto text-xs text-rose-700 dark:text-rose-300 hover:text-rose-900 dark:hover:text-white flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>إعادة ضبط الفلاتر</span>
            </button>
          )}
        </div>
      </div>

      {/* Tasks Cards */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          لا توجد مهام مطابقة للبحث أو التصنيف المختار حالياً.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((task) => {
            const status = resolveArchiveTaskStatus(task);
            const appearance = getCardAppearance(status);
            const isCompleted = status === 'completed';

            return (
              <div
                key={task.id}
                className={`bg-white dark:bg-slate-900 border ${appearance.border} rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm dark:shadow-none`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400" dir="ltr">
                      {task.taskNumber}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700">
                      نوع المهمة: {task.taskType}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                      {status === 'rejected' ? 'رفضها: ' : 'الفني: '}
                      {status === 'rejected'
                        ? task.rejectedByName || task.assignedToName
                        : task.assignedToName}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2.5 py-0.5 rounded-lg text-xs font-bold border flex items-center gap-1 ${appearance.badge}`}>
                      {appearance.icon}
                      <span>{getStatusLabel(status)}</span>
                    </span>
                    {getEffectiveFollowUpStatus(task) === 'approved' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
                        <BadgeCheck className="w-3.5 h-3.5" />
                        <span>مصدّقة من المتابعة</span>
                      </span>
                    )}
                    {getEffectiveFollowUpStatus(task) === 'rejected' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>ملاحظة متابعة</span>
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingDeleteTask(task)}
                      className="p-1 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                      title="حذف من السجل"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Subscriber details & WhatsApp / Phone */}
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-slate-500 dark:text-slate-400">اسم المشترك:</span>
                    <div className="flex flex-wrap items-center gap-1.5 justify-end">
                      <span className="text-slate-900 dark:text-white font-bold">{task.subscriberName}</span>
                      <TaskBgChip bg={task.bg} compact />
                      <TaskReopenHistoryBadge task={task} />
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">رقم الهاتف:</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">{task.phone}</span>
                      <a
                        href={getTelUrl(task.phone)}
                        className="p-1 bg-blue-50 dark:bg-blue-600/20 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white rounded-md transition-colors"
                        title="اتصال هاتفي"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setSelectedWhatsAppTask(task)}
                        className="p-1 bg-emerald-50 dark:bg-emerald-600/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white rounded-md transition-colors"
                        title="رسالة واتساب مسبقة الصياغة"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Dispatch Source */}
                {(() => {
                  const dispatchInfo = getTaskDispatchSourceInfo(task, allUsers);
                  return (
                    <div className="mt-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">مصدر الإرسال:</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${dispatchInfo.badgeClass}`}
                      >
                        {dispatchInfo.senderCategory === 'accounts_supervisor' ? (
                          <Calculator className="w-3 h-3 shrink-0" />
                        ) : dispatchInfo.senderCategory === 'maintenance_supervisor' ? (
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                        ) : (
                          <Shield className="w-3 h-3 shrink-0" />
                        )}
                        <span>{dispatchInfo.label}</span>
                      </span>
                    </div>
                  );
                })()}

                {/* Status Reasons & Notes */}
                {status === 'rejected' && task.rejectReason && (
                  <div className="mt-2.5 p-2.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs text-rose-900 dark:text-rose-200">
                    <span className="text-rose-700 dark:text-rose-400 font-bold block mb-0.5">سبب الرفض (مهمة مغلقة):</span>
                    {task.rejectReason}
                  </div>
                )}

                {status === 'suspended' && task.suspendReason && (
                  <div className="mt-2.5 p-2.5 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-500/30 rounded-xl text-xs text-orange-900 dark:text-orange-200">
                    <span className="text-orange-700 dark:text-orange-400 font-bold block mb-0.5">سبب تعليق المهمة:</span>
                    {task.suspendReason}
                  </div>
                )}

                {status === 'paused' && task.pauseReason && (
                  <div className="mt-2.5 p-2.5 bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-300 dark:border-yellow-500/30 rounded-xl text-xs text-yellow-900 dark:text-yellow-200">
                    <span className="text-yellow-800 dark:text-yellow-400 font-bold block mb-0.5">سبب الإيقاف المؤقت:</span>
                    {task.pauseReason}
                  </div>
                )}

                {task.notes && (
                  <div className="mt-2.5 p-2.5 bg-slate-100/80 dark:bg-slate-800/40 rounded-xl text-xs text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-transparent">
                    <span className="text-slate-500 dark:text-slate-400 font-semibold block mb-0.5">ملاحظات البلاغ:</span>
                    {task.notes}
                  </div>
                )}

                {task.completionNotes && (
                  <div className="mt-2 p-2.5 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/30 rounded-xl text-xs text-slate-700 dark:text-slate-300">
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold block mb-0.5">ملاحظات الإنجاز من الفني:</span>
                    {task.completionNotes}
                  </div>
                )}

                {task.speedTest && (
                  <div className="mt-2.5">
                    <SpeedTestSummaryCard speedTest={task.speedTest} compact />
                  </div>
                )}

                {(() => {
                  const collectAmt = Math.max(0, Number(task.collectionAmount) || 0);
                  if (collectAmt <= 0) return null;
                  const isSettled = !!task.collectionSettled;
                  const isRejected = status === 'rejected';

                  return (
                    <div
                      className={`mt-2.5 p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                        isRejected
                          ? 'bg-slate-100 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                          : isCompleted && isSettled
                            ? 'bg-emerald-50 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-500/35'
                            : isCompleted && !isSettled
                              ? 'bg-rose-50 dark:bg-rose-950/25 border-rose-300 dark:border-rose-500/40'
                              : 'bg-amber-50 dark:bg-amber-950/25 border-amber-200 dark:border-amber-500/35'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="font-bold flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                          <Coins className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>
                            {isRejected
                              ? 'تحصيل المشترك (مغلقة/مرفوضة):'
                              : isCompleted && isSettled
                                ? 'مبلغ تحصيل المهمة (تم التصفير):'
                                : isCompleted
                                  ? 'مبلغ تحصيل بذمة الفني للمدير:'
                                  : 'مطلوب تحصيله من المشترك:'}
                          </span>
                        </div>
                        {isCompleted && isSettled && task.collectionSettledAt && (
                          <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                            تم التصفير بواسطة {task.collectionSettledBy || 'المدير'} بتاريخ {formatArabicDateTime(task.collectionSettledAt)}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono font-black ${
                            isRejected
                              ? 'text-slate-500 line-through'
                              : isCompleted && !isSettled
                                ? 'text-rose-700 dark:text-rose-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                          dir="ltr"
                        >
                          {formatIQD(collectAmt)}
                        </span>

                        {isCompleted && !isSettled && onSettleTaskCollection && (
                          <button
                            type="button"
                            disabled={settlingTaskId === task.id}
                            onClick={async () => {
                              try {
                                setSettlingTaskId(task.id);
                                await onSettleTaskCollection(task.id);
                              } finally {
                                setSettlingTaskId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 shadow-xs disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{settlingTaskId === task.id ? 'جاري...' : 'تصفير المبلغ'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {(() => {
                  const taskUsages = materialUsages.filter((u) => u.taskId === task.id);
                  if (taskUsages.length === 0) return null;
                  return (
                    <div className="mt-2 p-2.5 bg-indigo-50 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-500/30 rounded-xl text-xs space-y-1">
                      <span className="text-indigo-700 dark:text-indigo-300 font-bold flex items-center gap-1">
                        <Package className="w-3.5 h-3.5" />
                        <span>المواد المصروفة ({taskUsages.length}):</span>
                      </span>
                      {taskUsages.map((u) => (
                        <div key={u.id} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {u.materialName} × {formatQuantity(u.quantity)} {u.unit}
                          </span>
                          <span className="font-mono font-bold text-rose-700 dark:text-rose-400" dir="ltr">
                            {u.billingType === 'free' ? 'مجاني' : `${formatIQD(u.totalAmount)} ${u.isSettled ? '(مصفّر)' : '(بالذمة)'}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {/* Timestamps */}
                <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div>
                    <span className="text-slate-500 block">وقت الإرسال:</span>
                    <span className="text-slate-700 dark:text-slate-300">{formatArabicDateTime(task.createdAt)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">وقت القبول:</span>
                    <span className="text-slate-700 dark:text-slate-300">{formatArabicDateTime(task.acceptedAt)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">
                      {status === 'rejected'
                        ? 'وقت الرفض / الإغلاق:'
                        : status === 'suspended'
                          ? 'وقت التعليق:'
                          : status === 'paused'
                            ? 'وقت الإيقاف:'
                            : 'وقت الانتهاء:'}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300">
                      {formatArabicDateTime(
                        status === 'rejected'
                          ? task.rejectedAt ?? null
                          : status === 'suspended'
                            ? task.suspendedAt ?? null
                            : status === 'paused'
                              ? task.pausedAt ?? null
                              : task.completedAt
                      )}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">الوقت المستغرق:</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">{task.durationFormatted || '—'}</span>
                  </div>
                </div>

                <ActionSignatureFooter items={buildTaskSignatureItems(task, allUsers)} />

                {/* Retention Countdown & Actions */}
                <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800/60 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[10px] text-slate-500 flex items-center gap-2">
                    <span>صلاحية السجل: {getRetentionCountdown(task.createdAt)}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTaskState({
                          task,
                          mode: isCompleted || !onResendExistingTask ? 'resend_completed' : 'resend_existing',
                        })
                      }
                      className="text-xs bg-emerald-50 dark:bg-emerald-600/15 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                      title={
                        isCompleted
                          ? 'إعادة إرسال هذه المهمة المنجزة كمهمة جديدة'
                          : 'إعادة إرسال هذه المهمة للفني أو للكل'
                      }
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>إعادة إرسال المهمة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTaskState({ task, mode: 'edit' })}
                      className="text-xs bg-blue-50 dark:bg-blue-600/15 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-200 dark:border-blue-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                      title="تعديل معلومات المهمة أو تبديل الفني"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* WhatsApp Modal */}
      {selectedWhatsAppTask && (
        <WhatsAppPreviewModal
          task={selectedWhatsAppTask}
          technicianName={selectedWhatsAppTask.rejectedByName || selectedWhatsAppTask.assignedToName}
          customTemplate={whatsappTemplate}
          onEditGlobalTemplate={onOpenWhatsAppTemplate}
          onClose={() => setSelectedWhatsAppTask(null)}
        />
      )}

      {/* Task Edit / Resend Modal */}
      {editingTaskState && (
        <TaskEditModal
          task={editingTaskState.task}
          mode={editingTaskState.mode}
          technicians={technicians}
          allUsers={allUsers}
          onSaveEdit={onUpdateTask}
          onResendExisting={onResendExistingTask}
          onResendAsNew={onResendCompletedTask}
          onClose={() => setEditingTaskState(null)}
        />
      )}

      {pendingDeleteTask && (
        <ConfirmDeleteTaskModal
          task={pendingDeleteTask}
          onConfirm={onDeleteTask}
          onClose={() => setPendingDeleteTask(null)}
        />
      )}
    </div>
  );
};
