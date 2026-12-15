import React, { useEffect, useState, useCallback, useRef } from 'react';
import { GeoPointRecord } from '../types';
import {
  captureCurrentGeolocation,
  GeolocationFailureReason,
  GeolocationRequiredError,
  LOCATION_REVOKED_EVENT,
} from '../utils/geolocation';
import {
  MapPinOff,
  LocateFixed,
  ShieldAlert,
  RefreshCw,
  CheckCircle2,
  Navigation,
} from 'lucide-react';

interface Props {
  children: React.ReactNode;
  enabled?: boolean;
  onLocationVerified?: (point: GeoPointRecord) => void;
}

type GateStatus = 'checking' | 'granted' | 'blocked';

export const LocationRequiredGate: React.FC<Props> = ({
  children,
  enabled = true,
  onLocationVerified,
}) => {
  const [status, setStatus] = useState<GateStatus>('checking');
  const [errorReason, setErrorReason] = useState<GeolocationFailureReason | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isRetrying, setIsRetrying] = useState(false);
  const checkingRef = useRef(false);

  const verifyLocation = useCallback(
    async (silentIfGranted = false) => {
      if (checkingRef.current) return;
      checkingRef.current = true;
      if (!silentIfGranted) {
        setIsRetrying(true);
      }

      try {
        const point = await captureCurrentGeolocation({ eventType: 'live' }, !silentIfGranted);
        setStatus('granted');
        setErrorReason(null);
        setErrorMessage('');
        onLocationVerified?.(point);
      } catch (err) {
        const geoErr =
          err instanceof GeolocationRequiredError
            ? err
            : new GeolocationRequiredError(
                'position_unavailable',
                'يجب تفعيل خدمة الموقع (GPS) لتشغيل التطبيق.'
              );
        setStatus('blocked');
        setErrorReason(geoErr.reason);
        setErrorMessage(geoErr.message);
      } finally {
        checkingRef.current = false;
        setIsRetrying(false);
      }
    },
    [onLocationVerified]
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }

    void verifyLocation(false);

    // Watch Permissions API changes in real time if supported
    let permissionStatus: PermissionStatus | null = null;
    let isMounted = true;

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((perm) => {
          if (!isMounted) return;
          permissionStatus = perm;
          if (perm.state === 'denied') {
            setStatus('blocked');
            setErrorReason('permission_denied');
            setErrorMessage(
              'إذن الوصول للموقع محظور في المتصفح. يرجى السماح بالموقع من إعدادات المتصفح لإلغاء القفل.'
            );
          }
          perm.onchange = () => {
            if (!isMounted) return;
            if (perm.state === 'denied') {
              setStatus('blocked');
              setErrorReason('permission_denied');
              setErrorMessage(
                'تم إيقاف إذن الموقع! لا يعمل التطبيق إلا عند تفعيل خدمة الموقع.'
              );
            } else {
              void verifyLocation(true);
            }
          };
        })
        .catch(() => {
          // Permissions API not supported for geolocation in some browsers
        });
    }

    const handleRevoked = (event: Event) => {
      const custom = event as CustomEvent<{
        reason?: GeolocationFailureReason;
        message?: string;
      }>;
      setStatus('blocked');
      setErrorReason(custom.detail?.reason || 'permission_denied');
      setErrorMessage(
        custom.detail?.message ||
          'تم إيقاف خدمة الموقع! يرجى إعادة تفعيل الموقع (GPS) لتشغيل التطبيق.'
      );
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void verifyLocation(true);
      }
    };

    window.addEventListener(LOCATION_REVOKED_EVENT, handleRevoked);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    // Periodic background verification to ensure GPS stays active throughout session
    const interval = window.setInterval(() => {
      void verifyLocation(true);
    }, 90000);

    return () => {
      isMounted = false;
      if (permissionStatus) {
        permissionStatus.onchange = null;
      }
      window.removeEventListener(LOCATION_REVOKED_EVENT, handleRevoked);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(interval);
    };
  }, [enabled, verifyLocation]);

  if (!enabled || status === 'granted') {
    return <>{children}</>;
  }

  return (
    <div
      className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 font-sans transition-colors duration-200"
      dir="rtl"
    >
      <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl p-6 sm:p-8 text-center space-y-6">
        {status === 'checking' ? (
          <>
            <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <LocateFixed className="w-8 h-8 animate-pulse" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                جاري التحقق من تفعيل خدمة الموقع (GPS)
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                يرجى الموافقة على نافذة السماح بالموقع في المتصفح. لا يعمل النظام إلا بعد التحقق من تفعيل الموقع.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>بانتظار إشارة تحديد الموقع...</span>
            </div>
          </>
        ) : (
          <>
            <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400">
              <MapPinOff className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-bold">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>تفعيل الموقع إلزامي لتشغيل التطبيق</span>
              </div>
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                التطبيق متوقف لحين تفعيل خدمة الموقع (GPS)
              </h1>
              <p className="text-xs sm:text-sm text-rose-700 dark:text-rose-300 font-semibold leading-relaxed bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 rounded-2xl p-3.5">
                {errorMessage ||
                  'يجب السماح بالوصول إلى الموقع وتفعيل GPS في جهازك حتى تتمكن من استخدام النظام.'}
              </p>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-right space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Navigation className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>خطوات تفعيل الموقع:</span>
              </div>
              {errorReason === 'permission_denied' ? (
                <ul className="space-y-1.5 pr-4 list-disc text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  <li>اضغط على أيقونة القفل أو الإعدادات بجانب رابط الموقع في شريط المتصفح بالأعلى.</li>
                  <li>اختر <strong>الموقع (Location)</strong> وقم بتغييره إلى <strong>سماح (Allow)</strong>.</li>
                  <li>تأكد أيضاً من تشغيل <strong>GPS / خدمات الموقع</strong> من إعدادات الهاتف أو الجهاز.</li>
                </ul>
              ) : (
                <ul className="space-y-1.5 pr-4 list-disc text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  <li>تأكد من تشغيل <strong>خدمة الموقع (Location / GPS)</strong> من شريط الإشعارات أو إعدادات الجهاز.</li>
                  <li>اسمح للمتصفح بالوصول إلى موقعك عند ظهور رسالة التأكيد.</li>
                </ul>
              )}
            </div>

            <button
              type="button"
              onClick={() => void verifyLocation(false)}
              disabled={isRetrying}
              className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer"
            >
              {isRetrying ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>جاري التحقق من الموقع...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>تفعيل الموقع وإعادة الفحص الآن</span>
                </>
              )}
            </button>
          </>
        )}
      </div>
    </div>
  );
};
