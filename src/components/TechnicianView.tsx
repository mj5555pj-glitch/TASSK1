import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  MaintenanceTask,
  DeductionSettings,
  DeductionRecord,
  TechnicianMaterialStock,
  MaterialUsageRecord,
  MaterialBillingType,
  MaterialItem,
  WarehouseMaterialRequest,
  MaterialRequestItem,
  MaterialRequestStatus,
  TechnicianSubPage,
  QuizAttempt,
  QuizCategoryId,
  WeeklyWinnerRecord,
  TechCardOrderKey,
  TaskSpeedTestRecord,
  TASK_TYPES,
} from '../types';
import { normalizeTechCardsOrder } from '../utils/cardOrder';
import { 
  formatArabicDateTime, 
  formatDigitalTimer, 
  getRetentionCountdown,
  formatRelativeLocationAge,
} from '../utils/time';
import { getTelUrl } from '../utils/whatsapp';
import { 
  DEFAULT_DEDUCTION_SETTINGS, 
  formatDeductionAmount, 
  getDeductionReasonLabel, 
  getDeductionRuleForTaskType,
  isTaskSecondaryOrExempt 
} from '../utils/deductions';
import { formatIQD, formatQuantity, getRequestItems } from '../utils/warehouse';
import {
  getCollectionCategory,
  getCollectionCategoryLabel,
  getCollectionCategoryBadgeClasses,
} from '../utils/collections';
import { evaluateSingleTechnician } from '../utils/evaluation';
import { TechnicianOwnEvaluationCard } from './TechnicianEvaluationSection';
import { TechnicianQuizPage } from './TechnicianQuizPage';
import { MaterialRequestFormCard } from './MaterialRequestFormCard';
import {
  TaskMaterialsReconciliationModal,
  ReconcileTaskMaterialsPayload,
} from './TaskMaterialsReconciliationModal';
import { TaskSpeedTestModal } from './TaskSpeedTestModal';
import { SpeedTestSummaryCard } from './SpeedTestSummaryCard';
import { ActionSignatureFooter, buildTaskSignatureItems } from './ActionSignatureFooter';
import { WhatsAppPreviewModal } from './WhatsAppPreviewModal';
import { TaskBgChip, TaskReopenHistoryBadge } from './TaskBgAndHistoryBadge';
import { 
  Phone, 
  MessageSquare, 
  Clock, 
  CheckCircle2, 
  Play, 
  FileText, 
  User as UserIcon, 
  ShieldCheck, 
  Calendar, 
  Check, 
  Radio,
  Zap,
  Users,
  PauseCircle,
  Pause,
  PlayCircle,
  Lock,
  Wallet,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ArrowRight,
  RotateCcw,
  Trophy,
  XCircle,
  Package,
  PackagePlus,
  Coins,
  Ban,
  AlertCircle,
  MapPin,
  RefreshCw,
  GraduationCap,
} from 'lucide-react';

interface Props {
  technician: User;
  allTechnicians?: User[];
  tasks: MaintenanceTask[];
  whatsappTemplate?: string;
  deductionSettings?: DeductionSettings;
  deductionRecords?: DeductionRecord[];
  technicianStocks?: TechnicianMaterialStock[];
  materialUsages?: MaterialUsageRecord[];
  materials?: MaterialItem[];
  materialRequests?: WarehouseMaterialRequest[];
  onAcceptTask: (taskId: string) => Promise<void>;
  onPauseTask: (task: MaintenanceTask, pauseReason?: string) => Promise<void>;
  onSuspendTask: (task: MaintenanceTask, suspendReason?: string) => Promise<void>;
  onResumeTask: (taskId: string) => Promise<void>;
  onRejectTask: (task: MaintenanceTask, rejectReason: string) => Promise<void>;
  onCompleteTask: (
    task: MaintenanceTask,
    notes?: string,
    speedTest?: TaskSpeedTestRecord | null
  ) => Promise<void>;
  onConsumeMaterialOnTask?: (params: {
    task: MaintenanceTask;
    materialId: string;
    quantity: number;
    billingType: MaterialBillingType;
    totalAmountIqd: number;
    note?: string;
  }) => Promise<void>;
  onCreateMaterialRequest?: (params: {
    task: MaintenanceTask;
    items: MaterialRequestItem[];
    note?: string;
  }) => Promise<void>;
  onReconcileTaskMaterials?: (params: ReconcileTaskMaterialsPayload) => Promise<unknown>;
  onRefreshLocation?: () => Promise<void>;
  quizAttempts?: QuizAttempt[];
  onSubmitQuizAttempt?: (payload: {
    technicianId: string;
    technicianName: string;
    category: QuizCategoryId;
    categoryLabel: string;
    totalQuestions: number;
    correctCount: number;
    wrongCount: number;
    points: number;
    maxPoints: number;
    percentage: number;
    durationSeconds: number;
  }) => Promise<QuizAttempt>;
  activeSubPage?: TechnicianSubPage;
  onSubPageChange?: (subPage: TechnicianSubPage) => void;
  weeklyWinners?: WeeklyWinnerRecord[];
  techCardsOrder?: TechCardOrderKey[];
}

