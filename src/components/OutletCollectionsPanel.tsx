import React, { useMemo, useState } from 'react';
import {
  ACTIVATION_OUTLET_CHANNELS,
  ActivationChannel,
  ActivationOutletSettlement,
  ActivationRecord,
  User,
} from '../types';
import {
  activationPriceToIqd,
  buildOutletCollectionCliche,
  copyTextToClipboard,
  getEffectiveOutletStatus,
  getLocalDateKey,
  getOutletShortName,
  formatTimeOnlyArabic,
} from '../utils/activations';
import { formatIQD } from '../utils/warehouse';
import {
  Store,
  UserCheck,
  CheckCircle2,
  Copy,
  Check,
  HandCoins,
  History,
  X,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Wallet,
  Receipt,
  Phone,
  Settings2,
} from 'lucide-react';

interface Props {
  technicians: User[];
  activations: ActivationRecord[];
  outletSettlements: ActivationOutletSettlement[];
  selectedDateKey?: string;
  outletPhones?: Record<string, string>;
  onOpenWhatsAppSettings?: () => void;
  onCollectOutletToTechnician: (params: {
    activationIds: string[];
    technicianId: string;
    technicianName: string;
    outletChannel: ActivationChannel;
    outletPhone: string;
    records: ActivationRecord[];
  }) => Promise<{ taskId?: string; taskNumber?: string; collectionAmountIqd?: number } | void>;
  onSettleTechnicianOutletDebt: (params: {
    activationIds: string[];
    linkedTaskIds?: string[];
    technicianId: string;
    technicianName: string;
    outlets: string[];
    totalAmount: number;
    collectedAt?: string;
    note?: string;
  }) => Promise<ActivationOutletSettlement & { syncedTasksCount?: number }>;
  onFilterByOutlet?: (channel: ActivationChannel) => void;
}

interface OutletPendingBucket {
  channel: ActivationChannel;
  shortName: string;
  records: ActivationRecord[];
  totalAmount: number;
}

interface TechDebtBucket {
  technicianId: string;
  technicianName: string;
  records: ActivationRecord[];
  totalAmount: number;
  byOutlet: Array<{ channel: ActivationChannel; shortName: string; count: number; total: number }>;
  latestCollectedAt?: string;
}

const OUTLET_CARD_ACCENT: Record<string, string> = {
  'منفذ مكتبه شغف':
    'border-purple-200 dark:border-purple-500/30 bg-purple-50/40 dark:bg-purple-500/5',
  'منفذ اسواق حمودي':
    'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-500/5',
  'منفذ اسواق ابو نورس':
    'border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-500/5',
  'منفذ اسواق الخير':
    'border-teal-200 dark:border-teal-500/30 bg-teal-50/40 dark:bg-teal-500/5',
};

const OUTLET_ICON_ACCENT: Record<string, string> = {
  'منفذ مكتبه شغف':
    'bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300',
  'منفذ اسواق حمودي':
    'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
  'منفذ اسواق ابو نورس':
    'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300',
  'منفذ اسواق الخير':
    'bg-teal-100 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300',
};

function formatNumber(val: number): string {
  return Number(val || 0).toLocaleString('en-US');
}

function formatDateTimeArabic(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return `${d.toLocaleDateString()} ${formatTimeOnlyArabic(iso)}`;
  }
}

