import React, { useEffect, useMemo, useState } from 'react';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  SPARK_LIMITS,
  getFirebaseMetricsSnapshot,
  subscribeToFirebaseMetrics,
  getCollectionLabelAr,
  clearRecentFirebaseEvents,
  resetTodayFirebaseMetrics,
  FirebaseMetricsSnapshot,
  FirebaseOpType,
  RecentFirebaseEvent,
} from '../utils/firebaseMetrics';
import {
  Database,
  X,
  Activity,
  Radio,
  HardDrive,
  BookOpen,
  PenLine,
  Trash2,
  CalendarDays,
  ListFilter,
  Pause,
  Play,
  RotateCcw,
  RefreshCw,
  Copy,
  Check,
  Info,
  Layers,
  Zap,
  ShieldCheck,
} from 'lucide-react';

interface Props {
  onClose: () => void;
}

type ModalTab = 'collections' | 'realtime' | 'history' | 'feed';

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function formatTime(ts: number | null): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleTimeString('ar-IQ', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date(ts).toLocaleTimeString();
  }
}

function getPercent(used: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.min(100, (used / limit) * 100);
}

function getBarColorClasses(percent: number): {
  bar: string;
  text: string;
  badge: string;
} {
  if (percent >= 80) {
    return {
      bar: 'bg-rose-500',
      text: 'text-rose-700 dark:text-rose-400',
      badge: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
    };
  }
  if (percent >= 50) {
    return {
      bar: 'bg-amber-500',
      text: 'text-amber-700 dark:text-amber-400',
      badge: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
    };
  }
  return {
    bar: 'bg-emerald-500',
    text: 'text-emerald-700 dark:text-emerald-400',
    badge: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  };
}

const OP_TYPE_META: Record<
  FirebaseOpType,
  { label: string; className: string }
