import React, { useMemo, useState } from 'react';
import {
  CompanyRecord,
  DeductionSettings,
  MaintenanceTask,
  SupervisorPermissions,
  SupervisorType,
  User,
  UserRole,
} from '../types';
import {
  ACCOUNT_ROLE_META,
  ACCOUNTS_SUPERVISOR_PERMISSIONS,
  COMPANY_EMPLOYEE_ROLE_ORDER,
  DEFAULT_FOLLOW_UP_PERMISSIONS,
  DEFAULT_SUPERVISOR_PERMISSIONS,
  EMPTY_PERMISSIONS,
  FOLLOW_UP_EXTENDED_PERMISSIONS,
  FULL_MANAGER_PERMISSIONS,
  OPERATIONS_ONLY_PERMISSIONS,
  SUPERVISOR_PERMISSION_ITEMS,
  SUPERVISOR_TYPE_META,
  SUPERVISOR_TYPE_ORDER,
  getAccountRoleLabel,
  getEffectivePermissions,
  getSupervisorType,
  isAccountActive,
} from '../utils/permissions';
import { DEFAULT_DEDUCTION_SETTINGS, formatDeductionAmount } from '../utils/deductions';
import {
  getCompanyMaxEmployees,
  isCompanyEmployeeLimitReached,
  isSingleDeviceRestrictedRole,
} from '../utils/device';
import { evaluateAllTechnicians } from '../utils/evaluation';
import { ActionSignatureFooter } from './ActionSignatureFooter';
import {
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Phone,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
  Smartphone,
  Square,
  Star,
  Trash2,
  Unlink,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Ban,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';

interface Props {
  currentUser: User;
  users: User[];
  allUsersForUniqueness?: User[];
  company?: CompanyRecord | null;
  tasks?: MaintenanceTask[];
  deductionSettings?: DeductionSettings;
  deductionUnitLabel?: string;
  onOpenDeductions?: () => void;
  onSaveUser: (user: User) => Promise<void>;
  onDeleteUser: (userId: string) => Promise<void>;
  onToggleUserActive?: (user: User, nextActive: boolean) => Promise<void>;
  onReleaseUserDevice?: (user: User) => Promise<void>;
  onClose: () => void;
}

type RoleFilter = 'all' | UserRole;
type ActiveStatusFilter = 'all' | 'active' | 'inactive';

const ROLE_ICON_MAP: Record<UserRole, React.ComponentType<{ className?: string }>> = {
  owner: Shield,
  manager: Shield,
  supervisor: ShieldCheck,
  follow_up: ClipboardCheck,
  technician: Wrench,
};

const TECH_STATUS_OPTIONS: { value: User['status']; label: string }[] = [
  { value: 'available', label: 'متاح' },
  { value: 'busy', label: 'مشغول' },
  { value: 'offline', label: 'غير متصل' },
];

const ROLE_SORT_PRIORITY: Record<UserRole, number> = {
  owner: -1,
  manager: 0,
  supervisor: 1,
  follow_up: 2,
  technician: 3,
};

export const AccountsManagementModal: React.FC<Props> = ({
  currentUser,
  users,
  allUsersForUniqueness,
  company = null,
  tasks = [],
  deductionSettings = DEFAULT_DEDUCTION_SETTINGS,
  deductionUnitLabel = 'د.ع',
  onOpenDeductions,
  onSaveUser,
  onDeleteUser,
  onToggleUserActive,
  onReleaseUserDevice,
  onClose,
}) => {
  const isManager = currentUser.role === 'manager';
  const selectableRoles: UserRole[] = COMPANY_EMPLOYEE_ROLE_ORDER;

  const companyEmployeesCount = useMemo(
    () => users.filter((u) => u.role !== 'manager' && u.role !== 'owner').length,
    [users]
  );
  const maxEmployees = getCompanyMaxEmployees(company);
  const isEmployeeLimitReached = isCompanyEmployeeLimitReached(company, companyEmployeesCount);

  // Filters & search
  const [roleFilter, setRoleFilter] = useState<RoleFilter>(isManager ? 'all' : 'technician');
  const [statusFilter, setStatusFilter] = useState<ActiveStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [releasingDeviceUserId, setReleasingDeviceUserId] = useState<string | null>(null);

  // Form state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Editable fields
  const [role, setRole] = useState<UserRole>('technician');
  const [supervisorType, setSupervisorType] = useState<SupervisorType>('maintenance');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [status, setStatus] = useState<User['status']>('available');
  const [permissions, setPermissions] = useState<SupervisorPermissions>({
    ...EMPTY_PERMISSIONS,
  });

  // Scope visible accounts (supervisors with canManageTechnicians only see technicians)
  const manageableUsers = useMemo(() => {
    const base = isManager ? users : users.filter((u) => u.role === 'technician');
    return [...base].sort((a, b) => {
      if (ROLE_SORT_PRIORITY[a.role] !== ROLE_SORT_PRIORITY[b.role]) {
        return ROLE_SORT_PRIORITY[a.role] - ROLE_SORT_PRIORITY[b.role];
      }
      return a.fullName.localeCompare(b.fullName, 'ar');
    });
  }, [isManager, users]);

  const roleCounts = useMemo(() => {
    const counts: Record<RoleFilter, number> = {
      all: manageableUsers.length,
      owner: 0,
      manager: 0,
      supervisor: 0,
      follow_up: 0,
      technician: 0,
    };
    manageableUsers.forEach((u) => {
      counts[u.role] += 1;
    });
    return counts;
  }, [manageableUsers]);

  const activeStatusCounts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    manageableUsers.forEach((u) => {
      if (isAccountActive(u)) active += 1;
      else inactive += 1;
    });
    return { active, inactive };
  }, [manageableUsers]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return manageableUsers.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !isAccountActive(u)) return false;
      if (statusFilter === 'inactive' && isAccountActive(u)) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        (u.specialty || '').toLowerCase().includes(q)
      );
    });
  }, [manageableUsers, roleFilter, statusFilter, searchQuery]);

  const techniciansList = useMemo(
    () => users.filter((u) => u.role === 'technician'),
    [users]
  );

  const evaluationByTechId = useMemo(() => {
    const list = evaluateAllTechnicians(techniciansList, tasks, deductionSettings);
    return new Map(list.map((ev) => [ev.technicianId, ev]));
  }, [techniciansList, tasks, deductionSettings]);

  const pagePermissions = useMemo(
    () => SUPERVISOR_PERMISSION_ITEMS.filter((p) => p.category === 'pages'),
    []
  );
  const adminPermissions = useMemo(
    () => SUPERVISOR_PERMISSION_ITEMS.filter((p) => p.category === 'admin'),
    []
  );

  const isEditingSelf = !!editingUser && editingUser.id === currentUser.id;
  const formOpen = isCreating || !!editingUser;

  const togglePasswordVisibility = (id: string) => {
    setShowPasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleStartCreate = (initialRole?: UserRole) => {
    if (isEmployeeLimitReached) {
      setError(
        `تم الوصول إلى الحد الأقصى لعدد الموظفين المسموح به للشركة (${companyEmployeesCount}/${maxEmployees}). تواصل مع مالك المنصة لزيادة العدد.`
      );
      return;
    }
    const fallbackRole: UserRole =
      roleFilter === 'supervisor' || roleFilter === 'follow_up' || roleFilter === 'technician'
        ? roleFilter
        : 'supervisor';
    const targetRole: UserRole = isManager ? initialRole ?? fallbackRole : 'technician';
    const meta = ACCOUNT_ROLE_META[targetRole];
    setIsCreating(true);
    setEditingUser(null);
    setRole(targetRole);
    setSupervisorType('maintenance');
    setFullName('');
    setUsername('');
    setPassword('');
    setPhone('');
    setSpecialty(meta.defaultSpecialty);
    setStatus('available');
    setPermissions({ ...meta.defaultPermissions });
    setShowFormPassword(true);
    setError(null);
    setConfirmDeleteId(null);
  };

  const handleStartEdit = (account: User) => {
    setEditingUser(account);
    setIsCreating(false);
    setRole(account.role);
    setSupervisorType(getSupervisorType(account));
    setFullName(account.fullName);
    setUsername(account.username);
    setPassword(account.password || '');
    setPhone(account.phone === '—' ? '' : account.phone || '');
    setSpecialty(account.specialty || ACCOUNT_ROLE_META[account.role].defaultSpecialty);
    setStatus(account.status || 'available');
    setPermissions(getEffectivePermissions(account));
    setShowFormPassword(false);
    setError(null);
    setConfirmDeleteId(null);
  };

  const handleCancelForm = () => {
    setIsCreating(false);
    setEditingUser(null);
    setError(null);
  };

  const handleRoleChange = (nextRole: UserRole) => {
    if (!isManager) return;
    if (isEditingSelf && nextRole !== 'manager') return;

    const prevMeta = ACCOUNT_ROLE_META[role];
    const nextMeta = ACCOUNT_ROLE_META[nextRole];
    const prevSupDefault = SUPERVISOR_TYPE_META[supervisorType].defaultSpecialty;
    setRole(nextRole);

    // Update default specialty if untouched or empty
    if (
      !specialty.trim() ||
      specialty.trim() === prevMeta.defaultSpecialty ||
      specialty.trim() === prevSupDefault
    ) {
      setSpecialty(
        nextRole === 'supervisor'
          ? SUPERVISOR_TYPE_META[supervisorType].defaultSpecialty
          : nextMeta.defaultSpecialty
      );
    }

    // Load role-appropriate default permissions when switching account type
    if (nextRole === 'manager') {
      setPermissions({ ...FULL_MANAGER_PERMISSIONS });
    } else if (nextRole === 'technician') {
      setPermissions({ ...EMPTY_PERMISSIONS });
    } else if (nextRole === 'supervisor') {
      if (role !== 'supervisor' || isCreating) {
        setPermissions({ ...SUPERVISOR_TYPE_META[supervisorType].defaultPermissions });
      }
    } else if (role === 'manager' || role === 'technician' || isCreating) {
      setPermissions({ ...nextMeta.defaultPermissions });
    }
  };

  const handleSupervisorTypeChange = (nextType: SupervisorType) => {
    if (!isManager || role !== 'supervisor') return;
    const prevDefaultSpec = SUPERVISOR_TYPE_META[supervisorType].defaultSpecialty;
    const nextMeta = SUPERVISOR_TYPE_META[nextType];
    setSupervisorType(nextType);
    if (
      !specialty.trim() ||
      specialty.trim() === prevDefaultSpec ||
      specialty.trim() === 'مسؤول الصيانات' ||
      specialty.trim() === 'مسؤول الحسابات'
    ) {
      setSpecialty(nextMeta.defaultSpecialty);
    }
    setPermissions({ ...nextMeta.defaultPermissions });
  };

  const togglePermission = (key: keyof SupervisorPermissions) => {
    setPermissions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const applyPreset = (preset: SupervisorPermissions) => {
    setPermissions({ ...preset });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const effectiveRole: UserRole = isManager ? role : 'technician';

    if (!editingUser && effectiveRole !== 'manager' && effectiveRole !== 'owner' && isEmployeeLimitReached) {
      setError(
        `تم الوصول إلى الحد الأقصى لعدد الموظفين المسموح به للشركة (${companyEmployeesCount}/${maxEmployees}). لا يمكن إضافة موظفين جدد حالياً.`
      );
      return;
    }
    if (!fullName.trim()) {
      setError('يرجى إدخال الاسم الكامل للحساب.');
      return;
    }
    if (!username.trim()) {
      setError('يرجى إدخال اسم المستخدم لتسجيل الدخول.');
      return;
    }
    if (!password.trim()) {
      setError('يرجى إدخال كلمة المرور.');
      return;
    }
    if (effectiveRole === 'technician' && !phone.trim()) {
      setError('يرجى إدخال رقم الهاتف للفني.');
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    const uniquenessPool = allUsersForUniqueness ?? users;
    const duplicate = uniquenessPool.find(
      (u) => u.username.trim().toLowerCase() === cleanUsername && u.id !== editingUser?.id
    );
    if (duplicate) {
      const sameCompany = !currentUser.companyId || duplicate.companyId === currentUser.companyId;
      setError(
        sameCompany
          ? `اسم المستخدم "${cleanUsername}" مسجل مسبقاً لحساب (${duplicate.fullName}). يرجى اختيار اسم مستخدم آخر.`
          : `اسم المستخدم "${cleanUsername}" مستخدم بالفعل في المنصة. يرجى اختيار اسم مستخدم آخر.`
      );
      return;
    }

    const meta = ACCOUNT_ROLE_META[effectiveRole];
    const finalPermissions: SupervisorPermissions =
      effectiveRole === 'manager'
        ? { ...FULL_MANAGER_PERMISSIONS }
        : effectiveRole === 'technician'
        ? { ...EMPTY_PERMISSIONS }
        : { ...permissions };

    const baseUser: Partial<User> = editingUser ? { ...editingUser } : {};
    if (effectiveRole !== 'supervisor') {
      delete baseUser.supervisorType;
    }

    const defaultSpecialty =
      effectiveRole === 'supervisor'
        ? SUPERVISOR_TYPE_META[supervisorType].defaultSpecialty
        : meta.defaultSpecialty;

    const userToSave: User = {
      ...baseUser,
      id: editingUser ? editingUser.id : `${meta.idPrefix}_${Date.now()}`,
      fullName: fullName.trim(),
      username: cleanUsername,
      password: password.trim(),
      phone: phone.trim() || '—',
      specialty: specialty.trim() || defaultSpecialty,
      role: effectiveRole,
      ...(effectiveRole === 'supervisor' ? { supervisorType } : {}),
      ...(currentUser.companyId ? { companyId: currentUser.companyId } : {}),
      ...(currentUser.companyName ? { companyName: currentUser.companyName } : {}),
      status: editingUser ? status : 'available',
      deductionBalance: editingUser ? editingUser.deductionBalance || 0 : 0,
      materialDebtBalance: editingUser ? editingUser.materialDebtBalance || 0 : 0,
      permissions: finalPermissions,
    };

    const isEditingSelf = Boolean(editingUser && editingUser.id === currentUser.id);
    const selfCredentialsChanged = Boolean(
      isEditingSelf &&
        editingUser &&
        (editingUser.username.trim().toLowerCase() !== cleanUsername ||
          (editingUser.password ?? '').trim() !== password.trim())
    );

    try {
      setIsSubmitting(true);
      await onSaveUser(userToSave);
      if (selfCredentialsChanged) {
        return;
      }
      setSuccessToast(
        editingUser
          ? `تم تحديث حساب وصلاحيات (${userToSave.fullName}) بنجاح.`
          : `تم إنشاء حساب ${
              effectiveRole === 'supervisor'
                ? SUPERVISOR_TYPE_META[supervisorType].label
                : meta.label
            } (${userToSave.fullName}) بنجاح.`
      );
      setTimeout(() => setSuccessToast(null), 3500);
      setIsCreating(false);
      setEditingUser(null);
    } catch (err) {
      console.error(err);
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'حدث خطأ أثناء حفظ بيانات الحساب، يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async (account: User) => {
    if (account.id === currentUser.id) return;
    try {
      setIsSubmitting(true);
      await onDeleteUser(account.id);
      setConfirmDeleteId(null);
      if (editingUser?.id === account.id) {
        setEditingUser(null);
        setIsCreating(false);
      }
      setSuccessToast(`تم حذف حساب (${account.fullName}) من النظام.`);
      setTimeout(() => setSuccessToast(null), 3000);
    } catch (err) {
      console.error(err);
      setError('تعذر حذف الحساب، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (account: User) => {
    if (!isManager || !onToggleUserActive || account.id === currentUser.id) return;
    const nextActive = !isAccountActive(account);
    try {
      setTogglingUserId(account.id);
      setError(null);
      await onToggleUserActive(account, nextActive);
      setSuccessToast(
        nextActive
          ? `تم إعادة تفعيل حساب (${account.fullName}) بنجاح.`
          : `تم إيقاف حساب (${account.fullName}) — سيظهر كـ «غير مفعل».`
      );
      setTimeout(() => setSuccessToast(null), 3500);
    } catch (err) {
      console.error(err);
      setError('تعذر تحديث حالة تفعيل الحساب، يرجى المحاولة مرة أخرى.');
    } finally {
      setTogglingUserId(null);
    }
  };

  const handleReleaseDevice = async (account: User) => {
    if (!isManager || !onReleaseUserDevice || !isSingleDeviceRestrictedRole(account.role)) return;
    try {
      setReleasingDeviceUserId(account.id);
      setError(null);
      await onReleaseUserDevice(account);
      setSuccessToast(`تم فك ارتباط جهاز حساب (${account.fullName}) — يمكنه الدخول الآن.`);
      setTimeout(() => setSuccessToast(null), 3500);
    } catch (err) {
      console.error(err);
      setError('تعذر فك ارتباط الجهاز، يرجى المحاولة مرة أخرى.');
    } finally {
      setReleasingDeviceUserId(null);
    }
  };

  const activePermissionsCount = SUPERVISOR_PERMISSION_ITEMS.filter(
    (item) => permissions[item.key]
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/50 dark:bg-slate-950/85 backdrop-blur-md">
      <div
        className="relative w-full max-w-[calc(100vw-1.25rem)] sm:max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl sm:rounded-3xl shadow-2xl p-4 sm:p-7 text-slate-900 dark:text-slate-100 max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200"
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/25 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                {isManager ? 'إدارة الحسابات والصلاحيات' : 'إدارة حسابات الفنيين'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 truncate">
                {isManager
                  ? 'جميع الحسابات في مكان واحد — تحديد نوع كل حساب وصلاحيات الصفحات والإدارة'
                  : 'إضافة وتعديل حسابات الفنيين وكلمات المرور'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Toast */}
        {successToast && (
          <div className="mt-4 p-3.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 rounded-xl text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {/* Create / Edit Unified Form */}
        {formOpen ? (
          <div className="mt-5 p-4 sm:p-6 bg-slate-50 dark:bg-slate-950 border border-indigo-200 dark:border-indigo-500/35 rounded-2xl shadow-sm space-y-5 animate-in fade-in">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <Sliders className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {editingUser
                    ? `تعديل حساب: ${editingUser.fullName}`
                    : 'إضافة حساب جديد'}
                </h3>
                {isEditingSelf && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 shrink-0">
                    حسابك الحالي
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleCancelForm}
                className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
              >
                إلغاء
              </button>
            </div>

            {error && (
              <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-semibold">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Step 1: Account Type / Role Selector */}
              {isManager && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      نوع الحساب <span className="text-rose-500">*</span>
                    </label>
                    {isEditingSelf && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        <Lock className="w-3.5 h-3.5" />
                        <span>لا يمكن تغيير نوع حسابك الحالي لضمان بقاء صلاحية الإدارة</span>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(isEditingSelf && role === 'manager' ? (['manager'] as UserRole[]) : selectableRoles).map((r) => {
                      const meta = ACCOUNT_ROLE_META[r];
                      const Icon = ROLE_ICON_MAP[r];
                      const selected = role === r;
                      const disabled = isEditingSelf && r !== 'manager';
                      return (
                        <button
                          key={r}
                          type="button"
                          disabled={disabled}
                          onClick={() => handleRoleChange(r)}
                          className={`p-3 rounded-xl border text-right transition-all flex items-start gap-2.5 ${
                            selected
                              ? `${meta.cardActiveClass} ring-1 ring-current/25 shadow-xs`
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                          } ${disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          <div
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${meta.iconBgClass}`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold leading-snug">{meta.label}</div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                              {meta.description}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Supervisor Sub-Type Selector: مسؤول صيانات أو مسؤول حسابات */}
                  {role === 'supervisor' && (
                    <div className="mt-3 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/30 space-y-2.5 animate-in fade-in">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        تحديد نوع المشرف <span className="text-rose-500">*</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {SUPERVISOR_TYPE_ORDER.map((subType) => {
                          const subMeta = SUPERVISOR_TYPE_META[subType];
                          const SubIcon = subType === 'maintenance' ? ShieldCheck : Wallet;
                          const selected = supervisorType === subType;
                          return (
                            <button
                              key={subType}
                              type="button"
                              onClick={() => handleSupervisorTypeChange(subType)}
                              className={`p-3 rounded-xl border text-right transition-all flex items-start gap-2.5 cursor-pointer ${
                                selected
                                  ? `${subMeta.cardActiveClass} ring-1 ring-current/25 shadow-xs`
                                  : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div
                                className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${subMeta.iconBgClass}`}
                              >
                                <SubIcon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold leading-snug">
                                  {subMeta.label}
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                  {subMeta.description}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Step 2: Account Details & Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    الاسم الكامل <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="أدخل الاسم الكامل للحساب"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    رقم الهاتف{' '}
                    {role === 'technician' ? (
                      <span className="text-rose-500">*</span>
                    ) : (
                      <span className="text-slate-400 font-normal">(اختياري)</span>
                    )}
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="07XXXXXXXXX"
                    dir="ltr"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 text-right font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    اسم المستخدم لتسجيل الدخول <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="مثال: ali_tech"
                    dir="ltr"
                    autoComplete="off"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 text-right font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    كلمة المرور <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showFormPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      dir="ltr"
                      autoComplete="new-password"
                      className="w-full p-2.5 pl-10 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 text-right font-mono focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowFormPassword((prev) => !prev)}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      title={showFormPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    >
                      {showFormPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className={editingUser && role === 'technician' ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    المسمى الوظيفي / التخصص
                  </label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder={ACCOUNT_ROLE_META[role].defaultSpecialty}
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {editingUser && role === 'technician' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      حالة الفني
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as User['status'])}
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                    >
                      {TECH_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Step 3: Permissions Control Panel */}
              {isManager && (
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        صلاحيات الحساب
                      </span>
                      {(role === 'supervisor' || role === 'follow_up') && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 tabular-nums">
                          {activePermissionsCount}/{SUPERVISOR_PERMISSION_ITEMS.length} مفعّلة
                        </span>
                      )}
                    </div>

                    {(role === 'supervisor' || role === 'follow_up') && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => applyPreset(FULL_MANAGER_PERMISSIONS)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold border border-emerald-200 dark:border-emerald-500/30 cursor-pointer"
                        >
                          تحديد الكل
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (role === 'supervisor') setSupervisorType('maintenance');
                            applyPreset(DEFAULT_SUPERVISOR_PERMISSIONS);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold border border-indigo-200 dark:border-indigo-500/30 cursor-pointer"
                        >
                          مسؤول صيانات
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (role === 'supervisor') setSupervisorType('accounts');
                            applyPreset(ACCOUNTS_SUPERVISOR_PERMISSIONS);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[11px] font-bold border border-teal-200 dark:border-teal-500/30 cursor-pointer"
                        >
                          مسؤول حسابات
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset(OPERATIONS_ONLY_PERMISSIONS)}
                          className="px-2.5 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[11px] font-bold border border-violet-200 dark:border-violet-500/30 cursor-pointer"
                        >
                          العمليات فقط
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset(FOLLOW_UP_EXTENDED_PERMISSIONS)}
                          className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11px] font-bold border border-sky-200 dark:border-sky-500/30 cursor-pointer"
                        >
                          متابعة وأرشيف
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset(DEFAULT_FOLLOW_UP_PERMISSIONS)}
                          className="px-2.5 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 text-[11px] font-bold border border-cyan-200 dark:border-cyan-500/30 cursor-pointer"
                        >
                          المتابعة فقط
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPreset(EMPTY_PERMISSIONS)}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          إلغاء الكل
                        </button>
                      </div>
                    )}
                  </div>

                  {role === 'manager' ? (
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
                        <Shield className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>
                          حساب المدير يمتلك جميع الصلاحيات تلقائياً ({SUPERVISOR_PERMISSION_ITEMS.length}/
                          {SUPERVISOR_PERMISSION_ITEMS.length}) بما يشمل إدارة الحسابات، الترتيب،
                          الإعدادات والذمم.
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {SUPERVISOR_PERMISSION_ITEMS.map((item) => (
                          <span
                            key={item.key}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30"
                          >
                            <Check className="w-3 h-3" />
                            <span>{item.label}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : role === 'technician' ? (
                    <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 flex items-start gap-2.5">
                      <Wrench className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="space-y-1 text-xs text-emerald-900 dark:text-emerald-200">
                        <div className="font-bold">صلاحية واجهة الفني الميدانية</div>
                        <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 leading-relaxed">
                          يدخل حساب الفني مباشرة إلى مهامه الميدانية (استلام وتنفيذ المهام، فحص السرعة،
                          طلب مواد المخزن، مراجعة التقييم، الاختبارات والخصومات) بدون صلاحيات إدارية.
                          لمنحه صلاحيات الصفحات الإدارية، اختر نوع الحساب «مشرف» أو «قسم المتابعة» أعلاه.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Pages Permissions */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          صلاحيات الوصول إلى الصفحات ({pagePermissions.length}):
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {pagePermissions.map((item) => {
                            const active = !!permissions[item.key];
                            return (
                              <button
                                key={item.key}
                                type="button"
                                onClick={() => togglePermission(item.key)}
                                className={`p-3 rounded-xl border text-right transition-all flex items-start gap-2.5 cursor-pointer ${
                                  active
                                    ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-400 dark:border-indigo-500/50 text-slate-900 dark:text-white'
                                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 opacity-80 hover:opacity-100'
                                }`}
                              >
                                {active ? (
                                  <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                                ) : (
                                  <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-bold">{item.label}</div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                    {item.description}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Admin & Financial Permissions */}
                      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          صلاحيات الإدارة والحسابات والذمم المالية ({adminPermissions.length}):
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {adminPermissions.map((item) => {
                            const active = !!permissions[item.key];
                            return (
                              <button
                                key={item.key}
                                type="button"
                                onClick={() => togglePermission(item.key)}
                                className={`p-3 rounded-xl border text-right transition-all flex items-start gap-2.5 cursor-pointer ${
                                  active
                                    ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-400 dark:border-amber-500/50 text-slate-900 dark:text-white'
                                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 opacity-80 hover:opacity-100'
                                }`}
                              >
                                {active ? (
                                  <CheckSquare className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                ) : (
                                  <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-bold">{item.label}</div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                    {item.description}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {activePermissionsCount === 0 && (
                        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                          تنبيه: لم يتم تفعيل أي صلاحية لهذا الحساب حالياً، ولن يتمكن من فتح أي صفحة بعد تسجيل الدخول.
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Action Signature Footer */}
              <ActionSignatureFooter
                items={[
                  {
                    label: editingUser ? 'تعديل بواسطة' : 'إنشاء بواسطة',
                    name: currentUser.fullName,
                    role: currentUser.role,
                    roleLabel: getAccountRoleLabel(currentUser.role, currentUser),
                    tone: 'indigo',
                  },
                ]}
              />

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleCancelForm}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? 'جاري الحفظ...'
                      : editingUser
                      ? 'حفظ التعديلات والصلاحيات'
                      : 'إنشاء الحساب'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {/* Role Filter Tabs */}
            {isManager && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setRoleFilter('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer tabular-nums ${
                    roleFilter === 'all'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  الكل ({roleCounts.all})
                </button>
                {(['manager', ...selectableRoles] as UserRole[]).map((r) => {
                  const meta = ACCOUNT_ROLE_META[r];
                  const Icon = ROLE_ICON_MAP[r];
                  const active = roleFilter === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRoleFilter(r)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer tabular-nums ${
                        active
                          ? `${meta.cardActiveClass} shadow-xs`
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>
                        {meta.pluralLabel} ({roleCounts[r]})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Active / Inactive Filter Pills (Manager only) */}
            {isManager && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer tabular-nums ${
                    statusFilter === 'all'
                      ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  كل الحالات ({manageableUsers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('active')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer tabular-nums ${
                    statusFilter === 'active'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/25 hover:bg-emerald-100 dark:hover:bg-emerald-500/20'
                  }`}
                >
                  <UserCheck className="w-3 h-3" />
                  <span>مفعّل ({activeStatusCounts.active})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('inactive')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer tabular-nums ${
                    statusFilter === 'inactive'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50/70 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/25 hover:bg-rose-100 dark:hover:bg-rose-500/20'
                  }`}
                >
                  <Ban className="w-3 h-3" />
                  <span>غير مفعل ({activeStatusCounts.inactive})</span>
                </button>
              </div>
            )}

            {/* Search & Action Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث بالاسم، اسم المستخدم، الهاتف أو المسمى..."
                  className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {onOpenDeductions && (roleFilter === 'all' || roleFilter === 'technician') && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDeductions();
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-xs font-bold rounded-xl transition-all cursor-pointer"
                  >
                    <Wallet className="w-4 h-4" />
                    <span>أرصدة الخصومات</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleStartCreate()}
                  disabled={isEmployeeLimitReached}
                  title={
                    isEmployeeLimitReached
                      ? `تم الوصول للحد الأقصى لعدد الموظفين (${companyEmployeesCount}/${maxEmployees})`
                      : undefined
                  }
                  className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{isManager ? 'إضافة حساب جديد' : 'إضافة فني صيانة جديد'}</span>
                </button>
              </div>
            </div>

            {/* Employee limit & single-device policy bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-[11px]">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-bold border tabular-nums ${
                    isEmployeeLimitReached
                      ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    الموظفون:{' '}
                    {maxEmployees !== null
                      ? `${companyEmployeesCount} / ${maxEmployees}`
                      : `${companyEmployeesCount} (غير محدود)`}
                  </span>
                </span>
                {isEmployeeLimitReached && (
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    تم بلوغ الحد الأقصى المسموح به للشركة
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <Smartphone className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>الدخول من جهاز واحد يطبّق على الفنيين والمتابعة فقط (المدير والمشرف غير مشمولين)</span>
              </span>
            </div>

            {error && !formOpen && (
              <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-semibold">
                {error}
              </div>
            )}
          </div>
        )}

        {/* Accounts List */}
        <div className="mt-5 space-y-3">
          {filteredUsers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800">
              {searchQuery.trim()
                ? 'لا توجد حسابات مطابقة لعبارة البحث الحالية.'
                : 'لا توجد حسابات ضمن هذا التصنيف حالياً.'}
            </div>
          ) : (
            filteredUsers.map((account) => {
              const meta = ACCOUNT_ROLE_META[account.role];
              const RoleIcon = ROLE_ICON_MAP[account.role];
              const isSelf = account.id === currentUser.id;
              const isPasswordVisible = !!showPasswords[account.id];
              const isConfirmingDelete = confirmDeleteId === account.id;
              const effectivePerms = getEffectivePermissions(account);
              const activeItems = SUPERVISOR_PERMISSION_ITEMS.filter(
                (item) => effectivePerms[item.key]
              );
              const evalData =
                account.role === 'technician' ? evaluationByTechId.get(account.id) : undefined;
              const isInactive = !isAccountActive(account);
              const isToggling = togglingUserId === account.id;
              const isDeviceRestricted = isSingleDeviceRestrictedRole(account.role);
              const hasActiveDeviceSession = isDeviceRestricted && Boolean(account.activeSessionId);
              const isReleasingDevice = releasingDeviceUserId === account.id;

              return (
                <div
                  key={account.id}
                  className={`p-4 rounded-2xl space-y-3 transition-colors border ${
                    isInactive
                      ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-500/40'
                      : 'bg-slate-50 dark:bg-slate-950/80 hover:bg-slate-100/60 dark:hover:bg-slate-950 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`font-bold text-sm ${
                            isInactive
                              ? 'text-slate-600 dark:text-slate-300'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {account.fullName}
                        </span>
                        {isInactive && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-black bg-rose-600 text-white shadow-xs">
                            <Ban className="w-3 h-3" />
                            <span>غير مفعل</span>
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${meta.badgeClass}`}
                        >
                          <RoleIcon className="w-3 h-3" />
                          <span>{meta.label}</span>
                        </span>
                        {account.role === 'supervisor' && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              SUPERVISOR_TYPE_META[getSupervisorType(account)].badgeClass
                            }`}
                          >
                            {getSupervisorType(account) === 'accounts' ? (
                              <Wallet className="w-3 h-3" />
                            ) : (
                              <ShieldCheck className="w-3 h-3" />
                            )}
                            <span>{SUPERVISOR_TYPE_META[getSupervisorType(account)].label}</span>
                          </span>
                        )}
                        {isSelf && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-900 dark:bg-white text-white dark:text-slate-900">
                            أنت
                          </span>
                        )}
                        {hasActiveDeviceSession && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30"
                            title={
                              account.activeSessionAt
                                ? `آخر تسجيل دخول: ${new Date(account.activeSessionAt).toLocaleString('ar-IQ')}`
                                : undefined
                            }
                          >
                            <Smartphone className="w-3 h-3" />
                            <span>
                              مسجّل دخول{account.activeDeviceLabel ? ` (${account.activeDeviceLabel})` : ''}
                            </span>
                          </span>
                        )}
                        {account.specialty &&
                          !(
                            account.role === 'supervisor' &&
                            (account.specialty === 'مسؤول الصيانات' ||
                              account.specialty === 'مسؤول الحسابات')
                          ) && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                              {account.specialty}
                            </span>
                          )}
                        {evalData && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 inline-flex items-center gap-1">
                            <Star className="w-3 h-3 text-amber-500 fill-amber-400" />
                            <span dir="ltr">{evalData.stars.toFixed(1)}/5</span>
                            <span className="tabular-nums">
                              ({evalData.totalScore}/100 · {evalData.ratingLabel})
                            </span>
                          </span>
                        )}
                        {account.role === 'technician' && (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border tabular-nums ${
                              (account.deductionBalance || 0) > 0
                                ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            الخصومات:{' '}
                            {formatDeductionAmount(
                              account.deductionBalance || 0,
                              deductionUnitLabel
                            )}
                          </span>
                        )}
                        {account.role === 'technician' && (account.materialDebtBalance || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold border tabular-nums bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/30">
                            ذمة مواد:{' '}
                            {formatDeductionAmount(
                              account.materialDebtBalance || 0,
                              deductionUnitLabel
                            )}
                          </span>
                        )}
                      </div>

                      {evalData && (
                        <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400 flex-wrap">
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            <span>
                              محتسبة هذا الأسبوع:{' '}
                              <strong className="text-slate-800 dark:text-slate-200 tabular-nums">
                                {evalData.completedCount}
                              </strong>
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                            <span>
                              متوسط السرعة:{' '}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {evalData.avgCompletionFormatted}
                              </strong>
                            </span>
                          </span>
                        </div>
                      )}

                      {/* Credentials Row */}
                      <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span>المستخدم:</span>
                          <code
                            className="text-indigo-700 dark:text-indigo-300 font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800"
                            dir="ltr"
                          >
                            {account.username}
                          </code>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span>كلمة المرور:</span>
                          <code
                            className="text-slate-800 dark:text-slate-200 font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800"
                            dir="ltr"
                          >
                            {isPasswordVisible ? account.password || '—' : '••••••••'}
                          </code>
                          <button
                            type="button"
                            onClick={() => togglePasswordVisibility(account.id)}
                            className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            title={isPasswordVisible ? 'إخفاء' : 'إظهار'}
                          >
                            {isPasswordVisible ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        {account.phone && account.phone !== '—' && (
                          <div className="flex items-center gap-1">
                            <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="font-mono" dir="ltr">
                              {account.phone}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0 flex-wrap justify-end">
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleConfirmDelete(account)}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            تأكيد الحذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </>
                      ) : (
                        <>
                          {isManager && !isSelf && hasActiveDeviceSession && onReleaseUserDevice && (
                            <button
                              type="button"
                              disabled={isReleasingDevice || isSubmitting}
                              onClick={() => handleReleaseDevice(account)}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-600 dark:bg-sky-500/15 dark:hover:bg-sky-600 text-sky-700 dark:text-sky-300 hover:text-white border border-sky-200 dark:border-sky-500/30 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                              title="فك ارتباط الجهاز الحالي للسماح بتسجيل الدخول من جهاز آخر"
                            >
                              <Unlink className="w-3.5 h-3.5" />
                              <span>{isReleasingDevice ? 'جاري فك الارتباط...' : 'فك ارتباط الجهاز'}</span>
                            </button>
                          )}

                          {isManager && !isSelf && onToggleUserActive && (
                            <button
                              type="button"
                              disabled={isToggling || isSubmitting}
                              onClick={() => handleToggleActive(account)}
                              className={`flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                                isInactive
                                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-600 shadow-xs'
                                  : 'bg-amber-50 hover:bg-amber-600 dark:bg-amber-500/15 dark:hover:bg-amber-600 text-amber-800 dark:text-amber-300 hover:text-white border-amber-200 dark:border-amber-500/30'
                              }`}
                            >
                              {isInactive ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  <span>{isToggling ? 'جاري التفعيل...' : 'إعادة تفعيل'}</span>
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>{isToggling ? 'جاري الإيقاف...' : 'إيقاف الحساب'}</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleStartEdit(account)}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 dark:bg-indigo-600/15 dark:hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white border border-indigo-200 dark:border-indigo-500/25 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{isManager ? 'تعديل / الصلاحيات' : 'تعديل'}</span>
                          </button>

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(account.id)}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 dark:bg-rose-500/10 dark:hover:bg-rose-600 text-rose-700 dark:text-rose-400 hover:text-white border border-rose-200 dark:border-rose-500/20 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {isInactive && (account.disabledBy || account.disabledAt) && (
                    <div className="px-3 py-2 rounded-xl bg-rose-100/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-[11px] font-semibold text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Ban className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                        <span>
                          الحساب غير مفعل{account.disabledBy ? ` — تم الإيقاف بواسطة ${account.disabledBy}` : ''}
                        </span>
                      </span>
                      {account.disabledAt && (
                        <span className="text-[10px] text-rose-700/80 dark:text-rose-300/80 tabular-nums">
                          {new Date(account.disabledAt).toLocaleString('ar-IQ', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Permissions Summary */}
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 flex items-center gap-1.5 flex-wrap">
                    {account.role === 'manager' ? (
                      <>
                        <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                          <Shield className="w-3 h-3" />
                          <span className="tabular-nums">
                            صلاحيات كاملة ({SUPERVISOR_PERMISSION_ITEMS.length}/
                            {SUPERVISOR_PERMISSION_ITEMS.length}) — جميع الصفحات والإعدادات والذمم
                          </span>
                        </span>
                      </>
                    ) : account.role === 'technician' ? (
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                        <Wrench className="w-3 h-3" />
                        <span>واجهة الفني الميدانية (المهام، فحص السرعة، طلب المواد، التقييم)</span>
                      </span>
                    ) : (
                      <>
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 ml-1 tabular-nums">
                          الصلاحيات ({activeItems.length}/{SUPERVISOR_PERMISSION_ITEMS.length}):
                        </span>
                        {activeItems.length === 0 ? (
                          <span className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold">
                            لا توجد صلاحيات مفعّلة حالياً
                          </span>
                        ) : (
                          activeItems.map((item) => (
                            <span
                              key={item.key}
                              className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                            >
                              {item.label}
                            </span>
                          ))
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
          <ActionSignatureFooter
            items={[
              {
                label: 'الإدارة الحالية',
                name: currentUser.fullName,
                role: currentUser.role,
                roleLabel: getAccountRoleLabel(currentUser.role, currentUser),
                tone: 'slate',
              },
            ]}
          />
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
          >
            إغلاق النافذة
          </button>
        </div>
      </div>
    </div>
  );
};