export const OutletCollectionsPanel: React.FC<Props> = ({
  technicians,
  activations,
  outletSettlements,
  selectedDateKey,
  outletPhones = {},
  onOpenWhatsAppSettings,
  onCollectOutletToTechnician,
  onSettleTechnicianOutletDebt,
  onFilterByOutlet,
}) => {
  // Collect modal state
  const [collectModalChannel, setCollectModalChannel] = useState<ActivationChannel | null>(null);
  const [selectedTechId, setSelectedTechId] = useState<string>('');
  const [collecting, setCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Feedback banners after collect / settle
  const [lastCollectedNotice, setLastCollectedNotice] = useState<{
    outletName: string;
    techName: string;
    amount: number;
    count: number;
    cliche: string;
    taskNumber?: string;
    collectionAmountIqd?: number;
  } | null>(null);

  const [lastSettledNotice, setLastSettledNotice] = useState<
    (ActivationOutletSettlement & { syncedTasksCount?: number }) | null
  >(null);

  // Inline settlement confirm state
  const [confirmSettleTechId, setConfirmSettleTechId] = useState<string | null>(null);
  const [settleNote, setSettleNote] = useState('');
  const [settlingTechId, setSettlingTechId] = useState<string | null>(null);
  const [settleError, setSettleError] = useState<string | null>(null);

  // History toggle
  const [showSettlementHistory, setShowSettlementHistory] = useState(false);

  // Compute pending balances for all 4 outlets (across ALL days)
  const outletBuckets = useMemo<OutletPendingBucket[]>(() => {
    return ACTIVATION_OUTLET_CHANNELS.map((channel) => {
      const records = activations.filter(
        (rec) => rec.channel === channel && getEffectiveOutletStatus(rec) === 'pending_outlet'
      );
      const totalAmount = records.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
      return {
        channel,
        shortName: getOutletShortName(channel),
        records,
        totalAmount,
      };
    });
  }, [activations]);

  // Compute outlet amounts currently on technician custody/debt
  const techDebtBuckets = useMemo<TechDebtBucket[]>(() => {
    const map = new Map<string, TechDebtBucket>();
    activations.forEach((rec) => {
      if (getEffectiveOutletStatus(rec) !== 'with_technician') return;
      const techId = rec.outletCollectorTechId || rec.deliveryTechnicianId || 'unknown';
      const techName = rec.outletCollectorTechName || rec.deliveryTechnicianName || 'فني غير محدد';
      const effectiveCollectedAt = rec.outletCollectedAt || rec.createdAt || undefined;
      let bucket = map.get(techId);
      if (!bucket) {
        bucket = {
          technicianId: techId,
          technicianName: techName,
          records: [],
          totalAmount: 0,
          byOutlet: [],
          latestCollectedAt: effectiveCollectedAt,
        };
        map.set(techId, bucket);
      }
      bucket.records.push(rec);
      bucket.totalAmount += Number(rec.price) || 0;
      if (
        effectiveCollectedAt &&
        (!bucket.latestCollectedAt || effectiveCollectedAt > bucket.latestCollectedAt)
      ) {
        bucket.latestCollectedAt = effectiveCollectedAt;
      }
    });

    map.forEach((bucket) => {
      const outletMap = new Map<ActivationChannel, { count: number; total: number }>();
      bucket.records.forEach((r) => {
        const entry = outletMap.get(r.channel) || { count: 0, total: 0 };
        entry.count += 1;
        entry.total += Number(r.price) || 0;
        outletMap.set(r.channel, entry);
      });
      bucket.byOutlet = Array.from(outletMap.entries()).map(([channel, info]) => ({
        channel,
        shortName: getOutletShortName(channel),
        count: info.count,
        total: info.total,
      }));
    });

    return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
  }, [activations]);

  const totalPendingAtOutlets = useMemo(
    () => outletBuckets.reduce((s, b) => s + b.totalAmount, 0),
    [outletBuckets]
  );

  const totalWithTechnicians = useMemo(
    () => techDebtBuckets.reduce((s, b) => s + b.totalAmount, 0),
    [techDebtBuckets]
  );

  const todayDateKey = getLocalDateKey(new Date());
  const activeDateKey = selectedDateKey || todayDateKey;
  const isViewingToday = activeDateKey === todayDateKey;

  const daySettlements = useMemo(
    () => outletSettlements.filter((item) => getLocalDateKey(item.settledAt) === activeDateKey),
    [outletSettlements, activeDateKey]
  );

  const totalSettledAmount = useMemo(
    () => daySettlements.reduce((s, item) => s + (Number(item.totalAmount) || 0), 0),
    [daySettlements]
  );

  const activeModalBucket = useMemo(() => {
    if (!collectModalChannel) return null;
    return outletBuckets.find((b) => b.channel === collectModalChannel) || null;
  }, [collectModalChannel, outletBuckets]);

  const selectedTech = useMemo(
    () => technicians.find((t) => t.id === selectedTechId) || null,
    [technicians, selectedTechId]
  );

  const liveClicheText = selectedTech
    ? buildOutletCollectionCliche(selectedTech.fullName)
    : '';

  const handleCopy = (text: string, key: string) => {
    copyTextToClipboard(text);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const openCollectModal = (channel: ActivationChannel) => {
    setCollectModalChannel(channel);
    setSelectedTechId('');
    setCollectError(null);
  };

  const closeCollectModal = () => {
    if (collecting) return;
    setCollectModalChannel(null);
    setSelectedTechId('');
    setCollectError(null);
  };

  const handleConfirmCollect = async () => {
    if (!activeModalBucket || activeModalBucket.records.length === 0) {
      setCollectError('لا توجد مبالغ معلقة في هذا المنفذ.');
      return;
    }
    if (!selectedTech) {
      setCollectError('يرجى اختيار الفني أولاً.');
      return;
    }

    const configuredOutletPhone = (outletPhones[activeModalBucket.channel] || '').trim();
    try {
      setCollecting(true);
      setCollectError(null);
      const res = await onCollectOutletToTechnician({
        activationIds: activeModalBucket.records.map((r) => r.id),
        technicianId: selectedTech.id,
        technicianName: selectedTech.fullName,
        outletChannel: activeModalBucket.channel,
        outletPhone: configuredOutletPhone,
        records: activeModalBucket.records,
      });

      const cliche = buildOutletCollectionCliche(selectedTech.fullName);
      setLastCollectedNotice({
        outletName: activeModalBucket.channel,
        techName: selectedTech.fullName,
        amount: activeModalBucket.totalAmount,
        count: activeModalBucket.records.length,
        cliche,
        taskNumber: res?.taskNumber,
        collectionAmountIqd: res?.collectionAmountIqd,
      });
      setLastSettledNotice(null);
      setCollectModalChannel(null);
      setSelectedTechId('');
    } catch (err) {
      console.error('Failed to collect outlet activations:', err);
      setCollectError(
        err instanceof Error ? err.message : 'تعذر تحويل المبلغ إلى ذمة الفني، حاول مرة أخرى.'
      );
    } finally {
      setCollecting(false);
    }
  };

  const handleConfirmSettle = async (bucket: TechDebtBucket) => {
    try {
      setSettlingTechId(bucket.technicianId);
      setSettleError(null);
      const linkedTaskIds = Array.from(
        new Set(
          bucket.records
            .map((r) => (r.outletCollectionTaskId || '').trim())
            .filter(Boolean)
        )
      );
      const settlement = await onSettleTechnicianOutletDebt({
        activationIds: bucket.records.map((r) => r.id),
        linkedTaskIds,
        technicianId: bucket.technicianId,
        technicianName: bucket.technicianName,
        outlets: bucket.byOutlet.map((o) => o.channel),
        totalAmount: bucket.totalAmount,
        collectedAt: bucket.latestCollectedAt,
        note: settleNote.trim() || undefined,
      });
      setLastSettledNotice(settlement);
      setLastCollectedNotice(null);
      setConfirmSettleTechId(null);
      setSettleNote('');
      setShowSettlementHistory(true);
    } catch (err) {
      console.error('Failed to settle technician outlet debt:', err);
      setSettleError(
        err instanceof Error ? err.message : 'تعذر تصفير ذمة الفني، حاول مرة أخرى.'
      );
    } finally {
      setSettlingTechId(null);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm dark:shadow-none">
      {/* Header & Totals Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30 flex items-center justify-center shrink-0">
            <HandCoins className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              صندوق المنافذ وتحصيل الوصولات
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              تجميع مبالغ المنافذ والدلفري وتحويلها على ذمة الفني لحين تصفيره
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold tabular-nums">
          <span className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
            عند المنافذ: {formatNumber(totalPendingAtOutlets)}
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-500/30">
            بذمة الفنيين: {formatNumber(totalWithTechnicians)}
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
            {isViewingToday ? 'مُصفّى اليوم:' : `مُصفّى ${activeDateKey}:`} {formatNumber(totalSettledAmount)}
          </span>
        </div>
      </div>

      {/* Post-Collection Copy-Ready Cliché Banner */}
      {lastCollectedNotice && (
        <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-500/10 border border-violet-300 dark:border-violet-500/35 space-y-2 animate-in fade-in">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-violet-900 dark:text-violet-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-violet-600 dark:text-violet-400" />
              <span>
                تم تحويل {formatNumber(lastCollectedNotice.amount)} ({lastCollectedNotice.count} وصل) من{' '}
                {lastCollectedNotice.outletName} إلى ذمة الفني {lastCollectedNotice.techName}
                {lastCollectedNotice.taskNumber ? (
                  <>
                    {' '}· وتم إنشاء مهمة{' '}
                    <span className="font-mono" dir="ltr">
                      {lastCollectedNotice.taskNumber}
                    </span>
                    {lastCollectedNotice.collectionAmountIqd
                      ? ` بمبلغ تحصيل ${formatIQD(lastCollectedNotice.collectionAmountIqd)}`
                      : ''}
                  </>
                ) : null}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLastCollectedNotice(null)}
              className="p-1 text-violet-600/70 hover:text-violet-900 dark:text-violet-300 cursor-pointer"
              title="إخفاء"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-500/30">
            <p className="flex-1 text-xs sm:text-sm font-bold text-slate-900 dark:text-white select-all">
              {lastCollectedNotice.cliche}
            </p>
            <button
              type="button"
              onClick={() => handleCopy(lastCollectedNotice.cliche, 'post-collect-cliche')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
            >
              {copiedKey === 'post-collect-cliche' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ الكليشة</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Post-Settlement Total Summary Banner */}
      {lastSettledNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/35 flex items-start justify-between gap-2 animate-in fade-in">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                تم تصفير ذمة الفني ({lastSettledNotice.technicianName}) بنجاح
              </span>
            </div>
            <div className="text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
              المجموع المُصفّى: <span className="text-base font-black">{formatNumber(lastSettledNotice.totalAmount)}</span>{' '}
              <span className="font-normal text-emerald-700 dark:text-emerald-400">
                ({lastSettledNotice.recordsCount} وصل — {lastSettledNotice.outlets.join('، ')})
              </span>
              {lastSettledNotice.syncedTasksCount && lastSettledNotice.syncedTasksCount > 0 ? (
                <span className="block text-[11px] font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  تم تصفير ({lastSettledNotice.syncedTasksCount}) مهمة مرتبطة في ذمة المخزن تلقائياً.
                </span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastSettledNotice(null)}
            className="p-1 text-emerald-700/70 hover:text-emerald-900 dark:text-emerald-300 cursor-pointer"
            title="إخفاء"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 Outlet Pending Balance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {outletBuckets.map((bucket) => {
          const hasPending = bucket.totalAmount > 0;
          return (
            <div
              key={bucket.channel}
              className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                OUTLET_CARD_ACCENT[bucket.channel] ||
                'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      OUTLET_ICON_ACCENT[bucket.channel] ||
                      'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Store className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                      {bucket.shortName}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {bucket.channel}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                  {bucket.records.length} وصل
                </span>
              </div>

              <div>
                <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  المبلغ المتجمع عند المنفذ
                </div>
                <div
                  className={`text-2xl font-black tabular-nums mt-0.5 ${
                    hasPending
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-400 dark:text-slate-600'
                  }`}
                >
                  {formatNumber(bucket.totalAmount)}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!hasPending}
                  onClick={() => openCollectModal(bucket.channel)}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-black transition-all ${
                    hasPending
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm cursor-pointer'
                      : 'bg-slate-200/70 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <HandCoins className="w-3.5 h-3.5 shrink-0" />
                  <span>تحصيل</span>
                </button>
                {onFilterByOutlet && (
                  <button
                    type="button"
                    onClick={() => onFilterByOutlet(bucket.channel)}
                    className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-400 transition-colors cursor-pointer"
                    title={`عرض تفعيلات ${bucket.channel}`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Amounts Currently on Technician Custody / Debt */}
      {techDebtBuckets.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs sm:text-sm font-black text-violet-800 dark:text-violet-300 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>مبالغ الوصولات على ذمة الفنيين ({techDebtBuckets.length})</span>
            </h4>
            <span className="text-xs font-black text-violet-700 dark:text-violet-300 tabular-nums">
              الإجمالي: {formatNumber(totalWithTechnicians)}
            </span>
          </div>

          {settleError && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{settleError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {techDebtBuckets.map((bucket) => {
              const cliche = buildOutletCollectionCliche(bucket.technicianName);
              const isConfirming = confirmSettleTechId === bucket.technicianId;
              const isSettling = settlingTechId === bucket.technicianId;

              return (
                <div
                  key={bucket.technicianId}
                  className="rounded-2xl border border-violet-200 dark:border-violet-500/35 bg-violet-50/50 dark:bg-violet-500/10 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-black text-slate-900 dark:text-white">
                        <UserCheck className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                        <span className="truncate">{bucket.technicianName}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {bucket.records.length} وصل · آخر تحصيل:{' '}
                        {formatDateTimeArabic(bucket.latestCollectedAt)}
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="text-[10px] font-bold text-violet-700 dark:text-violet-300">
                        الذمة
                      </div>
                      <div className="text-xl font-black text-violet-800 dark:text-violet-200 tabular-nums">
                        {formatNumber(bucket.totalAmount)}
                      </div>
                    </div>
                  </div>

                  {/* Per-outlet breakdown pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {bucket.byOutlet.map((o) => (
                      <span
                        key={o.channel}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-violet-200/80 dark:border-violet-500/25 text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums"
                      >
                        <span>{o.shortName}:</span>
                        <span className="text-violet-700 dark:text-violet-300 font-black">
                          {formatNumber(o.total)}
                        </span>
                        <span className="text-slate-400">({o.count})</span>
                      </span>
                    ))}
                  </div>

                  {/* Actions / Inline Settle Confirm */}
                  {!isConfirming ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmSettleTechId(bucket.technicianId);
                          setSettleNote('');
                          setSettleError(null);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-colors cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>تصفير الذمة ({formatNumber(bucket.totalAmount)})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(cliche, `tech-cliche-${bucket.technicianId}`)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-500/30 text-violet-700 dark:text-violet-300 text-xs font-bold hover:bg-violet-100 dark:hover:bg-violet-500/20 transition-colors cursor-pointer"
                        title="نسخ كليشة الإرسال"
                      >
                        {copiedKey === `tech-cliche-${bucket.technicianId}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>تم النسخ</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>الكليشة</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-500/40 space-y-2">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        تأكيد استلام وتصفير مبلغ{' '}
                        <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatNumber(bucket.totalAmount)}
                        </span>{' '}
                        من الفني {bucket.technicianName}؟
                      </div>
                      <input
                        type="text"
                        value={settleNote}
                        onChange={(e) => setSettleNote(e.target.value)}
                        placeholder="ملاحظة اختيارية..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isSettling}
                          onClick={() => handleConfirmSettle(bucket)}
                          className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black transition-colors cursor-pointer"
                        >
                          {isSettling ? 'جاري التصفير...' : 'تأكيد التصفير'}
                        </button>
                        <button
                          type="button"
                          disabled={isSettling}
                          onClick={() => {
                            setConfirmSettleTechId(null);
                            setSettleNote('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Settled Totals History Toggle & Table */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setShowSettlementHistory((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-950/60 dark:hover:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 text-xs font-black text-slate-800 dark:text-slate-200">
            <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              سجل التصفيات والمجموع {isViewingToday ? 'لليوم' : `ليوم ${activeDateKey}`} ({daySettlements.length})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-[11px] font-black tabular-nums">
              {isViewingToday ? 'مجموع اليوم:' : 'مجموع هذا اليوم:'} {formatNumber(totalSettledAmount)}
            </span>
            {showSettlementHistory ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </div>
        </button>

        {showSettlementHistory && (
          <div className="mt-2.5 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-950/40">
            {daySettlements.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {isViewingToday
                  ? 'لا توجد عمليات تصفير مسجلة اليوم بعد (يُصفَّر السجل تلقائياً مع بداية كل يوم جديد).'
                  : `لا توجد عمليات تصفير مسجلة ليوم ${activeDateKey}.`}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      <th className="py-2 px-3">الفني</th>
                      <th className="py-2 px-3">المنافذ</th>
                      <th className="py-2 px-2 text-center">الوصولات</th>
                      <th className="py-2 px-2 text-center">المبلغ المُصفّى</th>
                      <th className="py-2 px-3">تاريخ التصفير</th>
                      <th className="py-2 px-3">بواسطة</th>
                      <th className="py-2 px-3">ملاحظة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {daySettlements.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                      >
                        <td className="py-2 px-3 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {item.technicianName}
                        </td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                          {item.outlets.map((o) => getOutletShortName(o as ActivationChannel)).join('، ')}
                        </td>
                        <td className="py-2 px-2 text-center font-bold tabular-nums text-slate-600 dark:text-slate-300">
                          {item.recordsCount}
                        </td>
                        <td className="py-2 px-2 text-center whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-black tabular-nums">
                            {formatNumber(item.totalAmount)}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatDateTimeArabic(item.settledAt)}
                        </td>
                        <td className="py-2 px-3 text-[11px] font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {item.settledBy || '—'}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-500 dark:text-slate-400 max-w-[180px] truncate">
                          {item.note || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-emerald-50/70 dark:bg-emerald-500/10 border-t border-emerald-200 dark:border-emerald-500/30 text-xs font-black">
                      <td className="py-2.5 px-3 text-emerald-900 dark:text-emerald-200" colSpan={2}>
                        {isViewingToday ? 'مجموع تصفيات اليوم' : `مجموع تصفيات ${activeDateKey}`}
                      </td>
                      <td className="py-2.5 px-2 text-center tabular-nums text-emerald-800 dark:text-emerald-300">
                        {daySettlements.reduce((s, i) => s + (Number(i.recordsCount) || 0), 0)}
                      </td>
                      <td className="py-2.5 px-2 text-center tabular-nums text-emerald-800 dark:text-emerald-200 text-sm">
                        {formatNumber(totalSettledAmount)}
                      </td>
                      <td colSpan={3} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collect Outlet Modal: Select Technician + Copy-Ready Cliché */}
      {collectModalChannel && activeModalBucket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/55 dark:bg-slate-950/85 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 sm:p-5 text-slate-900 dark:text-slate-100 space-y-4 animate-in zoom-in-95 duration-150"
            dir="rtl"
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                  <HandCoins className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                    تحصيل مبلغ {activeModalBucket.shortName}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {activeModalBucket.channel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCollectModal}
                className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Amount Summary */}
            <div className="space-y-2">
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    المبلغ الإجمالي المطلوب تحصيله
                  </div>
                  <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatNumber(activeModalBucket.totalAmount)}
                  </div>
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 tabular-nums mt-0.5">
                    مبلغ التحصيل في المهمة:{' '}
                    {formatIQD(
                      activeModalBucket.records.reduce(
                        (s, r) => s + activationPriceToIqd(r.price),
                        0
                      )
                    )}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                  {activeModalBucket.records.length} وصل
                </span>
              </div>

              {(() => {
                const configuredPhone = (outletPhones[activeModalBucket.channel] || '').trim();
                return configuredPhone ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 text-[11px] font-bold text-indigo-800 dark:text-indigo-200">
                    <span className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span>سيتم إنشاء مهمة للفني باسم المنفذ ورقم الهاتف:</span>
                    </span>
                    <span className="font-mono font-black" dir="ltr">
                      {configuredPhone}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                    <span>لم يُحدد رقم هاتف لهذا المنفذ بعد من الإعدادات.</span>
                    {onOpenWhatsAppSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          closeCollectModal();
                          onOpenWhatsAppSettings();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-black shrink-0 cursor-pointer"
                      >
                        <Settings2 className="w-3 h-3" />
                        <span>الإعدادات</span>
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Technician Select */}
            <div className="space-y-1.5">
              <label className="block text-xs font-black text-slate-700 dark:text-slate-300">
                اختر الفني المرسل للاستلام <span className="text-rose-500">*</span>
              </label>
              <select
                value={selectedTechId}
                onChange={(e) => {
                  setSelectedTechId(e.target.value);
                  setCollectError(null);
                }}
                className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                <option value="">— اختر الفني —</option>
                {technicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.fullName}
                  </option>
                ))}
              </select>
            </div>

            {/* Copy-Ready Cliché Box (shown immediately once technician is picked) */}
            {selectedTech && (
              <div className="p-3 rounded-xl bg-violet-50 dark:bg-violet-500/10 border border-violet-300 dark:border-violet-500/35 space-y-2 animate-in fade-in">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-violet-800 dark:text-violet-300">
                    كليشة جاهزة للنسخ:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(liveClicheText, 'modal-cliche')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    {copiedKey === 'modal-cliche' ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>تم النسخ</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>نسخ الكليشة</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-500/30 text-xs sm:text-sm font-bold text-slate-900 dark:text-white select-all leading-relaxed">
                  {liveClicheText}
                </p>
              </div>
            )}

            {collectError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{collectError}</span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={collecting || !selectedTech}
                onClick={handleConfirmCollect}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-black transition-colors cursor-pointer"
              >
                {collecting ? 'جاري التحويل...' : 'تأكيد التحصيل وتحويل على ذمة الفني'}
              </button>
              <button
                type="button"
                disabled={collecting}
                onClick={closeCollectModal}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
