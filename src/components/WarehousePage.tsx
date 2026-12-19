import React, { useState, useEffect } from 'react';
import {
  MaterialItem,
  TechnicianMaterialStock,
  MaterialUsageRecord,
  MaterialTransferRecord,
  MaintenanceTask,
  User,
  WarehouseMaterialRequest,
} from '../types';
import { formatIQD, formatQuantity, calculateUsageReturnAmounts } from '../utils/warehouse';
import { formatArabicDateTime } from '../utils/time';
import { MaterialDebtReturnInput, SettleDebtResult } from '../firebase';
import { MaterialRequestsPanel } from './MaterialRequestsPanel';
import {
  Package,
  PackagePlus,
  Plus,
  Edit3,
  Trash2,
  Send,
  Wallet,
  CheckCircle2,
  RotateCcw,
  Search,
  Users,
  ArrowRightLeft,
  Undo2,
  AlertCircle,
  Check,
  X,
  Receipt,
  Coins,
  Ban,
} from 'lucide-react';

interface Props {
  manager: User;
  technicians: User[];
  tasks?: MaintenanceTask[];
  materials: MaterialItem[];
  technicianStocks: TechnicianMaterialStock[];
  materialUsages: MaterialUsageRecord[];
  materialTransfers: MaterialTransferRecord[];
  onSaveMaterial: (params: {
    id?: string;
    name: string;
    unit: string;
    stockQuantity: number;
    unitPrice: number;
    notes?: string;
    existingCreatedAt?: string;
  }) => Promise<void>;
  onDeleteMaterial: (materialId: string) => Promise<void>;
  onIssueMaterial: (params: {
    materialId: string;
    technicianId: string;
    technicianName: string;
    quantity: number;
    performedBy: string;
    note?: string;
  }) => Promise<void>;
  onReturnMaterial: (params: {
    stockId: string;
    materialId: string;
    technicianId: string;
    technicianName: string;
    quantity: number;
    performedBy: string;
    note?: string;
  }) => Promise<void>;
  onReturnUnusedUsage?: (params: {
    usageId: string;
    returnQuantity: number;
    performedBy: string;
    note?: string;
  }) => Promise<{
    refundAmount: number;
    returnedQty: number;
    remainingQty: number;
    remainingAmount: number;
    isFullReturn: boolean;
    materialName: string;
    unit: string;
  }>;
  onSettleTechnicianDebt: (params: {
    technicianId: string;
    technicianName: string;
    unsettledUsageIds: string[];
    returns?: MaterialDebtReturnInput[];
    performedBy: string;
    note?: string;
  }) => Promise<SettleDebtResult>;
  onSettleSingleUsage: (params: {
    usageId: string;
    performedBy: string;
  }) => Promise<void>;
  onSettleTaskCollection?: (taskId: string) => Promise<number>;
  onSettleTechnicianCollections?: (params: {
    technicianId: string;
    technicianName: string;
    taskIds: string[];
    performedBy: string;
    note?: string;
  }) => Promise<number>;
  canSettleDebts?: boolean;
  materialRequests?: WarehouseMaterialRequest[];
  onSupervisorReviewMaterialRequest?: (params: {
    requestId: string;
    approve: boolean;
    note?: string;
  }) => Promise<void>;
  onManagerApproveMaterialRequest?: (params: {
    requestId: string;
    note?: string;
  }) => Promise<void>;
  onManagerRejectMaterialRequest?: (params: {
    requestId: string;
    note?: string;
  }) => Promise<void>;
  openRequestsSignal?: number;
}

type WarehouseTab = 'materials' | 'requests' | 'custody' | 'debts' | 'transfers';
type UsageFilter = 'all' | 'unsettled' | 'settled' | 'free';

const PRESET_UNITS = ['قطعة', 'متر', 'علبة', 'لفة', 'طقم'];

