import React, { useMemo, useState } from 'react';
import { MaintenanceTask, MaterialItem, MaterialRequestItem } from '../types';
import { formatIQD, formatQuantity } from '../utils/warehouse';
import { AlertCircle, PackagePlus, Plus, Trash2, Gift, Coins } from 'lucide-react';

type RequestBillingMode = '' | 'free' | 'paid';

interface DraftItemRow {
  rowId: string;
  materialId: string; // warehouse id or '__custom__'
  customName: string;
  unit: string;
  quantity: string;
  billingMode: RequestBillingMode;
  priceIqd: string;
}

interface Props {
  task: MaintenanceTask;
  materials: MaterialItem[];
  loading: boolean;
  onSubmit: (params: {
    task: MaintenanceTask;
    items: MaterialRequestItem[];
    note?: string;
  }) => Promise<void>;
  onCancel: () => void;
}

function normalizeMaterialName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function createInitialRow(materials: MaterialItem[]): DraftItemRow {
  const rowId = `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const firstMat = materials.find((m) => (Number(m.stockQuantity) || 0) > 0);
  if (firstMat) {
    return {
      rowId,
      materialId: firstMat.id,
      customName: '',
      unit: firstMat.unit || 'قطعة',
      quantity: '1',
      billingMode: '',
      priceIqd: '',
    };
  }
  return {
    rowId,
    materialId: '__custom__',
    customName: '',
    unit: 'قطعة',
    quantity: '1',
    billingMode: '',
    priceIqd: '',
  };
}

export const MaterialRequestFormCard: React.FC<Props> = ({
  task,
  materials,
  loading,
  onSubmit,
  onCancel,
}) => {
  const [rows, setRows] = useState<DraftItemRow[]>(() => [createInitialRow(materials)]);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [invalidRowId, setInvalidRowId] = useState<string | null>(null);

  const hasUnselectedBilling = rows.some((r) => !r.billingMode);

  const inStockMaterialsCount = useMemo(
    () => materials.filter((m) => (Number(m.stockQuantity) || 0) > 0).length,
    [materials]
  );

  // Aggregate requested quantity per linked warehouse material across all rows
  const requestedQtyByMatId = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r) => {
      if (!r.materialId || r.materialId === '__custom__') return;
      const q = Number(r.quantity);
      if (isNaN(q) || q <= 0) return;
      const prev = map.get(r.materialId) || 0;
      map.set(r.materialId, Number((prev + q).toFixed(3)));
    });
    return map;
  }, [rows]);

  // Detect any stock error across rows (out-of-stock, exceeding stock, or custom exact match to out-of-stock item)
  const stockErrorByRowId = useMemo(() => {
    const errs = new Map<string, string>();
    rows.forEach((r) => {
      const isCustom = !r.materialId || r.materialId === '__custom__';
      if (isCustom) {
        const normName = normalizeMaterialName(r.customName);
        if (normName) {
          const matchedMat = materials.find(
            (m) => normalizeMaterialName(m.name) === normName && (Number(m.stockQuantity) || 0) <= 0
          );
          if (matchedMat) {
            errs.set(
              r.rowId,
              `المادة "${matchedMat.name}" غير متوفرة بالمخزن حالياً (0 ${matchedMat.unit}) — لا يمكن طلبها.`
            );
          }
        }
        return;
      }

      const selectedMat = materials.find((m) => m.id === r.materialId);
      if (!selectedMat) {
        errs.set(r.rowId, 'هذه المادة لم تعد موجودة في المخزن.');
        return;
      }

      const available = Number(selectedMat.stockQuantity) || 0;
      if (available <= 0) {
        errs.set(
          r.rowId,
          `المادة "${selectedMat.name}" غير متوفرة بالمخزن حالياً (0 ${selectedMat.unit}) — لا يمكن طلبها.`
        );
        return;
      }

      const totalRequested = requestedQtyByMatId.get(selectedMat.id) || 0;
      if (totalRequested > available) {
        errs.set(
          r.rowId,
          `الكمية المطلوبة من "${selectedMat.name}" (${formatQuantity(totalRequested)}) تتجاوز المتوفر بالمخزن (${formatQuantity(available)} ${selectedMat.unit}).`
        );
      }
    });
    return errs;
  }, [rows, materials, requestedQtyByMatId]);

  const hasStockError = stockErrorByRowId.size > 0;

  const totalPriceIqd = useMemo(
    () =>
      rows.reduce((sum, r) => {
        if (r.billingMode !== 'paid') return sum;
        const val = Number(r.priceIqd);
        return sum + (!isNaN(val) && val > 0 ? Math.round(val) : 0);
      }, 0),
    [rows]
  );

  const handleAddRow = () => {
    if (rows.length >= 30) {
      setError('الحد الأقصى هو 30 غرضاً في الطلب الواحد.');
      return;
    }
    setError(null);
    setInvalidRowId(null);
    const usedIds = new Set(rows.map((r) => r.materialId));
    const unusedMat =
      materials.find((m) => (Number(m.stockQuantity) || 0) > 0 && !usedIds.has(m.id)) ||
      materials.find((m) => (Number(m.stockQuantity) || 0) > 0);

    const rowId = `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (unusedMat) {
      setRows((prev) => [
        ...prev,
        {
          rowId,
          materialId: unusedMat.id,
          customName: '',
          unit: unusedMat.unit || 'قطعة',
          quantity: '1',
          billingMode: '',
          priceIqd: '',
        },
      ]);
    } else {
      setRows((prev) => [
        ...prev,
        {
          rowId,
          materialId: '__custom__',
          customName: '',
          unit: 'قطعة',
          quantity: '1',
          billingMode: '',
          priceIqd: '',
        },
      ]);
    }
  };

  const handleRemoveRow = (rowId: string) => {
    setError(null);
    if (invalidRowId === rowId) setInvalidRowId(null);
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev));
  };

  const handleChangeMaterial = (rowId: string, value: string) => {
    setError(null);
    if (invalidRowId === rowId) setInvalidRowId(null);
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        if (value === '__custom__') {
          return { ...row, materialId: value, unit: row.unit || 'قطعة' };
        }
        const found = materials.find((m) => m.id === value);
        return {
          ...row,
          materialId: value,
          unit: found?.unit || 'قطعة',
        };
      })
    );
  };

  const handleChangeQty = (rowId: string, value: string) => {
    setError(null);
    if (invalidRowId === rowId) setInvalidRowId(null);
    setRows((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, quantity: value } : row))
    );
  };

  const handleSelectBillingMode = (rowId: string, mode: 'free' | 'paid') => {
    setError(null);
    if (invalidRowId === rowId) setInvalidRowId(null);
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        if (mode === 'free') {
          return { ...row, billingMode: 'free', priceIqd: '0' };
        }
        return {
          ...row,
          billingMode: 'paid',
          priceIqd: row.priceIqd === '0' ? '' : row.priceIqd,
        };
      })
    );
  };

  const handleUpdateField = (
    rowId: string,
    field: 'customName' | 'unit' | 'priceIqd',
    value: string
  ) => {
    setError(null);
    if (invalidRowId === rowId) setInvalidRowId(null);
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r)));
  };

  const handleSubmitForm = async () => {
    setError(null);
    setInvalidRowId(null);
    const builtItems: MaterialRequestItem[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const isCustom = !row.materialId || row.materialId === '__custom__';
      const selectedMat = isCustom ? undefined : materials.find((m) => m.id === row.materialId);
      const finalName = isCustom ? row.customName.trim() : (selectedMat?.name || '').trim();
      const finalUnit = isCustom ? row.unit.trim() || 'قطعة' : selectedMat?.unit || 'قطعة';

      if (!finalName) {
        setInvalidRowId(row.rowId);
        setError(`يرجى اختيار غرض من المخزن أو كتابة اسمه في البند رقم (${i + 1}).`);
        return;
      }

      const rowStockError = stockErrorByRowId.get(row.rowId);
      if (rowStockError) {
        setInvalidRowId(row.rowId);
        setError(rowStockError);
        return;
      }

      const qtyNum = Number(row.quantity);
      if (isNaN(qtyNum) || qtyNum <= 0) {
        setInvalidRowId(row.rowId);
        setError(`يرجى إدخال كمية صحيحة أكبر من صفر للغرض "${finalName}".`);
        return;
      }

      if (selectedMat) {
        const available = Number(selectedMat.stockQuantity) || 0;
        if (available <= 0) {
          setInvalidRowId(row.rowId);
          setError(`المادة "${selectedMat.name}" غير متوفرة بالمخزن حالياً (0 ${selectedMat.unit}) — لا يمكن طلبها.`);
          return;
        }
        const totalForMat = requestedQtyByMatId.get(selectedMat.id) || qtyNum;
        if (totalForMat > available) {
          setInvalidRowId(row.rowId);
          setError(
            `الكمية المطلوبة من "${selectedMat.name}" (${formatQuantity(totalForMat)}) تتجاوز المتوفر بالمخزن (${formatQuantity(available)} ${selectedMat.unit}).`
          );
          return;
        }
      }

      if (!row.billingMode) {
        setInvalidRowId(row.rowId);
        setError(`يرجى تحديد نوع الصرف (مجاني أو صرف بمبلغ) للغرض "${finalName}".`);
        return;
      }

      let finalPrice = 0;
      if (row.billingMode === 'paid') {
        if (row.priceIqd.trim() === '') {
          setInvalidRowId(row.rowId);
          setError(`يرجى كتابة سعر الصرف للغرض "${finalName}" أو اختيار «مجاني».`);
          return;
        }

        const priceNum = Number(row.priceIqd);
        if (isNaN(priceNum) || priceNum <= 0) {
          setInvalidRowId(row.rowId);
          setError(`يجب أن يكون سعر الصرف أكبر من صفر للغرض "${finalName}"، أو اختر «مجاني».`);
          return;
        }
        finalPrice = Math.round(priceNum);
      }

      builtItems.push({
        ...(selectedMat ? { materialId: selectedMat.id } : {}),
        materialName: finalName,
        unit: finalUnit,
        quantity: Number(qtyNum.toFixed(3)),
        disbursementPrice: finalPrice,
      });
    }

    try {
      await onSubmit({
        task,
        items: builtItems,
        note: note.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال طلب المخزن.');
    }
  };

  return (
    <div className="space-y-3 p-3 bg-amber-50 dark:bg-amber-950/25 border border-amber-300 dark:border-amber-500/40 rounded-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
          <PackagePlus className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>طلب أغراض من المخزن لهذه المهمة</span>
        </span>
        <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 tabular-nums">
          عدد الأغراض: {rows.length}
        </span>
      </div>

      {materials.length > 0 && inStockMaterialsCount === 0 && (
        <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/40 text-[11px] font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>جميع مواد المخزن غير متوفرة حالياً (الرصيد 0)، ولا يمكن طلب مادة غير متوفرة.</span>
        </div>
      )}

      <div className="space-y-2.5">
        {rows.map((row, idx) => {
          const isCustom = !row.materialId || row.materialId === '__custom__';
          const selectedMat = isCustom ? undefined : materials.find((m) => m.id === row.materialId);
          const qtyNum = Number(row.quantity);
          const refTotalPrice =
            selectedMat && (selectedMat.unitPrice || 0) > 0 && !isNaN(qtyNum) && qtyNum > 0
              ? Math.round((selectedMat.unitPrice || 0) * qtyNum)
              : 0;
          const rowStockError = stockErrorByRowId.get(row.rowId);
          const isInvalid = invalidRowId === row.rowId || !!rowStockError;

          return (
            <div
              key={row.rowId}
              className={`p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border space-y-2.5 transition-colors ${
                isInvalid
                  ? 'border-rose-400 dark:border-rose-500/70 ring-1 ring-rose-300 dark:ring-rose-500/40'
                  : 'border-amber-200 dark:border-amber-500/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
                  غرض #{idx + 1}
                </span>
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveRow(row.rowId)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>حذف</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-8">
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    الغرض من المخزن:
                  </label>
                  <select
                    value={row.materialId}
                    onChange={(e) => handleChangeMaterial(row.rowId, e.target.value)}
                    className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs text-slate-900 dark:text-white"
                  >
                    {materials.map((m) => {
                      const outOfStock = (Number(m.stockQuantity) || 0) <= 0;
                      return (
                        <option key={m.id} value={m.id} disabled={outOfStock}>
                          {outOfStock
                            ? `${m.name} — غير متوفر (0 ${m.unit})`
                            : `${m.name} (متوفر: ${formatQuantity(m.stockQuantity)} ${m.unit} · ${formatIQD(m.unitPrice)})`}
                        </option>
                      );
                    })}
                    <option value="__custom__">غرض آخر غير مدرج بالمخزن (كتابة يدوية)</option>
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    الكمية:
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    max={selectedMat && (Number(selectedMat.stockQuantity) || 0) > 0 ? selectedMat.stockQuantity : undefined}
                    step="any"
                    disabled={!!selectedMat && (Number(selectedMat.stockQuantity) || 0) <= 0}
                    value={row.quantity}
                    onChange={(e) => handleChangeQty(row.rowId, e.target.value)}
                    dir="ltr"
                    className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs font-mono font-bold text-slate-900 dark:text-white disabled:opacity-50"
                  />
                </div>
              </div>

              {rowStockError && (
                <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-500/40 text-[11px] font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{rowStockError}</span>
                </div>
              )}

              {isCustom && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      maxLength={150}
                      value={row.customName}
                      onChange={(e) => handleUpdateField(row.rowId, 'customName', e.target.value)}
                      placeholder="اكتب اسم الغرض المطلوب..."
                      className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <input
                    type="text"
                    maxLength={50}
                    value={row.unit}
                    onChange={(e) => handleUpdateField(row.rowId, 'unit', e.target.value)}
                    placeholder="الوحدة (قطعة / متر)"
                    className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs text-slate-900 dark:text-white"
                  />
                </div>
              )}

              {/* Required Billing Mode Selection: Free vs Paid */}
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    نوع الصرف <span className="text-rose-500">*</span>:
                  </span>
                  {!row.billingMode && (
                    <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                      مطلوب التحديد
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectBillingMode(row.rowId, 'free')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      row.billingMode === 'free'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : isInvalid && !row.billingMode
                          ? 'bg-rose-50/60 dark:bg-rose-950/20 text-slate-700 dark:text-slate-300 border-rose-300 dark:border-rose-500/50 hover:border-emerald-400'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-emerald-400'
                    }`}
                  >
                    <Gift className="w-3.5 h-3.5 shrink-0" />
                    <span>مجاني (0 د.ع)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectBillingMode(row.rowId, 'paid')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      row.billingMode === 'paid'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : isInvalid && !row.billingMode
                          ? 'bg-rose-50/60 dark:bg-rose-950/20 text-slate-700 dark:text-slate-300 border-rose-300 dark:border-rose-500/50 hover:border-amber-400'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-amber-400'
                    }`}
                  >
                    <Coins className="w-3.5 h-3.5 shrink-0" />
                    <span>صرف بمبلغ</span>
                  </button>
                </div>

                {row.billingMode === 'paid' && (
                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                        اكتب سعر الصرف (د.ع) <span className="text-rose-500">*</span>:
                      </label>
                      {refTotalPrice > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateField(row.rowId, 'priceIqd', String(refTotalPrice))
                          }
                          className="text-[10px] font-bold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer tabular-nums"
                        >
                          استخدام سعر المخزن ({formatIQD(refTotalPrice)})
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      min="1"
                      step="250"
                      value={row.priceIqd}
                      onChange={(e) => handleUpdateField(row.rowId, 'priceIqd', e.target.value)}
                      dir="ltr"
                      placeholder="أدخل المبلغ بالدينار العراقي..."
                      className={`w-full p-2 bg-slate-50 dark:bg-slate-950 border rounded-lg text-xs font-mono font-black text-amber-700 dark:text-amber-300 ${
                        isInvalid && (!row.priceIqd.trim() || Number(row.priceIqd) <= 0)
                          ? 'border-rose-400 dark:border-rose-500'
                          : 'border-amber-300 dark:border-amber-500/40'
                      }`}
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleAddRow}
          className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-dashed border-amber-400 dark:border-amber-500/50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>إضافة غرض آخر</span>
        </button>

        <div className="text-xs font-extrabold tabular-nums">
          {hasUnselectedBilling ? (
            <span className="text-rose-600 dark:text-rose-400">
              يرجى تحديد مجاني أو صرف بمبلغ لكل غرض
            </span>
          ) : (
            <span className="text-emerald-800 dark:text-emerald-300">
              إجمالي سعر الصرف:{' '}
              <span className="font-mono" dir="ltr">
                {totalPriceIqd > 0 ? formatIQD(totalPriceIqd) : 'مجاني (0 د.ع)'}
              </span>
            </span>
          )}
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
          ملاحظة عامة للطلب (اختياري):
        </label>
        <input
          type="text"
          maxLength={400}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="سبب الاحتياج أو تفاصيل إضافية..."
          className="w-full p-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white"
        />
      </div>

      <p className="text-[10px] text-slate-600 dark:text-slate-400">
        يُرسل الطلب بكافة أغراضه لمسؤول الصيانات أولاً، وبعد موافقته يتحول لمسؤول الحسابات (أو المدير بدل أي منهما) وعند الموافقة تُسجّل الأغراض في ذمتك ويمكن إرجاع غير المستخدم عند التصفير.
      </p>

      {error && (
        <div className="text-[11px] text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={loading || hasStockError}
          onClick={handleSubmitForm}
          className="flex-1 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <PackagePlus className="w-3.5 h-3.5" />
          <span>
            {loading
              ? 'جاري الإرسال...'
              : rows.length > 1
                ? `إرسال الطلب لمسؤول الصيانات (${rows.length} أغراض)`
                : 'إرسال الطلب لمسؤول الصيانات'}
          </span>
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg cursor-pointer"
        >
          إلغاء
        </button>
      </div>
    </div>
  );
};
