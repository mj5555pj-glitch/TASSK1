import React, { useMemo, useState } from 'react';
import {
  User,
  MaterialItem,
  WarehouseMaterialRequest,
  MaterialRequestStatus,
} from '../types';
import { formatIQD, formatQuantity, getRequestItems } from '../utils/warehouse';
import { formatArabicDateTime } from '../utils/time';
import { getSupervisorType } from '../utils/permissions';
import { ActionSignatureFooter } from './ActionSignatureFooter';
import {
  PackagePlus,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Shield,
  Search,
  AlertCircle,
  X,
  ArrowLeft,
  Coins,
  User as UserIcon,
  Wrench,
} from 'lucide-react';

interface Props {
  currentUser: User;
  allUsers?: User[];
  materialRequests: WarehouseMaterialRequest[];
  materials: MaterialItem[];
  onSupervisorReview?: (params: {
    requestId: string;
    approve: boolean;
    note?: string;
  }) => Promise<void>;
  onManagerApprove?: (params: {
    requestId: string;
    note?: string;
  }) => Promise<void>;
  onManagerReject?: (params: {
    requestId: string;
    note?: string;
  }) => Promise<void>;
  onConfirmReturnPendingRequest?: (params: {
    requestId: string;
    note?: string;
  }) => Promise<{ returnedItemsCount: number; totalReturnedQty: number; alreadyReturnedCount: number } | void>;
  standalone?: boolean;
}

type FilterKey = 'actionable' | 'pending_supervisor' | 'pending_manager' | 'approved' | 'rejected' | 'all';