export const WarehousePage: React.FC<Props> = ({
  manager,
  technicians,
  tasks = [],
  materials,
  technicianStocks,
  materialUsages,
  materialTransfers,
  onSaveMaterial,
  onDeleteMaterial,
  onIssueMaterial,
  onReturnMaterial,
  onReturnUnusedUsage,
  onSettleTechnicianDebt,
  onSettleSingleUsage,
  onSettleTaskCollection,
  onSettleTechnicianCollections,
  canSettleDebts = true,
  materialRequests = [],
  onSupervisorReviewMaterialRequest,
  onManagerApproveMaterialRequest,
  onManagerRejectMaterialRequest,
  openRequestsSignal = 0,
}) => {
  const [activeTab, setActiveTab] = useState<WarehouseTab>('materials');

  useEffect(() => {
    if (openRequestsSignal > 0) {
      setActiveTab('requests');
    }
  }, [openRequestsSignal]);

  const actionableRequestsCount = materialRequests.filter((r) =>
    manager.role === 'supervisor'
      ? r.status === 'pending_supervisor'
      : r.status === 'pending_manager'
  ).length;
  const [searchQuery, setSearchQuery] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Add / Edit material form state
  const [showMaterialForm, setShowMaterialForm] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<MaterialItem | null>(null);
  const [matName, setMatName] = useState('');
  const [matUnit, setMatUnit] = useState('قطعة');
  const [matStockQty, setMatStockQty] = useState<string>('0');
  const [matUnitPrice, setMatUnitPrice] = useState<string>('0');
  const [matNotes, setMatNotes] = useState('');

  // Issue material to technician form state
  const [issueMaterialId, setIssueMaterialId] = useState('');
  const [issueTechId, setIssueTechId] = useState('');
  const [issueQty, setIssueQty] = useState('1');
  const [issueNote, setIssueNote] = useState('');

  // Return material inline state
  const [returningStockId, setReturningStockId] = useState<string | null>(null);
  const [returnQty, setReturnQty] = useState('1');

  // Debt settlement confirmation, unused material return & usage filters
  const [confirmSettleTechId, setConfirmSettleTechId] = useState<string | null>(null);
  const [settleReturnDraft, setSettleReturnDraft] = useState<Record<string, string>>({});
  const [returningUsageId, setReturningUsageId] = useState<string | null>(null);
  const [returningUsageQty, setReturningUsageQty] = useState<string>('1');
  const [usageFilter, setUsageFilter] = useState<UsageFilter>('all');
  const [usageTechFilter, setUsageTechFilter] = useState<string>('all');

  const showSuccessToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  // Summary KPIs
  const totalWarehouseItemsCount = materials.length;
  const totalWarehouseUnits = materials.reduce((sum, m) => sum + (Number(m.stockQuantity) || 0), 0);
  const totalWarehouseValueIqd = materials.reduce(
    (sum, m) => sum + (Number(m.stockQuantity) || 0) * (Number(m.unitPrice) || 0),
    0
  );
  const totalHeldByTechsUnits = technicianStocks.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);

  // Compute debt per technician (materials + subscriber task collections)
  const getTechUnsettledUsages = (techId: string) =>
    materialUsages.filter(
      (u) =>
        u.technicianId === techId &&
        u.billingType === 'paid' &&
        !u.isSettled &&
        (Number(u.totalAmount) || 0) > 0
    );

  const getTechMaterialDebtAmount = (tech: User) => {
    const stored = typeof tech.materialDebtBalance === 'number' ? tech.materialDebtBalance : 0;
    const fromUsages = getTechUnsettledUsages(tech.id).reduce(
      (sum, u) => sum + (Number(u.totalAmount) || 0),
      0
    );
    return Math.max(stored, fromUsages);
  };

  const getTechUnsettledCollections = (techId: string) =>
    tasks.filter(
      (t) =>
        t.assignedToId === techId &&
        (t.status === 'completed' || !!t.completedAt) &&
        !t.collectionSettled &&
        (Number(t.collectionAmount) || 0) > 0
    );

  const getTechCollectionDebtAmount = (techId: string) =>
    getTechUnsettledCollections(techId).reduce(
      (sum, t) => sum + (Number(t.collectionAmount) || 0),
      0
    );

  const getTechDebtAmount = (tech: User) =>
    getTechMaterialDebtAmount(tech) + getTechCollectionDebtAmount(tech.id);

  const totalTechsDebtIqd = technicians.reduce((sum, t) => sum + getTechDebtAmount(t), 0);

  // Material form handlers
  const openAddMaterialForm = () => {
    setEditingMaterial(null);
    setMatName('');
    setMatUnit('قطعة');
    setMatStockQty('0');
    setMatUnitPrice('0');
    setMatNotes('');
    setError(null);
    setShowMaterialForm(true);
  };

  const openEditMaterialForm = (item: MaterialItem) => {
    setEditingMaterial(item);
    setMatName(item.name);
    setMatUnit(item.unit || 'قطعة');
    setMatStockQty(String(item.stockQuantity ?? 0));
    setMatUnitPrice(String(item.unitPrice ?? 0));
    setMatNotes(item.notes || '');
    setError(null);
    setShowMaterialForm(true);
  };

  const handleMaterialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = matName.trim();
    if (!trimmedName) {
      setError('يرجى إدخال اسم المادة.');
      return;
    }

    const qtyNum = Number(matStockQty);
    const priceNum = Number(matUnitPrice);
    if (isNaN(qtyNum) || qtyNum < 0) {
      setError('يجب أن تكون الكمية رقماً صحيحاً غير سالب.');
      return;
    }
    if (isNaN(priceNum) || priceNum < 0) {
      setError('يجب أن يكون السعر بالدينار العراقي رقماً غير سالب.');
      return;
    }

    try {
      setBusyKey('save_material');
      await onSaveMaterial({
        id: editingMaterial?.id,
        name: trimmedName,
        unit: matUnit.trim() || 'قطعة',
        stockQuantity: qtyNum,
        unitPrice: Math.round(priceNum),
        notes: matNotes.trim(),
        existingCreatedAt: editingMaterial?.createdAt,
      });
      setShowMaterialForm(false);
      setEditingMaterial(null);
      showSuccessToast(editingMaterial ? 'تم تحديث بيانات المادة والسعر بنجاح.' : 'تمت إضافة المادة إلى المخزن بنجاح.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ المادة في المخزن.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteMat = async (item: MaterialItem) => {
    if (!confirm(`هل أنت متأكد من حذف المادة "${item.name}" من المخزن؟`)) return;
    setError(null);
    try {
      setBusyKey(`del_mat_${item.id}`);
      await onDeleteMaterial(item.id);
      showSuccessToast(`تم حذف "${item.name}" من المخزن.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حذف المادة.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickIssueFromMaterial = (item: MaterialItem) => {
    setIssueMaterialId(item.id);
    if (!issueTechId && technicians.length > 0) {
      setIssueTechId(technicians[0].id);
    }
    setIssueQty('1');
    setIssueNote('');
    setError(null);
    setActiveTab('custody');
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const selectedMat = materials.find((m) => m.id === issueMaterialId);
    const selectedTech = technicians.find((t) => t.id === issueTechId);
    const qtyNum = Number(issueQty);

    if (!selectedMat) {
      setError('يرجى اختيار المادة المراد تسليمها من المخزن.');
      return;
    }
    if (!selectedTech) {
      setError('يرجى اختيار الفني المستلم.');
      return;
    }
    if (isNaN(qtyNum) || qtyNum <= 0) {
      setError('يرجى إدخال كمية صحيحة أكبر من صفر.');
      return;
    }
    if (qtyNum > selectedMat.stockQuantity) {
      setError(`الكمية المطلوبة (${qtyNum}) تتجاوز المتوفر بالمخزن (${selectedMat.stockQuantity}).`);
      return;
    }

    try {
      setBusyKey('issue_material');
      await onIssueMaterial({
        materialId: selectedMat.id,
        technicianId: selectedTech.id,
        technicianName: selectedTech.fullName,
        quantity: qtyNum,
        performedBy: manager.fullName,
        note: issueNote,
      });
      setIssueQty('1');
      setIssueNote('');
      showSuccessToast(`تم تسليم ${formatQuantity(qtyNum)} ${selectedMat.unit} من "${selectedMat.name}" إلى الفني ${selectedTech.fullName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسليم المادة للفني.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmReturn = async (stock: TechnicianMaterialStock) => {
    setError(null);
    const qtyNum = Number(returnQty);
    if (isNaN(qtyNum) || qtyNum <= 0 || qtyNum > stock.quantity) {
      setError(`يرجى إدخال كمية إرجاع صحيحة (حتى ${stock.quantity} ${stock.unit}).`);
      return;
    }
    try {
      setBusyKey(`ret_${stock.id}`);
      await onReturnMaterial({
        stockId: stock.id,
        materialId: stock.materialId,
        technicianId: stock.technicianId,
        technicianName: stock.technicianName,
        quantity: qtyNum,
        performedBy: manager.fullName,
        note: 'إرجاع من عهدة الفني إلى المخزن',
      });
      setReturningStockId(null);
      setReturnQty('1');
      showSuccessToast(`تم إرجاع ${formatQuantity(qtyNum)} ${stock.unit} من "${stock.materialName}" إلى المخزن.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرجاع المادة إلى المخزن.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmReturnUnusedUsage = async (usage: MaterialUsageRecord) => {
    if (!onReturnUnusedUsage) return;
    setError(null);
    const qtyNum = Number(returningUsageQty);
    if (isNaN(qtyNum) || qtyNum <= 0 || qtyNum > (Number(usage.quantity) || 0) + 0.0005) {
      setError(`يرجى إدخال كمية إرجاع صحيحة (حتى ${formatQuantity(usage.quantity)} ${usage.unit}).`);
      return;
    }
    try {
      setBusyKey(`ret_use_${usage.id}`);
      const res = await onReturnUnusedUsage({
        usageId: usage.id,
        returnQuantity: qtyNum,
        performedBy: manager.fullName,
      });
      setReturningUsageId(null);
      setReturningUsageQty('1');
      showSuccessToast(
        res.isFullReturn
          ? `تم إرجاع كامل كمية "${res.materialName}" (${formatQuantity(res.returnedQty)} ${res.unit}) للمخزن وخصم ${formatIQD(res.refundAmount)} من الذمة.`
          : `تم إرجاع ${formatQuantity(res.returnedQty)} ${res.unit} من "${res.materialName}" للمخزن وخصم ${formatIQD(res.refundAmount)} من الذمة (المتبقي: ${formatIQD(res.remainingAmount)}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرجاع المادة غير المستخدمة للمخزن.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmSettleTech = async (tech: User) => {
    setError(null);
    const unsettled = getTechUnsettledUsages(tech.id);
    const unsettledCollections = getTechUnsettledCollections(tech.id);
    const matDebt = getTechMaterialDebtAmount(tech);

    const returnsToProcess: MaterialDebtReturnInput[] = [];
    for (const u of unsettled) {
      const rawVal = (settleReturnDraft[u.id] || '').trim();
      if (!rawVal) continue;
      const numVal = Number(rawVal);
      if (isNaN(numVal) || numVal < 0) {
        setError(`كمية الإرجاع للمادة "${u.materialName}" غير صالحة.`);
        return;
      }
      if (numVal > (Number(u.quantity) || 0) + 0.0005) {
        setError(`كمية الإرجاع للمادة "${u.materialName}" أكبر من المسجل (${formatQuantity(u.quantity)} ${u.unit}).`);
        return;
      }
      if (numVal > 0) {
        returnsToProcess.push({
          usageId: u.id,
          returnQuantity: numVal,
        });
      }
    }

    try {
      setBusyKey(`settle_${tech.id}`);
      let clearedCashTotal = 0;
      let returnedValueTotal = 0;
      let returnedCount = 0;

      if (matDebt > 0 || unsettled.length > 0) {
        const res = await onSettleTechnicianDebt({
          technicianId: tech.id,
          technicianName: tech.fullName,
          unsettledUsageIds: unsettled.map((u) => u.id),
          returns: returnsToProcess,
          performedBy: manager.fullName,
        });
        clearedCashTotal += res.clearedCashAmount;
        returnedValueTotal += res.returnedValueAmount;
        returnedCount += res.returnedItemsCount;
      }

      if (unsettledCollections.length > 0 && onSettleTechnicianCollections) {
        clearedCashTotal += await onSettleTechnicianCollections({
          technicianId: tech.id,
          technicianName: tech.fullName,
          taskIds: unsettledCollections.map((t) => t.id),
          performedBy: manager.fullName,
        });
      }

      setConfirmSettleTechId(null);
      setSettleReturnDraft({});
      showSuccessToast(
        returnedCount > 0
          ? `تم إرجاع (${returnedCount}) مواد غير مستخدمة بقيمة ${formatIQD(returnedValueTotal)} للمخزن وتصفير الصافي ${formatIQD(clearedCashTotal)} للفني ${tech.fullName}.`
          : `تم تصفير ذمة الفني ${tech.fullName} بمبلغ ${formatIQD(clearedCashTotal)} بنجاح.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تصفير ذمة الفني.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSettleSingle = async (usage: MaterialUsageRecord) => {
    setError(null);
    try {
      setBusyKey(`settle_use_${usage.id}`);
      await onSettleSingleUsage({
        usageId: usage.id,
        performedBy: manager.fullName,
      });
      showSuccessToast(`تم تصفير مبلغ ${formatIQD(usage.totalAmount)} عن (${usage.materialName}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تصفير هذه العملية.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSettleSingleCollection = async (task: MaintenanceTask) => {
    if (!onSettleTaskCollection) return;
    setError(null);
    try {
      setBusyKey(`settle_tsk_${task.id}`);
      const cleared = await onSettleTaskCollection(task.id);
      showSuccessToast(`تم تصفير مبلغ التحصيل ${formatIQD(cleared)} للمهمة ${task.taskNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تصفير مبلغ تحصيل المهمة.');
    } finally {
      setBusyKey(null);
    }
  };

  const filteredMaterials = materials.filter((m) => {
    const q = searchQuery.toLowerCase();
    return (
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.unit.toLowerCase().includes(q) ||
      (m.notes || '').toLowerCase().includes(q)
    );
  });

  const filteredUsages = materialUsages.filter((u) => {
    const matchTech = usageTechFilter === 'all' || u.technicianId === usageTechFilter;
    const matchType =
      usageFilter === 'all'
        ? true
        : usageFilter === 'free'
          ? u.billingType === 'free'
          : usageFilter === 'unsettled'
            ? u.billingType === 'paid' && !u.isSettled
            : u.billingType === 'paid' && u.isSettled;
    const q = searchQuery.toLowerCase();
    const matchSearch =
      !q ||
      u.materialName.toLowerCase().includes(q) ||
      u.technicianName.toLowerCase().includes(q) ||
      u.subscriberName.toLowerCase().includes(q) ||
      u.taskNumber.toLowerCase().includes(q);
    return matchTech && matchType && matchSearch;
  });

  const selectedIssueMaterial = materials.find((m) => m.id === issueMaterialId);

  return (
    <div className="space-y-6" dir="rtl">
      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-blue-800 dark:text-blue-300 block">أصناف المخزن</span>
            <div className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
              {totalWarehouseItemsCount} <span className="text-xs font-semibold text-slate-500">صنف</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
              إجمالي الكمية: {formatQuantity(totalWarehouseUnits)}
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-500/25 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 block">قيمة المخزن</span>
            <div className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5 truncate" dir="ltr">
              {formatIQD(totalWarehouseValueIqd)}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
              حسب سعر كل مادة
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/25 flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-indigo-800 dark:text-indigo-300 block">بعهدة الفنيين</span>
            <div className="text-xl sm:text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums mt-0.5">
              {formatQuantity(totalHeldByTechsUnits)} <span className="text-xs font-semibold text-slate-500">وحدة</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
              موزعة على {technicians.length} فني
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/25 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/30 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-rose-800 dark:text-rose-300 block">ذمة الفنيين (غير مصفرة)</span>
            <div className="text-lg sm:text-xl font-black text-rose-600 dark:text-rose-400 tabular-nums mt-0.5 truncate" dir="ltr">
              {formatIQD(totalTechsDebtIqd)}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
              تبقى بالذمة حتى التصفير
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/25 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Feedback Toast & Error Alerts */}
      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-300 text-xs sm:text-sm font-bold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="p-1 hover:bg-rose-200/40 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <button
          type="button"
          onClick={() => setActiveTab('materials')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'materials'
              ? 'bg-blue-600 text-white shadow-md'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Package className="w-4 h-4 shrink-0" />
          <span>مواد المخزن ({materials.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'requests'
              ? 'bg-amber-600 text-white shadow-md'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <PackagePlus className="w-4 h-4 shrink-0" />
          <span>طلبات الفنيين</span>
          {actionableRequestsCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                activeTab === 'requests'
                  ? 'bg-white text-amber-700'
                  : 'bg-amber-500 text-slate-950'
              }`}
            >
              {actionableRequestsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('custody')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'custody'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Send className="w-4 h-4 shrink-0" />
          <span>تسليم وعهدة الفنيين</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('debts')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'debts'
              ? 'bg-rose-600 text-white shadow-md'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Wallet className="w-4 h-4 shrink-0" />
          <span>الذمة المالية والصرف</span>
          {totalTechsDebtIqd > 0 && (
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
              activeTab === 'debts' ? 'bg-white text-rose-700' : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
            }`}>
              ذمة
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('transfers')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'transfers'
              ? 'bg-slate-800 dark:bg-slate-700 text-white shadow-md'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <ArrowRightLeft className="w-4 h-4 shrink-0" />
          <span>سجل الحركات ({materialTransfers.length})</span>
        </button>
      </div>

      {/* TAB: Technician Warehouse Material Requests */}
      {activeTab === 'requests' && (
        <MaterialRequestsPanel
          currentUser={manager}
          materialRequests={materialRequests}
          materials={materials}
          onSupervisorReview={onSupervisorReviewMaterialRequest}
          onManagerApprove={onManagerApproveMaterialRequest}
          onManagerReject={onManagerRejectMaterialRequest}
        />
      )}

      {/* TAB 1: Warehouse Materials */}
      {activeTab === 'materials' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute right-3 top-3 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث باسم المادة أو الوحدة..."
                className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-200 focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={openAddMaterialForm}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-md cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مادة للمخزن</span>
            </button>
          </div>

          {/* Add / Edit Material Form Card */}
          {showMaterialForm && (
            <form
              onSubmit={handleMaterialSubmit}
              className="bg-white dark:bg-slate-900 border-2 border-blue-300 dark:border-blue-500/40 rounded-2xl p-5 shadow-md space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Package className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <span>{editingMaterial ? `تعديل المادة: ${editingMaterial.name}` : 'إضافة مادة جديدة للمخزن'}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowMaterialForm(false);
                    setEditingMaterial(null);
                  }}
                  className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    اسم المادة <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={150}
                    value={matName}
                    onChange={(e) => setMatName(e.target.value)}
                    placeholder="اكتب اسم المادة (مثال: راوتر، كابل فايبر، نانو ستيشن...)"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    الوحدة <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={matUnit}
                    onChange={(e) => setMatUnit(e.target.value)}
                    placeholder="قطعة / متر / علبة"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {PRESET_UNITS.map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setMatUnit(u)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                          matUnit === u
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    الكمية بالمخزن <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={matStockQty}
                    onChange={(e) => setMatStockQty(e.target.value)}
                    dir="ltr"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    سعر المادة بالدينار العراقي (د.ع) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="250"
                    required
                    value={matUnitPrice}
                    onChange={(e) => setMatUnitPrice(e.target.value)}
                    dir="ltr"
                    placeholder="0"
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono font-bold text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    ملاحظات إضافية (اختياري)
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={matNotes}
                    onChange={(e) => setMatNotes(e.target.value)}
                    placeholder="تفاصيل الموديل أو المورد..."
                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowMaterialForm(false);
                    setEditingMaterial(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={busyKey === 'save_material'}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-md disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{busyKey === 'save_material' ? 'جاري الحفظ...' : editingMaterial ? 'حفظ التعديلات' : 'إضافة للمخزن'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Warehouse Materials List */}
          {filteredMaterials.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                <Package className="w-7 h-7" />
              </div>
              <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-200">
                {materials.length === 0
                  ? 'المخزن فارغ حالياً — لا توجد مواد مضافة'
                  : 'لا توجد مواد مطابقة للبحث'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {materials.length === 0
                  ? 'اضغط على زر "إضافة مادة للمخزن" لتسجيل المواد وتحديد كمياتها وأسعارها بالدينار العراقي، ثم تسليمها للفنيين.'
                  : 'جرّب البحث باسم آخر.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMaterials.map((item) => {
                const heldQty = technicianStocks
                  .filter((s) => s.materialId === item.id)
                  .reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);
                const isOutOfStock = item.stockQuantity <= 0;

                return (
                  <div
                    key={item.id}
                    className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm ${
                      isOutOfStock
                        ? 'border-rose-300 dark:border-rose-500/40'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                        <div className="min-w-0">
                          <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                            {item.name}
                          </h4>
                          <span className="inline-block mt-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            الوحدة: {item.unit}
                          </span>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-xl text-xs font-black shrink-0 ${
                            isOutOfStock
                              ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
                              : 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30'
                          }`}
                        >
                          {isOutOfStock ? 'نفد من المخزن' : `متوفر: ${formatQuantity(item.stockQuantity)} ${item.unit}`}
                        </span>
                      </div>

                      <div className="mt-3 space-y-2 text-xs">
                        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-between">
                          <span className="text-emerald-800 dark:text-emerald-300 font-bold">سعر المادة:</span>
                          <span className="font-mono font-black text-emerald-700 dark:text-emerald-400" dir="ltr">
                            {formatIQD(item.unitPrice)} / {item.unit}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                          <span className="text-slate-600 dark:text-slate-400">بعهدة الفنيين حالياً:</span>
                          <span className="font-bold text-indigo-700 dark:text-indigo-400">
                            {formatQuantity(heldQty)} {item.unit}
                          </span>
                        </div>

                        {item.notes && (
                          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 text-[11px] text-slate-600 dark:text-slate-300">
                            {item.notes}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={isOutOfStock}
                        onClick={() => handleQuickIssueFromMaterial(item)}
                        className="flex-1 py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-600 dark:bg-indigo-500/15 dark:hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white border border-indigo-200 dark:border-indigo-500/30 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>تسليم لفني</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditMaterialForm(item)}
                        className="py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-600 dark:bg-blue-500/15 dark:hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white border border-blue-200 dark:border-blue-500/30 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyKey === `del_mat_${item.id}`}
                        onClick={() => handleDeleteMat(item)}
                        className="p-2 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                        title="حذف المادة"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Issue to Technician & Technician Custody */}
      {activeTab === 'custody' && (
        <div className="space-y-6">
          {/* Issue Material to Technician Form */}
          <form
            onSubmit={handleIssueSubmit}
            className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <Send className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                تسليم مواد من المخزن إلى الفني (تحديد المواد التي يستلمها)
              </h3>
            </div>

            {materials.length === 0 || technicians.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 font-bold">
                {materials.length === 0
                  ? 'يرجى إضافة مواد في تبويب "مواد المخزن" أولاً لتتمكن من تسليمها للفنيين.'
                  : 'يرجى إضافة حسابات فنيين من الإعدادات أولاً لتسليمهم المواد.'}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      اختيار الفني المستلم <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={issueTechId}
                      onChange={(e) => setIssueTechId(e.target.value)}
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">-- اختر الفني --</option>
                      {technicians.map((tech) => (
                        <option key={tech.id} value={tech.id}>
                          {tech.fullName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      اختيار المادة من المخزن <span className="text-rose-500">*</span>
                    </label>
                    <select
                      required
                      value={issueMaterialId}
                      onChange={(e) => setIssueMaterialId(e.target.value)}
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">-- اختر المادة --</option>
                      {materials.map((m) => (
                        <option key={m.id} value={m.id} disabled={m.stockQuantity <= 0}>
                          {m.name} (المتوفر: {formatQuantity(m.stockQuantity)} {m.unit} · {formatIQD(m.unitPrice)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      الكمية المسلمة {selectedIssueMaterial ? `(${selectedIssueMaterial.unit})` : ''} <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      max={selectedIssueMaterial?.stockQuantity ?? undefined}
                      required
                      value={issueQty}
                      onChange={(e) => setIssueQty(e.target.value)}
                      dir="ltr"
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      ملاحظة التسليم (اختياري)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={issueNote}
                      onChange={(e) => setIssueNote(e.target.value)}
                      placeholder="مثال: عهدة صيانة الأسبوع"
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedIssueMaterial ? (
                      <span>
                        السعر المحدد بالمخزن: <strong className="text-emerald-700 dark:text-emerald-400">{formatIQD(selectedIssueMaterial.unitPrice)}</strong> لكل {selectedIssueMaterial.unit}
                      </span>
                    ) : (
                      <span>تُخصم الكمية مباشرة من المخزن الرئيسي وتُضاف إلى عهدة الفني.</span>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={busyKey === 'issue_material'}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>{busyKey === 'issue_material' ? 'جاري التسليم...' : 'تأكيد تسليم المادة للفني'}</span>
                  </button>
                </div>
              </>
            )}
          </form>

          {/* Technician Custody Breakdown */}
          <div className="space-y-3">
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <span>المواد المتوفرة حالياً في عهدة كل فني</span>
            </h3>

            {technicians.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500">
                لا يوجد فنيون مسجلون حالياً.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {technicians.map((tech) => {
                  const techStocks = technicianStocks.filter(
                    (s) => s.technicianId === tech.id && ((Number(s.quantity) || 0) > 0 || (Number(s.totalUsed) || 0) > 0)
                  );
                  const activeQtyTotal = techStocks.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);

                  return (
                    <div
                      key={tech.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center font-black text-sm">
                            {tech.fullName.charAt(0)}
                          </div>
                          <div>
                            <div className="text-sm font-black text-slate-900 dark:text-white">{tech.fullName}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              المتوفر بعهدته: {formatQuantity(activeQtyTotal)} وحدة
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setIssueTechId(tech.id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 text-xs font-bold hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          + تسليم مادة
                        </button>
                      </div>

                      {techStocks.length === 0 ? (
                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                          لم يستلم هذا الفني أي مواد من المخزن بعد.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {techStocks.map((st) => (
                            <div
                              key={st.id}
                              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                    {st.materialName}
                                  </span>
                                  <span className="block text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                    السعر: {formatIQD(st.unitPrice)} / {st.unit}
                                  </span>
                                </div>

                                <div className="text-left">
                                  <span
                                    className={`px-2.5 py-1 rounded-lg text-xs font-black inline-block ${
                                      st.quantity > 0
                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                    }`}
                                  >
                                    متبقي: {formatQuantity(st.quantity)} {st.unit}
                                  </span>
                                  <div className="text-[10px] text-slate-500 mt-1">
                                    استلم: {formatQuantity(st.totalReceived)} · صرف: {formatQuantity(st.totalUsed)}
                                  </div>
                                </div>
                              </div>

                              {st.quantity > 0 && (
                                returningStockId === st.id ? (
                                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
                                    <input
                                      type="number"
                                      min="0.01"
                                      step="any"
                                      max={st.quantity}
                                      value={returnQty}
                                      onChange={(e) => setReturnQty(e.target.value)}
                                      dir="ltr"
                                      className="w-24 p-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono font-bold"
                                    />
                                    <button
                                      type="button"
                                      disabled={busyKey === `ret_${st.id}`}
                                      onClick={() => handleConfirmReturn(st)}
                                      className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                                    >
                                      تأكيد الإرجاع
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setReturningStockId(null)}
                                      className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs"
                                    >
                                      إلغاء
                                    </button>
                                  </div>
                                ) : (
                                  <div className="pt-1 flex justify-end">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReturningStockId(st.id);
                                        setReturnQty(String(st.quantity));
                                      }}
                                      className="text-[11px] font-bold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer"
                                    >
                                      <Undo2 className="w-3 h-3" />
                                      <span>إرجاع للمخزن</span>
                                    </button>
                                  </div>
                                )
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Technician IQD Debts & Settlement + Consumption Log */}
      {activeTab === 'debts' && (
        <div className="space-y-6">
          {/* Technician Debt Settlement Cards */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Wallet className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                <span>الذمم المالية للفنيين بالدينار العراقي (تبقى في ذمة الفني حتى التصفير)</span>
              </h3>
            </div>

            {technicians.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-500">
                لا يوجد فنيون مسجلون حالياً.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {technicians.map((tech) => {
                  const matDebtAmount = getTechMaterialDebtAmount(tech);
                  const colDebtAmount = getTechCollectionDebtAmount(tech.id);
                  const debtAmount = matDebtAmount + colDebtAmount;
                  const unsettledList = getTechUnsettledUsages(tech.id);
                  const unsettledCollections = getTechUnsettledCollections(tech.id);
                  const hasDebt = debtAmount > 0 || unsettledList.length > 0 || unsettledCollections.length > 0;

                  return (
                    <div
                      key={tech.id}
                      className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm ${
                        hasDebt
                          ? 'border-rose-300 dark:border-rose-500/40'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                        <div>
                          <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white">{tech.fullName}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            مهام تحصيل: {unsettledCollections.length} · مواد مباعة: {unsettledList.length}
                          </div>
                          {hasDebt && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] font-bold">
                              {colDebtAmount > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                                  تحصيل المهام: {formatIQD(colDebtAmount)}
                                </span>
                              )}
                              {matDebtAmount > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                                  المواد: {formatIQD(matDebtAmount)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div
                          className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-black tabular-nums ${
                            hasDebt
                              ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300'
                              : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                          }`}
                          dir="ltr"
                        >
                          {formatIQD(debtAmount)}
                        </div>
                      </div>

                      {unsettledCollections.length > 0 && (
                        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                          <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                            <Coins className="w-3.5 h-3.5" />
                            <span>مبالغ تحصيل المهام من المشتركين ({unsettledCollections.length}):</span>
                          </div>
                          {unsettledCollections.map((t) => (
                            <div
                              key={t.id}
                              className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/30 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 dark:text-white truncate">
                                  {t.taskType} — {t.subscriberName}
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                  المهمة {t.taskNumber} · أُنجزت {formatArabicDateTime(t.completedAt)}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono font-black text-rose-700 dark:text-rose-400" dir="ltr">
                                  {formatIQD(t.collectionAmount || 0)}
                                </span>
                                {canSettleDebts && onSettleTaskCollection && (
                                  <button
                                    type="button"
                                    disabled={busyKey === `settle_tsk_${t.id}`}
                                    onClick={() => handleSettleSingleCollection(t)}
                                    className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 dark:bg-emerald-500/15 dark:hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-bold cursor-pointer"
                                    title="تصفير تحصيل هذه المهمة فقط"
                                  >
                                    تصفير
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {unsettledList.length > 0 && (
                        <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                          {unsettledCollections.length > 0 && (
                            <div className="text-[11px] font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1 pt-1">
                              <Package className="w-3.5 h-3.5" />
                              <span>المواد المصروفة بالذمة ({unsettledList.length}):</span>
                            </div>
                          )}
                          {unsettledList.map((u) => {
                            const isReturningThis = returningUsageId === u.id;
                            const retCalc = isReturningThis
                              ? calculateUsageReturnAmounts(u, Number(returningUsageQty) || 0)
                              : null;
                            const isLinked = !!u.materialId && u.materialId !== 'custom_request';

                            return (
                              <div
                                key={u.id}
                                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 dark:text-white truncate">
                                      {u.materialName} ({formatQuantity(u.quantity)} {u.unit})
                                    </div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                      المهمة {u.taskNumber} · {u.subscriberName} · {formatArabicDateTime(u.createdAt)}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="font-mono font-black text-rose-700 dark:text-rose-400 tabular-nums" dir="ltr">
                                      {formatIQD(u.totalAmount)}
                                    </span>
                                    {canSettleDebts && onReturnUnusedUsage && (
                                      <button
                                        type="button"
                                        disabled={busyKey === `ret_use_${u.id}`}
                                        onClick={() => {
                                          if (isReturningThis) {
                                            setReturningUsageId(null);
                                          } else {
                                            setReturningUsageId(u.id);
                                            setReturningUsageQty(String(u.quantity));
                                            setError(null);
                                          }
                                        }}
                                        className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-600 dark:bg-amber-500/15 dark:hover:bg-amber-600 text-amber-800 dark:text-amber-300 hover:text-white border border-amber-300 dark:border-amber-500/35 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                        title="إرجاع كمية غير مستخدمة للمخزن وخصم قيمتها من الذمة"
                                      >
                                        <Undo2 className="w-3 h-3" />
                                        <span>إرجاع</span>
                                      </button>
                                    )}
                                    {canSettleDebts && (
                                      <button
                                        type="button"
                                        disabled={busyKey === `settle_use_${u.id}`}
                                        onClick={() => handleSettleSingle(u)}
                                        className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 dark:bg-emerald-500/15 dark:hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-bold cursor-pointer"
                                        title="تصفير هذا المبلغ فقط"
                                      >
                                        تصفير
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {isReturningThis && retCalc && (
                                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-500/35 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <label className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                                        الكمية غير المستخدمة المراد إرجاعها ({u.unit}):
                                      </label>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="number"
                                          min="0.01"
                                          max={u.quantity}
                                          step="any"
                                          value={returningUsageQty}
                                          onChange={(e) => setReturningUsageQty(e.target.value)}
                                          dir="ltr"
                                          className="w-20 p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 text-xs font-mono font-bold text-slate-900 dark:text-white"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => setReturningUsageQty(String(u.quantity))}
                                          className="px-2 py-1 rounded-md bg-amber-200/70 dark:bg-amber-500/25 text-amber-900 dark:text-amber-200 text-[10px] font-bold cursor-pointer"
                                        >
                                          الكل
                                        </button>
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-amber-900 dark:text-amber-200 tabular-nums">
                                      <span>
                                        يُخصم من الذمة: <strong>{formatIQD(retCalc.refundAmount)}</strong>
                                        {isLinked ? ' · يُضاف لرصيد المخزن' : ' · غرض يدوي'}
                                      </span>
                                      <span>
                                        المتبقي بذمة الفني: <strong>{formatQuantity(retCalc.remainingQty)} {u.unit} ({formatIQD(retCalc.remainingAmount)})</strong>
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={busyKey === `ret_use_${u.id}`}
                                        onClick={() => handleConfirmReturnUnusedUsage(u)}
                                        className="flex-1 py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                                      >
                                        <Undo2 className="w-3.5 h-3.5" />
                                        <span>{busyKey === `ret_use_${u.id}` ? 'جاري الإرجاع...' : 'تأكيد الإرجاع للمخزن'}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setReturningUsageId(null)}
                                        className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold cursor-pointer"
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
                      )}

                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                        {!hasDebt ? (
                          <div className="text-xs text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>ذمة الفني مصفرة بالكامل (0 د.ع)</span>
                          </div>
                        ) : !canSettleDebts ? (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/20 px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-500/30">
                            <Ban className="w-3.5 h-3.5 shrink-0" />
                            <span>تصفير الذمم المالية مخصص للمدير أو الحسابات المخولة فقط</span>
                          </div>
                        ) : confirmSettleTechId === tech.id ? (() => {
                          let draftReturnedValue = 0;
                          let draftReturnedCount = 0;
                          unsettledList.forEach((u) => {
                            const val = Number((settleReturnDraft[u.id] || '').trim());
                            if (!isNaN(val) && val > 0) {
                              const calc = calculateUsageReturnAmounts(u, val);
                              draftReturnedValue += calc.refundAmount;
                              if (calc.validReturnQty > 0) draftReturnedCount += 1;
                            }
                          });
                          const netCashDue = Math.max(0, Math.round(debtAmount - draftReturnedValue));

                          return (
                            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-500/40 space-y-2.5">
                              <div className="space-y-0.5">
                                <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                                  تصفية ذمة الفني {tech.fullName} وإرجاع المواد غير المستخدمة
                                </p>
                                {unsettledList.length > 0 && (
                                  <p className="text-[11px] text-amber-800/85 dark:text-amber-300/85">
                                    أدخل الكمية غير المستخدمة لكل مادة لإرجاعها للمخزن وخصم قيمتها من الذمة قبل التصفير (اتركها 0 إذا استُخدمت بالكامل).
                                  </p>
                                )}
                              </div>

                              {unsettledList.length > 0 && (
                                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                                  {unsettledList.map((u) => {
                                    const enteredStr = settleReturnDraft[u.id] || '';
                                    const enteredNum = Number(enteredStr);
                                    const calc =
                                      enteredStr.trim() !== '' && !isNaN(enteredNum) && enteredNum > 0
                                        ? calculateUsageReturnAmounts(u, enteredNum)
                                        : null;

                                    return (
                                      <div
                                        key={`settle_row_${u.id}`}
                                        className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                      >
                                        <div className="min-w-0">
                                          <div className="font-bold text-slate-900 dark:text-white truncate">
                                            {u.materialName} ({formatQuantity(u.quantity)} {u.unit})
                                          </div>
                                          <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                                            {formatIQD(u.totalAmount)}
                                            {calc && (
                                              <span className="text-amber-700 dark:text-amber-400 font-bold mr-1.5">
                                                ← يُخصم {formatIQD(calc.refundAmount)} (مُرجَع للمخزن)
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-1 shrink-0">
                                          <span className="text-[10px] text-slate-500">مُرجَع:</span>
                                          <input
                                            type="number"
                                            min="0"
                                            max={u.quantity}
                                            step="any"
                                            value={enteredStr}
                                            placeholder="0"
                                            onChange={(e) =>
                                              setSettleReturnDraft((prev) => ({
                                                ...prev,
                                                [u.id]: e.target.value,
                                              }))
                                            }
                                            dir="ltr"
                                            className="w-16 p-1 rounded-md bg-slate-50 dark:bg-slate-950 border border-amber-300 dark:border-amber-500/40 text-[11px] font-mono font-bold text-slate-900 dark:text-white"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setSettleReturnDraft((prev) => ({
                                                ...prev,
                                                [u.id]: String(u.quantity),
                                              }))
                                            }
                                            className="px-1.5 py-1 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 text-[10px] font-bold cursor-pointer"
                                          >
                                            الكل
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-amber-200 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                                <span className="text-amber-900 dark:text-amber-300 font-bold">
                                  مواد مُرجَعة ({draftReturnedCount}): {formatIQD(draftReturnedValue)}
                                </span>
                                <span className="text-emerald-700 dark:text-emerald-400 font-black">
                                  صافي التحصيل والتصفير: {formatIQD(netCashDue)}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyKey === `settle_${tech.id}`}
                                  onClick={() => handleConfirmSettleTech(tech)}
                                  className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-4 h-4" />
                                  <span>
                                    {busyKey === `settle_${tech.id}`
                                      ? 'جاري التنفيذ...'
                                      : draftReturnedCount > 0
                                        ? `إرجاع غير المستخدم وتصفير (${formatIQD(netCashDue)})`
                                        : 'نعم، تصفير الذمة الآن'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmSettleTechId(null);
                                    setSettleReturnDraft({});
                                  }}
                                  className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </div>
                            </div>
                          );
                        })() : (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmSettleTechId(tech.id);
                              setSettleReturnDraft({});
                              setReturningUsageId(null);
                              setError(null);
                            }}
                            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-md cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                            <span>
                              {unsettledList.length > 0
                                ? `تصفير الذمة / إرجاع غير المستخدم (${formatIQD(debtAmount)})`
                                : `تصفير ذمة الفني بالكامل (${formatIQD(debtAmount)})`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* All Material Usages Ledger (Free vs Paid IQD) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  سجل صرف المواد على المهام ({filteredUsages.length})
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={usageTechFilter}
                  onChange={(e) => setUsageTechFilter(e.target.value)}
                  className="p-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-200"
                >
                  <option value="all">كل الفنيين</option>
                  {technicians.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'unsettled', label: 'بمبلغ (في الذمة)' },
                  { id: 'settled', label: 'تم تصفيرها' },
                  { id: 'free', label: 'مجاني' },
                ] as { id: UsageFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setUsageFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    usageFilter === f.id
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 border-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredUsages.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                لا توجد عمليات صرف مواد مسجلة مطابقة للتصفية الحالية.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredUsages.map((u) => (
                  <div
                    key={u.id}
                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      u.billingType === 'free'
                        ? 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                        : u.isSettled
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/15 border-emerald-200 dark:border-emerald-500/25'
                          : 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-500/30'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {u.materialName} ({formatQuantity(u.quantity)} {u.unit})
                        </span>
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400" dir="ltr">
                          {u.taskNumber}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 font-semibold">
                          المشترك: {u.subscriberName}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-2">
                        <span>الفني: <strong className="text-slate-800 dark:text-slate-200">{u.technicianName}</strong></span>
                        <span>·</span>
                        <span>سعر المخزن المرجعي: {formatIQD(u.referenceUnitPrice)}</span>
                        <span>·</span>
                        <span>{formatArabicDateTime(u.createdAt)}</span>
                      </div>
                      {u.note && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">ملاحظة: {u.note}</div>
                      )}
                      {u.returnedQuantity && u.returnedQuantity > 0 && (
                        <div className="text-[10px] text-amber-800 dark:text-amber-300 font-bold">
                          تم إرجاع {formatQuantity(u.returnedQuantity)} {u.unit} غير مستخدمة للمخزن
                        </div>
                      )}
                      {u.isSettled && u.billingType === 'paid' && u.settledAt && (
                        <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold">
                          تم التصفير بواسطة {u.settledBy || 'المدير'} بتاريخ {formatArabicDateTime(u.settledAt)}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {u.billingType === 'free' ? (
                        <span className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold flex items-center gap-1">
                          <Ban className="w-3.5 h-3.5" />
                          <span>مجاني (0 د.ع)</span>
                        </span>
                      ) : (
                        <>
                          <span
                            className={`px-2.5 py-1 rounded-lg font-black tabular-nums ${
                              u.isSettled
                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                            }`}
                            dir="ltr"
                          >
                            {formatIQD(u.totalAmount)}
                          </span>
                          <span
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                              u.isSettled
                                ? 'bg-emerald-600 text-white'
                                : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30'
                            }`}
                          >
                            {u.isSettled ? 'تم التصفير' : 'في ذمة الفني'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Warehouse Transfer & Settlement History */}
      {activeTab === 'transfers' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <ArrowRightLeft className="w-5 h-5 text-slate-700 dark:text-slate-300" />
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              سجل حركات المخزن والتسليم وتصفير الذمم ({materialTransfers.length})
            </h3>
          </div>

          {materialTransfers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              لا توجد حركات مسجلة في المخزن حتى الآن.
            </div>
          ) : (
            <div className="space-y-2.5">
              {materialTransfers.map((tr) => (
                <div
                  key={tr.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          tr.type === 'issue_to_tech'
                            ? 'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
                            : tr.type === 'return_to_warehouse'
                              ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {tr.type === 'issue_to_tech'
                          ? 'تسليم مادة لفني'
                          : tr.type === 'return_to_warehouse'
                            ? 'إرجاع مادة للمخزن'
                            : 'تصفير ذمة مالية'}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">{tr.technicianName}</span>
                      {tr.materialName && (
                        <span className="text-slate-700 dark:text-slate-300">
                          · {tr.materialName} ({formatQuantity(tr.quantity)} {tr.unit || ''})
                        </span>
                      )}
                      {typeof tr.amountCleared === 'number' && tr.amountCleared > 0 && (
                        <span
                          className={`font-mono font-black ${
                            tr.type === 'return_to_warehouse'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                          dir="ltr"
                        >
                          {tr.type === 'return_to_warehouse' ? `خصم ${formatIQD(tr.amountCleared)}` : formatIQD(tr.amountCleared)}
                        </span>
                      )}
                    </div>
                    {tr.note && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">{tr.note}</div>
                    )}
                  </div>

                  <div className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    بواسطة: {tr.performedBy} · {formatArabicDateTime(tr.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
