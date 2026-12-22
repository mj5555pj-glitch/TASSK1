import React, { useState, useRef } from 'react';
import {
  DEFAULT_WHATSAPP_TEMPLATE,
  DEFAULT_FOLLOW_UP_WHATSAPP_TEMPLATE,
  WHATSAPP_TEMPLATE_PLACEHOLDERS,
  FOLLOW_UP_WHATSAPP_PLACEHOLDERS,
  buildWhatsAppMessage,
  normalizePhoneForWhatsApp,
} from '../utils/whatsapp';
import { ACTIVATION_OUTLET_CHANNELS } from '../types';
import {
  DEFAULT_ACTIVATION_WHATSAPP_TEMPLATE,
  ACTIVATION_WHATSAPP_PLACEHOLDERS,
  buildActivationWhatsAppMessage,
  getOutletShortName,
} from '../utils/activations';
import {
  MessageSquare,
  X,
  Save,
  RotateCcw,
  Eye,
  Plus,
  CheckCircle2,
  Sparkles,
  Wrench,
  ClipboardCheck,
  Zap,
  Phone,
  Store,
} from 'lucide-react';

interface Props {
  currentTemplate: string;
  currentFollowUpTemplate?: string;
  currentActivationPhone?: string;
  currentActivationTemplate?: string;
  currentOutletPhones?: Record<string, string>;
  initialTab?: 'technician' | 'follow_up' | 'activations';
  managerName: string;
  onSave: (newTemplate: string) => Promise<void>;
  onSaveFollowUp?: (newTemplate: string) => Promise<void>;
  onSaveActivationSettings?: (settings: {
    whatsappPhone: string;
    whatsappTemplate: string;
    outletPhones: Record<string, string>;
  }) => Promise<void>;
  onClose: () => void;
}