export const MaterialRequestsPanel: React.FC<Props> = ({
  currentUser,
  allUsers = [],
  materialRequests,
  materials,
  onSupervisorReview,
  onManagerApprove,
  onManagerReject,
  onConfirmReturnPendingRequest,
  standalone = false,
}) => {
  const isManager = currentUser.role === 'manager';
  const isMaintenanceSupervisor =
    currentUser.role === 'supervisor' && getSupervisorType(currentUser) === 'maintenance';
  const isAccountsSupervisor =
    currentUser.role === 'supervisor' && getSupervisorType(currentUser) === 'accounts';

  const [activeFilter, setActiveFilter] = useState<FilterKey>('actionable');
  const [searchQuery, setSearchQuery] = useState('');
  const [noteByRequestId, setNoteByRequestId] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const pendingSupervisor = materialRequests.filter((r) => r.status === 'pending_supervisor').length;
    const pendingManager = materialRequests.filter((r) => r.status === 'pending_manager').length;
    const approved = materialRequests.filter((r) => r.status === 'approved').length;
    const rejected = materialRequests.filter(
      (r) => r.status === 'rejected_supervisor' || r.status === 'rejected_manager'
    ).length;
    const actionable = isMaintenanceSupervisor
      ? pendingSupervisor
      : isAccountsSupervisor
        ? pendingManager
        : isManager
          ? pendingSupervisor + pendingManager
          : 0;
    return {
      actionable,
      pendingSupervisor,
      pendingManager,
      approved,
      rejected,
      all: materialRequests.length,
    };
  }, [materialRequests, isMaintenanceSupervisor, isAccountsSupervisor, isManager]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materialRequests.filter((req) => {
      const matchesFilter = (() => {
        switch (activeFilter) {
          case 'actionable':
            return isMaintenanceSupervisor
              ? req.status === 'pending_supervisor'
              : isAccountsSupervisor
                ? req.status === 'pending_manager'
                : isManager
                  ? req.status === 'pending_supervisor' || req.status === 'pending_manager'
                  : true;
          case 'pending_supervisor':
            return req.status === 'pending_supervisor';
          case 'pending_manager':
            return req.status === 'pending_manager';
          case 'approved':
            return req.status === 'approved';
          case 'rejected':
            return req.status === 'rejected_supervisor' || req.status === 'rejected_manager';
          case 'all':
          default:
            return true;
        }
      })();

      if (!matchesFilter) return false;
      if (!q) return true;
      const itemNames = getRequestItems(req).map((it) => it.materialName.toLowerCase()).join(' ');
      return (
        req.materialName.toLowerCase().includes(q) ||
        itemNames.includes(q) ||
        req.technicianName.toLowerCase().includes(q) ||
        req.subscriberName.toLowerCase().includes(q) ||
        req.taskNumber.toLowerCase().includes(q) ||
        (req.note || '').toLowerCase().includes(q)
      );
    });
  }, [materialRequests, activeFilter, searchQuery, isMaintenanceSupervisor, isAccountsSupervisor, isManager]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const handleSupervisorAction = async (req: WarehouseMaterialRequest, approve: boolean) => {
    if (!onSupervisorReview) return;
    setError(null);
    try {
      setBusyId(req.id);
      await onSupervisorReview({
        requestId: req.id,
        approve,
        note: noteByRequestId[req.id] || '',
      });
      setNoteByRequestId((prev) => {
        const next = { ...prev };
        delete next[req.id];
        return next;
      });
      showToast(
        approve
          ? `تمت الموافقة على طلب "${req.materialName}" وتحويله لمسؤول الحسابات للموافقة النهائية.`
          : `تم رفض طلب "${req.materialName}" للفني ${req.technicianName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحديث حالة الطلب.');
    } finally {
      setBusyId(null);
    }
  };

  const handleManagerAction = async (req: WarehouseMaterialRequest, approve: boolean) => {
    setError(null);
    try {
      setBusyId(req.id);
      if (approve) {
        if (!onManagerApprove) return;
        await onManagerApprove({
          requestId: req.id,
          note: noteByRequestId[req.id] || '',
        });
        showToast(
          `تمت الموافقة على "${req.materialName}" وتسجيله في ذمة الفني ${req.technicianName} (حتى لو كان مجانياً) لحين إتمام المهمة وتحديد المصروف وإرجاع الباقي للمخزن.`
        );
      } else {
        if (!onManagerReject) return;
        await onManagerReject({
          requestId: req.id,
          note: noteByRequestId[req.id] || '',
        });
        showToast(
          `تم رفض طلب "${req.materialName}" من قبل ${isManager ? 'المدير' : 'مسؤول الحسابات'}.`
        );
      }
      setNoteByRequestId((prev) => {
        const next = { ...prev };
        delete next[req.id];
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تنفيذ الموافقة أو الرفض على الطلب.');
    } finally {
      setBusyId(null);
    }
  };

  const getStatusMeta = (
    status: MaterialRequestStatus,
    custodyStatus?: 'in_custody' | 'pending_return' | 'reconciled'
  ) => {
    switch (status) {
      case 'pending_supervisor':
        return {
          label: 'بانتظار موافقة مسؤول الصيانات',
          className:
            'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30',
        };
      case 'pending_manager':
        return {
          label: 'وافق مسؤول الصيانات · بانتظار موافقة مسؤول الحسابات',
          className:
            'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/30',
        };
      case 'approved':
        if (custodyStatus === 'in_custody') {
          return {
            label: 'بذمة الفني (بانتظار تحديد المصروف)',
            className:
              'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-500/15 border-violet-200 dark:border-violet-500/30',
          };
        }
        if (custodyStatus === 'pending_return') {
          return {
            label: 'بذمة الفني — بانتظار الإرجاع للمخزن',
            className:
              'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40',
          };
        }
        if (custodyStatus === 'reconciled') {
          return {
            label: 'تم الجرد وتصفير الذمة',
            className:
              'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30',
          };
        }
        return {
          label: 'تمت الموافقة والتسجيل في ذمة الفني',
          className:
            'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30',
        };
      case 'rejected_supervisor':
        return {
          label: 'مرفوض من مسؤول الصيانات',
          className:
            'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30',
        };
      case 'rejected_manager':
        return {
          label: 'مرفوض من مسؤول الحسابات أو المدير',
          className:
            'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30',
        };
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      {standalone && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                طلبات المخزن من الفنيين
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                مسار الاعتماد: طلب الفني ← موافقة مسؤول الصيانات ← موافقة مسؤول الحسابات (أو المدير بدل أي منهما)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
            <span>بانتظار مسؤول الصيانات: {counts.pendingSupervisor}</span>
            <span aria-hidden="true">·</span>
            <span>بانتظار مسؤول الحسابات: {counts.pendingManager}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400">معتمد: {counts.approved}</span>
          </div>
        </div>
      )}

      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/40 text-rose-800 dark:text-rose-300 text-xs sm:text-sm font-bold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 rounded-lg hover:bg-rose-200/40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter bar + Search */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveFilter('actionable')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeFilter === 'actionable'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {isManager ? 'بانتظار المراجعة أو الموافقة' : 'بانتظار موافقتي'} ({counts.actionable})
          </button>

          {(isManager || isAccountsSupervisor) && (
            <button
              type="button"
              onClick={() => setActiveFilter('pending_supervisor')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeFilter === 'pending_supervisor'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              بانتظار مسؤول الصيانات ({counts.pendingSupervisor})
            </button>
          )}

          {(isManager || isMaintenanceSupervisor) && (
            <button
              type="button"
              onClick={() => setActiveFilter('pending_manager')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeFilter === 'pending_manager'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              بانتظار مسؤول الحسابات ({counts.pendingManager})
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveFilter('approved')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeFilter === 'approved'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            الموافق عليها ({counts.approved})
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('rejected')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeFilter === 'rejected'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            المرفوضة ({counts.rejected})
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeFilter === 'all'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            الكل ({counts.all})
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute right-3 top-2.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث باسم الغرض، الفني، المشترك، أو رقم المهمة..."
            className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Requests List */}
      {filteredRequests.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
            <PackagePlus className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            لا توجد طلبات مخزن في هذا القسم حالياً
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            عندما يقدّم أي فني طلب غرض من المخزن من داخل مهمته مع سعر الصرف، سيظهر هنا لمسؤول الصيانات أولاً ثم لمسؤول الحسابات للموافقة النهائية، ويمكن للمدير الموافقة بدل أي منهما.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filteredRequests.map((req) => {
            const statusMeta = getStatusMeta(req.status, req.custodyStatus);
            const items = getRequestItems(req);
            const isMultiItem = items.length > 1;

            // Aggregate requested quantities per linked materialId for accurate stock checking
            const requestedByMatId = new Map<string, number>();
            items.forEach((it) => {
              if (it.materialId && it.materialId !== 'custom_request') {
                requestedByMatId.set(
                  it.materialId,
                  Number(((requestedByMatId.get(it.materialId) || 0) + (Number(it.quantity) || 0)).toFixed(3))
                );
              }
            });

            const shortageNames: string[] = [];
            requestedByMatId.forEach((neededQty, matId) => {
              const linked = materials.find((m) => m.id === matId);
              if (linked && (Number(linked.stockQuantity) || 0) < neededQty) {
                shortageNames.push(linked.name);
              }
            });
            const stockInsufficient = shortageNames.length > 0;
            const canSupervisorAct =
              (isMaintenanceSupervisor || isManager) &&
              req.status === 'pending_supervisor' &&
              !!onSupervisorReview;
            const canManagerDirectApproveFromStage1 =
              isManager && req.status === 'pending_supervisor' && !!onManagerApprove;
            const canManagerAct =
              (isAccountsSupervisor || isManager) &&
              req.status === 'pending_manager' &&
              !!onManagerApprove;
            const isBusy = busyId === req.id;

            return (
              <div
                key={req.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-xs"
              >
                <div className="space-y-3">
                  {/* Top Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                          {isMultiItem ? `طلب ${items.length} أغراض من المخزن` : items[0].materialName}
                        </h4>
                        {isMultiItem ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 tabular-nums">
                            {items.length} بنود
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                            × {formatQuantity(items[0].quantity)} {items[0].unit}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex-wrap">
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400" dir="ltr">
                          {req.taskNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="flex items-center gap-1 text-slate-700 dark:text-slate-300 font-semibold">
                          <Wrench className="w-3 h-3" />
                          <span>{req.technicianName}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="flex items-center gap-1">
                          <UserIcon className="w-3 h-3" />
                          <span>{req.subscriberName}</span>
                        </span>
                      </div>
                    </div>

                    <div className="text-left shrink-0">
                      <div className="flex items-center gap-1 text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-400 font-mono tabular-nums" dir="ltr">
                        <Coins className="w-3.5 h-3.5 shrink-0" />
                        <span>{req.disbursementPrice > 0 ? formatIQD(req.disbursementPrice) : 'مجاني (0 د.ع)'}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 text-right">
                        {isMultiItem ? 'إجمالي سعر الصرف' : 'سعر الصرف'}
                      </div>
                    </div>
                  </div>

                  {/* Status + Timestamp */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${statusMeta.className}`}>
                      {statusMeta.label}
                    </span>

                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatArabicDateTime(req.createdAt)}</span>
                    </div>
                  </div>

                  {/* Requested items breakdown + stock check */}
                  <div className="space-y-1.5">
                    {items.map((it, idx) => {
                      const linkedMat =
                        it.materialId && it.materialId !== 'custom_request'
                          ? materials.find((m) => m.id === it.materialId)
                          : undefined;
                      const neededTotal =
                        it.materialId && it.materialId !== 'custom_request'
                          ? requestedByMatId.get(it.materialId) || it.quantity
                          : it.quantity;
                      const rowShort =
                        linkedMat !== undefined && (Number(linkedMat.stockQuantity) || 0) < neededTotal;

                      return (
                        <div
                          key={`${req.id}_item_${idx}`}
                          className={`px-3 py-2 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                            rowShort
                              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-500/40'
                              : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                              <span>{it.materialName}</span>
                              <span className="text-indigo-700 dark:text-indigo-300 tabular-nums">
                                × {formatQuantity(it.quantity)} {it.unit}
                              </span>
                            </div>
                            {linkedMat && (
                              <div
                                className={`text-[10px] mt-0.5 tabular-nums ${
                                  rowShort
                                    ? 'text-rose-700 dark:text-rose-300 font-bold'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                المتوفر بالمخزن: {formatQuantity(linkedMat.stockQuantity)} {linkedMat.unit} · سعر المخزن: {formatIQD(linkedMat.unitPrice)}
                              </div>
                            )}
                          </div>
                          <span
                            className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0"
                            dir="ltr"
                          >
                            {it.disbursementPrice > 0 ? formatIQD(it.disbursementPrice) : 'مجاني'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {req.note && req.note.trim().length > 0 && (
                    <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-bold text-slate-500 dark:text-slate-400 ml-1">ملاحظة الفني:</span>
                      <span>{req.note}</span>
                    </div>
                  )}

                  {/* Workflow Audit Trail */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      1. طلب الفني ({req.technicianName})
                    </span>
                    <ArrowLeft className="w-3 h-3 shrink-0 text-slate-400" />
                    <span
                      className={
                        req.supervisorReviewedAt
                          ? req.status === 'rejected_supervisor'
                            ? 'font-bold text-rose-600 dark:text-rose-400'
                            : 'font-bold text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400 font-semibold'
                      }
                    >
                      2. مسؤول الصيانات
                      {req.supervisorReviewedBy ? ` (${req.supervisorReviewedBy})` : ' (بانتظار الموافقة)'}
                    </span>
                    <ArrowLeft className="w-3 h-3 shrink-0 text-slate-400" />
                    <span
                      className={
                        req.managerReviewedAt
                          ? req.status === 'rejected_manager'
                            ? 'font-bold text-rose-600 dark:text-rose-400'
                            : 'font-bold text-emerald-700 dark:text-emerald-400'
                          : req.status === 'pending_manager'
                            ? 'text-indigo-700 dark:text-indigo-400 font-semibold'
                            : 'text-slate-400 dark:text-slate-500'
                      }
                    >
                      3. مسؤول الحسابات (أو المدير)
                      {req.managerReviewedBy ? ` (${req.managerReviewedBy})` : ''}
                    </span>
                  </div>

                  {req.supervisorNote && (
                    <div className="text-[11px] text-indigo-800 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-500/25 px-3 py-1.5 rounded-lg">
                      <span className="font-bold ml-1">ملاحظة مسؤول الصيانات:</span>
                      <span>{req.supervisorNote}</span>
                    </div>
                  )}

                  {req.managerNote && (
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/25 px-3 py-1.5 rounded-lg">
                      <span className="font-bold ml-1">ملاحظة الحسابات/المدير:</span>
                      <span>{req.managerNote}</span>
                    </div>
                  )}
                </div>

                {/* Action Footer for Stage 1 (Maintenance Supervisor or Manager override) */}
                {canSupervisorAct && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <input
                      type="text"
                      maxLength={400}
                      value={noteByRequestId[req.id] || ''}
                      onChange={(e) =>
                        setNoteByRequestId((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder={
                        isManager
                          ? 'ملاحظة المدير (اختياري)...'
                          : 'ملاحظة مسؤول الصيانات (اختياري)...'
                      }
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                    />
                    {canManagerDirectApproveFromStage1 && stockInsufficient && (
                      <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                        الكمية بالمخزن غير كافية للمادة ({shortageNames.join('، ')}) — لا يمكن الصرف النهائي المباشر قبل زيادة الكمية بالمخزن.
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSupervisorAction(req, true)}
                        className="flex-1 min-w-[150px] py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>
                          {isBusy ? 'جاري التنفيذ...' : 'موافقة وتحويل لمسؤول الحسابات'}
                        </span>
                      </button>
                      {canManagerDirectApproveFromStage1 && (
                        <button
                          type="button"
                          disabled={isBusy || stockInsufficient}
                          onClick={() => handleManagerAction(req, true)}
                          className="flex-1 min-w-[150px] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                          <Shield className="w-4 h-4 shrink-0" />
                          <span>{isBusy ? 'جاري التسجيل...' : 'موافقة نهائية مباشرة'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSupervisorAction(req, false)}
                        className="py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-600 dark:bg-rose-500/15 dark:hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-500/30 text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>رفض</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Action Footer for Stage 2 (Accounts Supervisor or Manager override) */}
                {canManagerAct && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <input
                      type="text"
                      maxLength={400}
                      value={noteByRequestId[req.id] || ''}
                      onChange={(e) =>
                        setNoteByRequestId((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder={
                        isManager
                          ? 'ملاحظة المدير (اختياري)...'
                          : 'ملاحظة مسؤول الحسابات (اختياري)...'
                      }
                      className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                    {stockInsufficient && (
                      <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                        الكمية بالمخزن غير كافية للمادة ({shortageNames.join('، ')}) — يرجى زيادة كميتها بالمخزن قبل الموافقة.
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy || stockInsufficient}
                        onClick={() => handleManagerAction(req, true)}
                        className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                      >
                        <Shield className="w-4 h-4 shrink-0" />
                        <span>{isBusy ? 'جاري التسجيل...' : 'موافقة وتسجيل بذمة الفني'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleManagerAction(req, false)}
                        className="py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-600 dark:bg-rose-500/15 dark:hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-500/30 text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>رفض</span>
                      </button>
                    </div>
                  </div>
                )}

                {isAccountsSupervisor && req.status === 'pending_supervisor' && (
                  <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>بانتظار موافقة مسؤول الصيانات أولاً قبل وصوله إليك.</span>
                  </div>
                )}

                {isMaintenanceSupervisor && req.status === 'pending_manager' && (
                  <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-indigo-700 dark:text-indigo-300 font-semibold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>تمت موافقة مسؤول الصيانات · بانتظار موافقة مسؤول الحسابات أو المدير.</span>
                  </div>
                )}

                {req.status === 'approved' && req.custodyStatus === 'pending_return' && (
                  <div className="pt-3 border-t border-amber-200 dark:border-amber-500/35 space-y-2">
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/35 space-y-1 text-[11px]">
                      <div className="font-black text-amber-900 dark:text-amber-200">
                        أغراض لم تُصرف — بذمة الفني لحين الإرجاع للمخزن:
                      </div>
                      {(req.pendingReturnItems && req.pendingReturnItems.length > 0
                        ? req.pendingReturnItems
                        : getRequestItems(req)
                      ).map((it, idx) => (
                        <div key={`${req.id}_pr_${idx}`} className="flex items-center justify-between gap-2 text-amber-900 dark:text-amber-200">
                          <span className="font-bold">
                            {it.materialName} × {formatQuantity(it.quantity)} {it.unit}
                          </span>
                          <span className="font-mono font-bold" dir="ltr">
                            {it.disbursementPrice > 0 ? formatIQD(it.disbursementPrice) : 'مجاني'}
                          </span>
                        </div>
                      ))}
                    </div>

                    {(isManager || isAccountsSupervisor) && onConfirmReturnPendingRequest && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setError(null);
                          setToast(null);
                          setBusyId(req.id);
                          try {
                            const res = await onConfirmReturnPendingRequest({
                              requestId: req.id,
                              note: (noteByRequestId[req.id] || '').trim() || undefined,
                            });
                            setNoteByRequestId((prev) => ({ ...prev, [req.id]: '' }));
                            if (res && res.alreadyReturnedCount > 0 && res.totalReturnedQty === 0) {
                              setToast(`تم تصفير طلب المرتجع للفني (${req.technicianName}) — المواد كانت مُرجعة للمخزن مسبقاً دون تكرار الإضافة.`);
                            } else {
                              setToast(`تم استلام المرتجع من الفني (${req.technicianName}) وإرجاعه للمخزن وتصفير الذمة.`);
                            }
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'تعذر تأكيد استلام المرتجع.');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{isBusy ? 'جاري الاستلام والتصفير...' : 'استلام المرتجع للمخزن وتصفير الذمة'}</span>
                      </button>
                    )}
                  </div>
                )}

                <ActionSignatureFooter
                  compact
                  allUsers={allUsers}
                  items={[
                    { label: 'طلب بواسطة', name: req.technicianName, userId: req.technicianId, role: 'technician', tone: 'blue' },
                    ...(req.supervisorReviewedBy
                      ? [{
                          label: req.status === 'rejected_supervisor' ? 'رفض المرحلة 1' : 'موافقة المرحلة 1',
                          name: req.supervisorReviewedBy,
                          userId: req.supervisorReviewedById,
                          tone: req.status === 'rejected_supervisor' ? 'rose' as const : 'indigo' as const,
                        }]
                      : []),
                    ...(req.managerReviewedBy
                      ? [{
                          label: req.status === 'rejected_manager' ? 'رفض الاعتماد النهائي' : 'الاعتماد النهائي',
                          name: req.managerReviewedBy,
                          userId: req.managerReviewedById,
                          tone: req.status === 'rejected_manager' ? 'rose' as const : 'emerald' as const,
                        }]
                      : []),
                    ...(req.custodyReconciledBy
                      ? [{
                          label: req.custodyStatus === 'reconciled' ? 'تصفير الذمة' : 'جرد المواد',
                          name: req.custodyReconciledBy,
                          tone: 'cyan' as const,
                        }]
                      : []),
                  ]}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
