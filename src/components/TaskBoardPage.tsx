import React, { useState } from 'react';
import { MaintenanceTask, User, AllowedTaskType, TASK_TYPES } from '../types';
import { formatArabicDateTime } from '../utils/time';
import { getTelUrl } from '../utils/whatsapp';
import { formatIQD } from '../utils/warehouse';
import { WhatsAppPreviewModal } from './WhatsAppPreviewModal';
import { ConfirmDeleteTaskModal } from './ConfirmDeleteTaskModal';
import { ActionSignatureFooter } from './ActionSignatureFooter';
import { TaskBgChip, TaskReopenHistoryBadge } from './TaskBgAndHistoryBadge';
import {
  ClipboardList,
  Send,
  Search,
  Phone,
  MessageSquare,
  User as UserIcon,
  FileText,
  Trash2,
  Edit3,
  CheckCircle2,
  Coins,
  Wrench,
  PlusCircle,
  Activity,
  HelpCircle,
  Filter,
  X,
  Check,
  Clock,
  Truck,
} from 'lucide-react';

interface Props {
  tasks: MaintenanceTask[];
  technicians: User[];
  allUsers?: User[];
  whatsappTemplate?: string;
  onOpenWhatsAppTemplate?: () => void;
  onDispatchReadyTask: (
    task: MaintenanceTask,
    assignedToId: string,
    assignedToName: string
  ) => Promise<void>;
  onUpdateTask: (taskId: string, updates: Partial<MaintenanceTask>) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onGoToDispatch?: () => void;
}

