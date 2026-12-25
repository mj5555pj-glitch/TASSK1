import React, { useState, useRef, useEffect } from 'react';
import { MaintenanceTask, TaskSpeedTestRecord } from '../types';
import {
  detectClientIsp,
  formatMbps,
  getSpeedQualityMeta,
  measureDownloadSpeed,
  measureUploadSpeed,
} from '../utils/speedTest';
import {
  X,
  Gauge,
  ArrowDown,
  ArrowUp,
  Building2,
  Server,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Check,
  ShieldAlert,
} from 'lucide-react';

type TestStage = 'idle' | 'isp' | 'download' | 'upload' | 'done' | 'error';

interface Props {
  task: MaintenanceTask;
  onConfirmComplete: (completionNotes: string, speedTest: TaskSpeedTestRecord) => Promise<void>;
  onClose: () => void;
}

const STAGE_LABELS: Record<TestStage, string> = {
  idle: 'جاهز لبدء الفحص التلقائي',
  isp: 'جاري جلب اسم الشركة المجهزة...',
  download: 'جاري قياس سرعة التنزيل الحقيقية (10 ثوانٍ)...',
  upload: 'جاري قياس سرعة الرفع الحقيقية (10 ثوانٍ)...',
  done: 'اكتمل الفحص بنجاح',
  error: 'حدث خطأ أثناء الفحص',
};

function computeGaugeAngle(mbps: number): number {
  if (mbps <= 0) return 0;
  if (mbps <= 10) return (mbps / 10) * 0.28;
  if (mbps <= 50) return 0.28 + ((mbps - 10) / 40) * 0.34;
  if (mbps <= 150) return 0.62 + ((mbps - 50) / 100) * 0.26;
  if (mbps <= 300) return 0.88 + ((mbps - 150) / 150) * 0.12;
  return 1;
}

