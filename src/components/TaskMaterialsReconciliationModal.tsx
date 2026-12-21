import React, { useMemo, useState } from 'react';
import {
  MaintenanceTask,
  MaterialBillingType,
  TechnicianMaterialStock,
  WarehouseMaterialRequest,
} from '../types';
import { formatIQD, formatQuantity, getRequestItems } from '../utils/warehouse';
import {
  CheckCircle2,
  Package,
  RotateCcw,
  AlertCircle,
  X,
  Gift,
  Coins,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export interface ReconcileTaskMaterialsPayload {
  task: MaintenanceTask;
  requestItemUsages: Array<{
    requestId: string;
    itemIndex: number;
    usedQuantity: number;
  }>;
  extraStockActions: Array<{
    stockId: string;
    materialId: string;
    usedQuantity: number;
    returnQuantity: number;
    billingType: MaterialBillingType;
    totalAmountIqd: number;
  }>;
  note?: string;
}

interface Props {
  task: MaintenanceTask;
  pendingRequests: WarehouseMaterialRequest[];
  availableStocks: TechnicianMaterialStock[];
  onConfirm: (payload: ReconcileTaskMaterialsPayload) => Promise<void>;
  onClose: () => void;
}

interface ExtraDraft {
  usedQty: string;
  returnQty: string;
  billingType: MaterialBillingType;
  amountIqd: string;
}

export const TaskMaterialsReconciliationModal: React.FC<Props> = ({
  task,
  pendingRequests,
  availableStocks,
  onConfirm,
  onClose,
}) => {
  // Flatten all items from approved in_custody requests belonging to this task
  const reqRows = useMemo(() => {
    const rows: Array<{
      key: string;
      requestId: string;
      itemIndex: number;
      materialId?: string;
      materialName: string;
      unit: string;
      issuedQty: number;
      disbursementPrice: number;
    }> = [];

    pendingRequests.forEach((req) => {
      getRequestItems(req).forEach((it, idx) => {
        rows.push({
          key: `${req.id}::${idx}`,
          requestId: req.id,
          itemIndex: idx,
          materialId: it.materialId,
          materialName: it.materialName,
          unit: it.unit || 'قطعة',
          issuedQty: Math.max(0, Number(it.quantity) || 0),
          disbursementPrice: Math.max(0, Math.round(Number(it.disbursementPrice) || 0)),
        });
      });
    });
    return rows;
  }, [pendingRequests]);

  // Compute remaining quantity per materialId after reserving items already covered by reqRows
  const extraStocks = useMemo(() => {
    const reservedByMat = new Map<string, number>();
    reqRows.forEach((r) => {
      if (!r.materialId || r.materialId === 'custom_request') return;
      reservedByMat.set(
        r.materialId,
        Number(((reservedByMat.get(r.materialId) || 0) + r.issuedQty).toFixed(3))
      );
    });
    return availableStocks
      .map((st) => {
        const freeQty = Number(
          Math.max(0, (Number(st.quantity) || 0) - (reservedByMat.get(st.materialId) || 0)).toFixed(3)
        );
        return { stock: st, freeQty };
      })
      .filter((entry) => entry.freeQty > 0);
  }, [availableStocks, reqRows]);

  // Track entered usedQty per request row (default to full issuedQty so tech can adjust or press "إرجاع الكل")
  const [usedMap, setUsedMap] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    reqRows.forEach((r) => {
      init[r.key] = String(r.issuedQty);
    });
    return init;
  });

  const [showExtra, setShowExtra] = useState(reqRows.length === 0 && extraStocks.length > 0);
  const [extraDrafts, setExtraDrafts] = useState<Record<string, ExtraDraft>>({});
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getExtraDraft = (stockId: string): ExtraDraft =>
    extraDrafts[stockId] || { usedQty: '0', returnQty: '0', billingType: 'free', amountIqd: '' };

  const updateExtraDraft = (stockId: string, patch: Partial<ExtraDraft>) => {
    setError(null);
    setExtraDrafts((prev) => ({
      ...prev,
      [stockId]: { ...getExtraDraft(stockId), ...patch },
    }));
  };

  // Live totals
  const summary = useMemo(() => {
    let totalUsedCount = 0;
    let totalReturnQty = 0;
    let totalDebtIqd = 0;

    reqRows.forEach((r) => {
      const parsed = Number(usedMap[r.key]);
      const used = isNaN(parsed) ? 0 : Math.max(0, Math.min(r.issuedQty, parsed));
      const ret = Number(Math.max(0, r.issuedQty - used).toFixed(3));
      if (used > 0) totalUsedCount += 1;
      totalReturnQty = Number((totalReturnQty + ret).toFixed(3));
      if (r.disbursementPrice > 0 && r.issuedQty > 0 && used > 0) {
        const amt =
          used >= r.issuedQty - 0.0005
            ? r.disbursementPrice
            : Math.min(r.disbursementPrice, Math.round((r.disbursementPrice * used) / r.issuedQty));
        totalDebtIqd += amt;
      }
    });

    extraStocks.forEach(({ stock, freeQty }) => {
      const d = getExtraDraft(stock.id);
      const u = Math.max(0, Math.min(freeQty, Number(d.usedQty) || 0));
      const r = Math.max(0, Math.min(freeQty, Number(d.returnQty) || 0));
      if (u > 0) totalUsedCount += 1;
      totalReturnQty = Number((totalReturnQty + r).toFixed(3));
      if (u > 0 && d.billingType === 'paid') {
        totalDebtIqd += Math.max(0, Math.round(Number(d.amountIqd) || 0));
      }
    });

    return { totalUsedCount, totalReturnQty, totalDebtIqd };
  }, [reqRows, usedMap, extraStocks, extraDrafts]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const requestItemUsages: ReconcileTaskMaterialsPayload['requestItemUsages'] = [];
    for (const r of reqRows) {
      const raw = usedMap[r.key];
      const num = Number(raw);
      if (raw === '' || isNaN(num) || num < 0) {
        setError(`يرجى إدخال كمية مصروفة صحيحة للمادة "${r.materialName}".`);
        return;
      }
      if (num > r.issuedQty + 0.0005) {
        setError(
          `الكمية المصروفة للمادة "${r.materialName}" (${num}) أكبر من الكمية بعهدتك (${formatQuantity(r.issuedQty)} ${r.unit}).`
        );
        return;
      }
      requestItemUsages.push({
        requestId: r.requestId,
        itemIndex: r.itemIndex,
        usedQuantity: Number(Math.min(r.issuedQty, num).toFixed(3)),
      });
    }

    const extraStockActions: ReconcileTaskMaterialsPayload['extraStockActions'] = [];
    for (const { stock, freeQty } of extraStocks) {
      const d = getExtraDraft(stock.id);
      const usedQty = Math.max(0, Number(d.usedQty) || 0);
      const returnQty = Math.max(0, Number(d.returnQty) || 0);
      if (usedQty === 0 && returnQty === 0) continue;
      if (usedQty + returnQty > freeQty + 0.0005) {
        setError(
          `المجموع (${formatQuantity(usedQty + returnQty)}) للمادة "${stock.materialName}" يتجاوز المتاح بعهدتك (${formatQuantity(freeQty)} ${stock.unit}).`
        );
        return;
      }
      let amount = 0;
      if (usedQty > 0 && d.billingType === 'paid') {
        amount = Math.round(Number(d.amountIqd) || 0);
        if (amount <= 0) {
          setError(`يرجى إدخال مبلغ الصرف للمادة "${stock.materialName}" أو اختيار «مجاني».`);
          return;
        }
      }
      extraStockActions.push({
        stockId: stock.id,
        materialId: stock.materialId,
        usedQuantity: Number(usedQty.toFixed(3)),
        returnQuantity: Number(returnQty.toFixed(3)),
        billingType: d.billingType,
        totalAmountIqd: amount,
      });
    }

    if (requestItemUsages.length === 0 && extraStockActions.length === 0) {
      onClose();
      return;
    }

    try {
      setSubmitting(true);
      await onConfirm({
        task,
        requestItemUsages,
        extraStockActions,
        note: note.trim() || undefined,
      });
      onClose();
    } catch (err) {
      console.error('Failed to reconcile task materials:', err);
      setError(err instanceof Error ? err.message : 'تعذر تسجيل المصروف وإرجاع المواد للمخزن.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm"
      dir="rtl"
    >
      <form
        onSubmit={handleConfirm}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 sm:p-6 space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                ماذا تم صرفه للمهمة؟
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                المهمة <span className="font-mono font-bold" dir="ltr">{task.taskNumber}</span> — {task.subscriberName}.
                حدد الكمية المصروفة فعلياً، وأي كمية غير مستخدمة سيتم إرجاعها للمخزن تلقائياً.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            title="لاحقاً"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Task Requested Materials (in technician custody — free & paid) */}
        {reqRows.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <Package className="w-4 h-4 shrink-0" />
                <span>المواد المستلمة لهذه المهمة (في ذمتك حالياً — {reqRows.length}):</span>
              </h4>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<string, string> = {};
                    reqRows.forEach((r) => (next[r.key] = String(r.issuedQty)));
                    setUsedMap(next);
                    setError(null);
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 cursor-pointer"
                >
                  صُرِف الكل
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<string, string> = {};
                    reqRows.forEach((r) => (next[r.key] = '0'));
                    setUsedMap(next);
                    setError(null);
                  }}
                  className="px-2 py-1 rounded-lg bg-teal-50 dark:bg-teal-500/15 border border-teal-200 dark:border-teal-500/30 text-[10px] font-bold text-teal-800 dark:text-teal-300 hover:bg-teal-100 cursor-pointer"
                >
                  إرجاع الكل للمخزن
                </button>
              </div>
            </div>

            {reqRows.map((r) => {
              const rawUsed = usedMap[r.key] ?? '';
              const parsedUsed = Number(rawUsed);
              const safeUsed = isNaN(parsedUsed) ? 0 : Math.max(0, Math.min(r.issuedQty, parsedUsed));
              const returnQty = Number(Math.max(0, r.issuedQty - safeUsed).toFixed(3));
              const isFree = r.disbursementPrice === 0;
              const chargeAmt =
                !isFree && r.issuedQty > 0 && safeUsed > 0
                  ? safeUsed >= r.issuedQty - 0.0005
                    ? r.disbursementPrice
                    : Math.min(r.disbursementPrice, Math.round((r.disbursementPrice * safeUsed) / r.issuedQty))
                  : 0;

              return (
                <div
                  key={r.key}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                        {r.materialName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        الكمية بذمتك:{' '}
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          {formatQuantity(r.issuedQty)} {r.unit}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                        isFree
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                          : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                      }`}
                    >
                      {isFree ? <Gift className="w-3 h-3" /> : <Coins className="w-3 h-3" />}
                      <span>{isFree ? 'مجاني (يبقى بالذمة حتى الجرد)' : formatIQD(r.disbursementPrice)}</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-5">
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                        الكمية المصروفة فعلياً ({r.unit}):
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={r.issuedQty}
                        step="any"
                        dir="ltr"
                        value={rawUsed}
                        onChange={(e) => {
                          setError(null);
                          setUsedMap((prev) => ({ ...prev, [r.key]: e.target.value }));
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono font-black text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      />
                    </div>
                    <div className="sm:col-span-7 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setUsedMap((prev) => ({ ...prev, [r.key]: String(r.issuedQty) }));
                        }}
                        className="px-2.5 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-[11px] font-bold cursor-pointer"
                      >
                        صُرف الكل
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setUsedMap((prev) => ({ ...prev, [r.key]: '0' }));
                        }}
                        className="px-2.5 py-2 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>إرجاع الكل</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800 text-[11px] tabular-nums">
                    <span className="font-bold text-teal-700 dark:text-teal-300">
                      المُرجَع للمخزن:{' '}
                      <span className="font-black">
                        {formatQuantity(returnQty)} {r.unit}
                      </span>
                    </span>
                    {!isFree && (
                      <span className="font-bold text-amber-800 dark:text-amber-300">
                        المبلغ بعد الإرجاع:{' '}
                        <span className="font-black">{formatIQD(chargeAmt)}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Extra custody items not tied to this task's requests */}
        {extraStocks.length > 0 && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowExtra((v) => !v)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <span>
                مواد أخرى في عهدتك ({extraStocks.length}) — صرف للمهمة أو إرجاع للمخزن
              </span>
              {showExtra ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showExtra && (
              <div className="p-3 space-y-2.5 bg-white dark:bg-slate-900">
                {extraStocks.map(({ stock, freeQty }) => {
                  const d = getExtraDraft(stock.id);
                  const usedNum = Number(d.usedQty) || 0;
                  return (
                    <div
                      key={stock.id}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-900 dark:text-white">
                          {stock.materialName}
                        </span>
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                          متاح بعهدتك: {formatQuantity(freeQty)} {stock.unit}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                            المصروف للمهمة:
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={freeQty}
                            step="any"
                            dir="ltr"
                            value={d.usedQty}
                            onChange={(e) => updateExtraDraft(stock.id, { usedQty: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-teal-700 dark:text-teal-300 mb-0.5">
                            إرجاع للمخزن:
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={freeQty}
                            step="any"
                            dir="ltr"
                            value={d.returnQty}
                            onChange={(e) => updateExtraDraft(stock.id, { returnQty: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-500/40 text-xs font-mono font-bold text-teal-700 dark:text-teal-300"
                          />
                        </div>
                      </div>

                      {usedNum > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => updateExtraDraft(stock.id, { billingType: 'free', amountIqd: '0' })}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                              d.billingType === 'free'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            مجاني
                          </button>
                          <button
                            type="button"
                            onClick={() => updateExtraDraft(stock.id, { billingType: 'paid' })}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                              d.billingType === 'paid'
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            صرف بمبلغ
                          </button>
                          {d.billingType === 'paid' && (
                            <input
                              type="number"
                              min={1}
                              step="250"
                              dir="ltr"
                              value={d.amountIqd}
                              onChange={(e) => updateExtraDraft(stock.id, { amountIqd: e.target.value })}
                              placeholder="المبلغ د.ع"
                              className="flex-1 min-w-[110px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 text-xs font-mono font-bold text-amber-700 dark:text-amber-300"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Note */}
        <div>
          <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
            ملاحظة (اختياري):
          </label>
          <input
            type="text"
            maxLength={400}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="تفاصيل إضافية حول المصروف أو الإرجاع..."
            className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
          />
        </div>

        {/* Live Summary */}
        <div className="p-3 rounded-xl bg-teal-50/80 dark:bg-teal-950/25 border border-teal-200 dark:border-teal-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs font-bold tabular-nums">
          <span className="text-slate-800 dark:text-slate-200">
            بنود مصروفة: <span className="font-black text-emerald-700 dark:text-emerald-300">{summary.totalUsedCount}</span>
          </span>
          <span className="text-teal-800 dark:text-teal-300">
            إجمالي المُرجَع للمخزن: <span className="font-black">{formatQuantity(summary.totalReturnQty)}</span>
          </span>
          {summary.totalDebtIqd > 0 && (
            <span className="text-amber-800 dark:text-amber-300">
              على الذمة: <span className="font-black">{formatIQD(summary.totalDebtIqd)}</span>
            </span>
          )}
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
          >
            لاحقاً (تبقى بذمتي)
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm disabled:opacity-60 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{submitting ? 'جاري التنفيذ...' : 'تأكيد المصروف وإرجاع الباقي للمخزن'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
