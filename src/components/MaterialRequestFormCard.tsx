import React, { useMemo, useState } from 'react';
import { MaintenanceTask, MaterialItem, MaterialRequestItem } from '../types';
import { formatIQD, formatQuantity } from '../utils/warehouse';
import { AlertCircle, PackagePlus, Plus, Trash2 } from 'lucide-react';

interface DraftItemRow {
  rowId: string;
  materialId: string; // warehouse id or '__custom__'
  customName: string;
  unit: string;
  quantity: string;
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

function createInitialRow(materials: MaterialItem[]): DraftItemRow {
  const rowId = `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const firstMat = materials.find((m) => m.stockQuantity > 0) || materials[0];
  if (firstMat) {
    return {
      rowId,
      materialId: firstMat.id,
      customName: '',
      unit: firstMat.unit || 'قطعة',
      quantity: '1',
      priceIqd: String(Math.round(firstMat.unitPrice || 0)),
    };
  }
  return {
    rowId,
    materialId: '__custom__',
    customName: '',
    unit: 'قطعة',
    quantity: '1',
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

  const totalPriceIqd = useMemo(
    () =>
      rows.reduce((sum, r) => {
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
    // Pick a material not yet added if available, else default
    const usedIds = new Set(rows.map((r) => r.materialId));
    const unusedMat =
      materials.find((m) => m.stockQuantity > 0 && !usedIds.has(m.id)) ||
      materials.find((m) => !usedIds.has(m.id)) ||
      materials.find((m) => m.stockQuantity > 0) ||
      materials[0];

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
          priceIqd: String(Math.round(unusedMat.unitPrice || 0)),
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
          priceIqd: '',
        },
      ]);
    }
  };

  const handleRemoveRow = (rowId: string) => {
    setError(null);
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev));
  };

  const handleChangeMaterial = (rowId: string, value: string) => {
    setError(null);
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        if (value === '__custom__') {
          return { ...row, materialId: value, unit: row.unit || 'قطعة' };
        }
        const found = materials.find((m) => m.id === value);
        const qtyNum = Math.max(0, Number(row.quantity) || 1);
        return {
          ...row,
          materialId: value,
          unit: found?.unit || 'قطعة',
          priceIqd: found ? String(Math.round((found.unitPrice || 0) * qtyNum)) : row.priceIqd,
        };
      })
    );
  };

  const handleChangeQty = (rowId: string, value: string) => {
    setError(null);
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        let nextPrice = row.priceIqd;
        if (row.materialId && row.materialId !== '__custom__') {
          const found = materials.find((m) => m.id === row.materialId);
          const qtyNum = Number(value);
          if (found && !isNaN(qtyNum) && qtyNum > 0) {
            nextPrice = String(Math.round((found.unitPrice || 0) * qtyNum));
          }
        }
        return { ...row, quantity: value, priceIqd: nextPrice };
      })
    );
  };

  const handleUpdateField = (
    rowId: string,
    field: 'customName' | 'unit' | 'priceIqd',
    value: string
  ) => {
    setError(null);
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r)));
  };

  const handleSubmitForm = async () => {
    setError(null);
    const builtItems: MaterialRequestItem[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const isCustom = !row.materialId || row.materialId === '__custom__';
      const selectedMat = isCustom ? undefined : materials.find((m) => m.id === row.materialId);
      const finalName = isCustom ? row.customName.trim() : (selectedMat?.name || '').trim();
      const finalUnit = isCustom ? row.unit.trim() || 'قطعة' : selectedMat?.unit || 'قطعة';

      if (!finalName) {
        setError(`يرجى اختيار غرض من المخزن أو كتابة اسمه في البند رقم (${i + 1}).`);
        return;
      }

      const qtyNum = Number(row.quantity);
      if (isNaN(qtyNum) || qtyNum <= 0) {
        setError(`يرجى إدخال كمية صحيحة أكبر من صفر للغرض "${finalName}".`);
        return;
      }

      if (row.priceIqd.trim() === '') {
        setError(`يرجى كتابة سعر الصرف (أو 0 للمجاني) للغرض "${finalName}".`);
        return;
      }

      const priceNum = Number(row.priceIqd);
      if (isNaN(priceNum) || priceNum < 0) {
        setError(`يجب أن يكون سعر الصرف رقماً غير سالب للغرض "${finalName}".`);
        return;
      }

      builtItems.push({
        ...(selectedMat ? { materialId: selectedMat.id } : {}),
        materialName: finalName,
        unit: finalUnit,
        quantity: Number(qtyNum.toFixed(3)),
        disbursementPrice: Math.round(priceNum),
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

      <div className="space-y-2.5">
        {rows.map((row, idx) => {
          const isCustom = !row.materialId || row.materialId === '__custom__';
          return (
            <div
              key={row.rowId}
              className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-amber-200 dark:border-amber-500/30 space-y-2"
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
                <div className="sm:col-span-6">
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    الغرض من المخزن:
                  </label>
                  <select
                    value={row.materialId}
                    onChange={(e) => handleChangeMaterial(row.rowId, e.target.value)}
                    className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs text-slate-900 dark:text-white"
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (متوفر: {formatQuantity(m.stockQuantity)} {m.unit} · {formatIQD(m.unitPrice)})
                      </option>
                    ))}
                    <option value="__custom__">غرض آخر (كتابة يدوية)</option>
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[10px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    الكمية:
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={row.quantity}
                    onChange={(e) => handleChangeQty(row.rowId, e.target.value)}
                    dir="ltr"
                    className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[10px] font-bold text-emerald-800 dark:text-emerald-300 mb-1">
                    سعر الصرف (د.ع) <span className="text-rose-500">*</span>:
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="250"
                    value={row.priceIqd}
                    onChange={(e) => handleUpdateField(row.rowId, 'priceIqd', e.target.value)}
                    dir="ltr"
                    placeholder="0"
                    className="w-full p-2 bg-slate-50 dark:bg-slate-950 border border-emerald-300 dark:border-emerald-500/40 rounded-lg text-xs font-mono font-black text-emerald-700 dark:text-emerald-400"
                  />
                </div>
              </div>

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

        <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 tabular-nums">
          إجمالي سعر الصرف:{' '}
          <span className="font-mono" dir="ltr">
            {totalPriceIqd > 0 ? formatIQD(totalPriceIqd) : 'مجاني (0 د.ع)'}
          </span>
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
        يُرسل الطلب بكافة أغراضه لمسؤول الصيانات أولاً، وبعد موافقته يتحول للمدير وعند الموافقة تُسجّل الأغراض في ذمتك ويمكن إرجاع غير المستخدم عند التصفير.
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
          disabled={loading}
          onClick={handleSubmitForm}
          className="flex-1 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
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
