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
  Check,
  Minus,
  Plus,
  ShieldAlert,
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
  mandatory?: boolean;
  onConfirm: (payload: ReconcileTaskMaterialsPayload) => Promise<void>;
  onClose: () => void;
}

interface ExtraSelection {
  selected: boolean;
  usedQty: number;
  billingType: MaterialBillingType;
  amountIqd: string;
}

export const TaskMaterialsReconciliationModal: React.FC<Props> = ({
  task,
  pendingRequests,
  availableStocks,
  mandatory = false,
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

  // All other materials currently held in technician custody (not already covered by reqRows)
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

  // Selection map for task-requested items (true = consumed full issuedQty, false = unspent / stays in custody)
  const [reqSelectedMap, setReqSelectedMap] = useState<Record<string, boolean>>({});
  // Selection map for general custody items (no manual quantity text input — tap to select + choose price)
  const [extraSelections, setExtraSelections] = useState<Record<string, ExtraSelection>>({});
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getExtraSelection = (stock: TechnicianMaterialStock): ExtraSelection =>
    extraSelections[stock.id] || {
      selected: false,
      usedQty: 1,
      billingType: (stock.unitPrice || 0) > 0 ? 'paid' : 'free',
      amountIqd: (stock.unitPrice || 0) > 0 ? String(Math.round(stock.unitPrice)) : '',
    };

  const toggleExtraStock = (stock: TechnicianMaterialStock, freeQty: number) => {
    setError(null);
    const current = getExtraSelection(stock);
    const nextSelected = !current.selected;
    const defaultQty = Math.min(freeQty, current.usedQty > 0 ? current.usedQty : 1);
    const defaultPrice =
      current.amountIqd.trim() !== ''
        ? current.amountIqd
        : (stock.unitPrice || 0) > 0
        ? String(Math.round(stock.unitPrice * defaultQty))
        : '';

    setExtraSelections((prev) => ({
      ...prev,
      [stock.id]: {
        ...current,
        selected: nextSelected,
        usedQty: defaultQty,
        amountIqd: defaultPrice,
      },
    }));
  };

  const updateExtraSelection = (
    stock: TechnicianMaterialStock,
    patch: Partial<ExtraSelection>
  ) => {
    setError(null);
    setExtraSelections((prev) => ({
      ...prev,
      [stock.id]: {
        ...getExtraSelection(stock),
        ...patch,
      },
    }));
  };

  const stepExtraQty = (stock: TechnicianMaterialStock, freeQty: number, delta: number) => {
    const current = getExtraSelection(stock);
    const nextQty = Number(Math.max(1, Math.min(freeQty, current.usedQty + delta)).toFixed(3));
    const unitPrice = Number(stock.unitPrice) || 0;
    const patch: Partial<ExtraSelection> = { usedQty: nextQty };
    if (current.billingType === 'paid' && unitPrice > 0) {
      patch.amountIqd = String(Math.round(unitPrice * nextQty));
    }
    updateExtraSelection(stock, patch);
  };

  const handleSelectNone = () => {
    setError(null);
    const clearedReq: Record<string, boolean> = {};
    reqRows.forEach((r) => (clearedReq[r.key] = false));
    setReqSelectedMap(clearedReq);
    setExtraSelections({});
  };

  const handleSelectAllReq = () => {
    setError(null);
    const allReq: Record<string, boolean> = {};
    reqRows.forEach((r) => (allReq[r.key] = true));
    setReqSelectedMap(allReq);
  };

  // Live totals
  const summary = useMemo(() => {
    let totalSelectedItems = 0;
    let totalStayInCustodyCount = 0;
    let totalDebtIqd = 0;

    reqRows.forEach((r) => {
      const isUsed = !!reqSelectedMap[r.key];
      if (isUsed) {
        totalSelectedItems += 1;
        totalDebtIqd += r.disbursementPrice;
      } else {
        totalStayInCustodyCount += 1;
      }
    });

    extraStocks.forEach(({ stock }) => {
      const sel = extraSelections[stock.id];
      if (sel?.selected) {
        totalSelectedItems += 1;
        if (sel.billingType === 'paid') {
          totalDebtIqd += Math.max(0, Math.round(Number(sel.amountIqd) || 0));
        }
      } else {
        totalStayInCustodyCount += 1;
      }
    });

    return { totalSelectedItems, totalStayInCustodyCount, totalDebtIqd };
  }, [reqRows, reqSelectedMap, extraStocks, extraSelections]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const requestItemUsages: ReconcileTaskMaterialsPayload['requestItemUsages'] = reqRows.map(
      (r) => ({
        requestId: r.requestId,
        itemIndex: r.itemIndex,
        usedQuantity: reqSelectedMap[r.key] ? r.issuedQty : 0,
      })
    );

    const extraStockActions: ReconcileTaskMaterialsPayload['extraStockActions'] = [];
    for (const { stock, freeQty } of extraStocks) {
      const sel = extraSelections[stock.id];
      if (!sel || !sel.selected) continue;

      const qty = Number(Math.max(0.001, Math.min(freeQty, sel.usedQty)).toFixed(3));
      let amount = 0;
      if (sel.billingType === 'paid') {
        amount = Math.round(Number(sel.amountIqd) || 0);
        if (amount <= 0) {
          setError(`يرجى تحديد سعر الغرض "${stock.materialName}" أو اختيار «مجاني».`);
          return;
        }
      }

      extraStockActions.push({
        stockId: stock.id,
        materialId: stock.materialId,
        usedQuantity: qty,
        returnQuantity: 0,
        billingType: sel.billingType,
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
      setError(err instanceof Error ? err.message : 'تعذر تسجيل مصروفات المهمة.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/75 backdrop-blur-sm"
      dir="rtl"
    >
      <form
        onSubmit={handleConfirm}
        className="w-full max-w-2xl max-h-[94dvh] flex flex-col overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-2xl shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-slate-50/80 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                تحديد مصروفات المهمة (من عهدتك)
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400">
                المهمة <span className="font-mono font-bold" dir="ltr">{task.taskNumber}</span> — {task.subscriberName}
              </p>
            </div>
          </div>
          {!mandatory && (
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {mandatory && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/35 text-[11px] sm:text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2 font-medium">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                يرجى اختيار الأغراض التي تم صرفها للمهمة وتحديد سعرها (مجاني أو بمبلغ). أي غرض لا تختاره يبقى مسجلاً بذمتك لحين إرجاعه للمخزن وتصفير الذمة.
              </span>
            </div>
          )}

          {/* Quick global buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {reqRows.length > 0 && (
              <button
                type="button"
                onClick={handleSelectAllReq}
                className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/30 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 cursor-pointer"
              >
                تم صرف طلبات المهمة كلها
              </button>
            )}
            <button
              type="button"
              onClick={handleSelectNone}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-300 cursor-pointer inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>لم يُصرف أي غرض</span>
            </button>
          </div>

          {/* 1. Task Requested Materials (in technician custody) */}
          {reqRows.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <Package className="w-4 h-4 shrink-0" />
                <span>المواد المطلوبة لهذه المهمة ({reqRows.length}):</span>
              </h4>

              <div className="space-y-2">
                {reqRows.map((r) => {
                  const isUsed = !!reqSelectedMap[r.key];
                  const isFree = r.disbursementPrice === 0;

                  return (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => {
                        setError(null);
                        setReqSelectedMap((prev) => ({ ...prev, [r.key]: !prev[r.key] }));
                      }}
                      className={`w-full text-right p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isUsed
                          ? 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-500/60 ring-1 ring-emerald-300/60 dark:ring-emerald-500/30'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                            isUsed
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {isUsed && <Check className="w-4 h-4 stroke-[3]" />}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                            {r.materialName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            الكمية: <strong className="text-slate-700 dark:text-slate-200">{formatQuantity(r.issuedQty)} {r.unit}</strong>
                            {' · '}
                            {isUsed ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold">تم صرفه للمهمة</span>
                            ) : (
                              <span className="text-amber-700 dark:text-amber-400 font-semibold">يبقى بذمتك لحين الإرجاع</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 ${
                          isFree
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                            : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                        }`}
                      >
                        {isFree ? <Gift className="w-3 h-3" /> : <Coins className="w-3 h-3" />}
                        <span>{isFree ? 'مجاني' : formatIQD(r.disbursementPrice)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. All Other Materials Currently in Technician Custody (always visible, tap to select + choose price) */}
          {extraStocks.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-black text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                <Package className="w-4 h-4 shrink-0" />
                <span>المواد الموجودة بحوزتك ({extraStocks.length}) — اضغط لاختيار المصروف:</span>
              </h4>

              <div className="space-y-2">
                {extraStocks.map(({ stock, freeQty }) => {
                  const sel = getExtraSelection(stock);
                  const isSelected = sel.selected;

                  return (
                    <div
                      key={stock.id}
                      className={`rounded-xl border transition-all overflow-hidden ${
                        isSelected
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-400 dark:border-indigo-500/60 ring-1 ring-indigo-300/60 dark:ring-indigo-500/30'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleExtraStock(stock, freeQty)}
                        className="w-full text-right p-3.5 flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                              {stock.materialName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              المتوفر بحوزتك:{' '}
                              <strong className="text-slate-700 dark:text-slate-200">
                                {formatQuantity(freeQty)} {stock.unit}
                              </strong>
                            </div>
                          </div>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border shrink-0 ${
                            isSelected
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {isSelected ? 'مُختار' : 'اختيار'}
                        </span>
                      </button>

                      {/* Price & optional +/- stepper (NO number typing required for quantity!) */}
                      {isSelected && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-indigo-200/70 dark:border-indigo-500/25 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateExtraSelection(stock, { billingType: 'free', amountIqd: '0' })
                                }
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                                  sel.billingType === 'free'
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                                }`}
                              >
                                <Gift className="w-3.5 h-3.5" />
                                <span>مجاني</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateExtraSelection(stock, {
                                    billingType: 'paid',
                                    amountIqd:
                                      sel.amountIqd && Number(sel.amountIqd) > 0
                                        ? sel.amountIqd
                                        : (stock.unitPrice || 0) > 0
                                        ? String(Math.round(stock.unitPrice * sel.usedQty))
                                        : '',
                                  })
                                }
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                                  sel.billingType === 'paid'
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                                }`}
                              >
                                <Coins className="w-3.5 h-3.5" />
                                <span>بمبلغ</span>
                              </button>
                            </div>

                            {freeQty > 1 && (
                              <div className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1">
                                <button
                                  type="button"
                                  disabled={sel.usedQty <= 1}
                                  onClick={() => stepExtraQty(stock, freeQty, -1)}
                                  className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                                  aria-label="إنقاص الكمية"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="min-w-[44px] text-center text-xs font-black text-slate-900 dark:text-white tabular-nums">
                                  {formatQuantity(sel.usedQty)} {stock.unit}
                                </span>
                                <button
                                  type="button"
                                  disabled={sel.usedQty >= freeQty}
                                  onClick={() => stepExtraQty(stock, freeQty, 1)}
                                  className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                                  aria-label="زيادة الكمية"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          {sel.billingType === 'paid' && (
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                inputMode="numeric"
                                min={1}
                                step="250"
                                dir="ltr"
                                value={sel.amountIqd}
                                onChange={(e) =>
                                  updateExtraSelection(stock, { amountIqd: e.target.value })
                                }
                                placeholder="السعر بالدينار العراقي"
                                className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/45 text-xs font-mono font-black text-amber-800 dark:text-amber-300 focus:outline-none focus:border-amber-500"
                              />
                              <span className="text-xs font-bold text-slate-600 dark:text-slate-400 shrink-0">
                                د.ع
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Note */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              ملاحظة (اختياري):
            </label>
            <input
              type="text"
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="تفاصيل إضافية حول المصروفات..."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
          </div>

          {/* Live Summary */}
          <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs font-bold tabular-nums">
            <span className="text-slate-800 dark:text-slate-200">
              المصروف المختار:{' '}
              <span className="font-black text-emerald-700 dark:text-emerald-300">
                {summary.totalSelectedItems}
              </span>
            </span>
            <span className="text-amber-800 dark:text-amber-300">
              يبقى بذمتك:{' '}
              <span className="font-black">{summary.totalStayInCustodyCount}</span>
            </span>
            {summary.totalDebtIqd > 0 && (
              <span className="text-rose-800 dark:text-rose-300">
                الإجمالي بالذمة:{' '}
                <span className="font-black">{formatIQD(summary.totalDebtIqd)}</span>
              </span>
            )}
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex items-center gap-2 shrink-0">
          {!mandatory && (
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
            >
              لاحقاً
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-black shadow-sm disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {submitting
                ? 'جاري التسجيل...'
                : summary.totalSelectedItems > 0
                ? 'تأكيد المصروفات وإبقاء الباقي بذمتي'
                : 'تأكيد (لم يُصرف شيء — تبقى بذمتي)'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
