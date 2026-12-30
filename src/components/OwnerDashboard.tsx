import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  Check,
  Crown,
  Eye,
  EyeOff,
  LogOut,
  Pencil,
  Phone,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
  AlertCircle,
  KeyRound,
  User as UserIcon,
  ArrowRightLeft,
  Wifi,
  Banknote,
  LayoutGrid,
} from 'lucide-react';
import {
  CompanyRecord,
  PageView,
  SubscriptionPlanId,
  SubscriptionPricingSettings,
  User,
} from '../types';
import {
  COMPANY_CONTROLLABLE_PAGES,
  SUBSCRIPTION_PLANS,
  CompanyStatusKind,
  formatCompanyDate,
  getCompanyStatus,
  getCompanyStatusLabel,
  getPlanMeta,
  getRemainingDays,
} from '../utils/company';
import { ThemeToggleButton } from './ThemeToggleButton';
import { AppTheme } from '../utils/theme';

interface Props {
  owner: User;
  companies: CompanyRecord[];
  users: User[];
  theme: AppTheme;
  onToggleTheme: () => void;
  onLogout: () => void;
  onCreateCompany: (params: {
    companyName: string;
    managerFullName: string;
    managerUsername: string;
    managerPassword: string;
    managerPhone: string;
    subscriptionPlan: SubscriptionPlanId;
    maxEmployees: number | null;
  }) => Promise<void>;
  onUpdateCompanyDetails: (params: {
    company: CompanyRecord;
    manager?: User;
    companyName: string;
    managerFullName: string;
    managerUsername: string;
    managerPassword: string;
    managerPhone: string;
    maxEmployees: number | null;
  }) => Promise<void>;
  onUpdateSubscription: (params: {
    company: CompanyRecord;
    plan: SubscriptionPlanId;
    mode: 'extend' | 'reset';
  }) => Promise<void>;
  onToggleCompanyActive: (company: CompanyRecord, nextActive: boolean) => Promise<void>;
  onDeleteCompany: (company: CompanyRecord) => Promise<void>;
  onSaveOwnerAccount: (updatedOwner: User) => Promise<void>;
  onAssignLegacyData: (company: CompanyRecord) => Promise<{ usersMoved: number; recordsMoved: number }>;
  subscriptionPricing?: SubscriptionPricingSettings;
  onSaveSubscriptionPrices: (params: {
    prices: Partial<Record<SubscriptionPlanId, number | null>>;
    currency: string;
    contactPhone: string;
  }) => Promise<void>;
  onUpdateCompanyPages: (company: CompanyRecord, disabledPages: PageView[]) => Promise<void>;
}

const STATUS_BADGE_CLASSES: Record<CompanyStatusKind, string> = {
  active:
    'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  expiring_soon:
    'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  expired:
    'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
  disabled:
    'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700',
};