export const TaskBoardPage: React.FC<Props> = ({
  tasks,
  technicians,
  allUsers = [],
  whatsappTemplate,
  onOpenWhatsAppTemplate,
  onDispatchReadyTask,
  onUpdateTask,
  onDeleteTask,
  onGoToDispatch,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [selectedTechByTask, setSelectedTechByTask] = useState<Record<string, string>>({});
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [whatsAppTask, setWhatsAppTask] = useState<MaintenanceTask | null>(null);
  const [pendingDeleteTask, setPendingDeleteTask] = useState<MaintenanceTask | null>(null);

  // Inline editing state for ready tasks
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTaskType, setEditTaskType] = useState<AllowedTaskType>('صيانة');
  const [editSubscriberName, setEditSubscriberName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editBg, setEditBg] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editCollectionAmount, setEditCollectionAmount] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const readyTasks = tasks.filter((t) => t.status === 'ready');

  const filteredTasks = readyTasks.filter((t) => {
    const q = searchQuery.trim().toLowerCase();
    const matchSearch =
      !q ||
      t.subscriberName.toLowerCase().includes(q) ||
      (t.bg || '').toLowerCase().includes(q) ||
      t.phone.includes(searchQuery.trim()) ||
      t.taskNumber.toLowerCase().includes(q) ||
      (t.notes || '').toLowerCase().includes(q);
    const matchType = filterType === 'all' || t.taskType === filterType;
    return matchSearch && matchType;
  });

  const totalBoardCollection = readyTasks.reduce(
    (sum, t) => sum + (t.collectionAmount && t.collectionAmount > 0 ? t.collectionAmount : 0),
    0
  );

  const showSuccess = (msg: string) => {
    setToast(msg);
    setError(null);
    setTimeout(() => setToast(null), 4500);
  };

  const handleDispatch = async (task: MaintenanceTask) => {
    const chosenId = selectedTechByTask[task.id] || '';
    if (!chosenId) {
      setError(`يرجى اختيار الفني (أو إرسال للكل) للمهمة ${task.taskNumber} قبل الإرسال.`);
      return;
    }

    let targetId = chosenId;
    let targetName = 'متاحة للكل (يمكن لأي فني نسبها لنفسه)';

    if (chosenId !== 'all') {
      const foundTech = technicians.find((tech) => tech.id === chosenId);
      if (!foundTech) {
        setError('الفني المختار غير موجود، يرجى تحديث الاختيار.');
        return;
      }
      targetId = foundTech.id;
      targetName = foundTech.fullName;
    }

    try {
      setDispatchingId(task.id);
      setError(null);
      await onDispatchReadyTask(task, targetId, targetName);
      setSelectedTechByTask((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
      showSuccess(
        targetId === 'all'
          ? `تم إرسال المهمة ${task.taskNumber} (${task.subscriberName}) لجميع الفنيين بنجاح!`
          : `تم توجيه وإرسال المهمة ${task.taskNumber} (${task.subscriberName}) إلى الفني ${targetName} بنجاح!`
      );
    } catch (err) {
      console.error(err);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'تعذر إرسال المهمة، يرجى المحاولة مرة أخرى.';
      setError(msg);
    } finally {
      setDispatchingId(null);
    }
  };

  const handleStartEdit = (task: MaintenanceTask) => {
    setEditingTaskId(task.id);
    setEditTaskType(task.taskType);
    setEditSubscriberName(task.subscriberName);
    setEditPhone(task.phone);
    setEditBg(task.bg || '');
    setEditNotes(task.notes || '');
    setEditCollectionAmount(
      task.collectionAmount && task.collectionAmount > 0 ? String(task.collectionAmount) : ''
    );
    setError(null);
  };

  const handleSaveEdit = async (taskId: string) => {
    if (!editSubscriberName.trim() || !editPhone.trim()) {
      setError('يرجى إدخال اسم المشترك ورقم الهاتف عند التعديل.');
      return;
    }
    const parsedCollection = Math.max(0, Math.round(Number(editCollectionAmount) || 0));
    try {
      setIsSavingEdit(true);
      await onUpdateTask(taskId, {
        taskType: editTaskType,
        subscriberName: editSubscriberName.trim(),
        phone: editPhone.trim(),
        bg: editBg.trim(),
        notes: editNotes.trim(),
        collectionAmount: parsedCollection,
      });
      setEditingTaskId(null);
      showSuccess('تم تعديل بيانات المهمة الجاهزة بنجاح.');
    } catch (err) {
      console.error(err);
      setError('تعذر حفظ تعديلات المهمة.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDelete = (task: MaintenanceTask) => {
    setPendingDeleteTask(task);
  };

  const getTaskTypeBadge = (type: AllowedTaskType) => {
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

  const getTaskIcon = (type: AllowedTaskType) => {
    switch (type) {
      case 'صيانة':
        return <Wrench className="w-3.5 h-3.5" />;
      case 'تنصيب':
        return <PlusCircle className="w-3.5 h-3.5" />;
      case 'ضعف':
        return <Activity className="w-3.5 h-3.5" />;
      case 'دلفري':
        return <Truck className="w-3.5 h-3.5" />;
      case 'مشاكل اخرى':
      default:
        return <HelpCircle className="w-3.5 h-3.5" />;
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center shrink-0">
              <ClipboardList className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-white">
                  لوحة المهام (المهام الجاهزة)
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-indigo-600 text-white tabular-nums">
                  {readyTasks.length} مهمة جاهزة
                </span>
                {totalBoardCollection > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 tabular-nums" dir="ltr">
                    تحصيلات مرفوعة: {formatIQD(totalBoardCollection)}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                المهام المرفوعة هنا جاهزة للتكليف — فقط اختر الفني واضغط إرسال لتصل إلى حسابه فوراً.
              </p>
            </div>
          </div>

          {onGoToDispatch && (
            <button
              type="button"
              onClick={onGoToDispatch}
              className="px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 text-xs font-bold flex items-center gap-1.5 self-start sm:self-center shrink-0 transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              <span>رفع مهمة جديدة للوحة</span>
            </button>
          )}
        </div>

        {/* Filter & Search Bar */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم المشترك، رقم الهاتف، رقم المهمة، أو الملاحظات..."
              className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <Filter className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
            {(['all', 'صيانة', 'تنصيب', 'ضعف', 'دلفري', 'مشاكل اخرى'] as const).map((typeKey) => (
              <button
                key={typeKey}
                type="button"
                onClick={() => setFilterType(typeKey)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  filterType === typeKey
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {typeKey === 'all' ? 'الكل' : typeKey}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Feedback Banners */}
      {toast && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs sm:text-sm text-rose-700 dark:text-rose-300 font-semibold flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-500/20">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Ready Tasks List */}
      {filteredTasks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-12 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
            <ClipboardList className="w-7 h-7" />
          </div>
          <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-white">
            {readyTasks.length === 0
              ? 'لا توجد مهام جاهزة في لوحة المهام حالياً'
              : 'لا توجد نتائج مطابقة للبحث'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {readyTasks.length === 0
              ? 'عند رفع أي مهمة من صفحة «إرسال المهام» واختيار خيار «لوحة المهام (المهام الجاهزة)» ستظهر هنا لتحديد الفني وإرسالها فوراً.'
              : 'جرّب تغيير كلمات البحث أو إزالة الفلتر لعرض جميع المهام الجاهزة.'}
          </p>
          {readyTasks.length === 0 && onGoToDispatch && (
            <button
              type="button"
              onClick={onGoToDispatch}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-md transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              <span>الانتقال إلى إرسال المهام</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredTasks.map((task) => {
            const isEditing = editingTaskId === task.id;
            const selectedTechId = selectedTechByTask[task.id] || '';
            const isBusy = dispatchingId === task.id;

            return (
              <div
                key={task.id}
                className="bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500/50 rounded-2xl p-4 sm:p-5 shadow-sm transition-all flex flex-col justify-between gap-4"
              >
                {isEditing ? (
                  <div className="space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                        تعديل بيانات المهمة {task.taskNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingTaskId(null)}
                        className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
                      >
                        إلغاء
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {TASK_TYPES.map((tp) => (
                        <button
                          key={tp.id}
                          type="button"
                          onClick={() => setEditTaskType(tp.id)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-all ${
                            editTaskType === tp.id
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {tp.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={editSubscriberName}
                        onChange={(e) => setEditSubscriberName(e.target.value)}
                        placeholder="اسم المشترك"
                        className="p-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="tel"
                        dir="ltr"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="07XXXXXXXXX"
                        className="p-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-right font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-sky-700 dark:text-sky-300 mb-1">
                          BG
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={editBg}
                          onChange={(e) => setEditBg(e.target.value)}
                          placeholder="bg-11-11-11@hr"
                          className="w-full p-2 bg-sky-50/40 dark:bg-sky-950/20 border border-sky-300 dark:border-sky-500/40 rounded-xl text-xs text-right font-mono text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-1">
                          مبلغ التحصيل من المشترك (د.ع)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="250"
                          dir="ltr"
                          value={editCollectionAmount}
                          onChange={(e) => setEditCollectionAmount(e.target.value)}
                          placeholder="0"
                          className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-emerald-300 dark:border-emerald-500/40 rounded-xl text-xs text-right font-mono text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    <textarea
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      rows={2}
                      placeholder="ملاحظات..."
                      className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 resize-none"
                    />

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingTaskId(null)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        disabled={isSavingEdit}
                        onClick={() => handleSaveEdit(task.id)}
                        className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isSavingEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Top Row: Task Info & Quick Actions */}
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-black text-slate-500 dark:text-slate-400">
                            {task.taskNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${getTaskTypeBadge(
                              task.taskType
                            )}`}
                          >
                            {getTaskIcon(task.taskType)}
                            <span>{task.taskType}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                            جاهزة للتوجيه
                          </span>
                          {task.collectionAmount && task.collectionAmount > 0 ? (
                            <span
                              className="px-2 py-0.5 rounded-lg text-[11px] font-black bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 inline-flex items-center gap-1 tabular-nums"
                              dir="ltr"
                            >
                              <Coins className="w-3 h-3 shrink-0" />
                              <span>{formatIQD(task.collectionAmount)}</span>
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(task)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/15 transition-colors"
                            title="تعديل بيانات المهمة"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(task)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors"
                            title="حذف المهمة"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Subscriber Details */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/70 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                            <UserIcon className="w-4 h-4 text-indigo-500 shrink-0" />
                            <span className="truncate">{task.subscriberName}</span>
                            <TaskBgChip bg={task.bg} compact />
                            <TaskReopenHistoryBadge task={task} />
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                            <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="font-mono font-semibold" dir="ltr">
                              {task.phone}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={getTelUrl(task.phone)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Phone className="w-3 h-3" />
                            <span>اتصال</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => setWhatsAppTask(task)}
                            className="px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30 text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>واتساب</span>
                          </button>
                        </div>
                      </div>

                      {task.notes && (
                        <div className="flex items-start gap-1.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2 rounded-xl border border-slate-100 dark:border-slate-800/80">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <p className="leading-relaxed whitespace-pre-wrap">{task.notes}</p>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>رُفعت: {formatArabicDateTime(task.createdAt)}</span>
                        </span>
                      </div>

                      <ActionSignatureFooter
                        compact
                        allUsers={allUsers}
                        items={[
                          { label: 'رُفعت بواسطة', name: task.createdBy, role: task.createdByRole, tone: 'indigo' },
                        ]}
                      />
                    </div>

                    {/* Streamlined Technician Assignment + Instant Send */}
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        حدد الفني لإرسال المهمة مباشرة:
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={selectedTechId}
                          onChange={(e) =>
                            setSelectedTechByTask((prev) => ({
                              ...prev,
                              [task.id]: e.target.value,
                            }))
                          }
                          className="flex-1 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                        >
                          <option value="">-- اختر الفني لتوجيه المهمة --</option>
                          <option value="all">📢 إرسال للكل (متاحة لأي فني)</option>
                          {technicians.map((tech) => (
                            <option key={tech.id} value={tech.id}>
                              👤 {tech.fullName}
                              {tech.specialty ? ` — ${tech.specialty}` : ''}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={isBusy || !selectedTechId}
                          onClick={() => handleDispatch(task)}
                          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-md shadow-blue-600/20 disabled:opacity-45 disabled:cursor-not-allowed shrink-0 transition-all"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'جاري الإرسال...' : 'إرسال الآن'}</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {whatsAppTask && (
        <WhatsAppPreviewModal
          task={whatsAppTask}
          technicianName={whatsAppTask.createdBy}
          customTemplate={whatsappTemplate}
          onEditGlobalTemplate={onOpenWhatsAppTemplate}
          onClose={() => setWhatsAppTask(null)}
        />
      )}

      {pendingDeleteTask && (
        <ConfirmDeleteTaskModal
          task={pendingDeleteTask}
          onConfirm={async (taskId) => {
            await onDeleteTask(taskId);
            showSuccess(`تم حذف المهمة ${pendingDeleteTask.taskNumber} من لوحة المهام.`);
          }}
          onClose={() => setPendingDeleteTask(null)}
        />
      )}
    </div>
  );
};
