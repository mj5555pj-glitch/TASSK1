import React, { useState } from 'react';
import { User, AllowedTaskType, TASK_TYPES } from '../types';
import { formatIQD } from '../utils/warehouse';
import { 
  Send, 
  Wrench, 
  PlusCircle, 
  Activity, 
  HelpCircle, 
  CheckCircle2, 
  User as UserIcon, 
  Phone, 
  FileText,
  Coins,
  ClipboardList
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
      setError('لا يوجد فنيين مسجلين حالياً. يرجى إضافة فني من الإعدادات ← الفنيين أو اختيار إرسال المهمة للكل أو رفعها للوحة المهام.');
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
      setSuccessToast(
        isTaskBoard
          ? 'تم رفع المهمة إلى لوحة المهام الجاهزة بنجاح! يمكنك الآن الدخول إلى «لوحة المهام» لتحديد الفني وإرسالها.'
          : isAssignedToAll
          ? 'تم إرسال المهمة للكل بنجاح! سيصل إشعار فوري لكافة الفنيين ويمكن لأي فني قبولها ونسبها لنفسه.'
          : `تم إرسال المهمة وتكليف الفني (${assignedTech.fullName}) وتوجيه إشعار فوري لحسابه بنجاح!`
      );
      setTimeout(() => setSuccessToast(null), 5000);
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
        return <Wrench className="w-5 h-5 text-blue-600 dark:text-blue-400" />;
      case 'تنصيب':
        return <PlusCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />;
      case 'ضعف':
        return <Activity className="w-5 h-5 text-amber-600 dark:text-amber-400" />;
      case 'مشاكل اخرى':
        return <HelpCircle className="w-5 h-5 text-purple-600 dark:text-purple-400" />;
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6" dir="rtl">
      {/* Main Dispatch Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-8 shadow-sm dark:shadow-2xl transition-colors">
        {successToast && (
          <div className="mb-6 p-3.5 sm:p-4 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-xl text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 font-bold flex items-center gap-2.5 animate-in fade-in">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {error && (
          <div className="mb-6 p-3.5 sm:p-4 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-xl text-xs sm:text-sm text-rose-700 dark:text-rose-300 font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 sm:space-y-6">
          {/* بطاقة ارسال المهمه: نوع المهمه فقط صيانة او تنصيب او ضعف او مشاكل اخرى */}
          <div>
            <label className="block text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 mb-2">
              نوع المهمة <span className="text-red-500 dark:text-red-400">*</span>
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 mr-2">
                (اختر واحداً من الأنواع الأربعة المعتمدة):
              </span>
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
              {TASK_TYPES.map((t) => {
                const isSelected = selectedTaskType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTaskType(t.id)}
                    className={`p-3 sm:p-4 rounded-xl border text-right transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-600/20 border-blue-500 text-blue-950 dark:text-white shadow-sm dark:shadow-md dark:shadow-blue-900/30 ring-2 ring-blue-500/30'
                        : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="p-1.5 sm:p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                        {getTaskIcon(t.id)}
                      </div>
                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        isSelected ? 'border-blue-500 bg-blue-600' : 'border-slate-400 dark:border-slate-600'
                      }`}>
                        {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                    </div>
                    <div>
                      <div className="font-bold text-xs sm:text-sm">{t.label}</div>
                      <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                        {t.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* اسم المشترك */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                اسم المشترك <span className="text-red-500 dark:text-red-400">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                  <UserIcon className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={subscriberName}
                  onChange={(e) => setSubscriberName(e.target.value)}
                  placeholder="مثال: حيدر كريم الأسدي"
                  className="w-full pr-10 pl-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* رقم الهاتف */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                رقم الهاتف <span className="text-red-500 dark:text-red-400">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                  <Phone className="w-4 h-4" />
                </div>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="07XXXXXXXXX"
                  dir="ltr"
                  className="w-full pr-10 pl-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 text-right font-mono placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* خيار إرسال المهمة للكل بحيث يمكن لأي فني نسبها لنفسه أو تحديد فني أو رفعها للوحة المهام */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
              توجيه المهمة والتكليف <span className="text-red-500 dark:text-red-400">*</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setDispatchTarget('all')}
                className={`p-3.5 rounded-xl border text-right transition-all flex items-start gap-3 ${
                  dispatchTarget === 'all'
                    ? 'bg-emerald-50 dark:bg-emerald-600/20 border-emerald-500 text-emerald-950 dark:text-white shadow-sm dark:shadow-md ring-2 ring-emerald-500/30'
                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="w-5 h-5 rounded-full border border-emerald-500 dark:border-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                  {dispatchTarget === 'all' && <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />}
                </div>
                <div>
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <span>📢 إرسال المهمة للكل</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-normal">
                    تظهر فوراً لجميع الفنيين ويمكن لأي فني قبولها ونسبها لنفسه.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDispatchTarget('specific')}
                className={`p-3.5 rounded-xl border text-right transition-all flex items-start gap-3 ${
                  dispatchTarget === 'specific'
                    ? 'bg-blue-50 dark:bg-blue-600/20 border-blue-500 text-blue-950 dark:text-white shadow-sm dark:shadow-md ring-2 ring-blue-500/30'
                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="w-5 h-5 rounded-full border border-blue-500 dark:border-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                  {dispatchTarget === 'specific' && <div className="w-2.5 h-2.5 rounded-full bg-blue-500 dark:bg-blue-400" />}
                </div>
                <div>
                  <div className="text-xs font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1.5">
                    <span>👤 تحديد فني معين</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-normal">
                    إرسال المهمة حصراً لفني محدد بالاسم وتكليفه بالمهمة مباشرة.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDispatchTarget('task_board')}
                className={`p-3.5 rounded-xl border text-right transition-all flex items-start gap-3 ${
                  dispatchTarget === 'task_board'
                    ? 'bg-indigo-50 dark:bg-indigo-600/20 border-indigo-500 text-indigo-950 dark:text-white shadow-sm dark:shadow-md ring-2 ring-indigo-500/30'
                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="w-5 h-5 rounded-full border border-indigo-500 dark:border-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
                  {dispatchTarget === 'task_board' && <div className="w-2.5 h-2.5 rounded-full bg-indigo-500 dark:bg-indigo-400" />}
                </div>
                <div>
                  <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <span>📋 لوحة المهام (المهام الجاهزة)</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-normal">
                    حفظ المهمة كمهمة جاهزة في صفحة لوحة المهام ليتم تحديد الفني وإرسالها لاحقاً.
                  </p>
                </div>
              </button>
            </div>

            {/* Dropdown if specific technician selected */}
            {dispatchTarget === 'specific' && (
              <div className="mt-2 animate-in fade-in">
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  اختر الفني المكلف من القائمة:
                </label>
                {technicians.length === 0 ? (
                  <div className="p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl text-xs text-amber-800 dark:text-amber-300 font-semibold">
                    لا يوجد فنيين مضافين حالياً. يمكنك إضافة فنيين من قائمة «الإعدادات ← الفنيين» أو اختيار الإرسال للكل.
                  </div>
                ) : (
                  <select
                    value={assignedTechId}
                    onChange={(e) => setAssignedTechId(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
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

            {dispatchTarget === 'task_board' && (
              <div className="mt-2 p-3 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-500/30 rounded-xl text-xs text-indigo-800 dark:text-indigo-200 flex items-center gap-2 animate-in fade-in">
                <ClipboardList className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>
                  لن يصل أي إشعار للفنيين الآن؛ سيتم حفظ المهمة في صفحة <strong>لوحة المهام</strong> لتحديد الفني وإرسالها بضغطة واحدة.
                </span>
              </div>
            )}
          </div>

          {/* المبلغ المطلوب تحصيله من المشترك (اختياري) */}
          <div className="p-3.5 sm:p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-500/30 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>المبلغ المطلوب تحصيله من المشترك (د.ع) — اختياري</span>
              </label>
              {(Number(collectionAmount) || 0) > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-black tabular-nums" dir="ltr">
                  {formatIQD(Math.round(Number(collectionAmount) || 0))}
                </span>
              )}
            </div>
            <div className="relative">
              <input
                type="number"
                min="0"
                step="250"
                value={collectionAmount}
                onChange={(e) => setCollectionAmount(e.target.value)}
                dir="ltr"
                placeholder="0 (اتركه فارغاً أو 0 إذا كانت المهمة بدون تحصيل)"
                className="w-full px-4 py-2.5 bg-white dark:bg-slate-950 border border-emerald-300 dark:border-emerald-500/40 rounded-xl text-sm font-mono font-bold text-emerald-800 dark:text-emerald-300 text-right placeholder:text-right placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
            <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 leading-relaxed">
              مثال: عند إسناد مهمة <strong>تنصيب</strong> أو صيانة مأجورة، حدد المبلغ هنا ليظهر للفني لتحصيله من المشترك ويبقى بذمة الفني لحين تصفيره من قبل المدير.
            </p>
          </div>

          {/* ملاحظات فقط */}
          <div>
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
              ملاحظات فقط
            </label>
            <div className="relative">
              <div className="absolute top-3 right-3 text-slate-400 dark:text-slate-500">
                <FileText className="w-4 h-4" />
              </div>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="اكتب هنا تفاصيل العطل أو العنوان الدقيق أو أي ملاحظة خاصة بالمشترك..."
                className="w-full pr-10 pl-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 resize-none"
              />
            </div>
          </div>

          {/* Submit Action */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full py-3.5 px-6 text-white font-bold text-sm rounded-xl transition-all shadow-xl flex items-center justify-center gap-2 disabled:opacity-50 ${
                dispatchTarget === 'task_board'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-indigo-600/25'
                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/25'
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
        </form>
      </div>
    </div>
  );
};
