import React, { useState, useEffect, useRef } from 'react';
import { 
  getNotificationPermission, 
  requestNotificationPermission, 
  sendDevicePushNotification, 
  NotificationStatus 
} from '../utils/notifications';
import { Bell, BellRing, CheckCircle2, X } from 'lucide-react';
import { MaintenanceTask } from '../types';

function createSampleNotificationTask(isTestCheck: boolean): MaintenanceTask {
  return {
    id: (isTestCheck ? 'test_notification_' : 'enable_notification_') + Date.now(),
    taskNumber: '#TEST-' + Math.floor(100 + Math.random() * 900),
    taskType: 'صيانة',
    subscriberName: isTestCheck ? 'فحص التنبيهات' : 'إشعار تجريبي',
    phone: '07700000000',
    notes: isTestCheck
      ? 'تأكيد وصول الإشعار الفوري والصوت والاهتزاز بنجاح!'
      : 'تم تفعيل التنبيهات الفورية بنجاح على هذا الجهاز!',
    assignedToId: 'current',
    assignedToName: 'الفني',
    createdBy: isTestCheck ? 'المدير' : 'النظام',
    createdAt: new Date().toISOString(),
    acceptedAt: null,
    completedAt: null,
    durationSeconds: null,
    durationFormatted: null,
    expiresAt: new Date().toISOString(),
    status: 'pending',
  };
}

export const NotificationBellButton: React.FC = () => {
  const [permission, setPermission] = useState<NotificationStatus>('default');
  const [isRequesting, setIsRequesting] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPermission(getNotificationPermission());
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleEnable = async () => {
    setIsRequesting(true);
    const newStatus = await requestNotificationPermission();
    setPermission(newStatus);
    setIsRequesting(false);

    if (newStatus === 'granted') {
      sendDevicePushNotification(createSampleNotificationTask(false));
    }
  };

  const handleTest = () => {
    sendDevicePushNotification(createSampleNotificationTask(true));
  };

  const isGranted = permission === 'granted';

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="الإشعارات الفورية"
        title={isGranted ? 'الإشعارات الفورية مفعّلة' : 'تفعيل الإشعارات الفورية'}
        className={`relative flex items-center justify-center w-9 h-8 sm:w-auto sm:px-2.5 sm:gap-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
          open
            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
            : isGranted
              ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border-amber-300 dark:border-amber-500/35 text-amber-700 dark:text-amber-300'
        }`}
      >
        {isGranted ? (
          <BellRing className="w-4 h-4 shrink-0" />
        ) : (
          <Bell className="w-4 h-4 shrink-0" />
        )}
        <span className="hidden md:inline whitespace-nowrap">الإشعارات</span>
        {!isGranted && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
          />
        )}
      </button>

      {open && (
        <div
          dir="rtl"
          className="fixed sm:absolute top-14 sm:top-full left-3 right-3 sm:left-0 sm:right-auto sm:mt-2 sm:w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 z-50 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              {isGranted ? (
                <BellRing className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                الإشعارات الفورية للجهاز
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {isGranted ? (
            <div className="space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  الإشعارات الفورية مفعّلة على هذا الجهاز — ستصلك كافة المهام الجديدة فور إرسالها بالصوت والاهتزاز.
                </span>
              </div>
              <button
                type="button"
                onClick={handleTest}
                className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>تجربة إشعار فوري الآن</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                لتصلك مهام الصيانة فور إرسالها بالصوت والاهتزاز حتى أثناء تصغير المتصفح، يرجى تفعيل إشعارات الجهاز.
              </p>
              <button
                type="button"
                disabled={isRequesting}
                onClick={handleEnable}
                className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-bold rounded-xl transition-colors shadow-sm flex items-center justify-center gap-1.5 text-xs cursor-pointer disabled:opacity-60"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>{isRequesting ? 'جاري التفعيل...' : 'تفعيل إشعارات الجهاز الآن'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const NotificationSettingsBanner: React.FC = () => {
  const [permission, setPermission] = useState<NotificationStatus>('default');
  const [isRequesting, setIsRequesting] = useState(false);

  useEffect(() => {
    setPermission(getNotificationPermission());
  }, []);

  const handleEnable = async () => {
    setIsRequesting(true);
    const newStatus = await requestNotificationPermission();
    setPermission(newStatus);
    setIsRequesting(false);

    if (newStatus === 'granted') {
      sendDevicePushNotification(createSampleNotificationTask(false));
    }
  };

  if (permission === 'granted') {
    return (
      <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
        <div className="flex items-center gap-2">
          <BellRing className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>الإشعارات الفورية مفعّلة على هذا الجهاز — ستصلك كافة المهام الجديدة فور إرسالها من المدير.</span>
        </div>
        <button
          type="button"
          onClick={() => sendDevicePushNotification(createSampleNotificationTask(true))}
          className="px-2.5 py-1 bg-emerald-100 hover:bg-emerald-600 dark:bg-emerald-600/30 dark:hover:bg-emerald-600 text-emerald-800 dark:text-emerald-200 hover:text-white rounded-lg transition-colors font-medium text-[11px]"
        >
          تجربة إشعار فوري
        </button>
      </div>
    );
  }

  return (
    <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
      <div className="flex items-center gap-2">
        <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>
          لتصلك مهام الصيانة فور إرسالها بالصوت والاهتزاز حتى أثناء تصغير المتصفح، يرجى تفعيل إشعارات الجهاز.
        </span>
      </div>

      <button
        type="button"
        disabled={isRequesting}
        onClick={handleEnable}
        className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-bold rounded-lg transition-colors shrink-0 shadow-md flex items-center justify-center gap-1.5"
      >
        <BellRing className="w-3.5 h-3.5" />
        <span>{isRequesting ? 'جاري التفعيل...' : 'تفعيل إشعارات الجهاز الآن'}</span>
      </button>
    </div>
  );
};
