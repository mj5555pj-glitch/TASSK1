import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User, AllowedTaskType, MaintenanceTask, TASK_TYPES } from '../types';
import { formatIQD } from '../utils/warehouse';
import { parsePastedTaskNotes } from '../utils/taskPasteParser';
import { mightContainUsername } from '../utils/usernamePattern';
import { findPreviousTasksByBg } from '../utils/activations';
import { getAccountRoleLabel } from '../utils/permissions';
import { ActionSignatureFooter } from './ActionSignatureFooter';
import {
  formatArabicDateTime,
  getTaskStatusColorClass,
  getTaskStatusLabel,
  TaskBgChip,
} from './TaskBgAndHistoryBadge';
import {
  Send,
  Wrench,
  PlusCircle,
  Activity,
  HelpCircle,
  Truck,
  CheckCircle2,
  User as UserIcon,
  Phone,
  FileText,
  Coins,
  ClipboardList,
  Megaphone,
  UserCheck,
  Sparkles,
  AtSign,
  History,
  AlertTriangle,
  RotateCcw,
  X,
  Clock,
} from 'lucide-react';

interface DispatchSubmitPayload {
  taskType: AllowedTaskType;
  subscriberName: string;
  phone: string;
  bg?: string;
  notes: string;
  assignedToId: string;
  assignedToName: string;
  collectionAmount?: number;
  saveToBoard?: boolean;
}

interface Props {
  manager: User;
  technicians: User[];
  tasks?: MaintenanceTask[];
  onAddTask: (data: DispatchSubmitPayload) => Promise<void>;
  onReopenTaskByBg?: (
    task: MaintenanceTask,
    data: DispatchSubmitPayload & { bg: string }
  ) => Promise<void>;
  onOpenWhatsAppTemplate?: () => void;
  usernameExample?: string;
}