export const TaskSpeedTestModal: React.FC<Props> = ({
  task,
  onConfirmComplete,
  onClose,
}) => {
  const [stage, setStage] = useState<TestStage>('idle');
  const [stageProgress, setStageProgress] = useState(0);
  const [phaseElapsedSec, setPhaseElapsedSec] = useState(0);
  const [phaseTotalSec, setPhaseTotalSec] = useState(10);
  const [liveGaugeMbps, setLiveGaugeMbps] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [ispName, setIspName] = useState<string>('');
  const [ispAutoDetected, setIspAutoDetected] = useState(false);
  const [publicIp, setPublicIp] = useState<string | undefined>(undefined);
  const [serverSource, setServerSource] = useState<string>('Cloudflare Edge');
  const [serverLocation, setServerLocation] = useState<string | undefined>(undefined);
  const [completionNotes, setCompletionNotes] = useState<string>('');

  const [downloadMbps, setDownloadMbps] = useState<number | null>(null);
  const [uploadMbps, setUploadMbps] = useState<number | null>(null);
  const [testedAt, setTestedAt] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Pre-fetch ISP name from the technician's real connection on modal open
  useEffect(() => {
    const controller = new AbortController();
    detectClientIsp(controller.signal)
      .then((res) => {
        if (res && !controller.signal.aborted) {
          setIspName((prev) => (prev.trim() ? prev : res.ispName));
          setIspAutoDetected(true);
          if (res.publicIp) setPublicIp(res.publicIp);
        }
      })
      .catch(() => {
        // Silent; will retry during test run
      });
    return () => controller.abort();
  }, []);

  const isRunning = stage === 'isp' || stage === 'download' || stage === 'upload';

  const handleRunSpeedTest = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErrorMessage(null);
    setSubmitError(null);
    setDownloadMbps(null);
    setUploadMbps(null);
    setLiveGaugeMbps(0);
    setStageProgress(0);
    setPhaseElapsedSec(0);
    setPhaseTotalSec(10);
    setTestedAt(null);
    setServerLocation(undefined);

    try {
      // 1. ISP Detection from client browser (reads subscriber's Wi-Fi ISP)
      setStage('isp');
      setStageProgress(0.4);
      const ispRes = await detectClientIsp(controller.signal);
      if (ispRes) {
        setIspName((prev) => (prev.trim() && !ispAutoDetected ? prev : ispRes.ispName));
        setIspAutoDetected(true);
        if (ispRes.publicIp) setPublicIp(ispRes.publicIp);
      }
      setStageProgress(1);

      // 2. Sustained 10s Multi-stream Download Speed (Cloudflare Edge)
      setStage('download');
      setStageProgress(0);
      setPhaseElapsedSec(0);
      setPhaseTotalSec(10);
      const dlRes = await measureDownloadSpeed(
        (liveMbps, ratio, meta) => {
          setLiveGaugeMbps(liveMbps);
          setDownloadMbps(liveMbps);
          setStageProgress(ratio);
          if (meta?.serverLocation) setServerLocation(meta.serverLocation);
          if (typeof meta?.elapsedSec === 'number') setPhaseElapsedSec(meta.elapsedSec);
          if (typeof meta?.totalSec === 'number') setPhaseTotalSec(meta.totalSec);
        },
        controller.signal
      );
      setDownloadMbps(dlRes.mbps);
      setServerSource(dlRes.serverSource);
      if (dlRes.serverLocation) setServerLocation(dlRes.serverLocation);
      setLiveGaugeMbps(dlRes.mbps);
      setStageProgress(1);

      // 3. Sustained 10s Multi-stream Upload Speed (Cloudflare Edge, server-confirmed)
      setStage('upload');
      setStageProgress(0);
      setPhaseElapsedSec(0);
      setPhaseTotalSec(10);
      const ulMbps = await measureUploadSpeed(
        dlRes.mbps,
        (liveMbps, ratio, meta) => {
          setLiveGaugeMbps(liveMbps);
          setUploadMbps(liveMbps);
          setStageProgress(ratio);
          if (typeof meta?.elapsedSec === 'number') setPhaseElapsedSec(meta.elapsedSec);
          if (typeof meta?.totalSec === 'number') setPhaseTotalSec(meta.totalSec);
        },
        controller.signal
      );
      setUploadMbps(ulMbps);
      setLiveGaugeMbps(ulMbps);
      setStageProgress(1);

      setTestedAt(new Date().toISOString());
      setStage('done');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'تعذر إتمام فحص السرعة، تأكد من اتصال الإنترنت وأعد المحاولة.'
      );
      setStage('error');
    }
  };

  const hasValidSpeedMeasurements =
    stage === 'done' &&
    downloadMbps !== null &&
    downloadMbps > 0 &&
    uploadMbps !== null &&
    uploadMbps > 0;

  const missingRequirements: string[] = [];
  if (!hasValidSpeedMeasurements) {
    missingRequirements.push('إجراء فحص سرعة التنزيل والرفع');
  }
  if (!ispName.trim()) {
    missingRequirements.push('اسم الشركة المجهزة');
  }

  const canConfirm = missingRequirements.length === 0 && !isRunning && !submitting;

  const handleConfirm = async () => {
    if (!canConfirm || downloadMbps === null || uploadMbps === null) return;

    const record: TaskSpeedTestRecord = {
      downloadMbps,
      uploadMbps,
      ispName: ispName.trim(),
      publicIp,
      serverSource,
      testedAt: testedAt || new Date().toISOString(),
    };

    try {
      setSubmitting(true);
      setSubmitError(null);
      await onConfirmComplete(completionNotes, record);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'تعذر إتمام المهمة وحفظ نتيجة الفحص. حاول مرة أخرى.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Semi-circle SVG arc gauge
  const radius = 84;
  const circumference = Math.PI * radius;
  const ratio =
    stage === 'download' || stage === 'upload'
      ? computeGaugeAngle(liveGaugeMbps)
      : stage === 'done' && downloadMbps !== null
      ? computeGaugeAngle(downloadMbps)
      : 0;
  const strokeOffset = circumference * (1 - Math.max(0, Math.min(1, ratio)));

  const gaugeDisplayMbps =
    stage === 'download' || stage === 'upload'
      ? liveGaugeMbps
      : stage === 'done' && downloadMbps !== null
      ? downloadMbps
      : 0;

  const gaugeStrokeColor =
    stage === 'upload'
      ? '#6366f1'
      : stage === 'download'
      ? '#10b981'
      : stage === 'done'
      ? '#0ea5e9'
      : '#3b82f6';

  const qualityMeta =
    downloadMbps !== null && stage === 'done' ? getSpeedQualityMeta(downloadMbps) : null;

  const overallPercent = (() => {
    switch (stage) {
      case 'idle':
        return 0;
      case 'isp':
        return Math.round(stageProgress * 10);
      case 'download':
        return 10 + Math.round(stageProgress * 48);
      case 'upload':
        return 58 + Math.round(stageProgress * 42);
      case 'done':
        return 100;
      case 'error':
        return 0;
    }
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-xs p-0 sm:p-4"
      dir="rtl"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Gauge className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                فحص سرعة الإنترنت الإجباري
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                مهمة <span className="font-mono font-bold" dir="ltr">{task.taskNumber}</span> — {task.subscriberName}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Mandatory notice */}
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/35 text-[11px] sm:text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2 font-medium">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>
              فحص حقيقي مستمر لمدة <strong>~20 ثانية</strong> (10 ث للتنزيل + 10 ث للرفع) على سيرفرات <strong>Cloudflare Speed Edge</strong> مع استبعاد التذبذب الابتدائي لضمان أدق قراءة — لا يمكن إتمام المهمة قبل اكتمال القياس.
            </span>
          </div>

          {/* Gauge Hero */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 flex flex-col items-center">
            <div className="relative w-56 h-28 flex items-end justify-center overflow-hidden">
              <svg viewBox="0 0 200 110" className="w-full h-full">
                <path
                  d="M 16 100 A 84 84 0 0 1 184 100"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="14"
                  strokeLinecap="round"
                  className="text-slate-200 dark:text-slate-800"
                />
                <path
                  d="M 16 100 A 84 84 0 0 1 184 100"
                  fill="none"
                  stroke={gaugeStrokeColor}
                  strokeWidth="14"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-150 ease-out"
                />
              </svg>
              <div className="absolute inset-x-0 bottom-1 flex flex-col items-center leading-none">
                <span
                  className="text-3xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight"
                  dir="ltr"
                >
                  {stage === 'idle' || stage === 'isp' ? '—' : formatMbps(gaugeDisplayMbps)}
                </span>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1" dir="ltr">
                  Mbps {stage === 'upload' ? '· Upload' : stage === 'download' || stage === 'done' ? '· Download' : ''}
                </span>
              </div>
            </div>

            <div className="w-full max-w-sm mt-2.5 space-y-1.5 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 flex-wrap">
                {isRunning && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600 dark:text-sky-400" />}
                {stage === 'done' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                {stage === 'error' && <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />}
                <span>{STAGE_LABELS[stage]}</span>
                {qualityMeta && (
                  <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${qualityMeta.badgeClass}`}>
                    {qualityMeta.label}
                  </span>
                )}
              </div>

              {serverLocation && (
                <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400" dir="ltr">
                  <Server className="w-3 h-3 text-sky-500 shrink-0" />
                  <span>Cloudflare Edge · {serverLocation}</span>
                </div>
              )}

              {(stage === 'download' || stage === 'upload') && (
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                  {stage === 'download' ? 'التنزيل' : 'الرفع'}:{' '}
                  <span className="text-slate-900 dark:text-white" dir="ltr">
                    {phaseElapsedSec.toFixed(1)} / {phaseTotalSec}
                  </span>{' '}
                  ثانية
                </div>
              )}

              {(isRunning || stage === 'done') && (
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      stage === 'done'
                        ? 'bg-emerald-500'
                        : stage === 'upload'
                        ? 'bg-indigo-500'
                        : 'bg-sky-500'
                    }`}
                    style={{ width: `${overallPercent}%` }}
                  />
                </div>
              )}

              {errorMessage && (
                <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/35 rounded-lg p-2 mt-1">
                  {errorMessage}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isRunning || submitting}
              onClick={handleRunSpeedTest}
              className={`mt-3.5 px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer shadow-sm disabled:opacity-60 ${
                stage === 'done'
                  ? 'bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white'
                  : 'bg-sky-600 hover:bg-sky-500 text-white'
              }`}
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري الفحص ({overallPercent}%)...</span>
                </>
              ) : stage === 'done' ? (
                <>
                  <RotateCcw className="w-4 h-4" />
                  <span>إعادة فحص السرعة</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>بدء فحص السرعة الآن</span>
                </>
              )}
            </button>
          </div>

          {/* 2 Real Automatic Measurement Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <ArrowDown className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>سرعة التنزيل</span>
              </div>
              <div className="mt-1 text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums" dir="ltr">
                {downloadMbps !== null ? (
                  <>
                    {formatMbps(downloadMbps)} <span className="text-xs font-semibold">Mbps</span>
                  </>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <ArrowUp className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>سرعة الرفع</span>
              </div>
              <div className="mt-1 text-lg font-black text-indigo-700 dark:text-indigo-400 tabular-nums" dir="ltr">
                {uploadMbps !== null ? (
                  <>
                    {formatMbps(uploadMbps)} <span className="text-xs font-semibold">Mbps</span>
                  </>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>
            </div>
          </div>

          {/* ISP Name + Optional Completion Notes */}
          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>اسم الشركة المجهزة (ISP) <span className="text-rose-500">*</span></span>
                </label>
                {ispAutoDetected && (
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                    تم الجلب تلقائياً{publicIp ? ` · ${publicIp}` : ''}
                  </span>
                )}
              </div>
              <input
                type="text"
                value={ispName}
                onChange={(e) => {
                  setIspName(e.target.value);
                  setIspAutoDetected(false);
                }}
                placeholder="مثال: Earthlink أو اسم الشركة المجهزة"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                {task.returnedByFollowUp
                  ? 'ملاحظة الإنجاز الجديدة بعد التعديل (تُحفظ الملاحظة الأولى تلقائياً):'
                  : 'ملاحظة إنجاز الصيانة (اختياري):'}
              </label>
              <textarea
                value={completionNotes}
                onChange={(e) => setCompletionNotes(e.target.value)}
                rows={2}
                placeholder={
                  task.returnedByFollowUp
                    ? 'اكتب ما تم إصلاحه رداً على ملاحظة قسم المتابعة...'
                    : 'مثال: تم فحص الإشارة والتأكد من السرعة...'
                }
                className="w-full p-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-200 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {submitError && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/35 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {submitError}
            </div>
          )}

          {missingRequirements.length > 0 && (
            <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300">
              <span className="font-bold block mb-0.5">المتبقّي قبل إتمام المهمة:</span>
              <span>{missingRequirements.join(' • ')}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirm}
            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري الحفظ وإتمام المهمة...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>اعتماد الفحص وإتمام المهمة</span>
              </>
            )}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs sm:text-sm font-bold transition-colors cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
};