> = {
  read: {
    label: 'قراءة',
    className:
      'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
  },
  realtime: {
    label: 'ريل تايم',
    className:
      'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
  },
  write: {
    label: 'كتابة',
    className:
      'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  },
  update: {
    label: 'تحديث',
    className:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  },
  delete: {
    label: 'حذف',
    className:
      'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
  },
  cache: {
    label: 'كاش محلي',
    className:
      'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
};

const TARGET_TYPE_AR: Record<'collection' | 'doc' | 'query', string> = {
  collection: 'مجموعة',
  query: 'استعلام',
  doc: 'مستند',
};

export const FirebaseUsageModal: React.FC<Props> = ({ onClose }) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('collections');
  const [snapshot, setSnapshot] = useState<FirebaseMetricsSnapshot>(() =>
    getFirebaseMetricsSnapshot()
  );
  const [feedPaused, setFeedPaused] = useState(false);
  const [pausedFeed, setPausedFeed] = useState<RecentFirebaseEvent[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const sync = () => setSnapshot(getFirebaseMetricsSnapshot());
    sync();
    return subscribeToFirebaseMetrics(sync);
  }, []);

  const handleManualRefresh = () => {
    setSnapshot(getFirebaseMetricsSnapshot());
  };

  const handleTogglePause = () => {
    if (!feedPaused) {
      setPausedFeed(snapshot.recentEvents);
      setFeedPaused(true);
    } else {
      setFeedPaused(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Clipboard API unavailable; silently ignore
    }
  };

  const handleConfirmResetToday = () => {
    resetTodayFirebaseMetrics();
    setPausedFeed([]);
    setConfirmReset(false);
    setSnapshot(getFirebaseMetricsSnapshot());
  };

  const { today, history, activeListeners, totalEstimatedBytes, todayKey } = snapshot;
  const totalWritesAndUpdates = today.writes + today.updates;

  const readPct = getPercent(today.reads, SPARK_LIMITS.dailyReads);
  const writePct = getPercent(totalWritesAndUpdates, SPARK_LIMITS.dailyWrites);
  const deletePct = getPercent(today.deletes, SPARK_LIMITS.dailyDeletes);
  const storagePct = getPercent(totalEstimatedBytes, SPARK_LIMITS.storageBytes);

  const readColors = getBarColorClasses(readPct);
  const writeColors = getBarColorClasses(writePct);
  const deleteColors = getBarColorClasses(deletePct);
  const storageColors = getBarColorClasses(storagePct);

  const collectionRows = useMemo(() => {
    const names = new Set<string>([
      ...Object.keys(today.byCollection),
      ...Object.keys(snapshot.collectionBytes),
      ...activeListeners.map((l) => l.collection),
    ]);
    return Array.from(names)
      .map((name) => {
        const stats = today.byCollection[name] || {
          reads: 0,
          writes: 0,
          updates: 0,
          deletes: 0,
          cacheHits: 0,
          snapshots: 0,
          estimatedBytes: 0,
        };
        const bytes = snapshot.collectionBytes[name] ?? stats.estimatedBytes ?? 0;
        const listenerCount = activeListeners.filter((l) => l.collection === name).length;
        const totalOps = stats.reads + stats.writes + stats.updates + stats.deletes;
        return { name, ...stats, bytes, listenerCount, totalOps };
      })
      .sort((a, b) => b.totalOps - a.totalOps || b.bytes - a.bytes);
  }, [today.byCollection, snapshot.collectionBytes, activeListeners]);

  const maxHistoryOps = useMemo(() => {
    let max = 1;
    for (const day of history) {
      const total = day.reads + day.writes + day.updates + day.deletes;
      if (total > max) max = total;
    }
    return max;
  }, [history]);

  const displayedEvents = feedPaused ? pausedFeed : snapshot.recentEvents;

  const safeProjectInfo = [
    { key: 'projectId', label: 'معرّف المشروع (Project ID)', value: firebaseConfig.projectId },
    {
      key: 'databaseId',
      label: 'قاعدة البيانات (Database ID)',
      value: firebaseConfig.firestoreDatabaseId || '(default)',
    },
    { key: 'authDomain', label: 'نطاق المصادقة (Auth Domain)', value: firebaseConfig.authDomain },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/55 dark:bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-[calc(100vw-1rem)] sm:max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 sm:p-6 text-slate-900 dark:text-slate-100 animate-in zoom-in-95 duration-200 flex flex-col gap-4 max-h-[92vh]"
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                  استخدام فايربيس والخطة المجانية (Spark)
                </h3>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  تحديث فوري
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                مراقبة حقيقية لعمليات القراءة والكتابة والحذف واشتراكات الريل تايم — اليوم: {todayKey}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="تحديث القراءات"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-0.5">
          {/* Transparency Note */}
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/80 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/25 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              تقيس هذه الصفحة العمليات الفعلية التي ينفّذها <strong>هذا الجهاز فقط</strong> ويُحفظ سجلها محلياً بدون استهلاك أي قراءة أو كتابة إضافية من فايربيس. لمعرفة الاستهلاك الإجمالي لجميع أجهزة الفنيين معاً، راجع لوحة{' '}
              <span className="font-mono text-[11px] font-bold">Firebase Console</span> (يتجدد حد الخطة المجانية يومياً عند منتصف الليل بتوقيت المحيط الهادئ).
            </div>
          </div>

          {/* Safe Project Identifiers */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {safeProjectInfo.map((info) => (
              <div
                key={info.key}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {info.label}
                  </div>
                  <div
                    className="text-[11px] font-mono font-bold text-slate-800 dark:text-slate-200 truncate"
                    dir="ltr"
                    title={info.value}
                  >
                    {info.value}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(info.key, info.value)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                  title="نسخ"
                >
                  {copiedKey === info.key ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>

          {/* 4 Quota Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Reads */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>القراءة اليومية</span>
                </div>
                <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold tabular-nums ${readColors.badge}`}>
                  {readPct.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                  {formatNumber(today.reads)}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  / {formatNumber(SPARK_LIMITS.dailyReads)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${readColors.bar}`}
                  style={{ width: `${Math.max(readPct, today.reads > 0 ? 1.5 : 0)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>المتبقي: {formatNumber(Math.max(0, SPARK_LIMITS.dailyReads - today.reads))}</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  كاش: {formatNumber(today.cacheHits)}
                </span>
              </div>
            </div>

            {/* Writes & Updates */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <PenLine className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>الكتابة والتحديث</span>
                </div>
                <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold tabular-nums ${writeColors.badge}`}>
                  {writePct.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                  {formatNumber(totalWritesAndUpdates)}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  / {formatNumber(SPARK_LIMITS.dailyWrites)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${writeColors.bar}`}
                  style={{ width: `${Math.max(writePct, totalWritesAndUpdates > 0 ? 1.5 : 0)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>كتابة: {formatNumber(today.writes)}</span>
                <span>تحديث: {formatNumber(today.updates)}</span>
              </div>
            </div>

            {/* Deletes */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <span>الحذف اليومي</span>
                </div>
                <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold tabular-nums ${deleteColors.badge}`}>
                  {deletePct.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                  {formatNumber(today.deletes)}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  / {formatNumber(SPARK_LIMITS.dailyDeletes)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${deleteColors.bar}`}
                  style={{ width: `${Math.max(deletePct, today.deletes > 0 ? 1.5 : 0)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>المتبقي: {formatNumber(Math.max(0, SPARK_LIMITS.dailyDeletes - today.deletes))}</span>
                <span>لقطات حية: {formatNumber(today.snapshots)}</span>
              </div>
            </div>

            {/* Estimated Storage Footprint */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <HardDrive className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  <span>حجم البيانات (تقديري)</span>
                </div>
                <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold tabular-nums ${storageColors.badge}`}>
                  {storagePct < 0.01 && totalEstimatedBytes > 0 ? '<0.01' : storagePct.toFixed(2)}%
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums" dir="ltr">
                  {formatBytes(totalEstimatedBytes)}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums" dir="ltr">
                  / 1 GiB
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${storageColors.bar}`}
                  style={{ width: `${Math.max(storagePct, totalEstimatedBytes > 0 ? 1.5 : 0)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>اتصالات حية: {activeListeners.length}</span>
                <span>مجموعات: {collectionRows.length}</span>
              </div>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('collections')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'collections'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>المجموعات ({collectionRows.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('realtime')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'realtime'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span>الريل تايم ({activeListeners.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              <span>سجل الأيام ({history.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'feed'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5 shrink-0" />
              <span>أحدث العمليات ({snapshot.recentEvents.length})</span>
            </button>
          </div>

          {/* Tab Content */}
          {activeTab === 'collections' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-950/40">
              {collectionRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد عمليات مسجلة بعد في هذه الجلسة.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                        <th className="py-2.5 px-3">المجموعة</th>
                        <th className="py-2.5 px-2 text-center">قراءة</th>
                        <th className="py-2.5 px-2 text-center">كتابة/تحديث</th>
                        <th className="py-2.5 px-2 text-center">حذف</th>
                        <th className="py-2.5 px-2 text-center">كاش</th>
                        <th className="py-2.5 px-2 text-center">ريل تايم</th>
                        <th className="py-2.5 px-3 text-center">الحجم التقديري</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {collectionRows.map((row) => (
                        <tr
                          key={row.name}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-900/50 transition-colors"
                        >
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {getCollectionLabelAr(row.name)}
                              </span>
                              {row.listenerCount > 0 && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30"
                                  title="اتصال ريل تايم نشط"
                                >
                                  <Zap className="w-2.5 h-2.5" />
                                  {row.listenerCount}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400" dir="ltr">
                              {row.name}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-center font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                            {formatNumber(row.reads)}
                          </td>
                          <td className="py-2.5 px-2 text-center font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatNumber(row.writes + row.updates)}
                          </td>
                          <td className="py-2.5 px-2 text-center font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                            {formatNumber(row.deletes)}
                          </td>
                          <td className="py-2.5 px-2 text-center text-slate-600 dark:text-slate-400 tabular-nums">
                            {formatNumber(row.cacheHits)}
                          </td>
                          <td className="py-2.5 px-2 text-center text-indigo-600 dark:text-indigo-400 tabular-nums">
                            {formatNumber(row.snapshots)}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-[11px] text-slate-700 dark:text-slate-300 tabular-nums" dir="ltr">
                            {formatBytes(row.bytes)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'realtime' && (
            <div className="space-y-2.5">
              {activeListeners.length === 0 ? (
                <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد اشتراكات بث مباشر (onSnapshot) نشطة حالياً.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeListeners.map((listener) => (
                    <div
                      key={listener.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-col gap-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {getCollectionLabelAr(listener.collection)}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5" dir="ltr">
                            {listener.pathLabel}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 shrink-0">
                          {TARGET_TYPE_AR[listener.targetType]}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 text-center">
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <div className="text-[9px] text-slate-400">لقطات</div>
                          <div className="text-xs font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                            {listener.snapshotCount}
                          </div>
                        </div>
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <div className="text-[9px] text-slate-400">قراءات</div>
                          <div className="text-xs font-black text-blue-600 dark:text-blue-400 tabular-nums">
                            {listener.docsRead}
                          </div>
                        </div>
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <div className="text-[9px] text-slate-400">مستندات</div>
                          <div className="text-xs font-black text-slate-800 dark:text-slate-200 tabular-nums">
                            {listener.lastDocCount}
                          </div>
                        </div>
                        <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                          <div className="text-[9px] text-slate-400">الحجم</div>
                          <div className="text-[10px] font-bold text-slate-700 dark:text-slate-300 tabular-nums leading-4" dir="ltr">
                            {formatBytes(listener.estimatedBytes)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>بدأ: {formatTime(listener.startedAt)}</span>
                        <span>آخر تحديث: {formatTime(listener.lastEventAt)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'history' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-950/40">
              {history.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا يوجد سجل يومي محفوظ بعد.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                        <th className="py-2.5 px-3">التاريخ</th>
                        <th className="py-2.5 px-2 text-center">قراءة</th>
                        <th className="py-2.5 px-2 text-center">كتابة/تحديث</th>
                        <th className="py-2.5 px-2 text-center">حذف</th>
                        <th className="py-2.5 px-2 text-center">كاش</th>
                        <th className="py-2.5 px-3 w-36">المقارنة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {history.map((day) => {
                        const dayTotal = day.reads + day.writes + day.updates + day.deletes;
                        const relPct = Math.min(100, (dayTotal / maxHistoryOps) * 100);
                        const isToday = day.date === todayKey;
                        return (
                          <tr
                            key={day.date}
                            className={`transition-colors ${
                              isToday
                                ? 'bg-amber-50/50 dark:bg-amber-500/5'
                                : 'hover:bg-slate-50/80 dark:hover:bg-slate-900/50'
                            }`}
                          >
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">
                                  {day.date}
                                </span>
                                {isToday && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300">
                                    اليوم
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-center font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                              {formatNumber(day.reads)}
                            </td>
                            <td className="py-2.5 px-2 text-center font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {formatNumber(day.writes + day.updates)}
                            </td>
                            <td className="py-2.5 px-2 text-center font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                              {formatNumber(day.deletes)}
                            </td>
                            <td className="py-2.5 px-2 text-center text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatNumber(day.cacheHits)}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-blue-500"
                                  style={{ width: `${Math.max(relPct, dayTotal > 0 ? 4 : 0)}%` }}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'feed' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-950/40">
              <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <ListFilter className="w-3.5 h-3.5" />
                  <span>آخر {displayedEvents.length} عملية</span>
                  {feedPaused && (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300">
                      موقوف مؤقتاً
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    {feedPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    <span>{feedPaused ? 'استئناف' : 'إيقاف مؤقت'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearRecentFirebaseEvents();
                      setPausedFeed([]);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>مسح القائمة</span>
                  </button>
                </div>
              </div>

              {displayedEvents.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد عمليات معروضة حالياً.
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                  {displayedEvents.map((ev) => {
                    const meta = OP_TYPE_META[ev.type];
                    return (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${meta.className}`}>
                            {meta.label}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                              {getCollectionLabelAr(ev.collection)}
                              <span className="font-normal text-slate-500 dark:text-slate-400 mr-1.5">
                                · {ev.detail}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300">
                            ×{ev.count}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono" dir="ltr">
                            {formatTime(ev.timestamp)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Free-tier note */}
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 px-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>
              القراءة من الكاش المحلي لا تُخصم من حصة الخطة المجانية اليومية في فايربيس.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 border border-rose-200 dark:border-rose-500/30 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>تصفير عداد اليوم (المحلي)</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                تصفير عداد اليوم على هذا الجهاز فقط؟
              </span>
              <button
                type="button"
                onClick={handleConfirmResetToday}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer"
              >
                تأكيد التصفير
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 transition-colors cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