export const DispatchPage: React.FC<Props> = ({
  manager,
  technicians,
  tasks = [],
  onAddTask,
  onReopenTaskByBg,
  usernameExample,
}) => {
  const [selectedTaskType, setSelectedTaskType] = useState<AllowedTaskType>('صيانة');
  const [subscriberName, setSubscriberName] = useState('');
  const [bg, setBg] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [dispatchTarget, setDispatchTarget] = useState<'all' | 'specific' | 'task_board'>('all');
  const [assignedTechId, setAssignedTechId] = useState(technicians[0]?.id || '');
  const [collectionAmount, setCollectionAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReopening, setIsReopening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [duplicateBgPrompt, setDuplicateBgPrompt] = useState<{
    matchedTask: MaintenanceTask;
    allMatches: MaintenanceTask[];
    pendingPayload: DispatchSubmitPayload;
  } | null>(null);

  const pasteTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const matchingBgTasks = useMemo(() => {
    const cleanBg = bg.trim();
    if (cleanBg.length < 3 || tasks.length === 0) return [];
    return findPreviousTasksByBg(tasks, cleanBg);
  }, [bg, tasks]);

  useEffect(() => {
    if (!assignedTechId && technicians.length > 0) {
      setAssignedTechId(technicians[0].id);
    }
  }, [assignedTechId, technicians]);

  useEffect(() => {
    return () => {
      if (pasteTimerRef.current) window.clearTimeout(pasteTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const applyParsedPaste = (
    parsed: ReturnType<typeof parsePastedTaskNotes>,
    nextNotes: string
  ) => {
    const extractedItems: string[] = [];

    if (parsed.bg) {
      setBg(parsed.bg);
      extractedItems.push('يوزر');
    }
    if (parsed.subscriberName) {
      setSubscriberName(parsed.subscriberName);
      extractedItems.push('الاسم');
    }
    if (parsed.phone) {
      setPhone(parsed.phone);
      extractedItems.push('الهاتف');
    }
    if (parsed.detectedTaskType) {
      setSelectedTaskType(parsed.detectedTaskType);
      extractedItems.push(parsed.detectedTaskType);
    }

    setNotes(nextNotes);
    setError(null);

    if (extractedItems.length > 0) {
      setPasteFeedback(`تم قص وتوزيع: ${extractedItems.join(' • ')}`);
      if (pasteTimerRef.current) window.clearTimeout(pasteTimerRef.current);
      pasteTimerRef.current = window.setTimeout(() => setPasteFeedback(null), 4000);
    }
  };

  const handleNotesPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedText =
      e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text') || '';
    if (!pastedText.trim()) return;

    const parsed = parsePastedTaskNotes(pastedText, usernameExample);
    if (!parsed.didExtractAny) return;

    e.preventDefault();

    const target = e.currentTarget;
    const start = target.selectionStart ?? notes.length;
    const end = target.selectionEnd ?? notes.length;
    const before = notes.slice(0, start);
    const after = notes.slice(end);
    const insertion = parsed.remainingNotes;

    let nextNotes: string;
    if (!before.trim() && !after.trim()) {
      nextNotes = insertion;
    } else {
      const leftNeedsBreak = before.length > 0 && !/[\s\n]$/.test(before) && insertion.length > 0;
      const rightNeedsBreak = after.length > 0 && !/^[\s\n]/.test(after) && insertion.length > 0;
      nextNotes = `${before}${leftNeedsBreak ? '\n' : ''}${insertion}${rightNeedsBreak ? '\n' : ''}${after}`.trim();
    }

    applyParsedPaste(parsed, nextNotes);
  };

  const handleNotesChange = (value: string) => {
    // Support mobile keyboards / clipboard chips / autofill that insert text without firing onPaste
    const delta = value.length - notes.length;
    if (
      delta >= 10 &&
      (mightContainUsername(value, usernameExample) || /[0-9٠-٩۰-۹]{8,}/.test(value))
    ) {
      const parsed = parsePastedTaskNotes(value, usernameExample);
      if (parsed.didExtractAny && (parsed.bg || parsed.phone || parsed.subscriberName)) {
        applyParsedPaste(parsed, parsed.remainingNotes);
        return;
      }
    }
    setNotes(value);
  };

  const handleBgPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText =
      e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text') || '';
    if (!pastedText.trim()) return;
    if (/\s/.test(pastedText.trim()) || pastedText.includes('\n')) {
      const parsed = parsePastedTaskNotes(pastedText, usernameExample);
      if (parsed.bg) {
        e.preventDefault();
        setBg(parsed.bg);
        setPasteFeedback('تم قص وتنسيق حقل اليوزر تلقائياً');
        if (pasteTimerRef.current) window.clearTimeout(pasteTimerRef.current);
        pasteTimerRef.current = window.setTimeout(() => setPasteFeedback(null), 3500);
      }
    }
  };

  const resetDispatchForm = () => {
    setSubscriberName('');
    setBg('');
    setPhone('');
    setNotes('');
    setCollectionAmount('');
    setPasteFeedback(null);
    setSelectedTaskType('صيانة');
    setDispatchTarget('all');
    setAssignedTechId(technicians[0]?.id || '');
  };

  const showSuccessToastMessage = (msg: string) => {
    setSuccessToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSuccessToast(null), 5000);
  };

  const resolveCurrentDispatchPayload = (): DispatchSubmitPayload | null => {
    if (!subscriberName.trim()) {
      setError('يرجى إدخال اسم المشترك');
      return null;
    }

    if (!phone.trim()) {
      setError('يرجى إدخال رقم هاتف المشترك');
      return null;
    }

    const isTaskBoard = dispatchTarget === 'task_board';
    const isAssignedToAll = dispatchTarget === 'all';
    const assignedTech = isTaskBoard
      ? { id: 'board', fullName: 'لوحة المهام (بانتظار التحديد)' }
      : isAssignedToAll
      ? { id: 'all', fullName: 'متاحة للكل (يمكن لأي فني نسبها لنفسه)' }
      : (technicians.find((t) => t.id === assignedTechId) || technicians[0]);

    if (!isTaskBoard && !assignedTech) {
      setError('لا يوجد فنيين مسجلين حالياً. يرجى إضافة فني من الإعدادات أو اختيار الإرسال للكل أو لوحة المهام.');
      return null;
    }

    const parsedAmount = Math.max(0, Math.round(Number(collectionAmount) || 0));
    return {
      taskType: selectedTaskType,
      subscriberName: subscriberName.trim(),
      phone: phone.trim(),
      bg: bg.trim() || undefined,
      notes: notes.trim(),
      assignedToId: assignedTech.id,
      assignedToName: assignedTech.fullName,
      collectionAmount: parsedAmount,
      saveToBoard: isTaskBoard,
    };
  };

  const executeAddNewTask = async (payload: DispatchSubmitPayload) => {
    try {
      setIsSubmitting(true);
      setError(null);
      await onAddTask(payload);
      resetDispatchForm();
      setDuplicateBgPrompt(null);
      showSuccessToastMessage(
        payload.saveToBoard
          ? 'تم رفع المهمة إلى لوحة المهام الجاهزة بنجاح.'
          : payload.assignedToId === 'all'
          ? 'تم إرسال المهمة للكل بنجاح وإشعار كافة الفنيين.'
          : `تم إرسال المهمة وتكليف الفني (${payload.assignedToName}) بنجاح.`
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'حدث خطأ أثناء حفظ المهمة في فايبر بيس، يرجى المحاولة مرة أخرى.';
      setError(msg);
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenOldTaskFromBanner = (matchedTask: MaintenanceTask) => {
    setError(null);
    const isTaskBoard = dispatchTarget === 'task_board';
    const isAssignedToAll = dispatchTarget === 'all';
    const assignedTech = isTaskBoard
      ? { id: 'board', fullName: 'لوحة المهام (بانتظار التحديد)' }
      : isAssignedToAll
      ? { id: 'all', fullName: 'متاحة للكل (يمكن لأي فني نسبها لنفسه)' }
      : (technicians.find((t) => t.id === assignedTechId) || technicians[0]);

    const parsedAmount = Math.max(0, Math.round(Number(collectionAmount) || 0));
    const fallbackPayload: DispatchSubmitPayload = {
      taskType: selectedTaskType,
      subscriberName: subscriberName.trim() || matchedTask.subscriberName,
      phone: phone.trim() || matchedTask.phone,
      bg: bg.trim() || matchedTask.bg,
      notes: notes.trim(),
      assignedToId: assignedTech?.id || 'all',
      assignedToName: assignedTech?.fullName || 'متاحة للكل (يمكن لأي فني نسبها لنفسه)',
      collectionAmount: parsedAmount,
      saveToBoard: isTaskBoard,
    };

    setDuplicateBgPrompt({
      matchedTask,
      allMatches: matchingBgTasks,
      pendingPayload: fallbackPayload,
    });
  };

  const handleConfirmReopenOldTask = async () => {
    if (!duplicateBgPrompt || !onReopenTaskByBg) return;
    const { matchedTask, pendingPayload } = duplicateBgPrompt;
    try {
      setIsReopening(true);
      setError(null);
      await onReopenTaskByBg(matchedTask, {
        ...pendingPayload,
        bg: (pendingPayload.bg || matchedTask.bg || bg).trim(),
      });
      setDuplicateBgPrompt(null);
      resetDispatchForm();
      showSuccessToastMessage(
        pendingPayload.saveToBoard
          ? `تم فتح المهمة القديمة (${matchedTask.taskNumber}) ورفعها للوحة المهام مع الاحتفاظ بكامل سجلها وملاحظاتها.`
          : `تم فتح المهمة القديمة (${matchedTask.taskNumber}) مع الاحتفاظ بكامل سجلها وملاحظاتها وإرسالها بنجاح.`
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'حدث خطأ أثناء فتح المهمة القديمة، يرجى المحاولة مرة أخرى.';
      setError(msg);
      console.error(err);
    } finally {
      setIsReopening(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const payload = resolveCurrentDispatchPayload();
    if (!payload) return;

    if (payload.bg && payload.bg.length >= 3 && onReopenTaskByBg) {
      const matches = findPreviousTasksByBg(tasks, payload.bg);
      if (matches.length > 0) {
        setDuplicateBgPrompt({
          matchedTask: matches[0],
          allMatches: matches,
          pendingPayload: payload,
        });
        return;
      }
    }

    await executeAddNewTask(payload);
  };

  const getTaskIcon = (type: AllowedTaskType) => {
    switch (type) {
      case 'صيانة':
        return <Wrench className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      case 'تنصيب':
        return <PlusCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'ضعف':
        return <Activity className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'دلفري':
        return <Truck className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />;
      case 'مشاكل اخرى':
        return <HelpCircle className="w-4 h-4 text-purple-600 dark:text-purple-400" />;
    }
  };

  const getTaskActiveStyle = (type: AllowedTaskType) => {
    switch (type) {
      case 'صيانة':
        return 'bg-blue-50 dark:bg-blue-600/20 border-blue-500 text-blue-950 dark:text-white ring-1 ring-blue-500/40';
      case 'تنصيب':
        return 'bg-emerald-50 dark:bg-emerald-600/20 border-emerald-500 text-emerald-950 dark:text-white ring-1 ring-emerald-500/40';
      case 'ضعف':
        return 'bg-amber-50 dark:bg-amber-600/20 border-amber-500 text-amber-950 dark:text-white ring-1 ring-amber-500/40';
      case 'دلفري':
        return 'bg-cyan-50 dark:bg-cyan-600/20 border-cyan-500 text-cyan-950 dark:text-white ring-1 ring-cyan-500/40';
      case 'مشاكل اخرى':
        return 'bg-purple-50 dark:bg-purple-600/20 border-purple-500 text-purple-950 dark:text-white ring-1 ring-purple-500/40';
    }
  };

  const getTaskDotStyle = (type: AllowedTaskType) => {
    switch (type) {
      case 'صيانة':
        return 'border-blue-500 bg-blue-600';
      case 'تنصيب':
        return 'border-emerald-500 bg-emerald-600';
      case 'ضعف':
        return 'border-amber-500 bg-amber-500';
      case 'دلفري':
        return 'border-cyan-500 bg-cyan-600';
      case 'مشاكل اخرى':
        return 'border-purple-500 bg-purple-600';
    }
  };

  const numericCollection = Math.max(0, Math.round(Number(collectionAmount) || 0));

  return (
    <div className="max-w-5xl mx-auto" dir="rtl">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-5 shadow-sm dark:shadow-2xl transition-colors">
        {successToast && (
          <div className="mb-3 px-3 py-2 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 font-bold flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {error && (
          <div className="mb-3 px-3 py-2 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Row 1: نوع المهمة (5 بطاقات مدمجة بصف واحد) */}
          <div>
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
              نوع المهمة <span className="text-red-500 dark:text-red-400">*</span>
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {TASK_TYPES.map((t) => {
                const isSelected = selectedTaskType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    title={t.description}
                    onClick={() => setSelectedTaskType(t.id)}
                    className={`px-2.5 py-2 rounded-xl border text-right transition-all flex items-center justify-between gap-2 ${
                      isSelected
                        ? `${getTaskActiveStyle(t.id)} shadow-sm`
                        : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0">
                        {getTaskIcon(t.id)}
                      </div>
                      <span className="font-bold text-xs sm:text-[13px] truncate">{t.label}</span>
                    </div>
                    <div
                      className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected ? getTaskDotStyle(t.id) : 'border-slate-400 dark:border-slate-600'
                      }`}
                    >
                      {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: بيانات المشترك و BG والهاتف ومبلغ التحصيل */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* اسم المشترك */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                اسم المشترك <span className="text-red-500 dark:text-red-400">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                  <UserIcon className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={subscriberName}
                  onChange={(e) => setSubscriberName(e.target.value)}
                  placeholder="مثال: حيدر كريم الأسدي"
                  className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* BG */}
            <div>
              <label className="block text-xs font-bold text-sky-800 dark:text-sky-300 mb-1">
                يوزر
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-sky-500 dark:text-sky-400">
                  <AtSign className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={bg}
                  onChange={(e) => setBg(e.target.value)}
                  onPaste={handleBgPaste}
                  placeholder=""
                  dir="ltr"
                  className="w-full pr-9 pl-3 py-2 bg-sky-50/40 dark:bg-sky-950/20 border border-sky-300 dark:border-sky-500/40 rounded-xl text-sm text-slate-900 dark:text-slate-100 text-right font-mono placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            {/* رقم الهاتف */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                رقم الهاتف <span className="text-red-500 dark:text-red-400">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                  <Phone className="w-4 h-4" />
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="07XXXXXXXXX"
                  dir="ltr"
                  className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 text-right font-mono placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* مبلغ التحصيل (اختياري) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs font-bold text-emerald-800 dark:text-emerald-300 truncate">
                  مبلغ التحصيل (د.ع)
                </label>
                {numericCollection > 0 && (
                  <span
                    className="px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold tabular-nums shrink-0"
                    dir="ltr"
                  >
                    {formatIQD(numericCollection)}
                  </span>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-emerald-600 dark:text-emerald-400">
                  <Coins className="w-4 h-4" />
                </div>
                <input
                  type="number"
                  min="0"
                  step="250"
                  value={collectionAmount}
                  onChange={(e) => setCollectionAmount(e.target.value)}
                  dir="ltr"
                  placeholder="0 (بدون تحصيل)"
                  className="w-full pr-9 pl-3 py-2 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-300 dark:border-emerald-500/40 rounded-xl text-sm font-mono font-bold text-emerald-800 dark:text-emerald-300 text-right placeholder:text-right placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {matchingBgTasks.length > 0 && (
            <div className="p-2.5 sm:p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-500/40 flex flex-wrap items-center justify-between gap-2 animate-in fade-in">
              <div className="flex items-start gap-2 min-w-0">
                <History className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs min-w-0">
                  <div className="font-bold text-amber-950 dark:text-amber-200 flex flex-wrap items-center gap-1.5">
                    <span>توجد مهمة سابقة بنفس اليوزر ({matchingBgTasks[0].taskNumber})</span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${getTaskStatusColorClass(
                        matchingBgTasks[0].status
                      )}`}
                    >
                      {getTaskStatusLabel(matchingBgTasks[0].status)}
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300/90 truncate mt-0.5">
                    {matchingBgTasks[0].subscriberName} — {matchingBgTasks[0].taskType}
                    {matchingBgTasks[0].notes ? ` • ${matchingBgTasks[0].notes.slice(0, 70)}` : ''}
                  </p>
                </div>
              </div>
              {onReopenTaskByBg && (
                <button
                  type="button"
                  onClick={() => handleOpenOldTaskFromBanner(matchingBgTasks[0])}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>فتح المهمة القديمة</span>
                </button>
              )}
            </div>
          )}

          {/* Row 3: توجيه المهمة والتكليف (بطاقات مدمجة) */}
          <div>
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
              توجيه المهمة والتكليف <span className="text-red-500 dark:text-red-400">*</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDispatchTarget('all')}
                className={`px-3 py-2 rounded-xl border text-right transition-all flex items-center gap-2.5 ${
                  dispatchTarget === 'all'
                    ? 'bg-emerald-50 dark:bg-emerald-600/20 border-emerald-500 text-emerald-950 dark:text-white shadow-sm ring-1 ring-emerald-500/40'
                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="w-4 h-4 rounded-full border border-emerald-500 dark:border-emerald-400 flex items-center justify-center shrink-0">
                  {dispatchTarget === 'all' && <div className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <Megaphone className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">إرسال المهمة للكل</span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    متاحة لجميع الفنيين لقبولها فوراً
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDispatchTarget('specific')}
                className={`px-3 py-2 rounded-xl border text-right transition-all flex items-center gap-2.5 ${
                  dispatchTarget === 'specific'
                    ? 'bg-blue-50 dark:bg-blue-600/20 border-blue-500 text-blue-950 dark:text-white shadow-sm ring-1 ring-blue-500/40'
                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="w-4 h-4 rounded-full border border-blue-500 dark:border-blue-400 flex items-center justify-center shrink-0">
                  {dispatchTarget === 'specific' && <div className="w-2 h-2 rounded-full bg-blue-500 dark:bg-blue-400" />}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">تحديد فني معين</span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    إرسال المهمة وتكليف فني محدد مباشرة
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDispatchTarget('task_board')}
                className={`px-3 py-2 rounded-xl border text-right transition-all flex items-center gap-2.5 ${
                  dispatchTarget === 'task_board'
                    ? 'bg-indigo-50 dark:bg-indigo-600/20 border-indigo-500 text-indigo-950 dark:text-white shadow-sm ring-1 ring-indigo-500/40'
                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="w-4 h-4 rounded-full border border-indigo-500 dark:border-indigo-400 flex items-center justify-center shrink-0">
                  {dispatchTarget === 'task_board' && <div className="w-2 h-2 rounded-full bg-indigo-500 dark:bg-indigo-400" />}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">لوحة المهام (الجاهزة)</span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    حفظها بلوحة المهام لإرسالها لاحقاً
                  </p>
                </div>
              </button>
            </div>

            {dispatchTarget === 'specific' && (
              <div className="mt-2 animate-in fade-in">
                {technicians.length === 0 ? (
                  <div className="px-3 py-2 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl text-xs text-amber-800 dark:text-amber-300 font-semibold">
                    لا يوجد فنيين مضافين حالياً. يمكنك إضافة فنيين من قائمة «الإعدادات ← الفنيين» أو اختيار الإرسال للكل.
                  </div>
                ) : (
                  <select
                    value={assignedTechId}
                    onChange={(e) => setAssignedTechId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  >
                    {technicians.map((t) => (
                      <option key={t.id} value={t.id}>
                        الفني: {t.fullName} — {t.specialty || 'فني صيانة شبكات'} (هاتف: {t.phone})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>

          {/* Row 4: ملاحظات فقط (مع القص الذكي عند اللصق فقط) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  ملاحظات فقط
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  (عند لصق النص هنا يتم قص اليوزر والاسم والهاتف وتحديد نوع المهمة تلقائياً)
                </span>
              </div>
              {pasteFeedback && (
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 animate-in fade-in">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{pasteFeedback}</span>
                </span>
              )}
            </div>
            <div className="relative">
              <div className="absolute top-2.5 right-3 text-slate-400 dark:text-slate-500 pointer-events-none">
                <FileText className="w-4 h-4" />
              </div>
              <textarea
                value={notes}
                onChange={(e) => handleNotesChange(e.target.value)}
                onPaste={handleNotesPaste}
                rows={3}
                placeholder="الصق تفاصيل المهمة هنا أو اكتب تفاصيل العطل والعنوان الدقيق..."
                className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 resize-none min-h-[76px]"
              />
            </div>
          </div>

          {/* Row 5: Submit Action */}
          <div className="pt-0.5">
            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full py-2.5 px-5 text-white font-bold text-sm rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 ${
                dispatchTarget === 'task_board'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-indigo-600/20'
                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/20'
              }`}
            >
              {dispatchTarget === 'task_board' ? (
                <ClipboardList className="w-4 h-4" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>
                {isSubmitting
                  ? 'جاري الحفظ في فايبر بيس...'
                  : dispatchTarget === 'task_board'
                  ? 'رفع المهمة إلى لوحة المهام الجاهزة'
                  : 'إرسال المهمة وتكليف الفني الآن'}
              </span>
            </button>
          </div>

          <ActionSignatureFooter
            compact
            items={[
              {
                label: dispatchTarget === 'task_board' ? 'سيُرفع باسم' : 'سيُرسل باسم',
                name: manager.fullName,
                role: manager.role,
                roleLabel: getAccountRoleLabel(manager.role, manager),
                tone: 'blue',
              },
            ]}
          />
        </form>
      </div>

      {/* Duplicate BG Notification Modal */}
      {duplicateBgPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 dark:bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-150"
          dir="rtl"
          onClick={() => !isReopening && !isSubmitting && setDuplicateBgPrompt(null)}
        >
          <div
            className="w-full max-w-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3.5 bg-amber-50 dark:bg-amber-950/35 border-b border-amber-200 dark:border-amber-500/30 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    توجد مهمة سابقة بنفس اليوزر
                  </h3>
                  <p className="text-[11px] sm:text-xs text-amber-900/90 dark:text-amber-200/90 mt-0.5 leading-relaxed">
                    يمكنك فتح المهمة القديمة مباشرة مع <strong>الاحتفاظ بكامل سجلها وملاحظاتها السابقة</strong> دون تكرار.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isReopening || isSubmitting}
                onClick={() => setDuplicateBgPrompt(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-amber-100/70 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body: Old task details & preserved notes */}
            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              {duplicateBgPrompt.allMatches.length > 1 && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    تم العثور على {duplicateBgPrompt.allMatches.length} مهام سابقة بنفس اليوزر — اختر المهمة المراد فتحها:
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {duplicateBgPrompt.allMatches.map((m) => {
                      const active = m.id === duplicateBgPrompt.matchedTask.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setDuplicateBgPrompt((prev) =>
                              prev ? { ...prev, matchedTask: m } : null
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                          }`}
                        >
                          {m.taskNumber} — {getTaskStatusLabel(m.status)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(() => {
                const oldTask = duplicateBgPrompt.matchedTask;
                return (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-black text-slate-900 dark:text-white text-xs tabular-nums">
                          {oldTask.taskNumber}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${getTaskStatusColorClass(
                            oldTask.status
                          )}`}
                        >
                          {getTaskStatusLabel(oldTask.status)}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                          {oldTask.taskType}
                        </span>
                        {(oldTask.reopenHistory?.length || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-bold tabular-nums">
                            فُتحت سابقاً {oldTask.reopenHistory?.length}×
                          </span>
                        )}
                      </div>
                      <TaskBgChip bg={oldTask.bg || duplicateBgPrompt.pendingPayload.bg} compact />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                        <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="text-slate-500 dark:text-slate-400">المشترك:</span>
                        <span className="font-bold truncate">{oldTask.subscriberName}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="text-slate-500 dark:text-slate-400">الهاتف:</span>
                        <span className="font-mono font-bold" dir="ltr">
                          {oldTask.phone}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <UserCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="text-slate-500 dark:text-slate-400">الفني السابق:</span>
                        <span className="font-bold truncate">{oldTask.assignedToName}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="text-slate-500 dark:text-slate-400">التاريخ:</span>
                        <span className="font-semibold tabular-nums">
                          {formatArabicDateTime(oldTask.completedAt || oldTask.createdAt)}
                        </span>
                      </div>
                    </div>

                    {oldTask.notes && (
                      <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                        <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <FileText className="w-3 h-3" />
                          <span>ملاحظات المهمة القديمة (ستبقى محفوظة):</span>
                        </div>
                        <p className="text-[11px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-28 overflow-y-auto">
                          {oldTask.notes}
                        </p>
                      </div>
                    )}

                    {oldTask.completionNotes && (
                      <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-500/30 space-y-1">
                        <div className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>ملاحظات إنجاز الفني السابقة (ستُحفظ بالسجل):</span>
                        </div>
                        <p className="text-[11px] text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap">
                          {oldTask.completionNotes}
                        </p>
                      </div>
                    )}

                    {oldTask.rejectReason && (
                      <div className="p-2.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-500/30 text-[11px] text-rose-900 dark:text-rose-200">
                        <strong>سبب الرفض/الإغلاق السابق:</strong> {oldTask.rejectReason}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="p-2.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/25 border border-sky-200 dark:border-sky-500/30 text-[11px] text-sky-900 dark:text-sky-200 flex items-start gap-2">
                <History className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span>
                  عند الضغط على <strong>«فتح المهمة القديمة»</strong> سيتم تحديث نفس المهمة وإعادة توجيهها، مع حفظ السجل السابق وملاحظات الإنجاز داخل أرشيف المهمة ودمج الملاحظات الجديدة أسفل الملاحظات القديمة.
                </span>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isReopening || isSubmitting}
                  onClick={() => setDuplicateBgPrompt(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={isReopening || isSubmitting}
                  onClick={() => executeAddNewTask(duplicateBgPrompt.pendingPayload)}
                  className="px-3 py-2 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'جاري الإنشاء...' : 'إنشاء كمهمة جديدة رغم التكرار'}
                </button>
              </div>

              <button
                type="button"
                disabled={isReopening || isSubmitting}
                onClick={handleConfirmReopenOldTask}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black shadow-md shadow-amber-600/20 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isReopening ? 'جاري فتح المهمة القديمة...' : 'فتح المهمة القديمة'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
