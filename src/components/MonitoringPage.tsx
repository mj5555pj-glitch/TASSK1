import React, { useState, useEffect } from 'react';
import { MaintenanceTask, User, MaterialUsageRecord } from '../types';
import { 
  formatArabicDateTime, 
  formatDigitalTimer, 
  getRetentionCountdown, 
  isTaskUnacceptedOverdue, 
  getElapsedMinutes 
} from '../utils/time';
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
  Clock, 
  Play, 
  Phone, 
  MessageSquare, 
  User as UserIcon, 
  FileText, 
  Trash2, 
  Search, 
  CheckCircle2, 
  AlertTriangle,
  Users,
  PauseCircle,
  Edit3,
  RotateCw,
  Filter,
  X,
  XCircle,
  Package,
  Coins,
  Shield,
  ShieldCheck,
  BadgeCheck,
  Calculator,
} from 'lucide-react';

type MonitoringStatusFilter =
  | 'all'
  | 'in_progress'
  | 'suspended'
  | 'paused'
  | 'rejected'
  | 'pending'
  | 'completed_today';

interface Props {
  tasks: MaintenanceTask[];
  technicians: User[];
  allUsers?: User[];
  materialUsages?: MaterialUsageRecord[];
  whatsappTemplate?: string;
  onOpenWhatsAppTemplate?: () => void;
  onDeleteTask: (taskId: string) => Promise<void>;
  onUpdateTask: (taskId: string, updates: Partial<MaintenanceTask>) => Promise<void>;
  onResendExistingTask: (task: MaintenanceTask, overrides: TaskEditPayload) => Promise<void>;
  onCompleteTask?: (task: MaintenanceTask, notes?: string) => Promise<void>;
  onReassignToAll?: (taskId: string) => Promise<void>;
  onAttributeLegacyBoardTasks?: (supervisor: User) => Promise<number>;
}