export const TechnicianView: React.FC<Props> = ({
  technician,
  allTechnicians = [],
  tasks,
  whatsappTemplate,
  deductionSettings = DEFAULT_DEDUCTION_SETTINGS,
  deductionRecords = [],
  technicianStocks = [],
  materialUsages = [],
  materials = [],
  materialRequests = [],
  onAcceptTask,
  onPauseTask,
  onSuspendTask,
  onResumeTask,
  onRejectTask,
  onCompleteTask,
  onConsumeMaterialOnTask,
  onCreateMaterialRequest,
  onReconcileTaskMaterials,
  onRefreshLocation,
  quizAttempts = [],
  onSubmitQuizAttempt,
  activeSubPage,
  onSubPageChange,
  weeklyWinners = [],
  techCardsOrder,
}) => {
  const [internalSubPage, setInternalSubPage] = useState<TechnicianSubPage>('home');
  const currentSubPage: TechnicianSubPage = activeSubPage ?? internalSubPage;
  const navigateToSubPage = (page: TechnicianSubPage) => {
    if (onSubPageChange) {
      onSubPageChange(page);
    } else {
      setInternalSubPage(page);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const [deductionListCollapsed, setDeductionListCollapsed] = useState(false);
  const [selectedTaskForWhatsApp, setSelectedTaskForWhatsApp] = useState<MaintenanceTask | null>(null);
  const [speedTestTask, setSpeedTestTask] = useState<MaintenanceTask | null>(null);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [completionNotes, setCompletionNotes] = useState('');
  const [pausingTaskId, setPausingTaskId] = useState<string | null>(null);
  const [pauseReason, setPauseReason] = useState('');
  const [suspendingTaskId, setSuspendingTaskId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [rejectingTaskId, setRejectingTaskId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [custodyExpanded, setCustodyExpanded] = useState(false);
  const [consumingTaskId, setConsumingTaskId] = useState<string | null>(null);
  const [consumeMaterialId, setConsumeMaterialId] = useState('');
  const [consumeQty, setConsumeQty] = useState('1');
  const [consumeBillingType, setConsumeBillingType] = useState<MaterialBillingType>('paid');
  const [consumeAmountIqd, setConsumeAmountIqd] = useState('0');
  const [consumeNote, setConsumeNote] = useState('');
  const [consumeError, setConsumeError] = useState<string | null>(null);
  const [requestingTaskId, setRequestingTaskId] = useState<string | null>(null);
  const [reqSuccessMsg, setReqSuccessMsg] = useState<string | null>(null);
  const [reconcilingTask, setReconcilingTask] = useState<MaintenanceTask | null>(null);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const [actionLoading, setActionLoading] = useState(false);
  const [refreshingLocation, setRefreshingLocation] = useState(false);

  // Live stopwatch update
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const ownPerformance = useMemo(
    () => evaluateSingleTechnician(technician, allTechnicians, tasks, deductionSettings),
    [technician, allTechnicians, tasks, deductionSettings]
  );

  const myWonWeeks = useMemo(
    () =>
      weeklyWinners
        .filter((w) => w.technicianId === technician.id)
        .sort((a, b) => b.weekStartIso.localeCompare(a.weekStartIso)),
    [weeklyWinners, technician.id]
  );

  const myQuizSummary = useMemo(() => {
    const mine = quizAttempts.filter((a) => a.technicianId === technician.id);
    const bestPoints = mine.reduce((max, a) => Math.max(max, Number(a.points) || 0), 0);
    return {
      count: mine.length,
      bestPoints,
    };
  }, [quizAttempts, technician.id]);

  const visibleTasks = tasks.filter((t) => t.status !== 'ready');

  // 1. Tasks broadcast to ALL technicians (unclaimed)
  const broadcastTasks = visibleTasks.filter(
    (t) =>
      t.status !== 'rejected' &&
      !t.rejectedAt &&
      (t.assignedToId === 'all' || !t.assignedToId) &&
      (t.status === 'pending' || (!t.acceptedAt && !t.completedAt && t.status !== 'paused' && t.status !== 'suspended'))
  );

  // 2. Tasks assigned directly to this technician and pending acceptance
  const directPendingTasks = visibleTasks.filter(
    (t) =>
      t.status !== 'rejected' &&
      !t.rejectedAt &&
      t.assignedToId === technician.id &&
      (t.status === 'pending' || (!t.acceptedAt && !t.completedAt && t.status !== 'paused' && t.status !== 'suspended'))
  );

  // 3. Tasks currently in-progress by this technician
  const inProgressTasks = visibleTasks.filter(
    (t) =>
      t.assignedToId === technician.id &&
      t.status !== 'paused' &&
      t.status !== 'suspended' &&
      t.status !== 'rejected' &&
      !t.rejectedAt &&
      (t.status === 'in_progress' || (!!t.acceptedAt && !t.completedAt))
  );

  // 4. Tasks temporarily paused by this technician
  const pausedTasks = visibleTasks.filter(
    (t) => t.assignedToId === technician.id && t.status === 'paused' && !t.completedAt
  );

  // 5. Tasks suspended / put on hold ("المهام المعلقة")
  const suspendedTasks = visibleTasks.filter(
    (t) => t.assignedToId === technician.id && t.status === 'suspended' && !t.completedAt
  );

  // 6. Tasks rejected / closed by this technician ("المهام المغلقة")
  const rejectedTasks = visibleTasks.filter(
    (t) =>
      (t.status === 'rejected' || !!t.rejectedAt) &&
      !t.completedAt &&
      (t.rejectedById === technician.id || t.assignedToId === technician.id)
  );

  // 7. Tasks completed by this technician
  const completedTasks = visibleTasks.filter(
    (t) => t.assignedToId === technician.id && (t.status === 'completed' || !!t.completedAt)
  );

  const displayedTasks = (() => {
    switch (currentSubPage) {
      case 'pending':
        return directPendingTasks;
      case 'in_progress':
        return inProgressTasks;
      case 'paused':
        return pausedTasks;
      case 'suspended':
        return suspendedTasks;
      case 'rejected':
        return rejectedTasks;
      case 'completed':
        return completedTasks;
      default:
        return [];
    }
  })();

  const taskRequiresSpeedTest = (task: MaintenanceTask): boolean =>
    task.taskType === 'صيانة' || task.taskType === 'ضعف';

  const triggerMaterialReconciliationIfNeeded = (task: MaintenanceTask) => {
    const taskPendingCustodyReqs = materialRequests.filter(
      (r) =>
        r.taskId === task.id &&
        r.status === 'approved' &&
        r.custodyStatus === 'in_custody'
    );
    if (
      onReconcileTaskMaterials &&
      (taskPendingCustodyReqs.length > 0 || availableStocks.length > 0)
    ) {
      setReconcilingTask(task);
    }
  };

  const handleStartComplete = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId) || null;
    if (!target) return;
    setPausingTaskId(null);
    setSuspendingTaskId(null);
    setRejectingTaskId(null);
    setRejectError(null);
    setCompletionNotes('');
    if (taskRequiresSpeedTest(target)) {
      setCompletingTaskId(null);
      setSpeedTestTask(target);
    } else {
      setSpeedTestTask(null);
      setCompletingTaskId(taskId);
    }
  };

  const handleConfirmCompleteWithoutSpeedTest = async (task: MaintenanceTask) => {
    setActionLoading(true);
    try {
      await onCompleteTask(task, completionNotes, null);
      setCompletingTaskId(null);
      setCompletionNotes('');
      triggerMaterialReconciliationIfNeeded(task);
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmCompleteWithSpeedTest = async (
    task: MaintenanceTask,
    notes: string,
    speedTest: TaskSpeedTestRecord
  ) => {
    setActionLoading(true);
    try {
      await onCompleteTask(task, notes, speedTest);
      setSpeedTestTask(null);
      setCompletingTaskId(null);
      setCompletionNotes('');
      triggerMaterialReconciliationIfNeeded(task);
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartPause = (taskId: string) => {
    setPausingTaskId(taskId);
    setCompletingTaskId(null);
    setSuspendingTaskId(null);
    setRejectingTaskId(null);
    setRejectError(null);
    setPauseReason('');
  };

  const handleConfirmPause = async (task: MaintenanceTask) => {
    try {
      setActionLoading(true);
      await onPauseTask(task, pauseReason);
      setPausingTaskId(null);
      setPauseReason('');
      navigateToSubPage('paused');
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartSuspend = (taskId: string) => {
    setSuspendingTaskId(taskId);
    setCompletingTaskId(null);
    setPausingTaskId(null);
    setRejectingTaskId(null);
    setRejectError(null);
    setSuspendReason('');
  };

  const handleConfirmSuspend = async (task: MaintenanceTask) => {
    try {
      setActionLoading(true);
      await onSuspendTask(task, suspendReason);
      setSuspendingTaskId(null);
      setSuspendReason('');
      navigateToSubPage('suspended');
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartReject = (taskId: string) => {
    setRejectingTaskId(taskId);
    setCompletingTaskId(null);
    setPausingTaskId(null);
    setSuspendingTaskId(null);
    setRejectReason('');
    setRejectError(null);
  };

  const handleConfirmReject = async (task: MaintenanceTask) => {
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectError('يرجى كتابة سبب الرفض (إجباري) قبل إغلاق المهمة.');
      return;
    }

    try {
      setActionLoading(true);
      setRejectError(null);
      await onRejectTask(task, trimmed);
      setRejectingTaskId(null);
      setRejectReason('');
      navigateToSubPage('rejected');
    } catch {
      setRejectError('تعذر حفظ رفض المهمة، يرجى المحاولة مرة أخرى.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResume = async (taskId: string) => {
    try {
      setActionLoading(true);
      await onResumeTask(taskId);
      navigateToSubPage('in_progress');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAccept = async (taskId: string) => {
    try {
      setActionLoading(true);
      await onAcceptTask(taskId);
      navigateToSubPage('in_progress');
    } catch (err) {
      console.warn('Task acceptance blocked or failed:', err);
    } finally {
      setActionLoading(false);
    }
  };

  const myStocks = technicianStocks.filter((s) => s.technicianId === technician.id);
  const availableStocks = myStocks.filter((s) => (Number(s.quantity) || 0) > 0);
  const myMaterialUsages = materialUsages.filter((u) => u.technicianId === technician.id);
  const myUnsettledUsages = myMaterialUsages.filter(
    (u) => u.billingType === 'paid' && !u.isSettled && (Number(u.totalAmount) || 0) > 0
  );
  const myMaterialDebt = Math.max(
    typeof technician.materialDebtBalance === 'number' ? technician.materialDebtBalance : 0,
    myUnsettledUsages.reduce((sum, u) => sum + (Number(u.totalAmount) || 0), 0)
  );
  const myAllCollectionTasks = completedTasks.filter(
    (t) => (Number(t.collectionAmount) || 0) > 0
  );
  const myUnsettledCollectionTasks = myAllCollectionTasks.filter(
    (t) => !t.collectionSettled
  );
  const myInstallationCollectionDebt = myUnsettledCollectionTasks
    .filter((t) => getCollectionCategory(t.taskType) === 'installation')
    .reduce((sum, t) => sum + (Number(t.collectionAmount) || 0), 0);
  const myDeliveryCollectionDebt = myUnsettledCollectionTasks
    .filter((t) => getCollectionCategory(t.taskType) === 'delivery')
    .reduce((sum, t) => sum + (Number(t.collectionAmount) || 0), 0);
  const myOtherCollectionDebt = myUnsettledCollectionTasks
    .filter((t) => getCollectionCategory(t.taskType) === 'other')
    .reduce((sum, t) => sum + (Number(t.collectionAmount) || 0), 0);
  const myTaskCollectionDebt =
    myInstallationCollectionDebt + myDeliveryCollectionDebt + myOtherCollectionDebt;
  const myTotalFinancialDebt = myMaterialDebt + myTaskCollectionDebt;
  const myMaterialRequests = materialRequests.filter((r) => r.technicianId === technician.id);
  const myPendingMaterialRequestsCount = myMaterialRequests.filter(
    (r) => r.status === 'pending_supervisor' || r.status === 'pending_manager'
  ).length;

  const getMaterialRequestStatusInfo = (
    status: MaterialRequestStatus,
    custodyStatus?: 'in_custody' | 'pending_return' | 'reconciled'
  ) => {
    switch (status) {
      case 'pending_supervisor':
        return {
          label: 'بانتظار موافقة مسؤول الصيانات',
          badgeClass: 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300',
        };
      case 'pending_manager':
        return {
          label: 'وافق مسؤول الصيانات · بانتظار مسؤول الحسابات',
          badgeClass: 'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-300',
        };
      case 'approved':
        if (custodyStatus === 'in_custody') {
          return {
            label: 'بذمتك (بانتظار تحديد المصروف)',
            badgeClass: 'bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300',
          };
        }
        if (custodyStatus === 'pending_return') {
          return {
            label: 'بذمتك — بانتظار الإرجاع للمخزن',
            badgeClass: 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300',
          };
        }
        if (custodyStatus === 'reconciled') {
          return {
            label: 'تم الجرد وتصفير الذمة',
            badgeClass: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300',
          };
        }
        return {
          label: 'تمت الموافقة (سُجل بذمتك)',
          badgeClass: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300',
        };
      case 'rejected_supervisor':
        return {
          label: 'مرفوض من مسؤول الصيانات',
          badgeClass: 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300',
        };
      case 'rejected_manager':
        return {
          label: 'مرفوض من مسؤول الحسابات أو المدير',
          badgeClass: 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300',
        };
    }
  };

  const handleStartMaterialRequest = (taskId: string) => {
    setRequestingTaskId(taskId);
    setConsumingTaskId(null);
    setCompletingTaskId(null);
    setPausingTaskId(null);
    setSuspendingTaskId(null);
    setRejectingTaskId(null);
  };

  const handleSubmitMultiMaterialRequest = async (params: {
    task: MaintenanceTask;
    items: MaterialRequestItem[];
    note?: string;
  }) => {
    if (!onCreateMaterialRequest) return;
    try {
      setActionLoading(true);
      await onCreateMaterialRequest(params);
      setRequestingTaskId(null);
      const count = params.items.length;
      setReqSuccessMsg(
        count > 1
          ? `تم إرسال طلب (${count} أغراض) إلى مسؤول الصيانات للموافقة ثم تحويله لمسؤول الحسابات (أو المدير).`
          : `تم إرسال طلب "${params.items[0].materialName}" إلى مسؤول الصيانات للموافقة ثم تحويله لمسؤول الحسابات (أو المدير).`
      );
      window.setTimeout(() => setReqSuccessMsg(null), 5000);
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartConsumeMaterial = (taskId: string) => {
    setRequestingTaskId(null);
    setConsumingTaskId(taskId);
    setCompletingTaskId(null);
    setPausingTaskId(null);
    setSuspendingTaskId(null);
    setRejectingTaskId(null);
    setConsumeError(null);
    setConsumeNote('');
    setConsumeBillingType('paid');

    const firstStock = availableStocks[0];
    if (firstStock) {
      setConsumeMaterialId(firstStock.id ? firstStock.materialId : '');
      setConsumeQty('1');
      setConsumeAmountIqd(String(Math.round(firstStock.unitPrice || 0)));
    } else {
      setConsumeMaterialId('');
      setConsumeQty('1');
      setConsumeAmountIqd('0');
    }
  };

  const handleSelectConsumeMaterial = (materialId: string) => {
    setConsumeMaterialId(materialId);
    setConsumeError(null);
    const st = availableStocks.find((s) => s.materialId === materialId);
    const qtyNum = Math.max(0, Number(consumeQty) || 1);
    if (st) {
      setConsumeAmountIqd(String(Math.round((st.unitPrice || 0) * qtyNum)));
    }
  };

  const handleChangeConsumeQty = (val: string) => {
    setConsumeQty(val);
    setConsumeError(null);
    const st = availableStocks.find((s) => s.materialId === consumeMaterialId);
    const qtyNum = Number(val);
    if (st && !isNaN(qtyNum) && qtyNum > 0) {
      setConsumeAmountIqd(String(Math.round((st.unitPrice || 0) * qtyNum)));
    }
  };

  const handleConfirmConsumeMaterial = async (task: MaintenanceTask) => {
    if (!onConsumeMaterialOnTask) return;
    setConsumeError(null);

    const st = availableStocks.find((s) => s.materialId === consumeMaterialId);
    if (!st) {
      setConsumeError('يرجى اختيار مادة متوفرة في عهدتك.');
      return;
    }

    const qtyNum = Number(consumeQty);
    if (isNaN(qtyNum) || qtyNum <= 0 || qtyNum > st.quantity) {
      setConsumeError(`يرجى إدخال كمية صحيحة (المتوفر لديك: ${formatQuantity(st.quantity)} ${st.unit}).`);
      return;
    }

    const amountNum = consumeBillingType === 'free' ? 0 : Math.round(Number(consumeAmountIqd) || 0);
    if (consumeBillingType === 'paid' && amountNum <= 0) {
      setConsumeError('يرجى إدخال سعر البيع بالدينار العراقي أكبر من صفر أو اختيار "مجاني".');
      return;
    }

    try {
      setActionLoading(true);
      await onConsumeMaterialOnTask({
        task,
        materialId: st.materialId,
        quantity: qtyNum,
        billingType: consumeBillingType,
        totalAmountIqd: amountNum,
        note: consumeNote,
      });
      setConsumingTaskId(null);
      setConsumeNote('');
      setConsumeError(null);
    } catch (err) {
      setConsumeError(err instanceof Error ? err.message : 'تعذر تسجيل صرف المادة.');
    } finally {
      setActionLoading(false);
    }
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

  const subPageHeaderMeta = (() => {
    switch (currentSubPage) {
      case 'broadcast':
        return {
          title: 'المهام العامة المرسلة للكل',
          subtitle: 'مهام عامة متاحة لأي فني — يمكنك أخذ المهمة ونسبها لنفسك والبدء بها فوراً',
          badge: `${broadcastTasks.length} متاحة`,
          icon: <Users className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
          iconBox: 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30',
        };
      case 'pending':
        return {
          title: 'المهام بانتظار قبولي',
          subtitle: 'طلبات الصيانة الموجهة إليك مباشرة بانتظار قبولك والبدء بها',
          badge: `${directPendingTasks.length} طلب`,
          icon: <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
          iconBox: 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30',
        };
      case 'in_progress':
        return {
          title: 'المهام قيد التنفيذ',
          subtitle: 'المهام الجارية حالياً مع عداد الوقت المباشر وخيارات الصرف وطلب الأغراض',
          badge: `${inProgressTasks.length} مهمة`,
          icon: <Play className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
          iconBox: 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/30',
        };
      case 'paused':
        return {
          title: 'المهام المتوقفة مؤقتاً',
          subtitle: 'مهام أوقفتها مؤقتاً مع حفظ وقت العمل ويمكنك استئنافها في أي وقت',
          badge: `${pausedTasks.length} مهمة`,
          icon: <Pause className="w-5 h-5 text-yellow-700 dark:text-yellow-400" />,
          iconBox: 'bg-yellow-50 dark:bg-yellow-500/15 border-yellow-300 dark:border-yellow-500/30',
        };
      case 'suspended':
        return {
          title: 'المهام المعلقة',
          subtitle: 'مهام قمت بتعليقها لحين توفر المشترك أو القطع المطلوبة',
          badge: `${suspendedTasks.length} مهمة`,
          icon: <PauseCircle className="w-5 h-5 text-orange-600 dark:text-orange-400" />,
          iconBox: 'bg-orange-50 dark:bg-orange-500/15 border-orange-200 dark:border-orange-500/30',
        };
      case 'rejected':
        return {
          title: 'المهام المغلقة (المرفوضة)',
          subtitle: 'سجل الطلبات التي قمت برفضها وإغلاقها مع ذكر السبب',
          badge: `${rejectedTasks.length} مغلقة`,
          icon: <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />,
          iconBox: 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30',
        };
      case 'completed':
        return {
          title: 'المهام المنجزة',
          subtitle: 'كافة المهام التي أتممتها بنجاح مع توثيق وقت الإنجاز والمبالغ',
          badge: `${completedTasks.length} مهمة`,
          icon: <CheckCircle2 className="w-5 h-5 text-teal-600 dark:text-teal-400" />,
          iconBox: 'bg-teal-50 dark:bg-teal-500/15 border-teal-200 dark:border-teal-500/30',
        };
      case 'evaluation':
        return {
          title: 'تقييم الأداء الأسبوعي',
          subtitle: 'تفاصيل تقييمك وترتيبك بناءً على عدد الطلبات المنجزة وسرعة الإنجاز',
          badge: `${ownPerformance.evaluation.totalScore} / 100`,
          icon: <Trophy className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
          iconBox: 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30',
        };
      case 'deductions':
        return {
          title: 'رصيد الخصومات وتفاصيلها',
          subtitle: 'رصيد الخصومات المترتب عليك، نسب الخصم المعتمدة، وسجل أسباب كل خصم',
          badge: formatDeductionAmount(
            typeof technician.deductionBalance === 'number' ? technician.deductionBalance : 0,
            deductionSettings.unitLabel
          ),
          icon: <Wallet className="w-5 h-5 text-rose-600 dark:text-rose-400" />,
          iconBox: 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30',
        };
      case 'quiz':
        return {
          title: 'اختبارات الفني (مشاكل الإنترنت والراوترات)',
          subtitle: 'اختبر خبرتك في مشاكل الراوتر والأونيو والكيبل الضوئي والدخوليات واجمع أعلى النقاط',
          badge: myQuizSummary.bestPoints > 0 ? `أعلى نقاطك: ${myQuizSummary.bestPoints}` : 'للفنيين فقط',
          icon: <GraduationCap className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
          iconBox: 'bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/30',
        };
      default:
        return null;
    }
  })();

  const isTaskStatusSubPage =
    currentSubPage === 'pending' ||
    currentSubPage === 'in_progress' ||
    currentSubPage === 'paused' ||
    currentSubPage === 'suspended' ||
    currentSubPage === 'rejected' ||
    currentSubPage === 'completed';

  return (
    <div className="space-y-5" dir="rtl">
      {reqSuccessMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{reqSuccessMsg}</span>
        </div>
      )}

      {/* ==================== HOME VIEW ==================== */}
      {currentSubPage === 'home' && (
        <>
          {/* بطاقة الترحيب (تبقى كما هي مع جعل كل بطاقة حالة قابلة للضغط لفتح صفحتها المخصصة) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm dark:shadow-xl transition-colors">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-3 sm:gap-4">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-bold text-lg sm:text-xl shadow-inner shrink-0">
                  {technician.fullName.charAt(0)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <h1 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white truncate">
                      أهلاً بك، الفني {technician.fullName}
                    </h1>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>فني صيانة معتمد</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 mt-1 flex-wrap">
                    <span>{technician.specialty || 'صيانة شبكات الإنترنت'}</span>
                    <span>·</span>
                    <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <Radio className="w-3 h-3 animate-pulse" />
                      <span>فايبر بيس متصل</span>
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-semibold">
                      <MapPin className="w-3 h-3" />
                      <span>
                        الموقع:{' '}
                        {technician.lastLocation?.capturedAt
                          ? formatRelativeLocationAge(technician.lastLocation.capturedAt, currentTime)
                          : 'بانتظار التحديث'}
                      </span>
                    </span>
                    {onRefreshLocation && (
                      <button
                        type="button"
                        disabled={refreshingLocation}
                        onClick={async () => {
                          try {
                            setRefreshingLocation(true);
                            await onRefreshLocation();
                          } catch {
                            // LocationRequiredGate locks automatically if GPS fails
                          } finally {
                            setRefreshingLocation(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-semibold text-[11px] transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${refreshingLocation ? 'animate-spin' : ''}`} />
                        <span>{refreshingLocation ? 'جاري التحديث...' : 'تحديث الموقع'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* البطاقات الـ 7 القابلة للضغط — كل بطاقة توجه إلى صفحتها المخصصة حسب الترتيب المحفوظ */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 sm:gap-2 w-full lg:w-auto">
                {normalizeTechCardsOrder(techCardsOrder).map((key, idx, arr) => {
                  const spanClass = idx === arr.length - 1 ? 'col-span-2 sm:col-span-1 ' : '';
                  switch (key) {
                    case 'broadcast':
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => navigateToSubPage('broadcast')}
                          className={`${spanClass}p-2.5 sm:px-2.5 sm:py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100/90 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/30 text-center sm:text-right transition-all cursor-pointer hover:shadow-sm active:scale-[0.98]`}
                        >
                          <div className="text-[10px] sm:text-[11px] text-emerald-800 dark:text-emerald-300 font-bold flex items-center justify-center sm:justify-start gap-1">
                            <Users className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>مرسلة للكل</span>
                          </div>
                          <div className="text-base sm:text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                            {broadcastTasks.length} متاحة
                          </div>
                        </button>
                      );
                    case 'pending':
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => navigateToSubPage('pending')}
                          className={`${spanClass}p-2.5 sm:px-2.5 sm:py-2 rounded-xl bg-amber-50 hover:bg-amber-100/90 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 border border-amber-200 dark:border-amber-500/25 text-center sm:text-right transition-all cursor-pointer hover:shadow-sm active:scale-[0.98]`}
                        >
                          <div className="text-[10px] sm:text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                            بانتظار قبولي
                          </div>
                          <div className="text-base sm:text-lg font-black text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
                            {directPendingTasks.length} طلب
                          </div>
                        </button>
                      );
                    case 'in_progress':
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => navigateToSubPage('in_progress')}
                          className={`${spanClass}p-2.5 sm:px-2.5 sm:py-2 rounded-xl bg-blue-50 hover:bg-blue-100/90 dark:bg-blue-500/10 dark:hover:bg-blue-500/20 border border-blue-200 dark:border-blue-500/25 text-center sm:text-right transition-all cursor-pointer hover:shadow-sm active:scale-[0.98]`}
                        >
                          <div className="text-[10px] sm:text-[11px] text-blue-800 dark:text-blue-300 font-medium">
                            قيد التنفيذ
                          </div>
                          <div className="text-base sm:text-lg font-black text-blue-700 dark:text-blue-400 tabular-nums mt-0.5">
                            {inProgressTasks.length} مهمة
                          </div>
                        </button>
                      );
                    case 'paused':
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => navigateToSubPage('paused')}
                          className={`${spanClass}p-2.5 sm:px-2.5 sm:py-2 rounded-xl bg-yellow-50 hover:bg-yellow-100/90 dark:bg-yellow-500/10 dark:hover:bg-yellow-500/20 border border-yellow-300 dark:border-yellow-500/30 text-center sm:text-right transition-all cursor-pointer hover:shadow-sm active:scale-[0.98]`}
                        >
                          <div className="text-[10px] sm:text-[11px] text-yellow-800 dark:text-yellow-300 font-medium">
                            متوقفة مؤقتاً
                          </div>
                          <div className="text-base sm:text-lg font-black text-yellow-700 dark:text-yellow-400 tabular-nums mt-0.5">
                            {pausedTasks.length} مهمة
                          </div>
                        </button>
                      );
                    case 'suspended':
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => navigateToSubPage('suspended')}
                          className={`${spanClass}p-2.5 sm:px-2.5 sm:py-2 rounded-xl bg-orange-50 hover:bg-orange-100/90 dark:bg-orange-500/10 dark:hover:bg-orange-500/20 border border-orange-200 dark:border-orange-500/30 text-center sm:text-right transition-all cursor-pointer hover:shadow-sm active:scale-[0.98]`}
                        >
                          <div className="text-[10px] sm:text-[11px] text-orange-800 dark:text-orange-300 font-medium">
                            المهام المعلقة
                          </div>
                          <div className="text-base sm:text-lg font-black text-orange-700 dark:text-orange-400 tabular-nums mt-0.5">
                            {suspendedTasks.length} مهمة
                          </div>
                        </button>
                      );
                    case 'rejected':
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => navigateToSubPage('rejected')}
                          className={`${spanClass}p-2.5 sm:px-2.5 sm:py-2 rounded-xl bg-rose-50 hover:bg-rose-100/90 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 border border-rose-200 dark:border-rose-500/30 text-center sm:text-right transition-all cursor-pointer hover:shadow-sm active:scale-[0.98]`}
                        >
                          <div className="text-[10px] sm:text-[11px] text-rose-800 dark:text-rose-300 font-medium">
                            المغلقة
                          </div>
                          <div className="text-base sm:text-lg font-black text-rose-700 dark:text-rose-400 tabular-nums mt-0.5">
                            {rejectedTasks.length} مغلقة
                          </div>
                        </button>
                      );
                    case 'completed':
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => navigateToSubPage('completed')}
                          className={`${spanClass}p-2.5 sm:px-2.5 sm:py-2 rounded-xl bg-teal-50 hover:bg-teal-100/90 dark:bg-teal-500/10 dark:hover:bg-teal-500/20 border border-teal-200 dark:border-teal-500/25 text-center sm:text-right transition-all cursor-pointer hover:shadow-sm active:scale-[0.98]`}
                        >
                          <div className="text-[10px] sm:text-[11px] text-teal-800 dark:text-teal-300 font-medium">
                            المنجزة
                          </div>
                          <div className="text-base sm:text-lg font-black text-teal-700 dark:text-teal-400 tabular-nums mt-0.5">
                            {completedTasks.length} مهمة
                          </div>
                        </button>
                      );
                    default:
                      return null;
                  }
                })}
              </div>
            </div>
          </div>

          {/* عهدة المواد من المخزن ومبالغ تحصيل المهام والذمة المالية بالدينار العراقي (تبقى على الشاشة الرئيسية) */}
          <div
            className={`rounded-2xl border p-4 sm:p-5 shadow-sm dark:shadow-lg transition-all space-y-3 ${
              myTotalFinancialDebt > 0
                ? 'bg-white dark:bg-slate-900 border-rose-300 dark:border-rose-500/40'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center shrink-0">
                  <Package className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      الذمة المالية وعهدة المخزن
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {availableStocks.length} مادة متوفرة
                      {myUnsettledCollectionTasks.length > 0 && ` · ${myUnsettledCollectionTasks.length} تحصيل غير مصفر`}
                      {myPendingMaterialRequestsCount > 0 && ` · ${myPendingMaterialRequestsCount} طلب قيد الموافقة`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    ذمة مواد المخزن مفصولة عن مبالغ التنصيب والدلفري المحصلة من المشتركين
                  </p>
                  {myTotalFinancialDebt > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px] font-bold tabular-nums">
                      {myMaterialDebt > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                          ذمة مواد المخزن: {formatIQD(myMaterialDebt)}
                        </span>
                      )}
                      {myInstallationCollectionDebt > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                          مبالغ التنصيب: {formatIQD(myInstallationCollectionDebt)}
                        </span>
                      )}
                      {myDeliveryCollectionDebt > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
                          مبالغ الدلفري: {formatIQD(myDeliveryCollectionDebt)}
                        </span>
                      )}
                      {myOtherCollectionDebt > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          طلبات أخرى: {formatIQD(myOtherCollectionDebt)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center flex-wrap">
                <div
                  className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-black tabular-nums ${
                    myTotalFinancialDebt > 0
                      ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                  }`}
                  dir="ltr"
                >
                  إجمالي الذمة: {formatIQD(myTotalFinancialDebt)}
                </div>

                <button
                  type="button"
                  onClick={() => setCustodyExpanded((prev) => !prev)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1 border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <span>
                    {custodyExpanded
                      ? 'إخفاء التفاصيل'
                      : `التفاصيل (${availableStocks.length + myUnsettledCollectionTasks.length + myMaterialRequests.length})`}
                  </span>
                  {custodyExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {custodyExpanded && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-4">
                {/* Task subscriber collection amounts owed — split by Installation vs Delivery */}
                {myAllCollectionTasks.length > 0 && (() => {
                  const instColTasks = myAllCollectionTasks.filter(
                    (t) => getCollectionCategory(t.taskType) === 'installation'
                  );
                  const delivColTasks = myAllCollectionTasks.filter(
                    (t) => getCollectionCategory(t.taskType) === 'delivery'
                  );
                  const otherColTasks = myAllCollectionTasks.filter(
                    (t) => getCollectionCategory(t.taskType) === 'other'
                  );

                  const groups = [
                    { key: 'installation' as const, items: instColTasks, label: 'مبالغ التنصيب' },
                    { key: 'delivery' as const, items: delivColTasks, label: 'مبالغ الدلفري' },
                    { key: 'other' as const, items: otherColTasks, label: 'مبالغ طلبات أخرى' },
                  ].filter((g) => g.items.length > 0);

                  return (
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Coins className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <span>مبالغ تحصيل الطلبات (مفصولة عن المواد · {myAllCollectionTasks.length}):</span>
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {groups.map((grp) => (
                          <div key={grp.key} className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-bold">
                              <span className={`px-2 py-0.5 rounded-md border ${getCollectionCategoryBadgeClasses(grp.key)}`}>
                                {grp.label} ({grp.items.length})
                              </span>
                            </div>
                            <div className="space-y-1.5 max-h-48 overflow-y-auto">
                              {grp.items.slice(0, 20).map((t) => (
                                <div
                                  key={t.id}
                                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                                >
                                  <div>
                                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400" dir="ltr">
                                      {t.taskNumber}
                                    </span>
                                    <span className="text-slate-500 mx-1.5">·</span>
                                    <span className="font-bold text-slate-900 dark:text-white">{t.subscriberName}</span>
                                    <span className="text-slate-500 mx-1.5">·</span>
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {getCollectionCategoryLabel(grp.key)}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`font-mono font-black ${
                                        t.collectionSettled
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-rose-700 dark:text-rose-400'
                                      }`}
                                      dir="ltr"
                                    >
                                      {formatIQD(t.collectionAmount || 0)}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                        t.collectionSettled
                                          ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                          : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                      }`}
                                    >
                                      {t.collectionSettled ? 'تم التصفير' : 'بذمتك للمدير'}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Available custody items */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    المواد المتوفرة في عهدتك ({availableStocks.length}):
                  </div>
                  {availableStocks.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-center">
                      لا توجد مواد مستلمة في عهدتك حالياً.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {availableStocks.map((st) => (
                        <div
                          key={st.id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-indigo-200 dark:border-indigo-500/25 flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">{st.materialName}</div>
                            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                              سعر المخزن: {formatIQD(st.unitPrice)} / {st.unit}
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-300 font-black shrink-0">
                            {formatQuantity(st.quantity)} {st.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Unsettled & Recent material usages */}
                {myMaterialUsages.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      سجل المواد المصروفة على المهام ({myMaterialUsages.length}):
                    </div>
                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {myMaterialUsages.slice(0, 20).map((u) => (
                        <div
                          key={u.id}
                          className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {u.materialName} ({formatQuantity(u.quantity)} {u.unit})
                            </span>
                            <span className="text-slate-500 mx-1.5">·</span>
                            <span className="font-mono text-blue-600 dark:text-blue-400" dir="ltr">{u.taskNumber}</span>
                            <span className="text-slate-500 mx-1.5">·</span>
                            <span className="text-slate-600 dark:text-slate-400">{u.subscriberName}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {u.billingType === 'free' ? (
                              <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[11px]">
                                مجاني
                              </span>
                            ) : (
                              <>
                                <span className="font-mono font-black text-rose-700 dark:text-rose-400" dir="ltr">
                                  {formatIQD(u.totalAmount)}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                    u.isSettled
                                      ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                  }`}
                                >
                                  {u.isSettled ? 'تم التصفير' : 'في الذمة'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* طلبات المخزن المقدمة من الفني وحالة الموافقة */}
                {myMaterialRequests.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <PackagePlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>طلبات المخزن المقدمة من مهامك ({myMaterialRequests.length}):</span>
                    </div>
                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {myMaterialRequests.slice(0, 20).map((req) => {
                        const stInfo = getMaterialRequestStatusInfo(req.status, req.custodyStatus);
                        const reqItems = getRequestItems(req);
                        const linkedCompletedTask =
                          req.status === 'approved' && req.custodyStatus === 'in_custody'
                            ? completedTasks.find((t) => t.id === req.taskId)
                            : undefined;
                        return (
                          <div
                            key={req.id}
                            className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {reqItems.length > 1
                                    ? `${reqItems.length} أغراض (${req.materialName})`
                                    : `${reqItems[0].materialName} (${formatQuantity(reqItems[0].quantity)} ${reqItems[0].unit})`}
                                </span>
                                <span className="text-slate-500 mx-1.5">·</span>
                                <span className="font-mono text-blue-600 dark:text-blue-400" dir="ltr">
                                  {req.taskNumber}
                                </span>
                                <span className="text-slate-500 mx-1.5">·</span>
                                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">
                                  {req.disbursementPrice > 0 ? formatIQD(req.disbursementPrice) : 'مجاني'}
                                </span>
                              </div>
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${stInfo.badgeClass}`}>
                                {stInfo.label}
                              </span>
                            </div>
                            {reqItems.length > 1 && (
                              <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] text-slate-600 dark:text-slate-400">
                                {reqItems.map((it, idx) => (
                                  <span
                                    key={`${req.id}_sum_${idx}`}
                                    className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                                  >
                                    {it.materialName} × {formatQuantity(it.quantity)} {it.unit}
                                  </span>
                                ))}
                              </div>
                            )}
                            {linkedCompletedTask && onReconcileTaskMaterials && (
                              <div className="pt-1.5 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => setReconcilingTask(linkedCompletedTask)}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>تحديد المصروف للمهمة</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* روابط سريعة لصفحة تقييم الأداء المنفصلة وصفحة اختبارات الفني */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => navigateToSubPage('evaluation')}
              className="w-full bg-white dark:bg-slate-900 hover:bg-amber-50/50 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-500/40 rounded-2xl p-4 flex items-center justify-between gap-3 transition-all cursor-pointer text-right shadow-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                    صفحة تقييم الأداء الأسبوعي
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    التقييم الحالي: {ownPerformance.evaluation.totalScore} / 100 · {ownPerformance.evaluation.ratingLabel}
                    {myWonWeeks.length > 0 && ` · المركز الأول: ${myWonWeeks.length} أسبوع`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400 shrink-0">
                <span>عرض</span>
                <ChevronLeft className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateToSubPage('quiz')}
              className="w-full bg-white dark:bg-slate-900 hover:bg-blue-50/50 dark:hover:bg-slate-800/80 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-500/40 rounded-2xl p-4 flex items-center justify-between gap-3 transition-all cursor-pointer text-right shadow-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                    صفحة اختبارات الفني
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {myQuizSummary.count > 0
                      ? `أعلى نقاطك: ${myQuizSummary.bestPoints} نقطة · ${myQuizSummary.count} اختبار`
                      : 'أسئلة مشاكل الراوتر والأونيو والكيبل الضوئي والدخوليات'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs font-bold text-blue-700 dark:text-blue-400 shrink-0">
                <span>ابدأ</span>
                <ChevronLeft className="w-4 h-4" />
              </div>
            </button>
          </div>
        </>
      )}

      {/* ==================== DEDICATED SUB-PAGE HEADER ==================== */}
      {currentSubPage !== 'home' && subPageHeaderMeta && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigateToSubPage('home')}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer shrink-0"
            >
              <ArrowRight className="w-4 h-4" />
              <span>الرئيسية</span>
            </button>

            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${subPageHeaderMeta.iconBox}`}>
              {subPageHeaderMeta.icon}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  {subPageHeaderMeta.title}
                </h2>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                  · {subPageHeaderMeta.badge}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {subPageHeaderMeta.subtitle}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ==================== DEDICATED EVALUATION PAGE ==================== */}
      {currentSubPage === 'evaluation' && (
        <TechnicianOwnEvaluationCard
          evaluation={ownPerformance.evaluation}
          totalTechnicians={ownPerformance.totalTechnicians}
          firstPlaceWeeksCount={myWonWeeks.length}
          wonWeeks={myWonWeeks}
        />
      )}

      {/* ==================== DEDICATED TECHNICIAN QUIZ PAGE ==================== */}
      {currentSubPage === 'quiz' && onSubmitQuizAttempt && (
        <TechnicianQuizPage
          technician={technician}
          attempts={quizAttempts}
          onSubmitAttempt={onSubmitQuizAttempt}
        />
      )}

      {/* ==================== DEDICATED DEDUCTIONS PAGE ==================== */}
      {currentSubPage === 'deductions' && (() => {
        const myBalance = typeof technician.deductionBalance === 'number' ? technician.deductionBalance : 0;
        const myDeductions = deductionRecords.filter((r) => r.userId === technician.id);
        const acceptDeductionsTotal = myDeductions
          .filter((r) => r.reason === 'accept_delay')
          .reduce((sum, r) => sum + (r.amount || 0), 0);
        const completionDeductionsTotal = myDeductions
          .filter((r) => r.reason === 'completion_delay')
          .reduce((sum, r) => sum + (r.amount || 0), 0);
        const isDetailsVisible = !deductionListCollapsed;

        return (
          <div
            className={`rounded-2xl border p-4 sm:p-5 shadow-sm dark:shadow-lg transition-all space-y-4 ${
              myBalance > 0
                ? 'bg-white dark:bg-slate-900 border-rose-300 dark:border-rose-500/40'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                    myBalance > 0
                      ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-white block">
                    رصيد الخصومات ونسبة الخصم
                  </span>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    يوضح رصيد الخصومات المترتب عليك، نسبة/مقدار الخصم المعتمد، وسبب كل خصم تم تسجيله
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                <div
                  className={`px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-black tabular-nums ${
                    myBalance > 0
                      ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  الرصيد: {formatDeductionAmount(myBalance, deductionSettings.unitLabel)}
                </div>

                <button
                  type="button"
                  onClick={() => setDeductionListCollapsed(!deductionListCollapsed)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1 border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <span>{isDetailsVisible ? 'إخفاء السجل' : `عرض السجل (${myDeductions.length})`}</span>
                  {isDetailsVisible ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              {(acceptDeductionsTotal > 0 || completionDeductionsTotal > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/25 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                      مجموع خصم تأخير القبول عليك
                    </span>
                    <span className="font-black text-rose-600 dark:text-rose-400 tabular-nums">
                      -{formatDeductionAmount(acceptDeductionsTotal, deductionSettings.unitLabel)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-500/25 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-rose-800 dark:text-rose-300">
                      مجموع خصم تأخير الإنجاز عليك
                    </span>
                    <span className="font-black text-rose-600 dark:text-rose-400 tabular-nums">
                      -{formatDeductionAmount(completionDeductionsTotal, deductionSettings.unitLabel)}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {TASK_TYPES.map((t) => {
                  const rule = getDeductionRuleForTaskType(deductionSettings, t.id);
                  return (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white text-[11px]">
                          {t.label}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {deductionSettings.enabled ? 'المهمة الأولى فقط' : 'متوقف'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="text-amber-700 dark:text-amber-300">
                          قبول &gt; {rule.acceptDelayMinutes} د
                        </span>
                        <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                          {formatDeductionAmount(rule.acceptDelayDeduction, deductionSettings.unitLabel)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="text-rose-700 dark:text-rose-300">
                          إنجاز &gt; {rule.completionDelayMinutes} د
                        </span>
                        <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                          {formatDeductionAmount(rule.completionDelayDeduction, deductionSettings.unitLabel)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {isDetailsVisible && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    سجل وأسباب الخصومات المطبقة عليك ({myDeductions.length})
                  </span>
                  <span className="text-[10px] text-slate-500">
                    المهام الثانية والإضافية معفاة تلقائياً
                  </span>
                </div>

                {myDeductions.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 text-center">
                    لا توجد أي خصومات مسجلة عليك حالياً.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {myDeductions.map((rec) => {
                      const relatedTask = tasks.find((t) => t.id === rec.taskId);
                      const isAcceptedRelated = !!relatedTask?.acceptedAt;

                      return (
                        <div
                          key={rec.id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-rose-200 dark:border-rose-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-bold text-blue-600 dark:text-blue-400" dir="ltr">
                                {rec.taskNumber}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/25 text-[10px] font-bold">
                                سبب الخصم: {getDeductionReasonLabel(rec.reason)}
                              </span>
                              {isAcceptedRelated && relatedTask?.subscriberName && (
                                <span className="text-[11px] text-slate-700 dark:text-slate-300 font-semibold">
                                  ({relatedTask.subscriberName})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400">
                              {rec.reason === 'accept_delay'
                                ? `تأخرت في قبول المهمة (${rec.delayMinutes} دقيقة) بينما المدة المسموحة للقبول (${rec.allowedMinutes} دقيقة).`
                                : `تجاوزت مدة إنجاز المهمة (${rec.delayMinutes} دقيقة عمل) بينما المدة المسموحة للإنجاز (${rec.allowedMinutes} دقيقة).`}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              وقت تسجيل الخصم: {formatArabicDateTime(rec.createdAt)}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                            <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 font-black text-rose-700 dark:text-rose-300 tabular-nums">
                              مقدار الخصم: -{formatDeductionAmount(rec.amount, rec.unitLabel)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* ==================== DEDICATED PUBLIC / BROADCAST TASKS PAGE ==================== */}
      {currentSubPage === 'broadcast' && (
        broadcastTasks.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
            <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Users className="w-7 h-7" />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-200">
              لا توجد مهام عامة مرسلة للكل حالياً
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto mt-1">
              عندما يرسل المدير أو مسؤول الصيانات أو مسؤول الحسابات مهمة عامة للكل ستظهر هنا فوراً ويظهر عددها فوق أيقونة المهام العامة في الشريط العلوي.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {broadcastTasks.map((task) => (
              <div
                key={task.id}
                className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/40 hover:border-emerald-400 dark:hover:border-emerald-500/70 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3 transition-all"
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800/80">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">
                      {task.taskNumber}
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getTaskTypeBadge(task.taskType)}`}>
                      نوع المهمة: {task.taskType}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    مرسلة للكل
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-amber-200 dark:border-amber-500/25 space-y-2 text-xs">
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold">
                    <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>معلومات المهمة مخفية قبل القبول</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    يظهر اسم المشترك ورقم الهاتف وأزرار الاتصال والواتساب والملاحظات فور ضغطك على زر أخذ المهمة بالأسفل.
                  </p>
                  <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800/70 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>وقت الإرسال:</span>
                    <span className="text-slate-700 dark:text-slate-300 font-medium">{formatArabicDateTime(task.createdAt)}</span>
                  </div>
                </div>

                {(Number(task.collectionAmount) || 0) > 0 && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-500/40 flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>المبلغ المطلوب تحصيله من المشترك:</span>
                    </span>
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                      {formatIQD(task.collectionAmount || 0)}
                    </span>
                  </div>
                )}

                {rejectingTaskId === `broadcast_${task.id}` ? (
                  <div className="space-y-2 p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/40 rounded-xl">
                    <label className="block text-xs font-bold text-rose-800 dark:text-rose-300">
                      سبب رفض المهمة (إجباري) <span className="text-rose-600">*</span>:
                    </label>
                    <textarea
                      value={rejectReason}
                      onChange={(e) => {
                        setRejectReason(e.target.value);
                        if (rejectError) setRejectError(null);
                      }}
                      rows={2}
                      required
                      placeholder="اكتب سبب رفض المهمة وإغلاقها..."
                      className="w-full p-2 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-500/40 rounded-lg text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-rose-500"
                    />
                    {rejectError && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 font-bold">{rejectError}</p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleConfirmReject(task)}
                        className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>تأكيد الرفض والإغلاق</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectingTaskId(null);
                          setRejectError(null);
                        }}
                        className="px-3 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => handleAccept(task.id)}
                      className="flex-1 py-2.5 px-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:from-emerald-700 active:to-teal-700 text-white font-bold text-xs rounded-xl transition-all shadow-md flex items-center justify-center gap-2 ring-1 ring-emerald-400/40 disabled:opacity-50 cursor-pointer"
                    >
                      <Zap className="w-4 h-4 text-amber-300" />
                      <span>أخذ المهمة ونسبها لنفسي والبدء بها فوراً</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => handleStartReject(`broadcast_${task.id}`)}
                      className="py-2.5 px-3 bg-rose-50 hover:bg-rose-600 dark:bg-rose-500/15 dark:hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-500/30 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                      title="رفض المهمة وإغلاقها مع كتابة السبب"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>رفض المهمة</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {/* ==================== DEDICATED TASK STATUS SUB-PAGES ==================== */}
      {isTaskStatusSubPage && (displayedTasks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-400 dark:text-slate-500">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-200">
            {currentSubPage === 'pending'
              ? 'لا توجد طلبات صيانة خاصة موجهة لك بانتظار القبول حالياً'
              : currentSubPage === 'in_progress'
              ? 'لا توجد مهام جارية قيد التنفيذ حالياً'
              : currentSubPage === 'paused'
              ? 'لا توجد مهام متوقفة مؤقتاً حالياً'
              : currentSubPage === 'suspended'
              ? 'لا توجد مهام معلقة حالياً'
              : currentSubPage === 'rejected'
              ? 'لا توجد مهام مغلقة أو مرفوضة حالياً'
              : 'لا توجد مهام منجزة بعد'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto mt-1">
            {currentSubPage === 'paused'
              ? 'عند الضغط على إيقاف مؤقت لأي مهمة جارية ستظهر هنا ويمكنك استئنافها في أي وقت.'
              : currentSubPage === 'suspended'
              ? 'عند الضغط على تعليق المهمة بعد قبولها ستتم إضافتها هنا في المهام المعلقة.'
              : currentSubPage === 'rejected'
              ? 'الطلبات التي ترفضها مع كتابة سبب الرفض تظهر هنا كمهام مغلقة.'
              : 'عندما يتم إرسال أو تحديث مهام في هذا القسم ستظهر هنا مباشرة.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayedTasks.map((task) => {
            const isCompleted = task.status === 'completed' || !!task.completedAt;
            const isRejected = !isCompleted && (task.status === 'rejected' || !!task.rejectedAt);
            const isPaused = !isCompleted && !isRejected && task.status === 'paused';
            const isSuspended = !isCompleted && !isRejected && task.status === 'suspended';
            const isInProgress = !isCompleted && !isRejected && !isPaused && !isSuspended && (task.status === 'in_progress' || !!task.acceptedAt);
            const isPending = !isCompleted && !isRejected && !isPaused && !isSuspended && !isInProgress;

            const activeStartIso = task.resumedAt || task.acceptedAt;
            const currentSegmentSecs = isInProgress && activeStartIso
              ? Math.max(0, Math.floor((currentTime - new Date(activeStartIso).getTime()) / 1000))
              : 0;
            const liveSeconds = (task.accumulatedSeconds || 0) + currentSegmentSecs;

            const retentionNotice = getRetentionCountdown(task.createdAt);

            return (
              <div
                key={task.id}
                className={`rounded-2xl border transition-all p-5 flex flex-col justify-between shadow-sm dark:shadow-lg ${
                  isPending
                    ? 'bg-white dark:bg-slate-900/95 border-amber-300 dark:border-amber-500/40'
                    : isRejected
                    ? 'bg-white dark:bg-slate-900/95 border-rose-300 dark:border-rose-500/45'
                    : isPaused
                    ? 'bg-white dark:bg-slate-900/95 border-yellow-400 dark:border-yellow-500/50'
                    : isSuspended
                    ? 'bg-white dark:bg-slate-900/95 border-orange-300 dark:border-orange-500/50'
                    : isInProgress
                    ? 'bg-white dark:bg-slate-900/95 border-blue-300 dark:border-blue-500/40'
                    : 'bg-white/80 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 opacity-95'
                }`}
              >
                <div>
                  {/* Card Header: Task # & Status */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-400" dir="ltr">
                        {task.taskNumber}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        مرسلة من: {task.createdBy}
                      </span>
                    </div>

                    {isPending && (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/20">
                        بانتظار القبول
                      </span>
                    )}
                    {isInProgress && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {task.returnedByFollowUp && (
                          <span className="px-2.5 py-1 rounded-lg text-[11px] font-black bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40 flex items-center gap-1">
                            <RotateCcw className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                            <span>مُعادة من قسم المتابعة</span>
                          </span>
                        )}
                        <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/20 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-blue-500 dark:bg-blue-400 animate-pulse" />
                          <span>قيد التنفيذ بالموقع</span>
                        </span>
                      </div>
                    )}
                    {isPaused && (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-yellow-50 dark:bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border border-yellow-300 dark:border-yellow-500/30 flex items-center gap-1.5">
                        <Pause className="w-3.5 h-3.5 text-yellow-700 dark:text-yellow-400" />
                        <span>متوقفة مؤقتاً</span>
                      </span>
                    )}
                    {isSuspended && (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-500/30 flex items-center gap-1.5">
                        <PauseCircle className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                        <span>مهمة معلقة</span>
                      </span>
                    )}
                    {isRejected && (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 flex items-center gap-1.5">
                        <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        <span>مهمة مغلقة (مرفوضة)</span>
                      </span>
                    )}
                    {isCompleted && (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/20 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>مكتملة</span>
                      </span>
                    )}
                  </div>

                  {/* نوع المهمة (صيانة / تنصيب / ضعف / مشاكل اخرى) */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-2">
                    <span className={`inline-block px-3 py-1 rounded-lg text-xs font-bold border ${getTaskTypeBadge(task.taskType)}`}>
                      نوع المهمة: {task.taskType}
                    </span>

                    {isTaskSecondaryOrExempt(task, tasks) && (
                      <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/25">
                        مهمة إضافية — معفاة من الخصم
                      </span>
                    )}

                    {(task.acceptDeductionAmount || 0) > 0 && (
                      <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                        خصم تأخير قبول: -{formatDeductionAmount(task.acceptDeductionAmount || 0, deductionSettings.unitLabel)}
                      </span>
                    )}

                    {(task.completionDeductionAmount || 0) > 0 && (
                      <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30">
                        خصم تأخير إنجاز: -{formatDeductionAmount(task.completionDeductionAmount || 0, deductionSettings.unitLabel)}
                      </span>
                    )}
                  </div>

                  {/* المبلغ المطلوب تحصيله من المشترك */}
                  {(() => {
                    const collectAmt = Math.max(0, Number(task.collectionAmount) || 0);
                    if (collectAmt <= 0) return null;

                    if (isRejected) {
                      return (
                        <div className="mt-2.5 p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-semibold flex items-center gap-1.5">
                            <Coins className="w-4 h-4 text-slate-400 shrink-0" />
                            <span>تحصيل المشترك (مغلقة/غير محتسب):</span>
                          </span>
                          <span className="font-mono font-bold text-slate-500 line-through" dir="ltr">
                            {formatIQD(collectAmt)}
                          </span>
                        </div>
                      );
                    }

                    if (isCompleted && task.collectionSettled) {
                      return (
                        <div className="mt-2.5 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                              <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>تحصيل من المشترك — تم التصفير من المدير ✓</span>
                            </div>
                            {task.collectionSettledAt && (
                              <span className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 block mt-0.5">
                                بواسطة {task.collectionSettledBy || 'المدير'} بتاريخ {formatArabicDateTime(task.collectionSettledAt)}
                              </span>
                            )}
                          </div>
                          <span className="font-mono font-black text-emerald-700 dark:text-emerald-300 bg-white/80 dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30" dir="ltr">
                            {formatIQD(collectAmt)}
                          </span>
                        </div>
                      );
                    }

                    if (isCompleted) {
                      return (
                        <div className="mt-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                              <Coins className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                              <span>مبلغ محصّل بذمتك للمدير</span>
                            </div>
                            <span className="text-[10px] text-rose-700/90 dark:text-rose-300/85 block mt-0.5">
                              يبقى في ذمتك لحين تصفيره من قبل المدير
                            </span>
                          </div>
                          <span className="font-mono font-black text-rose-700 dark:text-rose-300 bg-white/80 dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-500/30" dir="ltr">
                            {formatIQD(collectAmt)}
                          </span>
                        </div>
                      );
                    }

                    return (
                      <div className="mt-2.5 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                            <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>المبلغ المطلوب تحصيله من المشترك:</span>
                          </div>
                          <span className="text-[10px] text-emerald-700 dark:text-emerald-300/85 block mt-0.5">
                            يبقى المبلغ بذمتك عند إتمام المهمة لحين التصفير من المدير
                          </span>
                        </div>
                        <span className="font-mono font-black text-sm text-emerald-800 dark:text-emerald-200 bg-white/90 dark:bg-slate-900 px-3 py-1 rounded-lg border border-emerald-300 dark:border-emerald-500/40" dir="ltr">
                          {formatIQD(collectAmt)}
                        </span>
                      </div>
                    );
                  })()}

                  {isPending ? (
                    <div className="mt-2.5 p-3.5 sm:p-4 rounded-xl bg-amber-50/70 dark:bg-slate-950/80 border border-amber-200 dark:border-amber-500/30 space-y-2">
                      <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 text-xs font-bold">
                        <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/25 flex items-center justify-center shrink-0">
                          <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        </div>
                        <span>معلومات المهمة مخفية حالياً</span>
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        تم إخفاء اسم المشترك ورقم الهاتف وأزرار الاتصال والواتساب والملاحظات. ستظهر كافة التفاصيل فور قبولك للمهمة بالأسفل.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* اسم المشترك ورقم الهاتف مع أيقونة الاتصال وأيقونة الواتساب */}
                      <div className="mt-2.5 p-3 sm:p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <UserIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            <span>اسم المشترك:</span>
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 justify-end">
                            <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-[170px] sm:max-w-none">
                              {task.subscriberName}
                            </span>
                            <TaskBgChip bg={task.bg} compact />
                            <TaskReopenHistoryBadge task={task} />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800/80">
                          <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                            <span>رقم الهاتف:</span>
                          </span>

                          {/* مقابل رقم الهاتف: أيقونة الاتصال وأيقونة الواتساب */}
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <span className="font-mono text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200" dir="ltr">
                              {task.phone}
                            </span>

                            {/* أيقونة الاتصال */}
                            <a
                              href={getTelUrl(task.phone)}
                              className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white border border-blue-200 dark:border-blue-500/30 transition-all shrink-0"
                              title={`اتصال هاتفي مباشر بالرقم ${task.phone}`}
                            >
                              <Phone className="w-4 h-4" />
                            </a>

                            {/* أيقونة الواتساب (خيارات إرسال رسالة أو الاتصال عبر الواتساب) */}
                            <button
                              type="button"
                              onClick={() => setSelectedTaskForWhatsApp(task)}
                              className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-600 text-emerald-600 dark:text-emerald-400 hover:text-white border border-emerald-200 dark:border-emerald-500/30 transition-all shadow-sm shrink-0"
                              title="خيارات الواتساب: إرسال رسالة جاهزة أو الاتصال عبر الواتساب"
                            >
                              <MessageSquare className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* ملاحظات فقط */}
                      <div className="mt-2.5 p-3 rounded-xl bg-slate-100/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mb-1">
                          <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                          <span>ملاحظات المهمة:</span>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                          {task.notes && task.notes.trim().length > 0 ? task.notes : 'لا توجد ملاحظات إضافية'}
                        </p>
                      </div>
                    </>
                  )}

                  {/* سبب الإيقاف المؤقت إن وجد */}
                  {isPaused && (
                    <div className="mt-2 p-2.5 rounded-xl bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-300 dark:border-yellow-500/30 text-xs">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-yellow-800 dark:text-yellow-300 flex items-center gap-1.5">
                          <Pause className="w-3.5 h-3.5 text-yellow-700 dark:text-yellow-400" />
                          <span>تم إيقاف المهمة مؤقتاً</span>
                        </span>
                        {task.pausedAt && (
                          <span className="text-[10px] text-yellow-700 dark:text-yellow-300/80">
                            {formatArabicDateTime(task.pausedAt)}
                          </span>
                        )}
                      </div>
                      <span className="text-yellow-900 dark:text-slate-300 block">
                        السبب: {task.pauseReason && task.pauseReason.trim().length > 0 ? task.pauseReason : 'لم يُذكر سبب محدد'}
                      </span>
                    </div>
                  )}

                  {/* سبب تعليق المهمة إن وجد */}
                  {isSuspended && (
                    <div className="mt-2 p-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-500/30 text-xs">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-orange-800 dark:text-orange-300 flex items-center gap-1.5">
                          <PauseCircle className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                          <span>تم تعليق المهمة</span>
                        </span>
                        {task.suspendedAt && (
                          <span className="text-[10px] text-orange-700 dark:text-orange-300/80">
                            {formatArabicDateTime(task.suspendedAt)}
                          </span>
                        )}
                      </div>
                      <span className="text-orange-900 dark:text-slate-300 block">
                        السبب: {task.suspendReason && task.suspendReason.trim().length > 0 ? task.suspendReason : 'لم يُذكر سبب محدد'}
                      </span>
                    </div>
                  )}

                  {/* سبب رفض وإغلاق المهمة إن وجد */}
                  {isRejected && (
                    <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30 text-xs">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                          <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                          <span>تم رفض وإغلاق المهمة</span>
                        </span>
                        {task.rejectedAt && (
                          <span className="text-[10px] text-rose-700 dark:text-rose-300/80">
                            {formatArabicDateTime(task.rejectedAt)}
                          </span>
                        )}
                      </div>
                      <span className="text-rose-900 dark:text-rose-200 block">
                        سبب الرفض: {task.rejectReason || '—'}
                      </span>
                    </div>
                  )}

                  {/* تنبيه إعادة المهمة من قسم المتابعة مع الملاحظات السابقة */}
                  {(task.returnedByFollowUp || (task.followUpRejectionHistory && task.followUpRejectionHistory.length > 0)) && (() => {
                    const history = task.followUpRejectionHistory || [];
                    const latestRejection = history.length > 0 ? history[history.length - 1] : null;
                    const firstNote =
                      latestRejection?.previousCompletionNotes?.trim() || task.completionNotes?.trim() || '';
                    return (
                      <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-500/40 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-black text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                            <RotateCcw className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                            <span>
                              {task.returnedByFollowUp
                                ? 'مُعادة من قسم المتابعة للاستكمال'
                                : `ملاحظة رفض سابقة من المتابعة (${history.length})`}
                            </span>
                          </span>
                          {(latestRejection?.rejectedAt || task.followUpReviewedAt) && (
                            <span className="text-[10px] text-rose-700 dark:text-rose-300/80">
                              {formatArabicDateTime(latestRejection?.rejectedAt || task.followUpReviewedAt || null)}
                            </span>
                          )}
                        </div>
                        <div className="text-rose-900 dark:text-rose-200">
                          <span className="font-bold">
                            سبب رفض المتابعة ({latestRejection?.rejectedBy || task.followUpReviewedBy || 'قسم المتابعة'}):{' '}
                          </span>
                          {latestRejection?.followUpNote || task.followUpNote || 'تم رفض المهمة وإعادتها للمراجعة'}
                        </div>
                        {firstNote && (
                          <div className="pt-1.5 border-t border-rose-200/80 dark:border-rose-500/25 text-emerald-900 dark:text-emerald-200">
                            <span className="font-bold">ملاحظتك الأولى المحفوظة: </span>
                            {firstNote}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* ملاحظات الإنجاز إن وجدت */}
                  {task.completionNotes && !task.returnedByFollowUp && (
                    <div className="mt-2 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 text-xs">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400 block mb-0.5">
                        {task.followUpRejectionHistory && task.followUpRejectionHistory.length > 0
                          ? 'ملاحظة الإنجاز الجديدة:'
                          : 'ملاحظات الإنجاز:'}
                      </span>
                      <span className="text-slate-700 dark:text-slate-300">{task.completionNotes}</span>
                    </div>
                  )}

                  {/* نتيجة فحص سرعة الإنترنت المسجلة داخل المهمة */}
                  {task.speedTest && (
                    <div className="mt-2">
                      <SpeedTestSummaryCard speedTest={task.speedTest} compact />
                    </div>
                  )}

                  {/* المواد المصروفة على هذه المهمة */}
                  {(() => {
                    const taskUsages = materialUsages.filter((u) => u.taskId === task.id);
                    if (taskUsages.length === 0) return null;
                    return (
                      <div className="mt-2 p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-500/30 text-xs space-y-1.5">
                        <span className="font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                          <Package className="w-3.5 h-3.5" />
                          <span>المواد المصروفة على المهمة ({taskUsages.length}):</span>
                        </span>
                        <div className="space-y-1">
                          {taskUsages.map((u) => (
                            <div key={u.id} className="flex items-center justify-between gap-2 text-[11px] bg-white/80 dark:bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-indigo-100 dark:border-indigo-500/20">
                              <span className="font-bold text-slate-800 dark:text-slate-200">
                                {u.materialName} × {formatQuantity(u.quantity)} {u.unit}
                              </span>
                              {u.billingType === 'free' ? (
                                <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px]">
                                  مجاني
                                </span>
                              ) : (
                                <span className="font-mono font-black text-rose-700 dark:text-rose-400" dir="ltr">
                                  {formatIQD(u.totalAmount)} {u.isSettled ? '(مصفّر)' : '(بالذمة)'}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* طلبات المخزن المرتبطة بهذه المهمة */}
                  {(() => {
                    const taskReqs = materialRequests.filter((r) => r.taskId === task.id);
                    if (taskReqs.length === 0) return null;
                    return (
                      <div className="mt-2 p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/30 text-xs space-y-1.5">
                        <span className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                          <PackagePlus className="w-3.5 h-3.5" />
                          <span>طلبات المخزن لهذه المهمة ({taskReqs.length}):</span>
                        </span>
                        <div className="space-y-1">
                          {taskReqs.map((req) => {
                            const stInfo = getMaterialRequestStatusInfo(req.status, req.custodyStatus);
                            const reqItems = getRequestItems(req);
                            return (
                              <div
                                key={req.id}
                                className="space-y-1 text-[11px] bg-white/80 dark:bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-amber-100 dark:border-amber-500/20"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <span className="font-bold text-slate-900 dark:text-slate-100">
                                      {reqItems.length > 1
                                        ? `${reqItems.length} أغراض (${req.materialName})`
                                        : `${reqItems[0].materialName} × ${formatQuantity(reqItems[0].quantity)} ${reqItems[0].unit}`}
                                    </span>
                                    <span className="text-slate-400 mx-1">·</span>
                                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">
                                      سعر الصرف: {req.disbursementPrice > 0 ? formatIQD(req.disbursementPrice) : 'مجاني'}
                                    </span>
                                  </div>
                                  <span className={`px-2 py-0.5 rounded font-bold text-[10px] shrink-0 ${stInfo.badgeClass}`}>
                                    {stInfo.label}
                                  </span>
                                </div>
                                {reqItems.length > 1 && (
                                  <div className="flex flex-wrap gap-1 text-[10px] text-slate-600 dark:text-slate-400">
                                    {reqItems.map((it, idx) => (
                                      <span
                                        key={`${req.id}_tsk_${idx}`}
                                        className="px-1.5 py-0.5 rounded bg-amber-50/70 dark:bg-slate-800 border border-amber-100 dark:border-slate-700"
                                      >
                                        {it.materialName} × {formatQuantity(it.quantity)} {it.unit} ({it.disbursementPrice > 0 ? formatIQD(it.disbursementPrice) : 'مجاني'})
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* توثيق الأوقات: وقت الإرسال، وقت القبول، وقت الانتهاء، والوقت المستغرق */}
                  <div className="mt-3.5 pt-3 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">وقت الإرسال:</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">{formatArabicDateTime(task.createdAt)}</span>
                    </div>

                    <div>
                      <span className="text-slate-500 block">وقت القبول:</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        {task.acceptedAt
                          ? formatArabicDateTime(task.acceptedAt)
                          : isRejected
                          ? 'مرفوضة قبل القبول'
                          : 'بانتظار القبول'}
                      </span>
                    </div>

                    <div>
                      <span className="text-slate-500 block">{isRejected ? 'وقت الرفض / الإغلاق:' : 'وقت الانتهاء:'}</span>
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        {task.completedAt
                          ? formatArabicDateTime(task.completedAt)
                          : isRejected && task.rejectedAt
                          ? formatArabicDateTime(task.rejectedAt)
                          : isPaused
                          ? 'متوقفة مؤقتاً'
                          : isSuspended
                          ? 'مهمة معلقة'
                          : 'قيد الانتظار'}
                      </span>
                    </div>

                    <div>
                      <span className="text-slate-500 block">الوقت المستغرق بالمهمة:</span>
                      {isCompleted ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">{task.durationFormatted || '—'}</span>
                      ) : isRejected ? (
                        <span className="text-rose-600 dark:text-rose-400 font-bold">مغلقة (مرفوضة)</span>
                      ) : isPaused ? (
                        <span className="text-yellow-700 dark:text-yellow-400 font-mono font-bold" dir="ltr">
                          ⏸ {formatDigitalTimer(liveSeconds)}
                        </span>
                      ) : isSuspended ? (
                        <span className="text-orange-600 dark:text-orange-400 font-mono font-bold" dir="ltr">
                          ⏸ {formatDigitalTimer(liveSeconds)}
                        </span>
                      ) : isInProgress ? (
                        <span className="text-blue-600 dark:text-blue-400 font-mono font-bold" dir="ltr">
                          ⏱ {formatDigitalTimer(liveSeconds)}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </div>
                  </div>

                  {/* حفظ السجل لمدة أسبوع */}
                  <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800/40">
                    <div className="flex items-center gap-1 text-slate-500">
                      <Calendar className="w-3 h-3" />
                      <span>الحفظ الأسبوعي:</span>
                    </div>
                    <span className="text-slate-600 dark:text-slate-400 font-medium">{retentionNotice}</span>
                  </div>
                </div>

                {/* الأزرار التفاعلية للفني */}
                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                  {isPending && (
                    rejectingTaskId === task.id ? (
                      <div className="space-y-2 p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/40 rounded-xl">
                        <label className="block text-xs font-bold text-rose-800 dark:text-rose-300">
                          سبب رفض المهمة (إجباري) <span className="text-rose-600">*</span>:
                        </label>
                        <textarea
                          value={rejectReason}
                          onChange={(e) => {
                            setRejectReason(e.target.value);
                            if (rejectError) setRejectError(null);
                          }}
                          rows={2}
                          required
                          placeholder="اكتب سبب رفض المهمة وإغلاقها..."
                          className="w-full p-2 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-500/40 rounded-lg text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-rose-500"
                        />
                        {rejectError && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400 font-bold">{rejectError}</p>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleConfirmReject(task)}
                            className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>تأكيد الرفض والإغلاق</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingTaskId(null);
                              setRejectError(null);
                            }}
                            className="px-3 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : requestingTaskId === task.id ? (
                      <MaterialRequestFormCard
                        task={task}
                        materials={materials}
                        loading={actionLoading}
                        onSubmit={handleSubmitMultiMaterialRequest}
                        onCancel={() => setRequestingTaskId(null)}
                      />
                    ) : (
                      <div className="space-y-2">
                        <div className="flex flex-col sm:flex-row gap-2">
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleAccept(task.id)}
                            className={`flex-1 py-2.5 px-4 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 ${
                              task.assignedToId === 'all'
                                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-emerald-600/20 ring-1 ring-emerald-400/30'
                                : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20'
                            }`}
                          >
                            {task.assignedToId === 'all' || !task.assignedToId ? (
                              <>
                                <Zap className="w-4 h-4 text-amber-300" />
                                <span>⚡ أخذ المهمة ونسبها لنفسي والبدء بها فوراً</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-4 h-4" />
                                <span>قبول المهمة وبدء التحرك الآن</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleStartReject(task.id)}
                            className="py-2.5 px-3 bg-rose-50 hover:bg-rose-600 dark:bg-rose-500/15 dark:hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-500/30 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                            title="رفض المهمة وإغلاقها مع كتابة السبب"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>رفض المهمة</span>
                          </button>
                        </div>

                        {onCreateMaterialRequest && task.assignedToId === technician.id && (
                          <button
                            type="button"
                            disabled={actionLoading}
                            onClick={() => handleStartMaterialRequest(task.id)}
                            className="w-full py-2 px-3 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-600 text-amber-800 dark:text-amber-300 hover:text-white border border-amber-300 dark:border-amber-500/30 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                          >
                            <PackagePlus className="w-4 h-4 shrink-0" />
                            <span>طلب غرض من المخزن لهذه المهمة</span>
                          </button>
                        )}
                      </div>
                    )
                  )}

                  {(isInProgress || isPaused || isSuspended) && (
                    <>
                      {completingTaskId === task.id ? (
                        taskRequiresSpeedTest(task) ? (
                          <div className="space-y-2 p-3 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-500/40 rounded-xl text-xs">
                            <p className="font-semibold text-sky-900 dark:text-sky-200">
                              يجب إجراء فحص سرعة الإنترنت داخل التطبيق قبل إتمام المهمة.
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => handleStartComplete(task.id)}
                                className="flex-1 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>فتح فحص السرعة وإتمام المهمة</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setCompletingTaskId(null)}
                                className="px-3 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg"
                              >
                                إلغاء
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2 p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/40 rounded-xl text-xs">
                            <label className="block text-xs font-semibold text-blue-900 dark:text-blue-200">
                              ملاحظات الإنجاز (اختياري):
                            </label>
                            <textarea
                              value={completionNotes}
                              onChange={(e) => setCompletionNotes(e.target.value)}
                              rows={2}
                              placeholder="اكتب ملاحظة حول إنجاز المهمة إن وجدت..."
                              className="w-full p-2 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/30 rounded-lg text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => handleConfirmCompleteWithoutSpeedTest(task)}
                                className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>تأكيد إتمام المهمة وتوثيق الوقت</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setCompletingTaskId(null)}
                                className="px-3 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg"
                              >
                                إلغاء
                              </button>
                            </div>
                          </div>
                        )
                      ) : pausingTaskId === task.id ? (
                        <div className="space-y-2 p-3 bg-yellow-50 dark:bg-yellow-950/20 border border-yellow-300 dark:border-yellow-500/40 rounded-xl">
                          <label className="block text-xs font-semibold text-yellow-800 dark:text-yellow-300">
                            سبب الإيقاف المؤقت (اختياري):
                          </label>
                          <textarea
                            value={pauseReason}
                            onChange={(e) => setPauseReason(e.target.value)}
                            rows={2}
                            placeholder="مثال: استراحة قصيرة أو انتظار عودة الكهرباء..."
                            className="w-full p-2 bg-white dark:bg-slate-900 border border-yellow-300 dark:border-yellow-500/30 rounded-lg text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-yellow-500"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => handleConfirmPause(task)}
                              className="flex-1 py-2 bg-yellow-500 hover:bg-yellow-400 text-slate-950 text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              <Pause className="w-3.5 h-3.5" />
                              <span>تأكيد الإيقاف المؤقت</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPausingTaskId(null)}
                              className="px-3 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      ) : suspendingTaskId === task.id ? (
                        <div className="space-y-2 p-3 bg-orange-50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-500/40 rounded-xl">
                          <label className="block text-xs font-semibold text-orange-800 dark:text-orange-300">
                            سبب تعليق المهمة (اختياري):
                          </label>
                          <textarea
                            value={suspendReason}
                            onChange={(e) => setSuspendReason(e.target.value)}
                            rows={2}
                            placeholder="مثال: المشترك غير متواجد حالياً، أو بانتظار قطعة غيار / كابل..."
                            className="w-full p-2 bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-500/30 rounded-lg text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-orange-500"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => handleConfirmSuspend(task)}
                              className="flex-1 py-2 bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              <PauseCircle className="w-3.5 h-3.5" />
                              <span>تأكيد تعليق المهمة ونقلها للمعلقة</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSuspendingTaskId(null)}
                              className="px-3 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      ) : consumingTaskId === task.id ? (
                        <div className="space-y-2.5 p-3 bg-indigo-50 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-500/40 rounded-xl">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                              <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                              <span>صرف مادة من عهدتك لهذه المهمة</span>
                            </span>
                          </div>

                          {availableStocks.length === 0 ? (
                            <div className="space-y-2">
                              <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-lg border border-amber-200 dark:border-amber-500/30 font-semibold">
                                لا توجد مواد متوفرة في عهدتك حالياً. اطلب من المدير تسليمك مواد من صفحة المخزن.
                              </p>
                              <button
                                type="button"
                                onClick={() => setConsumingTaskId(null)}
                                className="w-full py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-lg"
                              >
                                إغلاق
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="sm:col-span-2">
                                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                                    المادة:
                                  </label>
                                  <select
                                    value={consumeMaterialId}
                                    onChange={(e) => handleSelectConsumeMaterial(e.target.value)}
                                    className="w-full p-2 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-500/40 rounded-lg text-xs text-slate-900 dark:text-white"
                                  >
                                    {availableStocks.map((st) => (
                                      <option key={st.id} value={st.materialId}>
                                        {st.materialName} (متوفر: {formatQuantity(st.quantity)} {st.unit} · {formatIQD(st.unitPrice)})
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                                    الكمية:
                                  </label>
                                  <input
                                    type="number"
                                    min="0.01"
                                    step="any"
                                    max={availableStocks.find((s) => s.materialId === consumeMaterialId)?.quantity ?? undefined}
                                    value={consumeQty}
                                    onChange={(e) => handleChangeConsumeQty(e.target.value)}
                                    dir="ltr"
                                    className="w-full p-2 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-500/40 rounded-lg text-xs font-mono font-bold text-slate-900 dark:text-white"
                                  />
                                </div>
                              </div>

                              {/* Free vs Paid IQD Selection */}
                              <div className="space-y-1.5">
                                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                                  تحديد سعر البيع للمشترك:
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConsumeBillingType('free');
                                      setConsumeError(null);
                                    }}
                                    className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                      consumeBillingType === 'free'
                                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 border-slate-900'
                                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                                    }`}
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>مجاني (0 د.ع)</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConsumeBillingType('paid');
                                      setConsumeError(null);
                                    }}
                                    className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                      consumeBillingType === 'paid'
                                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                                        : 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
                                    }`}
                                  >
                                    <Coins className="w-3.5 h-3.5" />
                                    <span>بمبلغ بالدينار العراقي</span>
                                  </button>
                                </div>
                              </div>

                              {consumeBillingType === 'paid' && (
                                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-500/40 space-y-1.5">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <label className="font-bold text-emerald-800 dark:text-emerald-300">
                                      المبلغ بالدينار العراقي (د.ع):
                                    </label>
                                    {(() => {
                                      const st = availableStocks.find((s) => s.materialId === consumeMaterialId);
                                      if (!st) return null;
                                      const refTotal = Math.round((st.unitPrice || 0) * (Number(consumeQty) || 0));
                                      return (
                                        <span className="text-slate-500 dark:text-slate-400">
                                          سعر المخزن: {formatIQD(refTotal)}
                                        </span>
                                      );
                                    })()}
                                  </div>
                                  <input
                                    type="number"
                                    min="0"
                                    step="250"
                                    value={consumeAmountIqd}
                                    onChange={(e) => {
                                      setConsumeAmountIqd(e.target.value);
                                      setConsumeError(null);
                                    }}
                                    dir="ltr"
                                    className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-emerald-300 dark:border-emerald-500/40 rounded-lg text-xs font-mono font-black text-emerald-700 dark:text-emerald-400"
                                  />
                                  <p className="text-[10px] text-rose-700 dark:text-rose-400 font-bold">
                                    يبقى هذا المبلغ في ذمتك المالية حتى يتم تصفيره من قبل المدير.
                                  </p>
                                </div>
                              )}

                              <input
                                type="text"
                                maxLength={300}
                                value={consumeNote}
                                onChange={(e) => setConsumeNote(e.target.value)}
                                placeholder="ملاحظة صرف المادة (اختياري)..."
                                className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
                              />

                              {consumeError && (
                                <div className="text-[11px] text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
                                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span>{consumeError}</span>
                                </div>
                              )}

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={actionLoading}
                                  onClick={() => handleConfirmConsumeMaterial(task)}
                                  className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>تأكيد صرف المادة</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConsumingTaskId(null);
                                    setConsumeError(null);
                                  }}
                                  className="px-3 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      ) : requestingTaskId === task.id ? (
                        <MaterialRequestFormCard
                          task={task}
                          materials={materials}
                          loading={actionLoading}
                          onSubmit={handleSubmitMultiMaterialRequest}
                          onCancel={() => setRequestingTaskId(null)}
                        />
                      ) : (isPaused || isSuspended) ? (
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => handleResume(task.id)}
                              className="flex-1 py-2.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-md disabled:opacity-50"
                            >
                              <PlayCircle className="w-4 h-4" />
                              <span>استئناف العمل على المهمة</span>
                            </button>
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => handleStartComplete(task.id)}
                              className="py-2.5 px-3 bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-200 dark:border-blue-500/30 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>إتمام المهمة</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {onCreateMaterialRequest && (
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => handleStartMaterialRequest(task.id)}
                                className="w-full py-2 px-3 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-600 text-amber-800 dark:text-amber-300 hover:text-white border border-amber-300 dark:border-amber-500/30 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                              >
                                <PackagePlus className="w-4 h-4 shrink-0" />
                                <span>طلب غرض من المخزن</span>
                              </button>
                            )}
                            {onConsumeMaterialOnTask && (
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => handleStartConsumeMaterial(task.id)}
                                className="w-full py-2 px-3 bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white border border-indigo-200 dark:border-indigo-500/30 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                              >
                                <Package className="w-4 h-4 shrink-0" />
                                <span>صرف من عهدتي للمهمة</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => handleStartComplete(task.id)}
                              className="py-2.5 px-3 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-md disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>إتمام المهمة</span>
                            </button>
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => handleStartPause(task.id)}
                              className="py-2.5 px-3 bg-yellow-50 dark:bg-yellow-500/15 hover:bg-yellow-500 text-yellow-800 dark:text-yellow-300 hover:text-slate-950 border border-yellow-300 dark:border-yellow-500/30 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                              title="إيقاف المهمة مؤقتاً مع حفظ الوقت"
                            >
                              <Pause className="w-4 h-4 shrink-0" />
                              <span>إيقاف مؤقت</span>
                            </button>
                            <button
                              type="button"
                              disabled={actionLoading}
                              onClick={() => handleStartSuspend(task.id)}
                              className="py-2.5 px-3 bg-orange-50 dark:bg-orange-500/15 hover:bg-orange-500 text-orange-700 dark:text-orange-300 hover:text-slate-950 border border-orange-200 dark:border-orange-500/30 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                              title="تعليق المهمة ونقلها إلى قائمة المهام المعلقة"
                            >
                              <PauseCircle className="w-4 h-4 shrink-0" />
                              <span>تعليق المهمة</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {onCreateMaterialRequest && (
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => handleStartMaterialRequest(task.id)}
                                className="w-full py-2 px-3 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-600 text-amber-800 dark:text-amber-300 hover:text-white border border-amber-300 dark:border-amber-500/30 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                              >
                                <PackagePlus className="w-4 h-4 shrink-0" />
                                <span>طلب غرض من المخزن</span>
                              </button>
                            )}
                            {onConsumeMaterialOnTask && (
                              <button
                                type="button"
                                disabled={actionLoading}
                                onClick={() => handleStartConsumeMaterial(task.id)}
                                className="w-full py-2 px-3 bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white border border-indigo-200 dark:border-indigo-500/30 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                              >
                                <Package className="w-4 h-4 shrink-0" />
                                <span>صرف من عهدتي للمهمة</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {isRejected && (
                    <div className="flex items-center justify-between text-xs text-rose-700 dark:text-rose-400 font-semibold bg-rose-50 dark:bg-rose-500/10 p-2.5 rounded-xl border border-rose-200 dark:border-rose-500/25">
                      <span className="flex items-center gap-1.5">
                        <XCircle className="w-4 h-4" />
                        <span>مهمة مغلقة (تم الرفض وإرسال السبب للإدارة)</span>
                      </span>
                    </div>
                  )}

                  {isCompleted && (() => {
                    const pendingCustodyReqs = materialRequests.filter(
                      (r) =>
                        r.taskId === task.id &&
                        r.status === 'approved' &&
                        r.custodyStatus === 'in_custody'
                    );
                    return (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400 font-semibold bg-emerald-50 dark:bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-500/20">
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>تمت المهمة وتوثيق الوقت</span>
                          </span>
                          <span className="text-slate-600 dark:text-slate-300 text-[11px] font-normal">
                            الوقت المستغرق: {task.durationFormatted}
                          </span>
                        </div>
                        {pendingCustodyReqs.length > 0 && onReconcileTaskMaterials && (
                          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                              <span>
                                لديك {pendingCustodyReqs.length} طلب مواد بذمتك بانتظار تحديد المصروف للمهمة
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setReconcilingTask(task)}
                              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>تحديد المصروف</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <ActionSignatureFooter items={buildTaskSignatureItems(task)} compact className="mt-0 pt-2" />
              </div>
            );
          })}
        </div>
      ))}

      {/* WhatsApp Modal */}
      {selectedTaskForWhatsApp && (
        <WhatsAppPreviewModal
          task={selectedTaskForWhatsApp}
          technicianName={technician.fullName}
          customTemplate={whatsappTemplate}
          onClose={() => setSelectedTaskForWhatsApp(null)}
        />
      )}

      {/* Mandatory pre-completion in-app internet speed test modal */}
      {speedTestTask && (
        <TaskSpeedTestModal
          task={speedTestTask}
          onConfirmComplete={async (notes, speedTest) => {
            await handleConfirmCompleteWithSpeedTest(speedTestTask, notes, speedTest);
          }}
          onClose={() => setSpeedTestTask(null)}
        />
      )}

      {/* Post-task material custody reconciliation modal */}
      {reconcilingTask && onReconcileTaskMaterials && (
        <TaskMaterialsReconciliationModal
          task={reconcilingTask}
          mandatory
          pendingRequests={materialRequests.filter(
            (r) =>
              r.taskId === reconcilingTask.id &&
              r.status === 'approved' &&
              r.custodyStatus === 'in_custody'
          )}
          availableStocks={availableStocks}
          onConfirm={async (payload) => {
            await onReconcileTaskMaterials(payload);
            setReqSuccessMsg(
              `تم تسجيل مصروف المهمة ${reconcilingTask.taskNumber}. أي غرض لم يُصرف (حتى لو كان مجانياً) يبقى مسجلاً بذمتك لحين إرجاعه للمخزن وتصفير الذمة.`
            );
            setReconcilingTask(null);
          }}
          onClose={() => setReconcilingTask(null)}
        />
      )}
    </div>
  );
};