export const OwnerDashboard: React.FC<Props> = ({
  owner,
  companies,
  users,
  theme,
  onToggleTheme,
  onLogout,
  onCreateCompany,
  onUpdateCompanyDetails,
  onUpdateSubscription,
  onToggleCompanyActive,
  onDeleteCompany,
  onSaveOwnerAccount,
  onAssignLegacyData,
  subscriptionPricing,
  onSaveSubscriptionPrices,
  onUpdateCompanyPages,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CompanyStatusKind>('all');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create / Edit company modal
  const [showCompanyModal, setShowCompanyModal] = useState(false);
  const [editingCompany, setEditingCompany] = useState<CompanyRecord | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [managerFullName, setManagerFullName] = useState('');
  const [managerUsername, setManagerUsername] = useState('');
  const [managerPassword, setManagerPassword] = useState('');
  const [managerPhone, setManagerPhone] = useState('');
  const [subscriptionPlan, setSubscriptionPlan] = useState<SubscriptionPlanId>('1m');
  const [maxEmployeesInput, setMaxEmployeesInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Subscription renewal modal
  const [renewTarget, setRenewTarget] = useState<CompanyRecord | null>(null);
  const [renewPlan, setRenewPlan] = useState<SubscriptionPlanId>('1m');
  const [renewMode, setRenewMode] = useState<'extend' | 'reset'>('extend');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<CompanyRecord | null>(null);

  // Per-company card/page access modal
  const [pagesTarget, setPagesTarget] = useState<CompanyRecord | null>(null);
  const [draftDisabledPages, setDraftDisabledPages] = useState<PageView[]>([]);

  // Owner self-account modal
  const [showOwnerModal, setShowOwnerModal] = useState(false);
  const [ownFullName, setOwnFullName] = useState(owner.fullName || '');
  const [ownUsername, setOwnUsername] = useState(owner.username || '');
  const [ownPassword, setOwnPassword] = useState(owner.password || '');
  const [ownPhone, setOwnPhone] = useState(owner.phone || '');
  const [showOwnPass, setShowOwnPass] = useState(false);
  const [ownError, setOwnError] = useState<string | null>(null);

  // Legacy data migration picker
  const [legacyTargetCompanyId, setLegacyTargetCompanyId] = useState('');
  const [isMigrating, setIsMigrating] = useState(false);

  // Subscription pricing modal (shown on login screen)
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [pricingCurrency, setPricingCurrency] = useState('د.ع');
  const [pricingContactPhone, setPricingContactPhone] = useState('');
  const [pricingDraft, setPricingDraft] = useState<Record<SubscriptionPlanId, string>>({
    '1w': '',
    '1m': '',
    '6m': '',
    '1y': '',
    '3y': '',
  });
  const [pricingError, setPricingError] = useState<string | null>(null);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const legacyUsers = useMemo(
    () =>
      users.filter(
        (u) => u.role !== 'owner' && u.id !== 'user_admin' && !(u.companyId ?? '').trim()
      ),
    [users]
  );

  const companyMetaList = useMemo(() => {
    const nowMs = Date.now();
    return companies.map((company) => {
      const status = getCompanyStatus(company, nowMs);
      const remainingDays = getRemainingDays(company.subscriptionExpiresAt, nowMs);
      const companyUsers = users.filter((u) => u.companyId === company.id);
      const manager =
        companyUsers.find((u) => u.id === company.managerId) ||
        companyUsers.find((u) => u.role === 'manager');
      const employeesCount = companyUsers.filter((u) => u.role !== 'manager').length;
      return { company, status, remainingDays, manager, employeesCount };
    });
  }, [companies, users]);

  const stats = useMemo(() => {
    let active = 0;
    let expiringSoon = 0;
    let expired = 0;
    let disabled = 0;
    let totalEmployees = 0;
    companyMetaList.forEach((item) => {
      if (item.status === 'active') active++;
      else if (item.status === 'expiring_soon') expiringSoon++;
      else if (item.status === 'expired') expired++;
      else if (item.status === 'disabled') disabled++;
      totalEmployees += item.employeesCount;
    });
    return {
      total: companies.length,
      active,
      expiringSoon,
      expired,
      disabled,
      totalEmployees,
    };
  }, [companyMetaList, companies.length]);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return companyMetaList.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (item.company.name || '').toLowerCase().includes(q) ||
        (item.company.managerName || '').toLowerCase().includes(q) ||
        (item.manager?.username || '').toLowerCase().includes(q) ||
        (item.manager?.phone || '').toLowerCase().includes(q)
      );
    });
  }, [companyMetaList, searchQuery, statusFilter]);

  const openCreateModal = () => {
    setEditingCompany(null);
    setCompanyName('');
    setManagerFullName('');
    setManagerUsername('');
    setManagerPassword('');
    setManagerPhone('');
    setSubscriptionPlan('1m');
    setMaxEmployeesInput('');
    setShowPassword(false);
    setFormError(null);
    setShowCompanyModal(true);
  };

  const openEditModal = (company: CompanyRecord, manager?: User) => {
    setEditingCompany(company);
    setCompanyName(company.name || '');
    setManagerFullName(manager?.fullName || company.managerName || '');
    setManagerUsername(manager?.username || '');
    setManagerPassword(manager?.password || '');
    setManagerPhone(manager?.phone === '—' ? '' : manager?.phone || '');
    setSubscriptionPlan(company.subscriptionPlan || '1m');
    setMaxEmployeesInput(
      typeof company.maxEmployees === 'number' && company.maxEmployees > 0
        ? String(company.maxEmployees)
        : ''
    );
    setShowPassword(false);
    setFormError(null);
    setShowCompanyModal(true);
  };

  const handleSubmitCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanFullName = managerFullName.trim();
    const cleanUsername = managerUsername.trim().toLowerCase();
    const cleanPassword = managerPassword.trim();
    const cleanPhone = managerPhone.trim();
    const cleanCompanyName = companyName.trim();

    if (!cleanFullName) {
      setFormError('يرجى إدخال اسم المدير الكامل.');
      return;
    }
    if (!cleanUsername) {
      setFormError('يرجى إدخال اسم المستخدم لحساب المدير.');
      return;
    }
    if (!cleanPassword) {
      setFormError('يرجى إدخال كلمة المرور لحساب المدير.');
      return;
    }

    const editingManager = editingCompany
      ? users.find((u) => u.id === editingCompany.managerId)
      : undefined;

    const duplicate = users.find(
      (u) =>
        u.username.trim().toLowerCase() === cleanUsername &&
        u.id !== editingManager?.id
    );
    if (duplicate) {
      setFormError(`اسم المستخدم (${cleanUsername}) مستخدم مسبقاً. يرجى اختيار اسم مستخدم آخر.`);
      return;
    }

    const parsedMax = Number(maxEmployeesInput.trim());
    const cleanMaxEmployees =
      maxEmployeesInput.trim() !== '' && Number.isFinite(parsedMax) && parsedMax > 0
        ? Math.min(10000, Math.floor(parsedMax))
        : null;

    if (maxEmployeesInput.trim() !== '' && (!Number.isFinite(parsedMax) || parsedMax < 0)) {
      setFormError('الحد الأقصى للموظفين يجب أن يكون رقماً صحيحاً موجباً أو فارغاً لغير محدود.');
      return;
    }

    try {
      setIsSubmitting(true);
      if (editingCompany) {
        await onUpdateCompanyDetails({
          company: editingCompany,
          manager: editingManager,
          companyName: cleanCompanyName,
          managerFullName: cleanFullName,
          managerUsername: cleanUsername,
          managerPassword: cleanPassword,
          managerPhone: cleanPhone || '—',
          maxEmployees: cleanMaxEmployees,
        });
        showToast('ok', 'تم تحديث بيانات الشركة وحساب المدير بنجاح.');
      } else {
        await onCreateCompany({
          companyName: cleanCompanyName,
          managerFullName: cleanFullName,
          managerUsername: cleanUsername,
          managerPassword: cleanPassword,
          managerPhone: cleanPhone || '—',
          subscriptionPlan,
          maxEmployees: cleanMaxEmployees,
        });
        showToast('ok', `تم إنشاء حساب المدير (${cleanFullName}) وتفعيل الاشتراك بنجاح.`);
      }
      setShowCompanyModal(false);
    } catch (err) {
      console.error(err);
      setFormError('تعذر حفظ البيانات. يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    try {
      setIsSubmitting(true);
      await onUpdateSubscription({
        company: renewTarget,
        plan: renewPlan,
        mode: renewMode,
      });
      showToast('ok', `تم تحديث اشتراك الشركة إلى ${getPlanMeta(renewPlan).label}.`);
      setRenewTarget(null);
    } catch (err) {
      console.error(err);
      showToast('err', 'تعذر تحديث مدة الاشتراك.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsSubmitting(true);
      await onDeleteCompany(deleteTarget);
      showToast('ok', 'تم حذف الشركة وحساب المدير وموظفيها.');
      setDeleteTarget(null);
    } catch (err) {
      console.error(err);
      showToast('err', 'تعذر حذف الشركة.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnError(null);
    const cleanName = ownFullName.trim();
    const cleanUser = ownUsername.trim().toLowerCase();
    const cleanPass = ownPassword.trim();
    const cleanPhone = ownPhone.trim();

    if (!cleanName || !cleanUser || !cleanPass) {
      setOwnError('يرجى إدخال الاسم واسم المستخدم وكلمة المرور.');
      return;
    }

    const dup = users.find(
      (u) => u.username.trim().toLowerCase() === cleanUser && u.id !== owner.id
    );
    if (dup) {
      setOwnError(`اسم المستخدم (${cleanUser}) مستخدم مسبقاً.`);
      return;
    }

    const credentialsChanged =
      owner.username.trim().toLowerCase() !== cleanUser ||
      (owner.password ?? '').trim() !== cleanPass;

    try {
      setIsSubmitting(true);
      await onSaveOwnerAccount({
        ...owner,
        fullName: cleanName,
        username: cleanUser,
        password: cleanPass,
        phone: cleanPhone || owner.phone || '—',
      });
      if (credentialsChanged) return;
      setShowOwnerModal(false);
      showToast('ok', 'تم تحديث بيانات حساب المالك.');
    } catch (err) {
      console.error(err);
      setOwnError('تعذر حفظ تعديلات حساب المالك.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMigrateLegacy = async () => {
    const target = companies.find((c) => c.id === legacyTargetCompanyId);
    if (!target) {
      showToast('err', 'اختر الشركة أولاً لنقل البيانات القديمة إليها.');
      return;
    }
    try {
      setIsMigrating(true);
      const res = await onAssignLegacyData(target);
      showToast(
        'ok',
        `تم نقل ${res.usersMoved} حساب و ${res.recordsMoved} سجل إلى ${target.name || target.managerName}.`
      );
      setLegacyTargetCompanyId('');
    } catch (err) {
      console.error(err);
      showToast('err', 'تعذر نقل البيانات القديمة.');
    } finally {
      setIsMigrating(false);
    }
  };

  const openPricingModal = () => {
    const p = subscriptionPricing?.prices || {};
    setPricingCurrency((subscriptionPricing?.currency || '').trim() || 'د.ع');
    setPricingContactPhone((subscriptionPricing?.contactPhone || '').trim());
    setPricingDraft({
      '1w': typeof p['1w'] === 'number' && p['1w'] > 0 ? String(p['1w']) : '',
      '1m': typeof p['1m'] === 'number' && p['1m'] > 0 ? String(p['1m']) : '',
      '6m': typeof p['6m'] === 'number' && p['6m'] > 0 ? String(p['6m']) : '',
      '1y': typeof p['1y'] === 'number' && p['1y'] > 0 ? String(p['1y']) : '',
      '3y': typeof p['3y'] === 'number' && p['3y'] > 0 ? String(p['3y']) : '',
    });
    setPricingError(null);
    setShowPricingModal(true);
  };

  const handleSavePricingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPricingError(null);
    const parsedPrices: Partial<Record<SubscriptionPlanId, number | null>> = {};
    for (const plan of SUBSCRIPTION_PLANS) {
      const raw = (pricingDraft[plan.id] || '').replace(/,/g, '').trim();
      if (!raw) {
        parsedPrices[plan.id] = null;
        continue;
      }
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0) {
        setPricingError(`السعر المدخل لباقة «${plan.label}» غير صحيح.`);
        return;
      }
      parsedPrices[plan.id] = num > 0 ? num : null;
    }
    try {
      setIsSubmitting(true);
      await onSaveSubscriptionPrices({
        prices: parsedPrices,
        currency: pricingCurrency.trim() || 'د.ع',
        contactPhone: pricingContactPhone.trim(),
      });
      setShowPricingModal(false);
      showToast('ok', 'تم حفظ أسعار الاشتراكات ورقم التواصل في صفحة تسجيل الدخول.');
    } catch (err) {
      console.error(err);
      setPricingError('تعذر حفظ أسعار الاشتراكات، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200"
      dir="rtl"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Wifi className="w-4 h-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-sm sm:text-base font-black tracking-tight text-slate-900 dark:text-white truncate">
                  SnapTask
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-500/30 text-[10px] font-bold text-purple-700 dark:text-purple-300 shrink-0">
                  <Crown className="w-2.5 h-2.5" />
                  المالك
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                إدارة الشركات والمدراء والاشتراكات
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setOwnFullName(owner.fullName || '');
                setOwnUsername(owner.username || '');
                setOwnPassword(owner.password || '');
                setOwnPhone(owner.phone === '—' ? '' : owner.phone || '');
                setShowOwnPass(false);
                setOwnError(null);
                setShowOwnerModal(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 dark:bg-purple-500/15 dark:hover:bg-purple-500/25 border border-purple-200 dark:border-purple-500/30 text-purple-800 dark:text-purple-200 text-xs font-bold transition-colors cursor-pointer"
              title="إعدادات حساب المالك"
            >
              <Crown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{owner.fullName}</span>
            </button>
            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} variant="card" />
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold transition-colors cursor-pointer"
              title="تسجيل الخروج"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-5">
        {toast && (
          <div
            className={`p-3 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-2 animate-in fade-in ${
              toast.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/25 text-rose-700 dark:text-rose-300'
            }`}
          >
            {toast.type === 'ok' ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{toast.text}</span>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-bold mb-1">إجمالي الشركات</div>
            <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">{stats.total}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25">
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold mb-1">اشتراكات فعالة</div>
            <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">{stats.active}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25">
            <div className="text-[11px] text-amber-700 dark:text-amber-300 font-bold mb-1">قرب الانتهاء</div>
            <div className="text-2xl font-black text-amber-700 dark:text-amber-300 tabular-nums">{stats.expiringSoon}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25">
            <div className="text-[11px] text-rose-700 dark:text-rose-300 font-bold mb-1">منتهية / متوقفة</div>
            <div className="text-2xl font-black text-rose-700 dark:text-rose-300 tabular-nums">{stats.expired + stats.disabled}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/25 col-span-2 sm:col-span-1">
            <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-bold mb-1">إجمالي الموظفين</div>
            <div className="text-2xl font-black text-indigo-700 dark:text-indigo-300 tabular-nums">{stats.totalEmployees}</div>
          </div>
        </section>

        {/* Legacy unassigned data notice (shown only if old pre-company accounts exist) */}
        {legacyUsers.length > 0 && companies.length > 0 && (
          <section className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-black text-amber-800 dark:text-amber-200">
                <ArrowRightLeft className="w-4 h-4 shrink-0" />
                <span>توجد بيانات سابقة غير مرتبطة بشركة ({legacyUsers.length} حساب)</span>
              </div>
              <p className="text-xs text-amber-700 dark:text-amber-300">
                يمكنك نقل الحسابات والمهام والسجلات السابقة إلى إحدى الشركات ليتم عزلها بالكامل.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                value={legacyTargetCompanyId}
                onChange={(e) => setLegacyTargetCompanyId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 text-xs font-bold text-slate-900 dark:text-white"
              >
                <option value="">اختر الشركة...</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name || c.managerName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!legacyTargetCompanyId || isMigrating}
                onClick={handleMigrateLegacy}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                {isMigrating ? 'جاري النقل...' : 'نقل البيانات'}
              </button>
            </div>
          </section>
        )}

        {/* Toolbar */}
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث باسم الشركة أو المدير أو اسم المستخدم..."
                className="w-full pr-9 pl-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'active', label: 'فعال' },
                  { id: 'expiring_soon', label: 'قرب الانتهاء' },
                  { id: 'expired', label: 'منتهي' },
                  { id: 'disabled', label: 'متوقف' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openPricingModal}
              className="flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-emerald-50 dark:bg-slate-900 dark:hover:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0"
            >
              <Banknote className="w-4 h-4" />
              <span>أسعار الاشتراكات</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs sm:text-sm font-bold shadow-md shadow-blue-600/20 transition-all cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مدير / شركة</span>
            </button>
          </div>
        </section>

        {/* Companies List */}
        {filteredList.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
              <Building2 className="w-7 h-7" />
            </div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {companies.length === 0 ? 'لا توجد شركات مضافة بعد' : 'لا توجد نتائج مطابقة'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {companies.length === 0
                ? 'أضف أول حساب مدير وحدد مدة الاشتراك (شهر، 6 أشهر، سنة، أو 3 سنوات) ليتمكن من إضافة موظفيه واسم شركته بشكل مستقل.'
                : 'جرّب تغيير كلمة البحث أو حالة التصفية.'}
            </p>
            {companies.length === 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة أول شركة</span>
              </button>
            )}
          </div>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredList.map(({ company, status, remainingDays, manager, employeesCount }) => {
              const planMeta = getPlanMeta(company.subscriptionPlan);
              const isCompanyActive = company.isActive !== false;
              const totalMs =
                new Date(company.subscriptionExpiresAt).getTime() -
                new Date(company.subscriptionStartedAt).getTime();
              const elapsedMs = Date.now() - new Date(company.subscriptionStartedAt).getTime();
              const pctRemaining =
                totalMs > 0 ? Math.max(0, Math.min(100, 100 - (elapsedMs / totalMs) * 100)) : 0;

              return (
                <article
                  key={company.id}
                  className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-4 transition-colors ${
                    status === 'expired'
                      ? 'border-rose-300 dark:border-rose-500/40'
                      : status === 'expiring_soon'
                        ? 'border-amber-300 dark:border-amber-500/40'
                        : status === 'disabled'
                          ? 'border-slate-300 dark:border-slate-700 opacity-85'
                          : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/25 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                          <Building2 className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                            {company.name || 'لم يُحدد اسم الشركة'}
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            المدير: {manager?.fullName || company.managerName}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                        {company.isTrial && (
                          <span className="px-2 py-0.5 rounded-lg border text-[10px] font-bold bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30">
                            تجريبي
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold shrink-0 ${STATUS_BADGE_CLASSES[status]}`}
                        >
                          {getCompanyStatusLabel(status)}
                        </span>
                      </div>
                    </div>

                    {/* Credentials & Stats */}
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 min-w-0">
                        <KeyRound className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-mono font-bold truncate" dir="ltr">
                          {manager?.username || '—'}
                        </span>
                      </div>
                      <div
                        className={`p-2 rounded-xl border flex items-center gap-1.5 min-w-0 ${
                          typeof company.maxEmployees === 'number' &&
                          company.maxEmployees > 0 &&
                          employeesCount >= company.maxEmployees
                            ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200/80 dark:border-slate-800'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span className="font-bold truncate tabular-nums">
                          {typeof company.maxEmployees === 'number' && company.maxEmployees > 0
                            ? `${employeesCount} / ${company.maxEmployees} موظف`
                            : `${employeesCount} موظف (غير محدود)`}
                        </span>
                      </div>
                      {manager?.phone && manager.phone !== '—' && (
                        <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 col-span-2 min-w-0">
                          <Phone className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="font-mono font-bold truncate" dir="ltr">
                            {manager.phone}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Subscription Details */}
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-300">
                          <CalendarClock className="w-3.5 h-3.5 text-blue-500" />
                          المدة: {planMeta.label}
                        </span>
                        <span
                          className={`font-black tabular-nums ${
                            status === 'expired'
                              ? 'text-rose-600 dark:text-rose-400'
                              : status === 'expiring_soon'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {status === 'expired' ? 'منتهي' : `متبقي ${remainingDays} يوم`}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            status === 'expired'
                              ? 'bg-rose-500'
                              : status === 'expiring_soon'
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          }`}
                          style={{ width: `${pctRemaining}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                        <span>من: {formatCompanyDate(company.subscriptionStartedAt)}</span>
                        <span>إلى: {formatCompanyDate(company.subscriptionExpiresAt)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setRenewTarget(company);
                        setRenewPlan(company.subscriptionPlan || '1m');
                        setRenewMode(status === 'expired' ? 'reset' : 'extend');
                      }}
                      className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-blue-300 text-[11px] font-bold transition-colors cursor-pointer col-span-2 sm:col-span-2"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>تجديد / المدة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(company, manager)}
                      className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
                      title="تعديل بيانات الشركة والمدير"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span className="sm:hidden">تعديل</span>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleCompanyActive(company, !isCompanyActive)}
                        className={`flex-1 flex items-center justify-center py-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                          isCompanyActive
                            ? 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-700 dark:text-amber-300'
                            : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                        }`}
                        title={isCompanyActive ? 'إيقاف الشركة' : 'إعادة تفعيل الشركة'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(company)}
                        className="flex-1 flex items-center justify-center py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-[11px] font-bold transition-colors cursor-pointer"
                        title="حذف الشركة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPagesTarget(company);
                        setDraftDisabledPages(
                          Array.isArray(company.disabledPages) ? [...company.disabledPages] : []
                        );
                      }}
                      className={`col-span-2 sm:col-span-4 flex items-center justify-between gap-2 py-2 px-3 rounded-xl text-[11px] font-bold transition-colors cursor-pointer border ${
                        Array.isArray(company.disabledPages) && company.disabledPages.length > 0
                          ? 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-500/35'
                          : 'bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-500/30'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>التحكم بالبطاقات والأقسام</span>
                      </span>
                      <span className="tabular-nums font-black">
                        {Math.max(
                          0,
                          COMPANY_CONTROLLABLE_PAGES.length -
                            (Array.isArray(company.disabledPages)
                              ? company.disabledPages.filter((p) =>
                                  COMPANY_CONTROLLABLE_PAGES.some((cp) => cp.id === p)
                                ).length
                              : 0)
                        )}{' '}
                        / {COMPANY_CONTROLLABLE_PAGES.length}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      {/* Create / Edit Company & Manager Modal */}
      {showCompanyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 dark:bg-slate-950/85 backdrop-blur-sm">
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 max-h-[92vh] overflow-y-auto space-y-4"
            dir="rtl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    {editingCompany ? 'تعديل بيانات الشركة والمدير' : 'إضافة مدير وشركة جديدة'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    كل مدير معزول بالكامل عن الشركات الأخرى ويضيف موظفيه بنفسه
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCompanyModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitCompany} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  اسم الشركة (اختياري — يمكن للمدير تعديله لاحقاً)
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="مثال: شركة النور للإنترنت"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    اسم المدير الكامل <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={managerFullName}
                    onChange={(e) => setManagerFullName(e.target.value)}
                    placeholder="مثال: علي حسين"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    رقم الهاتف
                  </label>
                  <input
                    type="tel"
                    value={managerPhone}
                    onChange={(e) => setManagerPhone(e.target.value)}
                    placeholder="07701234567"
                    dir="ltr"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono text-right focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    اسم المستخدم للدخول <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={managerUsername}
                    onChange={(e) => setManagerUsername(e.target.value)}
                    placeholder="company1"
                    dir="ltr"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono text-right focus:outline-none focus:border-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    كلمة المرور <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={managerPassword}
                      onChange={(e) => setManagerPassword(e.target.value)}
                      placeholder="••••••"
                      dir="ltr"
                      className="w-full pr-3 pl-9 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:border-blue-500"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  الحد الأقصى لعدد الموظفين (اختياري — اتركه فارغاً لعدد غير محدود)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={maxEmployeesInput}
                    onChange={(e) => setMaxEmployeesInput(e.target.value)}
                    placeholder="مثال: 10 موظفين (لا يشمل حساب المدير)"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm tabular-nums focus:outline-none focus:border-blue-500"
                  />
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  يُحسب ضمن الحد جميع حسابات الموظفين (المشرفين، قسم المتابعة، والفنيين) بدون حساب المدير.
                </p>
              </div>

              {!editingCompany && (
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    مدة الاشتراك في التطبيق <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {SUBSCRIPTION_PLANS.map((plan) => (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSubscriptionPlan(plan.id)}
                        className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                          plan.id === '1w' ? 'col-span-2' : ''
                        } ${
                          subscriptionPlan === plan.id
                            ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-500 text-blue-800 dark:text-blue-200 ring-1 ring-blue-500/30'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-black">{plan.label}</div>
                        <div className="text-[10px] opacity-75 mt-0.5">{plan.description}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCompanyModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSubmitting ? 'جاري الحفظ...' : editingCompany ? 'حفظ التعديلات' : 'إنشاء الحساب'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Renew / Change Subscription Duration Modal */}
      {renewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 dark:bg-slate-950/85 backdrop-blur-sm">
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 space-y-4"
            dir="rtl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  تحديد مدة الاشتراك
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {renewTarget.name || renewTarget.managerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmRenew} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {SUBSCRIPTION_PLANS.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setRenewPlan(plan.id)}
                    className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                      plan.id === '1w' ? 'col-span-2' : ''
                    } ${
                      renewPlan === plan.id
                        ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-500 text-blue-800 dark:text-blue-200 ring-1 ring-blue-500/30'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-black">{plan.label}</div>
                    <div className="text-[10px] opacity-75 mt-0.5">{plan.description}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRenewMode('extend')}
                  className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    renewMode === 'extend'
                      ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  إضافة للمدة المتبقية
                </button>
                <button
                  type="button"
                  onClick={() => setRenewMode('reset')}
                  className={`py-2 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    renewMode === 'reset'
                      ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  بدء مدة جديدة من اليوم
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRenewTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {isSubmitting ? 'جاري التحديث...' : 'تأكيد المدة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Company Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 dark:bg-slate-950/85 backdrop-blur-sm">
          <div
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-500/35 rounded-2xl shadow-2xl p-5 space-y-4 text-center"
            dir="rtl"
          >
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-slate-900 dark:text-white">حذف الشركة وحساباتها؟</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                سيتم حذف شركة <strong>{deleteTarget.name || deleteTarget.managerName}</strong> وحساب المدير وجميع الموظفين المرتبطين بها نهائياً.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {isSubmitting ? 'جاري الحذف...' : 'نعم، حذف'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Owner Self Account Modal */}
      {showOwnerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 dark:bg-slate-950/85 backdrop-blur-sm">
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 space-y-4"
            dir="rtl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    بيانات حساب المالك
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    تغيير اسم المستخدم أو كلمة المرور يسجل الخروج لإعادة الدخول
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOwnerModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {ownError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{ownError}</span>
              </div>
            )}

            <form onSubmit={handleSaveOwnerSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  الاسم الكامل
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ownFullName}
                    onChange={(e) => setOwnFullName(e.target.value)}
                    className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm focus:outline-none focus:border-purple-500"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  اسم المستخدم
                </label>
                <input
                  type="text"
                  value={ownUsername}
                  onChange={(e) => setOwnUsername(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono text-right focus:outline-none focus:border-purple-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    type={showOwnPass ? 'text' : 'password'}
                    value={ownPassword}
                    onChange={(e) => setOwnPassword(e.target.value)}
                    dir="ltr"
                    className="w-full pr-3 pl-9 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono focus:outline-none focus:border-purple-500"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowOwnPass(!showOwnPass)}
                    className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 cursor-pointer"
                  >
                    {showOwnPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  رقم الهاتف
                </label>
                <input
                  type="tel"
                  value={ownPhone}
                  onChange={(e) => setOwnPhone(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-mono text-right focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowOwnerModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {isSubmitting ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subscription Pricing Modal (displayed on Login Screen) */}
      {showPricingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 dark:bg-slate-950/85 backdrop-blur-md">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    أسعار الاشتراكات
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    تظهر هذه الأسعار للزوار في صفحة تسجيل الدخول
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPricingModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pricingError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{pricingError}</span>
              </div>
            )}

            <form onSubmit={handleSavePricingSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  العملة
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {['د.ع', '$'].map((curr) => (
                    <button
                      key={curr}
                      type="button"
                      onClick={() => setPricingCurrency(curr)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        pricingCurrency === curr
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {curr}
                    </button>
                  ))}
                  <input
                    type="text"
                    value={pricingCurrency}
                    onChange={(e) => setPricingCurrency(e.target.value)}
                    maxLength={12}
                    placeholder="عملة أخرى"
                    className="w-24 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                {SUBSCRIPTION_PLANS.map((plan) => (
                  <div
                    key={plan.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {plan.label}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {plan.description}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={pricingDraft[plan.id]}
                        onChange={(e) =>
                          setPricingDraft((prev) => ({
                            ...prev,
                            [plan.id]: e.target.value,
                          }))
                        }
                        placeholder="فارغ = إخفاء"
                        dir="ltr"
                        className="w-28 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold font-mono text-right focus:outline-none focus:border-emerald-500"
                      />
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 min-w-[24px] text-center">
                        {pricingCurrency.trim() || 'د.ع'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                اترك سعر أي باقة فارغاً لإخفائها من صفحة تسجيل الدخول.
              </p>

              {/* Contact phone editable by Owner */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  رقم التواصل للاشتراك{' '}
                  <span className="text-slate-400 font-normal">(يظهر في صفحة تسجيل الدخول)</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-blue-500">
                    <Phone className="w-4 h-4" />
                  </div>
                  <input
                    type="tel"
                    value={pricingContactPhone}
                    onChange={(e) => setPricingContactPhone(e.target.value)}
                    placeholder="07701234567"
                    dir="ltr"
                    className="w-full pr-9 pl-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-bold font-mono text-right focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  يتيح للزوار الاتصال أو المراسلة عبر واتساب للاشتراك. اتركه فارغاً لإخفائه.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowPricingModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isSubmitting ? 'جاري الحفظ...' : 'حفظ الأسعار والرقم'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Per-company card/page access modal */}
      {pagesTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 dark:bg-slate-950/85 backdrop-blur-sm"
          dir="rtl"
        >
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <LayoutGrid className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                    صلاحيات البطاقات — {pagesTarget.name}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    اختر البطاقات والأقسام المتاحة لهذه الشركة (يتم إخفاء البطاقة عن المدير وجميع الموظفين)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPagesTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                مفعّل:{' '}
                {COMPANY_CONTROLLABLE_PAGES.length -
                  draftDisabledPages.filter((p) =>
                    COMPANY_CONTROLLABLE_PAGES.some((cp) => cp.id === p)
                  ).length}{' '}
                من {COMPANY_CONTROLLABLE_PAGES.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDraftDisabledPages([])}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-bold cursor-pointer"
                >
                  تفعيل الكل
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraftDisabledPages(COMPANY_CONTROLLABLE_PAGES.map((p) => p.id))
                  }
                  className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 font-bold cursor-pointer"
                >
                  إخفاء الكل
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              {COMPANY_CONTROLLABLE_PAGES.map((item) => {
                const isEnabled = !draftDisabledPages.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setDraftDisabledPages((prev) =>
                        prev.includes(item.id)
                          ? prev.filter((p) => p !== item.id)
                          : [...prev, item.id]
                      );
                    }}
                    className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-right transition-all cursor-pointer ${
                      isEnabled
                        ? 'bg-emerald-50/60 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 opacity-75'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.description}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                        isEnabled
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {isEnabled ? (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>ظاهر</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>مخفي</span>
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPagesTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  if (!pagesTarget) return;
                  setIsSubmitting(true);
                  try {
                    await onUpdateCompanyPages(pagesTarget, draftDisabledPages);
                    showToast('ok', `تم تحديث البطاقات المتاحة لشركة (${pagesTarget.name}) بنجاح.`);
                    setPagesTarget(null);
                  } catch {
                    showToast('err', 'تعذر حفظ صلاحيات البطاقات، يرجى المحاولة مرة أخرى.');
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isSubmitting ? 'جاري الحفظ...' : 'حفظ الصلاحيات'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