export const MonitoringPage: React.FC<Props> = ({
  tasks,
  technicians,
  allUsers = [],
  materialUsages = [],
  whatsappTemplate,
  onOpenWhatsAppTemplate,
  onDeleteTask,
  onUpdateTask,
  onResendExistingTask,
  onCompleteTask,
  onReassignToAll,
  onAttributeLegacyBoardTasks,
}) => {
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [selectedTechId, setSelectedTechId] = useState<string>('all');
  const [senderFilter, setSenderFilter] = useState<'all' | DispatchSourceCategory>('all');
  const [statusFilter, setStatusFilter] = useState<MonitoringStatusFilter>('all');
  const [selectedWhatsAppTask, setSelectedWhatsAppTask] = useState<MaintenanceTask | null>(null);
  const [editingTaskState, setEditingTaskState] = useState<{ task: MaintenanceTask; mode: TaskModalMode } | null>(null);
  const [pendingDeleteTask, setPendingDeleteTask] = useState<MaintenanceTask | null>(null);

  const toggleStatusFilter = (target: Exclude<MonitoringStatusFilter, 'all'>) => {
    setStatusFilter((prev) => (prev === target ? 'all' : target));
  };

  // Live timer update
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const activeBoardTasks = tasks.filter((t) => t.status !== 'ready');

  const pendingTasks = activeBoardTasks.filter(
    (t) =>
      t.status !== 'rejected' &&
      !t.rejectedAt &&
      (t.status === 'pending' || (!t.acceptedAt && !t.completedAt && t.status !== 'paused' && t.status !== 'suspended'))
  );
  const inProgressTasks = activeBoardTasks.filter(
    (t) =>
      t.status !== 'paused' &&
      t.status !== 'suspended' &&
      t.status !== 'rejected' &&
      !t.rejectedAt &&
      !t.completedAt &&
      (t.status === 'in_progress' || !!t.acceptedAt)
  );
  const pausedTasks = activeBoardTasks.filter((t) => t.status === 'paused' && !t.completedAt);
  const suspendedTasks = activeBoardTasks.filter((t) => t.status === 'suspended' && !t.completedAt);
  const rejectedTasks = activeBoardTasks.filter((t) => (t.status === 'rejected' || !!t.rejectedAt) && !t.completedAt);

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

  const filterTasks = (taskList: MaintenanceTask[], ignoreSenderFilter = false) => {
    const q = searchQuery.toLowerCase();
    return taskList.filter((t) => {
      const dispatchInfo = getTaskDispatchSourceInfo(t, allUsers);
      const matchSearch =
        t.subscriberName.toLowerCase().includes(q) ||
        (t.bg || '').toLowerCase().includes(q) ||
        t.phone.includes(searchQuery) ||
        t.taskNumber.toLowerCase().includes(q) ||
        t.assignedToName.toLowerCase().includes(q) ||
        (t.dispatchedBy || '').toLowerCase().includes(q) ||
        (t.createdBy || '').toLowerCase().includes(q) ||
        dispatchInfo.label.toLowerCase().includes(q) ||
        (t.rejectedByName || '').toLowerCase().includes(q) ||
        (t.rejectReason || '').toLowerCase().includes(q);
      const matchType = filterType === 'all' || t.taskType === filterType;
      const matchTech = matchesTechnicianSelection(t);
      const matchSender =
        ignoreSenderFilter || senderFilter === 'all' || dispatchInfo.senderCategory === senderFilter;
      return matchSearch && matchType && matchTech && matchSender;
    });
  };

  const todayStr = new Date().toDateString();
  const todayCompletedTasks = tasks
    .filter((t) => {
      if (!t.completedAt && t.status !== 'completed') return false;
      const dateStr = t.completedAt || t.createdAt;
      try {
        return new Date(dateStr).toDateString() === todayStr;
      } catch {
        return false;
      }
    })
    .sort(
      (a, b) =>
        new Date(b.completedAt || b.createdAt).getTime() -
        new Date(a.completedAt || a.createdAt).getTime()
    );

  const filteredPending = filterTasks(pendingTasks);
  const filteredInProgress = filterTasks(inProgressTasks);
  const filteredPaused = filterTasks(pausedTasks);
  const filteredSuspended = filterTasks(suspendedTasks);
  const filteredRejected = filterTasks(rejectedTasks);
  const filteredTodayCompleted = filterTasks(todayCompletedTasks);

  const senderCountPool = filterTasks(
    statusFilter === 'completed_today'
      ? todayCompletedTasks
      : [
          ...inProgressTasks,
          ...suspendedTasks,
          ...pausedTasks,
          ...rejectedTasks,
          ...pendingTasks,
          ...todayCompletedTasks,
        ],
    true
  );
  const maintenanceSupervisorSentCount = senderCountPool.filter(
    (t) => getTaskDispatchSourceInfo(t, allUsers).senderCategory === 'maintenance_supervisor'
  ).length;
  const accountsSupervisorSentCount = senderCountPool.filter(
    (t) => getTaskDispatchSourceInfo(t, allUsers).senderCategory === 'accounts_supervisor'
  ).length;
  const managerSentCount = senderCountPool.filter(
    (t) => getTaskDispatchSourceInfo(t, allUsers).senderCategory === 'manager'
  ).length;
  const hasAnyActiveFilter =
    statusFilter !== 'all' ||
    filterType !== 'all' ||
    selectedTechId !== 'all' ||
    senderFilter !== 'all' ||
    searchQuery.trim() !== '';

  const renderDispatchSourceRow = (task: MaintenanceTask) => {
    const info = getTaskDispatchSourceInfo(task, allUsers);
    return (
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
        <span className="text-slate-500 dark:text-slate-400">مصدر الإرسال:</span>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${info.badgeClass}`}
        >
          {info.senderCategory === 'accounts_supervisor' ? (
            <Calculator className="w-3 h-3 shrink-0" />
          ) : info.senderCategory === 'maintenance_supervisor' ? (
            <ShieldCheck className="w-3 h-3 shrink-0" />
          ) : (
            <Shield className="w-3 h-3 shrink-0" />
          )}
          <span>{info.label}</span>
        </span>
      </div>
    );
  };

  const getTaskTypeBadge = (type: string) => {
    switch (type) {
      case 'صيانة':
        return 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-500/20';
      case 'تنصيب':
        return 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20';
      case 'ضعف':
        return 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/20';
      case 'دلفري':
        return 'bg-cyan-50 dark:bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-200 dark:border-cyan-500/20';
      case 'مشاكل اخرى':
      default:
        return 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-500/20';
    }
  };

  const todayCompletedCount = todayCompletedTasks.length;

  const overdueTasks = pendingTasks.filter((t) => isTaskUnacceptedOverdue(t.createdAt, 15, currentTime));

  return (
    <div className="space-y-6" dir="rtl">
      {/* تنبيه تلقائي عاجل للمدير عند وجود طلبات لم تقبل بعد 15 دقيقة */}
      {overdueTasks.length > 0 && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-500/60 rounded-2xl p-3.5 sm:p-5 shadow-md dark:shadow-xl dark:shadow-rose-950/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-300 dark:border-rose-500/40 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm sm:text-base font-bold text-rose-900 dark:text-rose-200">
                  تنبيه المدير: يوجد ({overdueTasks.length}) طلبات معلقة تجاوزت 15 دقيقة دون أن يقبلها أي فني!
                </span>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-600 dark:bg-rose-500 text-white animate-pulse">
                  متأخرة
                </span>
              </div>
              <p className="text-xs text-rose-700 dark:text-rose-300/80 mt-0.5">
                مضى أكثر من 15 دقيقة على الإرسال دون قبول. يمكنك الاتصال المباشر بالمشترك أو إعادة إرسال المهمة للكل فوراً.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* بطاقات الإحصائيات المطلوبة: بانتظار القبول، الجارية، المتوقفة مؤقتاً، المهام المعلقة، المهام المغلقة، إنجاز اليوم (قابلة للضغط للفرز السريع) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* بطاقة الطلبات بانتظار القبول */}
        <button
          type="button"
          onClick={() => toggleStatusFilter('pending')}
          className={`text-right rounded-2xl p-3.5 sm:p-4 shadow-sm dark:shadow-lg flex items-center justify-between gap-2 transition-all cursor-pointer ${
            statusFilter === 'pending'
              ? 'border-2 border-amber-500 dark:border-amber-400 ring-2 ring-amber-500/30 bg-amber-50 dark:bg-amber-950/20'
              : 'bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 hover:border-amber-400 dark:hover:border-amber-400/60'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-bold text-amber-800 dark:text-amber-300 block mb-0.5 truncate">بانتظار القبول</span>
            <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 tabular-nums">
              {pendingTasks.length} <span className="text-[11px] sm:text-xs font-normal text-slate-500 dark:text-slate-400">طلب</span>
            </div>
            <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block truncate">
              {statusFilter === 'pending' ? 'مفعّل — اضغط لإظهار الكل' : 'اضغط لعرضها فقط'}
            </span>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>

        {/* بطاقة الطلبات الجارية */}
        <button
          type="button"
          onClick={() => toggleStatusFilter('in_progress')}
          className={`text-right rounded-2xl p-3.5 sm:p-4 shadow-sm dark:shadow-lg flex items-center justify-between gap-2 transition-all cursor-pointer ${
            statusFilter === 'in_progress'
              ? 'border-2 border-blue-500 dark:border-blue-400 ring-2 ring-blue-500/30 bg-blue-50 dark:bg-blue-950/20'
              : 'bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/30 hover:border-blue-400 dark:hover:border-blue-400/60'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-bold text-blue-800 dark:text-blue-300 block mb-0.5 truncate">المهام الجارية</span>
            <div className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400 tabular-nums">
              {inProgressTasks.length} <span className="text-[11px] sm:text-xs font-normal text-slate-500 dark:text-slate-400">مهمة</span>
            </div>
            <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block truncate">
              {statusFilter === 'in_progress' ? 'مفعّل — اضغط لإظهار الكل' : 'اضغط لعرضها فقط'}
            </span>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20 flex items-center justify-center shrink-0">
            <Play className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>

        {/* بطاقة المهام المتوقفة مؤقتاً */}
        <button
          type="button"
          onClick={() => toggleStatusFilter('paused')}
          className={`text-right rounded-2xl p-3.5 sm:p-4 shadow-sm dark:shadow-lg flex items-center justify-between gap-2 transition-all cursor-pointer ${
            statusFilter === 'paused'
              ? 'border-2 border-yellow-500 dark:border-yellow-400 ring-2 ring-yellow-500/30 bg-yellow-50 dark:bg-yellow-950/20'
              : 'bg-white dark:bg-slate-900 border border-yellow-300 dark:border-yellow-500/30 hover:border-yellow-500 dark:hover:border-yellow-400/60'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-bold text-yellow-800 dark:text-yellow-300 block mb-0.5 truncate">الموقوفة مؤقتاً</span>
            <div className="text-xl sm:text-2xl font-black text-yellow-700 dark:text-yellow-400 tabular-nums">
              {pausedTasks.length} <span className="text-[11px] sm:text-xs font-normal text-slate-500 dark:text-slate-400">مهمة</span>
            </div>
            <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block truncate">
              {statusFilter === 'paused' ? 'مفعّل — اضغط لإظهار الكل' : 'اضغط لعرضها فقط'}
            </span>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-yellow-50 dark:bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border border-yellow-200 dark:border-yellow-500/20 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>

        {/* بطاقة المهام المعلقة من قبل الفني */}
        <button
          type="button"
          onClick={() => toggleStatusFilter('suspended')}
          className={`text-right rounded-2xl p-3.5 sm:p-4 shadow-sm dark:shadow-lg flex items-center justify-between gap-2 transition-all cursor-pointer ${
            statusFilter === 'suspended'
              ? 'border-2 border-orange-500 dark:border-orange-400 ring-2 ring-orange-500/30 bg-orange-50 dark:bg-orange-950/20'
              : 'bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-500/30 hover:border-orange-400 dark:hover:border-orange-400/60'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-bold text-orange-800 dark:text-orange-300 block mb-0.5 truncate">المهام المعلقة</span>
            <div className="text-xl sm:text-2xl font-black text-orange-600 dark:text-orange-400 tabular-nums">
              {suspendedTasks.length} <span className="text-[11px] sm:text-xs font-normal text-slate-500 dark:text-slate-400">مهمة</span>
            </div>
            <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block truncate">
              {statusFilter === 'suspended' ? 'مفعّل — اضغط لإظهار الكل' : 'اضغط لعرضها فقط'}
            </span>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-orange-50 dark:bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-500/20 flex items-center justify-center shrink-0">
            <PauseCircle className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>

        {/* بطاقة المهام المغلقة (الطلبات المرفوضة من الفني) */}
        <button
          type="button"
          onClick={() => toggleStatusFilter('rejected')}
          className={`text-right rounded-2xl p-3.5 sm:p-4 shadow-sm dark:shadow-lg flex items-center justify-between gap-2 transition-all cursor-pointer ${
            statusFilter === 'rejected'
              ? 'border-2 border-rose-500 dark:border-rose-400 ring-2 ring-rose-500/30 bg-rose-50 dark:bg-rose-950/20'
              : 'bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/30 hover:border-rose-400 dark:hover:border-rose-400/60'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-bold text-rose-800 dark:text-rose-300 block mb-0.5 truncate">المهام المغلقة</span>
            <div className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400 tabular-nums">
              {rejectedTasks.length} <span className="text-[11px] sm:text-xs font-normal text-slate-500 dark:text-slate-400">مغلقة</span>
            </div>
            <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block truncate">
              {statusFilter === 'rejected' ? 'مفعّل — اضغط لإظهار الكل' : 'رفضها الفني — اضغط لعرضها'}
            </span>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20 flex items-center justify-center shrink-0">
            <XCircle className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>

        {/* بطاقة إنجاز اليوم */}
        <button
          type="button"
          onClick={() => toggleStatusFilter('completed_today')}
          className={`text-right rounded-2xl p-3.5 sm:p-4 shadow-sm dark:shadow-lg flex items-center justify-between gap-2 transition-all cursor-pointer ${
            statusFilter === 'completed_today'
              ? 'border-2 border-emerald-500 dark:border-emerald-400 ring-2 ring-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/20'
              : 'bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 hover:border-emerald-400 dark:hover:border-emerald-400/60'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-bold text-emerald-800 dark:text-emerald-300 block mb-0.5 truncate">إنجاز اليوم</span>
            <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
              {todayCompletedCount} <span className="text-[11px] sm:text-xs font-normal text-slate-500 dark:text-slate-400">منجزة</span>
            </div>
            <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block truncate">
              {statusFilter === 'completed_today' ? 'مفعّل — اضغط لإظهار الكل' : 'اضغط لعرض مهام اليوم'}
            </span>
          </div>
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </button>
      </div>

      <LegacyBoardAttributionBanner
        tasks={tasks}
        allUsers={allUsers}
        onAttributeToSupervisor={onAttributeLegacyBoardTasks}
      />

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-xs dark:shadow-none transition-colors">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute right-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم المشترك، الهاتف، رقم المهمة، أو الفني..."
              className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 flex-1 sm:flex-initial">
              <span className="text-xs text-slate-600 dark:text-slate-400 shrink-0">الفني:</span>
              <select
                value={selectedTechId}
                onChange={(e) => setSelectedTechId(e.target.value)}
                className={`p-2 rounded-xl text-xs focus:outline-none flex-1 sm:min-w-[160px] border transition-colors ${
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

            <div className="flex items-center gap-1.5 flex-1 sm:flex-initial">
              <span className="text-xs text-slate-600 dark:text-slate-400 shrink-0">نوع المهمة:</span>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="p-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-200 focus:outline-none flex-1 sm:flex-initial"
              >
                <option value="all">كافة الأنواع</option>
                <option value="صيانة">صيانة</option>
                <option value="تنصيب">تنصيب</option>
                <option value="ضعف">ضعف</option>
                <option value="دلفري">دلفري</option>
                <option value="مشاكل اخرى">مشاكل اخرى</option>
              </select>
            </div>
          </div>
        </div>

        {/* شريط فرز المهام حسب الحالة */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 font-semibold ml-1">
            <Filter className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>فرز حسب الحالة:</span>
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
            <span>جميع المهام</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
              statusFilter === 'all' ? 'bg-white/20 dark:bg-slate-900/15 text-white dark:text-slate-900' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-400'
            }`}>
              {filteredInProgress.length + filteredSuspended.length + filteredPaused.length + filteredRejected.length + filteredPending.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('in_progress')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              statusFilter === 'in_progress'
                ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/25 hover:border-blue-400/70'
            }`}
          >
            <Play className="w-3 h-3" />
            <span>المهام الجارية</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
              statusFilter === 'in_progress' ? 'bg-blue-700 text-white' : 'bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
            }`}>
              {filteredInProgress.length}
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
            <PauseCircle className="w-3 h-3" />
            <span>المهام المعلقة</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
              statusFilter === 'suspended' ? 'bg-orange-700 text-white' : 'bg-orange-100 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300'
            }`}>
              {filteredSuspended.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('paused')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              statusFilter === 'paused'
                ? 'bg-yellow-500 text-slate-950 border-yellow-400 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-yellow-800 dark:text-yellow-300 border-yellow-300 dark:border-yellow-500/25 hover:border-yellow-500/70'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>الموقوفة مؤقتاً</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
              statusFilter === 'paused' ? 'bg-yellow-600/20 text-slate-950' : 'bg-yellow-100 dark:bg-yellow-500/15 text-yellow-800 dark:text-yellow-300'
            }`}>
              {filteredPaused.length}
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
            <XCircle className="w-3 h-3" />
            <span>المهام المغلقة</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
              statusFilter === 'rejected' ? 'bg-rose-700 text-white' : 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
            }`}>
              {filteredRejected.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('pending')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              statusFilter === 'pending'
                ? 'bg-amber-600 text-white border-amber-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/25 hover:border-amber-400/70'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>بانتظار القبول</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
              statusFilter === 'pending' ? 'bg-amber-700 text-white' : 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
            }`}>
              {filteredPending.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('completed_today')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 ${
              statusFilter === 'completed_today'
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/25 hover:border-emerald-400/70'
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>إنجاز اليوم</span>
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
              statusFilter === 'completed_today' ? 'bg-emerald-700 text-white' : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            }`}>
              {filteredTodayCompleted.length}
            </span>
          </button>

          {statusFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="mr-auto text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/70 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>إلغاء فرز الحالة</span>
            </button>
          )}
        </div>

        {/* شريط فرز المهام حسب مصدر الإرسال */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 font-semibold ml-1">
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
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                senderFilter === 'all'
                  ? 'bg-white/20 dark:bg-slate-900/15 text-white dark:text-slate-900'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-400'
              }`}
            >
              {senderCountPool.length}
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
                : 'bg-slate-50 dark:bg-slate-950 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-500/30 hover:border-violet-400/70'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>مسؤول الصيانات</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                senderFilter === 'maintenance_supervisor'
                  ? 'bg-violet-700 text-white'
                  : 'bg-violet-100 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300'
              }`}
            >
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
                : 'bg-slate-50 dark:bg-slate-950 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30 hover:border-teal-400/70'
            }`}
          >
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span>مسؤول الحسابات</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                senderFilter === 'accounts_supervisor'
                  ? 'bg-teal-700 text-white'
                  : 'bg-teal-100 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300'
              }`}
            >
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
                : 'bg-slate-50 dark:bg-slate-950 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30 hover:border-amber-400/70'
            }`}
          >
            <Shield className="w-3.5 h-3.5 shrink-0" />
            <span>المدير</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                senderFilter === 'manager'
                  ? 'bg-amber-700 text-white'
                  : 'bg-amber-100 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300'
              }`}
            >
              {managerSentCount}
            </span>
          </button>

          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setFilterType('all');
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

      {/* Section 1: المهام الجارية (In Progress) */}
      {(statusFilter === 'all' || statusFilter === 'in_progress') && (
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-bold text-sm">
          <Play className="w-4 h-4" />
          <span>المهام الجارية قيد التنفيذ بالموقع ({filteredInProgress.length})</span>
        </div>

        {filteredInProgress.length === 0 ? (
          <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            لا توجد مهام جارية قيد التنفيذ حالياً.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredInProgress.map((task) => {
              const activeStartStr = task.resumedAt || task.acceptedAt;
              const liveSegmentSecs = activeStartStr
                ? Math.max(0, Math.floor((currentTime - new Date(activeStartStr).getTime()) / 1000))
                : 0;
              const liveSecs = (task.accumulatedSeconds || 0) + liveSegmentSecs;

              return (
                <div
                  key={task.id}
                  className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/40 rounded-2xl p-5 shadow-sm dark:shadow-lg flex flex-col justify-between"
                >
                  <div>
                    {/* Header: Task #, Type, Tech */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400" dir="ltr">
                          {task.taskNumber}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getTaskTypeBadge(task.taskType)}`}>
                          نوع المهمة: {task.taskType}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        {task.returnedByFollowUp && (
                          <span className="px-2 py-1 rounded-lg text-[11px] font-black bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                            مُعادة من المتابعة
                          </span>
                        )}
                        <div className="flex items-center gap-1.5 bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/20 px-2.5 py-1 rounded-lg text-xs font-bold shrink-0">
                          <span className="w-2 h-2 rounded-full bg-blue-500 dark:bg-blue-400 animate-pulse" />
                          <span>قيد التنفيذ بالموقع</span>
                        </div>
                      </div>
                    </div>

                    {/* Subscriber Box with Phone Actions */}
                    <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">المشترك:</span>
                        <div className="flex flex-wrap items-center gap-1.5 justify-end">
                          <span className="text-slate-900 dark:text-white font-bold">{task.subscriberName}</span>
                          <TaskBgChip bg={task.bg} compact />
                          <TaskReopenHistoryBadge task={task} />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-slate-500 dark:text-slate-400">رقم الهاتف:</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">{task.phone}</span>
                          <a
                            href={getTelUrl(task.phone)}
                            className="p-1.5 bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white rounded-lg transition-colors"
                            title="اتصال هاتفي بالمشترك"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setSelectedWhatsAppTask(task)}
                            className="p-1.5 bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-600 text-emerald-600 dark:text-emerald-400 hover:text-white rounded-lg transition-colors"
                            title="خيارات الواتساب (إرسال رسالة أو الاتصال عبر الواتساب)"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-slate-500 dark:text-slate-400">الفني المكلف:</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{task.assignedToName}</span>
                      </div>

                      {renderDispatchSourceRow(task)}

                      {(Number(task.collectionAmount) || 0) > 0 && (
                        <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                          <span className="text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1">
                            <Coins className="w-3.5 h-3.5" />
                            <span>تحصيل من المشترك:</span>
                          </span>
                          <span className="font-mono font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                            {formatIQD(task.collectionAmount || 0)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Notes only */}
                    {task.notes && (
                      <div className="mt-2.5 p-2.5 bg-slate-100/80 dark:bg-slate-800/50 rounded-xl text-xs text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-transparent">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold block mb-0.5">ملاحظات:</span>
                        {task.notes}
                      </div>
                    )}

                    {/* Consumed materials */}
                    {(() => {
                      const taskUsages = materialUsages.filter((u) => u.taskId === task.id);
                      if (taskUsages.length === 0) return null;
                      return (
                        <div className="mt-2.5 p-2.5 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-500/30 rounded-xl text-xs space-y-1">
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

                    {/* Timestamps & Live Duration - mobile responsive grid */}
                    <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">وقت الإرسال:</span>
                        <span className="text-slate-700 dark:text-slate-300 font-medium">{formatArabicDateTime(task.createdAt)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">وقت القبول:</span>
                        <span className="text-slate-700 dark:text-slate-300 font-medium">{formatArabicDateTime(task.acceptedAt)}</span>
                      </div>
                      <div className="xs:col-span-2 sm:col-span-1">
                        <span className="text-slate-500 block">الوقت المستغرق حتى الآن:</span>
                        <span className="text-blue-600 dark:text-blue-400 font-mono font-bold" dir="ltr">
                          ⏱ {formatDigitalTimer(liveSecs)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <ActionSignatureFooter items={buildTaskSignatureItems(task, allUsers)} compact />

                  {/* Actions */}
                  <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {getRetentionCountdown(task.createdAt)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingTaskState({ task, mode: 'edit' })}
                        className="text-xs bg-blue-50 dark:bg-blue-600/15 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-200 dark:border-blue-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                        title="تعديل بيانات المهمة أو تبديل الفني"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل / تبديل الفني</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteTask(task)}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Section 1.5: المهام المعلقة من قبل الفني (Suspended / On Hold) */}
      {(statusFilter === 'suspended' || (statusFilter === 'all' && filteredSuspended.length > 0)) && (
        <div className={`space-y-3 ${statusFilter === 'all' ? 'pt-4' : ''}`}>
          <div className="flex items-center gap-2 text-orange-700 dark:text-orange-400 font-bold text-sm">
            <PauseCircle className="w-4 h-4" />
            <span>المهام المعلقة من قبل الفني ({filteredSuspended.length})</span>
          </div>

          {filteredSuspended.length === 0 ? (
            <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              لا توجد مهام معلقة حالياً.
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredSuspended.map((task) => (
              <div
                key={task.id}
                className="bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-500/40 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg flex flex-col justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-orange-700 dark:text-orange-400" dir="ltr">
                        {task.taskNumber}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getTaskTypeBadge(task.taskType)}`}>
                        نوع المهمة: {task.taskType}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-500/30 px-2.5 py-1 rounded-lg text-xs font-bold shrink-0">
                      <PauseCircle className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                      <span>مهمة معلقة</span>
                    </div>
                  </div>

                  <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">المشترك:</span>
                      <div className="flex flex-wrap items-center gap-1.5 justify-end">
                        <span className="text-slate-900 dark:text-white font-bold">{task.subscriberName}</span>
                        <TaskBgChip bg={task.bg} compact />
                        <TaskReopenHistoryBadge task={task} />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                      <span className="text-slate-500 dark:text-slate-400">رقم الهاتف:</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">{task.phone}</span>
                        <a
                          href={getTelUrl(task.phone)}
                          className="p-1.5 bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white rounded-lg transition-colors"
                          title="اتصال هاتفي بالمشترك"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setSelectedWhatsAppTask(task)}
                          className="p-1.5 bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-600 text-emerald-600 dark:text-emerald-400 hover:text-white rounded-lg transition-colors"
                          title="خيارات الواتساب (إرسال رسالة أو الاتصال عبر الواتساب)"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                      <span className="text-slate-500 dark:text-slate-400">الفني المكلف:</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{task.assignedToName}</span>
                    </div>

                    {renderDispatchSourceRow(task)}

                    {(Number(task.collectionAmount) || 0) > 0 && (
                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5" />
                          <span>تحصيل من المشترك:</span>
                        </span>
                        <span className="font-mono font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                          {formatIQD(task.collectionAmount || 0)}
                        </span>
                      </div>
                    )}
                  </div>

                  {task.suspendReason && (
                    <div className="mt-2.5 p-2.5 bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-500/30 rounded-xl text-xs text-orange-900 dark:text-orange-200">
                      <span className="text-orange-700 dark:text-orange-400 font-semibold block mb-0.5">سبب تعليق المهمة:</span>
                      {task.suspendReason}
                    </div>
                  )}

                  {task.notes && (
                    <div className="mt-2.5 p-2.5 bg-slate-100/80 dark:bg-slate-800/50 rounded-xl text-xs text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-transparent">
                      <span className="text-slate-500 dark:text-slate-400 font-semibold block mb-0.5">ملاحظات:</span>
                      {task.notes}
                    </div>
                  )}

                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">وقت الإرسال:</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">{formatArabicDateTime(task.createdAt)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">وقت التعليق:</span>
                      <span className="text-orange-700 dark:text-orange-300 font-medium">{formatArabicDateTime(task.suspendedAt ?? null)}</span>
                    </div>
                    <div className="xs:col-span-2 sm:col-span-1">
                      <span className="text-slate-500 block">الوقت المنقضي المحفوظ:</span>
                      <span className="text-orange-600 dark:text-orange-400 font-mono font-bold" dir="ltr">
                        ⏸ {formatDigitalTimer(task.accumulatedSeconds || 0)}
                      </span>
                    </div>
                  </div>
                </div>

                <ActionSignatureFooter items={buildTaskSignatureItems(task, allUsers)} compact />

                <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {getRetentionCountdown(task.createdAt)}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingTaskState({ task, mode: 'resend_existing' })}
                      className="text-xs bg-emerald-50 dark:bg-emerald-600/15 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                      title="إعادة إرسال المهمة المعلقة للفني أو للكل"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>إعادة إرسال</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTaskState({ task, mode: 'edit' })}
                      className="text-xs bg-blue-50 dark:bg-blue-600/15 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-200 dark:border-blue-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                      title="تعديل بيانات المهمة أو تبديل الفني"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteTask(task)}
                      className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
      )}

      {/* Section 1.6: المهام المتوقفة مؤقتاً (Paused) */}
      {(statusFilter === 'paused' || (statusFilter === 'all' && filteredPaused.length > 0)) && (
        <div className={`space-y-3 ${statusFilter === 'all' ? 'pt-4' : ''}`}>
          <div className="flex items-center gap-2 text-yellow-700 dark:text-yellow-400 font-bold text-sm">
            <Clock className="w-4 h-4" />
            <span>المهام المتوقفة مؤقتاً ({filteredPaused.length})</span>
          </div>

          {filteredPaused.length === 0 ? (
            <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              لا توجد مهام موقوفة مؤقتاً حالياً.
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPaused.map((task) => (
              <div
                key={task.id}
                className="bg-white dark:bg-slate-900 border border-yellow-300 dark:border-yellow-500/40 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg flex flex-col justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-yellow-700 dark:text-yellow-400" dir="ltr">
                        {task.taskNumber}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getTaskTypeBadge(task.taskType)}`}>
                        نوع المهمة: {task.taskType}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 bg-yellow-50 dark:bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border border-yellow-300 dark:border-yellow-500/30 px-2.5 py-1 rounded-lg text-xs font-bold shrink-0">
                      <Clock className="w-3.5 h-3.5 text-yellow-700 dark:text-yellow-400" />
                      <span>متوقفة مؤقتاً</span>
                    </div>
                  </div>

                  <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">المشترك:</span>
                      <div className="flex flex-wrap items-center gap-1.5 justify-end">
                        <span className="text-slate-900 dark:text-white font-bold">{task.subscriberName}</span>
                        <TaskBgChip bg={task.bg} compact />
                        <TaskReopenHistoryBadge task={task} />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                      <span className="text-slate-500 dark:text-slate-400">رقم الهاتف:</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">{task.phone}</span>
                        <a
                          href={getTelUrl(task.phone)}
                          className="p-1.5 bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white rounded-lg transition-colors"
                          title="اتصال هاتفي بالمشترك"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setSelectedWhatsAppTask(task)}
                          className="p-1.5 bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-600 text-emerald-600 dark:text-emerald-400 hover:text-white rounded-lg transition-colors"
                          title="خيارات الواتساب (إرسال رسالة أو الاتصال عبر الواتساب)"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                      <span className="text-slate-500 dark:text-slate-400">الفني المكلف:</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{task.assignedToName}</span>
                    </div>

                    {renderDispatchSourceRow(task)}

                    {(Number(task.collectionAmount) || 0) > 0 && (
                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5" />
                          <span>تحصيل من المشترك:</span>
                        </span>
                        <span className="font-mono font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                          {formatIQD(task.collectionAmount || 0)}
                        </span>
                      </div>
                    )}
                  </div>

                  {task.pauseReason && (
                    <div className="mt-2.5 p-2.5 bg-yellow-50 dark:bg-yellow-950/40 border border-yellow-300 dark:border-yellow-500/30 rounded-xl text-xs text-yellow-900 dark:text-yellow-200">
                      <span className="text-yellow-800 dark:text-yellow-400 font-semibold block mb-0.5">سبب الإيقاف المؤقت:</span>
                      {task.pauseReason}
                    </div>
                  )}

                  {task.notes && (
                    <div className="mt-2.5 p-2.5 bg-slate-100/80 dark:bg-slate-800/50 rounded-xl text-xs text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-transparent">
                      <span className="text-slate-500 dark:text-slate-400 font-semibold block mb-0.5">ملاحظات:</span>
                      {task.notes}
                    </div>
                  )}

                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">وقت الإرسال:</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">{formatArabicDateTime(task.createdAt)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">وقت الإيقاف:</span>
                      <span className="text-yellow-800 dark:text-yellow-300 font-medium">{formatArabicDateTime(task.pausedAt ?? null)}</span>
                    </div>
                    <div className="xs:col-span-2 sm:col-span-1">
                      <span className="text-slate-500 block">الوقت المنقضي المحفوظ:</span>
                      <span className="text-yellow-700 dark:text-yellow-400 font-mono font-bold" dir="ltr">
                        ⏸ {formatDigitalTimer(task.accumulatedSeconds || 0)}
                      </span>
                    </div>
                  </div>
                </div>

                <ActionSignatureFooter items={buildTaskSignatureItems(task, allUsers)} compact />

                <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {getRetentionCountdown(task.createdAt)}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingTaskState({ task, mode: 'resend_existing' })}
                      className="text-xs bg-emerald-50 dark:bg-emerald-600/15 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                      title="إعادة إرسال المهمة المتوقفة للفني أو للكل"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>إعادة إرسال</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTaskState({ task, mode: 'edit' })}
                      className="text-xs bg-blue-50 dark:bg-blue-600/15 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-200 dark:border-blue-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                      title="تعديل بيانات المهمة أو تبديل الفني"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteTask(task)}
                      className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
      )}

      {/* Section 1.7: المهام المغلقة (الطلبات المرفوضة من قبل الفني) */}
      {(statusFilter === 'rejected' || (statusFilter === 'all' && filteredRejected.length > 0)) && (
        <div className={`space-y-3 ${statusFilter === 'all' ? 'pt-4' : ''}`}>
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold text-sm">
            <XCircle className="w-4 h-4" />
            <span>المهام المغلقة (المرفوضة من الفني) ({filteredRejected.length})</span>
          </div>

          {filteredRejected.length === 0 ? (
            <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              لا توجد مهام مغلقة أو مرفوضة حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRejected.map((task) => (
                <div
                  key={task.id}
                  className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-500/40 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg flex flex-col justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-rose-700 dark:text-rose-400" dir="ltr">
                          {task.taskNumber}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getTaskTypeBadge(task.taskType)}`}>
                          نوع المهمة: {task.taskType}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 px-2.5 py-1 rounded-lg text-xs font-bold shrink-0">
                        <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        <span>مهمة مغلقة (مرفوضة)</span>
                      </div>
                    </div>

                    <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">المشترك:</span>
                        <div className="flex flex-wrap items-center gap-1.5 justify-end">
                          <span className="text-slate-900 dark:text-white font-bold">{task.subscriberName}</span>
                          <TaskBgChip bg={task.bg} compact />
                          <TaskReopenHistoryBadge task={task} />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-slate-500 dark:text-slate-400">رقم الهاتف:</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">{task.phone}</span>
                          <a
                            href={getTelUrl(task.phone)}
                            className="p-1.5 bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white rounded-lg transition-colors"
                            title="اتصال هاتفي بالمشترك"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setSelectedWhatsAppTask(task)}
                            className="p-1.5 bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-600 text-emerald-600 dark:text-emerald-400 hover:text-white rounded-lg transition-colors"
                            title="خيارات الواتساب (إرسال رسالة أو الاتصال عبر الواتساب)"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-slate-500 dark:text-slate-400">الفني الذي رفض الطلب:</span>
                        <span className="text-rose-700 dark:text-rose-400 font-bold">
                          {task.rejectedByName || task.assignedToName}
                        </span>
                      </div>

                      {renderDispatchSourceRow(task)}

                      {(Number(task.collectionAmount) || 0) > 0 && (
                        <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                          <span className="text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1">
                            <Coins className="w-3.5 h-3.5" />
                            <span>تحصيل المشترك (مغلقة):</span>
                          </span>
                          <span className="font-mono font-bold text-slate-500 line-through" dir="ltr">
                            {formatIQD(task.collectionAmount || 0)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="mt-2.5 p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs text-rose-900 dark:text-rose-200">
                      <span className="text-rose-700 dark:text-rose-400 font-bold block mb-0.5">سبب الرفض الإجباري:</span>
                      {task.rejectReason || 'لم يتم تحديد سبب'}
                    </div>

                    {task.notes && (
                      <div className="mt-2.5 p-2.5 bg-slate-100/80 dark:bg-slate-800/50 rounded-xl text-xs text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-transparent">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold block mb-0.5">ملاحظات:</span>
                        {task.notes}
                      </div>
                    )}

                    <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-1 xs:grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">وقت الإرسال:</span>
                        <span className="text-slate-700 dark:text-slate-300 font-medium">{formatArabicDateTime(task.createdAt)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">وقت الرفض / الإغلاق:</span>
                        <span className="text-rose-700 dark:text-rose-300 font-medium">{formatArabicDateTime(task.rejectedAt ?? null)}</span>
                      </div>
                    </div>
                  </div>

                  <ActionSignatureFooter items={buildTaskSignatureItems(task, allUsers)} compact />

                  <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {getRetentionCountdown(task.createdAt)}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingTaskState({ task, mode: 'resend_existing' })}
                        className="text-xs bg-emerald-50 dark:bg-emerald-600/15 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                        title="إعادة إرسال المهمة المغلقة لفني آخر أو للكل"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>إعادة إرسال</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTaskState({ task, mode: 'edit' })}
                        className="text-xs bg-blue-50 dark:bg-blue-600/15 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-200 dark:border-blue-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                        title="تعديل بيانات المهمة أو تبديل الفني"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteTask(task)}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Section 2: المهام المعلقة بانتظار القبول (Pending) */}
      {(statusFilter === 'all' || statusFilter === 'pending') && (
      <div className={`space-y-3 ${statusFilter === 'all' ? 'pt-4' : ''}`}>
        <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-sm">
          <Clock className="w-4 h-4" />
          <span>المهام بانتظار قبول الفني ({filteredPending.length})</span>
        </div>

        {filteredPending.length === 0 ? (
          <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            لا توجد طلبات معلقة بانتظار القبول حالياً.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredPending.map((task) => {
              const isOverdue = isTaskUnacceptedOverdue(task.createdAt, 15, currentTime);
              const elapsedMins = getElapsedMinutes(task.createdAt, currentTime);

              return (
                <div
                  key={task.id}
                  className={`rounded-2xl p-5 shadow-sm dark:shadow-lg flex flex-col justify-between transition-all ${
                    isOverdue
                      ? 'bg-white dark:bg-slate-900 border-2 border-rose-500/80 ring-1 ring-rose-500/30'
                      : 'bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30'
                  }`}
                >
                  <div>
                    {/* Header: Task #, Type, Status */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300" dir="ltr">
                          {task.taskNumber}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getTaskTypeBadge(task.taskType)}`}>
                          نوع المهمة: {task.taskType}
                        </span>
                      </div>

                      {isOverdue ? (
                        <span className="bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40 px-2.5 py-1 rounded-lg text-xs font-bold animate-pulse flex items-center gap-1.5 shrink-0">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                          <span>متأخرة ({elapsedMins} دقيقة دون قبول)</span>
                        </span>
                      ) : (
                        <span className="bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/20 px-2.5 py-1 rounded-lg text-xs font-bold shrink-0">
                          بانتظار قبول الفني
                        </span>
                      )}
                    </div>

                    {/* Subscriber Box with Phone Actions */}
                    <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">المشترك:</span>
                        <div className="flex flex-wrap items-center gap-1.5 justify-end">
                          <span className="text-slate-900 dark:text-white font-bold">{task.subscriberName}</span>
                          <TaskBgChip bg={task.bg} compact />
                          <TaskReopenHistoryBadge task={task} />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-slate-500 dark:text-slate-400">رقم الهاتف:</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">{task.phone}</span>
                          <a
                            href={getTelUrl(task.phone)}
                            className="p-1.5 bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white rounded-lg transition-colors"
                            title="اتصال هاتفي بالمشترك"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setSelectedWhatsAppTask(task)}
                            className="p-1.5 bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-600 text-emerald-600 dark:text-emerald-400 hover:text-white rounded-lg transition-colors"
                            title="خيارات الواتساب (إرسال رسالة أو الاتصال عبر الواتساب)"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                        <span className="text-slate-500 dark:text-slate-400">الفني الموجه إليه:</span>
                        <span className="text-amber-700 dark:text-amber-300 font-semibold">{task.assignedToName}</span>
                      </div>

                      {renderDispatchSourceRow(task)}

                      {(Number(task.collectionAmount) || 0) > 0 && (
                        <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                          <span className="text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1">
                            <Coins className="w-3.5 h-3.5" />
                            <span>مطلوب تحصيل من المشترك:</span>
                          </span>
                          <span className="font-mono font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                            {formatIQD(task.collectionAmount || 0)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Notes only */}
                    {task.notes && (
                      <div className="mt-2.5 p-2.5 bg-slate-100/80 dark:bg-slate-800/50 rounded-xl text-xs text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-transparent">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold block mb-0.5">ملاحظات:</span>
                        {task.notes}
                      </div>
                    )}

                    {/* Timestamps */}
                    <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">وقت الإرسال:</span>
                        <span className="text-slate-700 dark:text-slate-300 font-medium">{formatArabicDateTime(task.createdAt)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">حالة القبول:</span>
                        {isOverdue ? (
                          <span className="text-rose-600 dark:text-rose-400 font-bold">تجاوزت 15 دقيقة دون استجابة</span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400 font-medium">بانتظار موافقة الفني للبدء</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <ActionSignatureFooter items={buildTaskSignatureItems(task, allUsers)} compact />

                  {/* Footer Action */}
                  <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {getRetentionCountdown(task.createdAt)}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isOverdue && task.assignedToId !== 'all' && onReassignToAll && (
                        <button
                          type="button"
                          onClick={() => onReassignToAll(task.id)}
                          className="text-xs bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-white font-bold px-2.5 py-1 rounded-lg shadow-sm flex items-center gap-1 transition-all"
                          title="إعادة توجيه المهمة وإرسالها لكافة الفنيين المتاحين فوراً"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>تحويل للكل</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingTaskState({ task, mode: 'resend_existing' })}
                        className="text-xs bg-emerald-50 dark:bg-emerald-600/15 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                        title="إعادة إرسال المهمة المعلقة وتحديث إشعارها"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>إعادة إرسال</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTaskState({ task, mode: 'edit' })}
                        className="text-xs bg-blue-50 dark:bg-blue-600/15 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-200 dark:border-blue-500/30 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
                        title="تعديل بيانات المهمة أو تبديل الفني"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteTask(task)}
                        className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Section 3: مهام إنجاز اليوم (المنجزة اليوم) */}
      {(statusFilter === 'completed_today' || (statusFilter === 'all' && filteredTodayCompleted.length > 0)) && (
        <div className={`space-y-3 ${statusFilter === 'all' ? 'pt-4' : ''}`}>
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold text-sm">
            <CheckCircle2 className="w-4 h-4" />
            <span>مهام إنجاز اليوم — المنجزة اليوم ({filteredTodayCompleted.length})</span>
          </div>

          {filteredTodayCompleted.length === 0 ? (
            <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              لا توجد مهام منجزة اليوم حتى الآن.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredTodayCompleted.map((task) => {
                const taskUsages = materialUsages.filter((u) => u.taskId === task.id);
                return (
                  <div
                    key={task.id}
                    className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/40 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">
                            {task.taskNumber}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getTaskTypeBadge(task.taskType)}`}>
                            نوع المهمة: {task.taskType}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                          <div className="flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-1 rounded-lg text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>تم الإنجاز اليوم</span>
                          </div>
                          {getEffectiveFollowUpStatus(task) === 'approved' && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
                              <BadgeCheck className="w-3.5 h-3.5" />
                              <span>مصدّقة</span>
                            </span>
                          )}
                          {getEffectiveFollowUpStatus(task) === 'rejected' && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>ملاحظة متابعة</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                          <span className="text-slate-500 dark:text-slate-400">المشترك:</span>
                          <div className="flex flex-wrap items-center gap-1.5 justify-end">
                            <span className="text-slate-900 dark:text-white font-bold">{task.subscriberName}</span>
                            <TaskBgChip bg={task.bg} compact />
                            <TaskReopenHistoryBadge task={task} />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                          <span className="text-slate-500 dark:text-slate-400">رقم الهاتف:</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-slate-800 dark:text-slate-200" dir="ltr">{task.phone}</span>
                            <a
                              href={getTelUrl(task.phone)}
                              className="p-1.5 bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white rounded-lg transition-colors"
                              title="اتصال هاتفي بالمشترك"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => setSelectedWhatsAppTask(task)}
                              className="p-1.5 bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-600 text-emerald-600 dark:text-emerald-400 hover:text-white rounded-lg transition-colors"
                              title="خيارات الواتساب"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                          <span className="text-slate-500 dark:text-slate-400">الفني المنفذ:</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold">{task.assignedToName}</span>
                        </div>

                        {renderDispatchSourceRow(task)}

                        {(Number(task.collectionAmount) || 0) > 0 && (
                          <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                            <span className="text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1">
                              <Coins className="w-3.5 h-3.5" />
                              <span>مبلغ التحصيل:</span>
                            </span>
                            <span className="font-mono font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                              {formatIQD(task.collectionAmount || 0)}
                            </span>
                          </div>
                        )}
                      </div>

                      {task.notes && (
                        <div className="mt-2.5 p-2.5 bg-slate-100/80 dark:bg-slate-800/50 rounded-xl text-xs text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-transparent">
                          <span className="text-slate-500 dark:text-slate-400 font-semibold block mb-0.5">ملاحظات المهمة:</span>
                          {task.notes}
                        </div>
                      )}

                      {task.completionNotes && (
                        <div className="mt-2.5 p-2.5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs text-emerald-900 dark:text-emerald-200">
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold block mb-0.5">ملاحظات الإنجاز:</span>
                          {task.completionNotes}
                        </div>
                      )}

                      {task.speedTest && (
                        <div className="mt-2.5">
                          <SpeedTestSummaryCard speedTest={task.speedTest} compact />
                        </div>
                      )}

                      {taskUsages.length > 0 && (
                        <div className="mt-2.5 p-2.5 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-500/30 rounded-xl text-xs space-y-1">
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
                      )}

                      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                        <div>
                          <span className="text-slate-500 block">وقت الإرسال:</span>
                          <span className="text-slate-700 dark:text-slate-300 font-medium">{formatArabicDateTime(task.createdAt)}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">وقت الإنجاز:</span>
                          <span className="text-emerald-700 dark:text-emerald-300 font-medium">{formatArabicDateTime(task.completedAt)}</span>
                        </div>
                        <div className="xs:col-span-2 sm:col-span-1">
                          <span className="text-slate-500 block">مدة التنفيذ:</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                            {task.durationFormatted || '—'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <ActionSignatureFooter items={buildTaskSignatureItems(task, allUsers)} compact />

                    <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {getRetentionCountdown(task.createdAt)}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPendingDeleteTask(task)}
                          className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center gap-1 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* WhatsApp Modal */}
      {selectedWhatsAppTask && (
        <WhatsAppPreviewModal
          task={selectedWhatsAppTask}
          technicianName={selectedWhatsAppTask.assignedToName}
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