export const WhatsAppTemplateModal: React.FC<Props> = ({
  currentTemplate,
  currentFollowUpTemplate,
  currentActivationPhone = '',
  currentActivationTemplate = '',
  currentOutletPhones = {},
  initialTab = 'technician',
  onSave,
  onSaveFollowUp,
  onSaveActivationSettings,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'technician' | 'follow_up' | 'activations'>(
    initialTab === 'activations' && onSaveActivationSettings
      ? 'activations'
      : initialTab === 'follow_up' && onSaveFollowUp
      ? 'follow_up'
      : 'technician'
  );
  const [activationPhone, setActivationPhone] = useState(currentActivationPhone);
  const [activationTemplateText, setActivationTemplateText] = useState(
    currentActivationTemplate && currentActivationTemplate.trim().length > 0
      ? currentActivationTemplate
      : DEFAULT_ACTIVATION_WHATSAPP_TEMPLATE
  );
  const [outletPhonesDraft, setOutletPhonesDraft] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    ACTIVATION_OUTLET_CHANNELS.forEach((ch) => {
      initial[ch] = typeof currentOutletPhones?.[ch] === 'string' ? currentOutletPhones[ch] : '';
    });
    return initial;
  });
  const [techTemplateText, setTechTemplateText] = useState(
    currentTemplate && currentTemplate.trim().length > 0
      ? currentTemplate
      : DEFAULT_WHATSAPP_TEMPLATE
  );
  const [followUpTemplateText, setFollowUpTemplateText] = useState(
    currentFollowUpTemplate && currentFollowUpTemplate.trim().length > 0
      ? currentFollowUpTemplate
      : DEFAULT_FOLLOW_UP_WHATSAPP_TEMPLATE
  );
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isFollowUpTab = activeTab === 'follow_up' && !!onSaveFollowUp;
  const isActivationsTab = activeTab === 'activations' && !!onSaveActivationSettings;
  const normalizedActivationPhone = normalizePhoneForWhatsApp(activationPhone, '964');
  const activeText = isActivationsTab
    ? activationTemplateText
    : isFollowUpTab
    ? followUpTemplateText
    : techTemplateText;
  const setActiveText = (value: string) => {
    if (isActivationsTab) {
      setActivationTemplateText(value);
    } else if (isFollowUpTab) {
      setFollowUpTemplateText(value);
    } else {
      setTechTemplateText(value);
    }
  };

  const activePlaceholders = isActivationsTab
    ? ACTIVATION_WHATSAPP_PLACEHOLDERS
    : isFollowUpTab
    ? FOLLOW_UP_WHATSAPP_PLACEHOLDERS
    : WHATSAPP_TEMPLATE_PLACEHOLDERS;

  const handleInsertToken = (token: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setActiveText(`${activeText} ${token}`);
      return;
    }

    const start = textarea.selectionStart ?? activeText.length;
    const end = textarea.selectionEnd ?? activeText.length;
    const updated = activeText.slice(0, start) + token + activeText.slice(end);
    setActiveText(updated);

    requestAnimationFrame(() => {
      textarea.focus();
      const newPos = start + token.length;
      textarea.setSelectionRange(newPos, newPos);
    });
  };

  const handleResetDefault = () => {
    setActiveText(
      isActivationsTab
        ? DEFAULT_ACTIVATION_WHATSAPP_TEMPLATE
        : isFollowUpTab
        ? DEFAULT_FOLLOW_UP_WHATSAPP_TEMPLATE
        : DEFAULT_WHATSAPP_TEMPLATE
    );
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isActivationsTab && onSaveActivationSettings) {
      const cleaned = activationPhone.trim();
      if (!cleaned) {
        setError('يرجى إدخال رقم واتساب التفعيلات.');
        return;
      }
      if (normalizedActivationPhone.length < 10) {
        setError('رقم الهاتف غير مكتمل، يرجى إدخال رقم صحيح مثل 0770XXXXXXX.');
        return;
      }
      if (!activationTemplateText.trim()) {
        setError('لا يمكن حفظ رسالة فارغة، يرجى كتابة نص رسالة التفعيلات.');
        return;
      }
      if (activationTemplateText.length > 3500) {
        setError('نص رسالة التفعيلات طويل جداً، يرجى اختصاره لأقل من 3500 حرف.');
        return;
      }
      try {
        setSaving(true);
        const cleanedOutletPhones: Record<string, string> = {};
        ACTIVATION_OUTLET_CHANNELS.forEach((ch) => {
          const val = (outletPhonesDraft[ch] || '').trim().slice(0, 40);
          if (val) cleanedOutletPhones[ch] = val;
        });
        await onSaveActivationSettings({
          whatsappPhone: cleaned,
          whatsappTemplate: activationTemplateText,
          outletPhones: cleanedOutletPhones,
        });
        setSavedSuccess('تم حفظ إعدادات التفعيلات وأرقام هواتف المنافذ بنجاح!');
        setTimeout(() => {
          setSavedSuccess(null);
          onClose();
        }, 900);
      } catch (err) {
        console.error('Failed to save activation WhatsApp settings:', err);
        setError('تعذر حفظ إعدادات واتساب التفعيلات، يرجى المحاولة مرة أخرى.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!activeText.trim()) {
      setError('لا يمكن حفظ رسالة فارغة، يرجى كتابة نص رسالة الواتساب.');
      return;
    }

    if (activeText.length > 3500) {
      setError('نص الرسالة طويل جداً، يرجى اختصاره لأقل من 3500 حرف.');
      return;
    }

    try {
      setSaving(true);
      if (isFollowUpTab && onSaveFollowUp) {
        await onSaveFollowUp(followUpTemplateText);
        setSavedSuccess('تم حفظ رسالة واتساب قسم المتابعة وتعميمها بنجاح!');
      } else {
        await onSave(techTemplateText);
        setSavedSuccess('تم حفظ قالب رسالة الفني وتعميمه على كافة الحسابات بنجاح!');
      }
      setTimeout(() => {
        setSavedSuccess(null);
        onClose();
      }, 900);
    } catch (err) {
      console.error('Failed to save WhatsApp template:', err);
      setError('تعذر حفظ قالب الرسالة في قاعدة البيانات، يرجى المحاولة مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  const livePreview = buildWhatsAppMessage(
    'أحمد محمد',
    'علي حسن',
    'صيانة',
    'الراوتر لا يعطي إشارة إنترنت',
    activeText,
    '#TSK-4821',
    isFollowUpTab ? 'مكتملة' : undefined
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/50 dark:bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-[calc(100vw-1.25rem)] sm:max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 sm:p-6 text-slate-900 dark:text-slate-100 animate-in zoom-in-95 duration-200 space-y-4 max-h-[92vh] overflow-y-auto"
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isActivationsTab
                  ? 'bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-200 dark:border-teal-500/30'
                  : isFollowUpTab
                  ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-500/30'
                  : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
              }`}
            >
              {isActivationsTab ? <Zap className="w-5 h-5" /> : <MessageSquare className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {isActivationsTab
                  ? 'تعديل رسالة ورقم واتساب التفعيلات'
                  : isFollowUpTab
                  ? 'تعديل رسالة الواتساب لقسم المتابعة'
                  : 'تعديل رسالة الواتساب المرسلة للمشترك'}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                {isActivationsTab
                  ? 'حدد الرقم المستلم وعدّل قالب الرسالة التي تُرسل تلقائياً عند التفعيل'
                  : isFollowUpTab
                  ? 'يُستخدم هذا النص عند إرسال قسم المتابعة رسالة واتساب للمشترك بعد مراجعة المهمة'
                  : 'يُعتمد هذا القالب تلقائياً لجميع الفنيين عند إرسال رسالة واتساب لأي مشترك'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Template & Number Tabs */}
        {(onSaveFollowUp || onSaveActivationSettings) && (
          <div
            className={`grid gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 ${
              onSaveFollowUp && onSaveActivationSettings ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setActiveTab('technician');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                !isFollowUpTab && !isActivationsTab
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wrench className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">رسالة الفني</span>
            </button>
            {onSaveFollowUp && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('follow_up');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                  isFollowUpTab
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">قسم المتابعة</span>
              </button>
            )}
            {onSaveActivationSettings && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('activations');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                  isActivationsTab
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">التفعيلات</span>
              </button>
            )}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 font-medium">
            {error}
          </div>
        )}

        {savedSuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{savedSuccess}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isActivationsTab && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>رقم واتساب المستلم لرسائل التفعيلات:</span>
                  </span>
                </label>
                <input
                  type="tel"
                  value={activationPhone}
                  onChange={(e) => {
                    setActivationPhone(e.target.value);
                    setError(null);
                  }}
                  placeholder="مثال: 07701234567"
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                />
                {normalizedActivationPhone.length >= 10 && (
                  <div className="flex items-center gap-2 text-xs font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/25 px-3 py-1.5 rounded-lg">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>الرقم الدولي المعتمد للإرسال:</span>
                    <span className="font-mono" dir="ltr">+{normalizedActivationPhone}</span>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Store className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>أرقام هواتف المنافذ (تُدرج تلقائياً في مهمة التحصيل للفني):</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    عند تحصيل مبلغ من أي منفذ بواسطة فني، تُنشأ له مهمة باسم المنفذ ورقم هاتفه المحفوظ هنا.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ACTIVATION_OUTLET_CHANNELS.map((outletChannel) => (
                    <div key={outletChannel} className="space-y-1">
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        {getOutletShortName(outletChannel)}{' '}
                        <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                          ({outletChannel})
                        </span>
                      </label>
                      <input
                        type="tel"
                        value={outletPhonesDraft[outletChannel] || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setOutletPhonesDraft((prev) => ({ ...prev, [outletChannel]: val }));
                        }}
                        placeholder="0770XXXXXXX"
                        dir="ltr"
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Dynamic Variable Chips */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>متغيرات تلقائية (اضغط لإدراجها داخل النص):</span>
              </span>
              <button
                type="button"
                onClick={handleResetDefault}
                className="text-[11px] text-amber-700 dark:text-amber-400 hover:text-amber-600 dark:hover:text-amber-300 flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 transition-colors font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>استعادة النص الافتراضي</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {activePlaceholders.map((item) => (
                <button
                  key={item.token}
                  type="button"
                  onClick={() => handleInsertToken(item.token)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 border border-slate-300 dark:border-slate-700 hover:border-emerald-400 dark:hover:border-emerald-500/40 text-[11px] font-semibold transition-all cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{item.label}</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                    {item.token}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Template Textarea */}
          <div>
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1.5">
              {isActivationsTab
                ? 'نص رسالة التفعيلات المرسلة عبر الواتساب:'
                : isFollowUpTab
                ? 'نص رسالة قسم المتابعة المرسلة للمشترك:'
                : 'نص الرسالة القابل للتعديل (أضف التفاصيل أو التعليمات التي تريدها):'}
            </label>
            <textarea
              ref={textareaRef}
              value={activeText}
              onChange={(e) => setActiveText(e.target.value)}
              rows={isActivationsTab ? 5 : 7}
              className="w-full p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 font-sans"
              placeholder={
                isActivationsTab
                  ? 'اكتب نص رسالة التفعيلات هنا...'
                  : isFollowUpTab
                  ? 'اكتب رسالة قسم المتابعة عبر الواتساب هنا...'
                  : 'اكتب قالب رسالة الواتساب هنا...'
              }
            />
          </div>

          {/* Live Preview */}
          <div
            className={`p-3.5 rounded-xl border space-y-2 ${
              isActivationsTab
                ? 'bg-teal-50/70 dark:bg-teal-950/20 border-teal-200 dark:border-teal-500/25'
                : isFollowUpTab
                ? 'bg-sky-50/70 dark:bg-sky-950/20 border-sky-200 dark:border-sky-500/25'
                : 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-500/25'
            }`}
          >
            <div
              className={`flex items-center gap-1.5 text-xs font-bold ${
                isActivationsTab
                  ? 'text-teal-700 dark:text-teal-300'
                  : isFollowUpTab
                  ? 'text-sky-700 dark:text-sky-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>
                {isActivationsTab
                  ? 'معاينة حية لرسالة التفعيل التي ستُرسل:'
                  : 'معاينة حية لشكل الرسالة التي ستصل للمشترك:'}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-white dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
              {isActivationsTab
                ? buildActivationWhatsAppMessage(
                    {
                      subscriberName: 'أحمد محمد',
                      bg: 'bg-11-11-11@hr',
                      price: 45,
                      channel: 'دلفري',
                      deliveryTechnicianName: 'علي حسن',
                      receiptNumber: '1234',
                      notes: 'ملاحظة تجريبية',
                    },
                    activationTemplateText
                  )
                : livePreview}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl disabled:opacity-50 text-white text-xs font-bold transition-all shadow-lg cursor-pointer ${
                isActivationsTab
                  ? 'bg-teal-600 hover:bg-teal-500 active:bg-teal-700 shadow-teal-500/20 dark:shadow-teal-950/40'
                  : isFollowUpTab
                  ? 'bg-sky-600 hover:bg-sky-500 active:bg-sky-700 shadow-sky-500/20 dark:shadow-sky-950/40'
                  : 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 shadow-emerald-500/20 dark:shadow-emerald-950/40'
              }`}
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? 'جاري الحفظ...'
                  : isActivationsTab
                  ? 'حفظ إعدادات ورسالة التفعيلات'
                  : isFollowUpTab
                  ? 'حفظ رسالة قسم المتابعة'
                  : 'حفظ الرسالة وتعميمها للفنيين'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
