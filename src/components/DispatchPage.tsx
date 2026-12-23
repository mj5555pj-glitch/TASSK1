import React, { useEffect, useRef, useState } from 'react';
import { User, AllowedTaskType, TASK_TYPES } from '../types';
import { formatIQD } from '../utils/warehouse';
import { parsePastedTaskNotes } from '../utils/taskPasteParser';
import { ActionSignatureFooter } from './ActionSignatureFooter';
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
} from 'lucide-react';

interface Props {
  manager: User;
  technicians: User[];
  onAddTask: (data: {
    taskType: AllowedTaskType;
    subscriberName: string;
    phone: string;
    notes: string;
    assignedToId: string;
    assignedToName: string;
    collectionAmount?: number;
    saveToBoard?: boolean;
  }) => Promise<void>;
  onOpenWhatsAppTemplate?: () => void;
}

export const DispatchPage: React.FC<Props> = ({
  manager,
  technicians,
  onAddTask,
}) => {
  const [selectedTaskType, setSelectedTaskType] = useState<AllowedTaskType>('صيانة');
  const [subscriberName, setSubscriberName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [dispatchTarget, setDispatchTarget] = useState<'all' | 'specific' | 'task_board'>('all');
  const [assignedTechId, setAssignedTechId] = useState(technicians[0]?.id || '');
  const [collectionAmount, setCollectionAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  const pasteTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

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

  const handleNotesPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedText = e.clipboardData?.getData('text') || '';
    if (!pastedText.trim()) return;

    const parsed = parsePastedTaskNotes(pastedText);
    if (!parsed.didExtractAny) return;

    e.preventDefault();

    const extractedItems: string[] = [];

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

    setNotes(nextNotes);
    setError(null);

    if (extractedItems.length > 0) {
      setPasteFeedback(`تم قص وتوزيع: ${extractedItems.join(' • ')}`);
      if (pasteTimerRef.current) window.clearTimeout(pasteTimerRef.current);
      pasteTimerRef.current = window.setTimeout(() => setPasteFeedback(null), 4000);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!subscriberName.trim()) {
      setError('يرجى إدخال اسم المشترك');
      return;
    }

    if (!phone.trim()) {
      setError('يرجى إدخال رقم هاتف المشترك');
      return;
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
      return;
    }

    const parsedAmount = Math.max(0, Math.round(Number(collectionAmount) || 0));

    try {
      setIsSubmitting(true);
      await onAddTask({
        taskType: selectedTaskType,
        subscriberName: subscriberName.trim(),
        phone: phone.trim(),
        notes: notes.trim(),
        assignedToId: assignedTech.id,
        assignedToName: assignedTech.fullName,
        collectionAmount: parsedAmount,
        saveToBoard: isTaskBoard,
      });

      setSubscriberName('');
      setPhone('');
      setNotes('');
      setCollectionAmount('');
      setPasteFeedback(null);
      setSelectedTaskType('صيانة');
      setDispatchTarget('all');
      setAssignedTechId(technicians[0]?.id || '');
      setSuccessToast(
        isTaskBoard
          ? 'تم رفع المهمة إلى لوحة المهام الجاهزة بنجاح.'
          : isAssignedToAll
          ? 'تم إرسال المهمة للكل بنجاح وإشعار كافة الفنيين.'
          : `تم إرسال المهمة وتكليف الفني (${assignedTech.fullName}) بنجاح.`
      );
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setSuccessToast(null), 4500);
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

          {/* Row 2: بيانات المشترك ومبلغ التحصيل في صف واحد */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                  مبلغ التحصيل (د.ع) — اختياري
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
                  (عند لصق النص هنا يتم قص الاسم والهاتف وتحديد نوع المهمة تلقائياً)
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
                onChange={(e) => setNotes(e.target.value)}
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
                tone: 'blue',
              },
            ]}
          />
        </form>
      </div>
    </div>
  );
};
