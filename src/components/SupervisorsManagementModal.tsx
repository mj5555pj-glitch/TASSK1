import React, { useState } from 'react';
import { SupervisorPermissions, User } from '../types';
import {
  DEFAULT_SUPERVISOR_PERMISSIONS,
  FULL_MANAGER_PERMISSIONS,
  OPERATIONS_ONLY_PERMISSIONS,
  SUPERVISOR_PERMISSION_ITEMS,
  getEffectivePermissions,
} from '../utils/permissions';
import {
  ShieldCheck,
  UserPlus,
  Edit3,
  Trash2,
  X,
  KeyRound,
  Phone,
  Check,
  Eye,
  EyeOff,
  Sliders,
  CheckSquare,
  Square,
} from 'lucide-react';

interface Props {
  supervisors: User[];
  allUsers: User[];
  onSaveSupervisor: (supervisor: User) => Promise<void>;
  onDeleteSupervisor: (supervisorId: string) => Promise<void>;
  onClose: () => void;
}

export const SupervisorsManagementModal: React.FC<Props> = ({
  supervisors,
  allUsers,
  onSaveSupervisor,
  onDeleteSupervisor,
  onClose,
}) => {
  const [editingSupervisor, setEditingSupervisor] = useState<User | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Form fields
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('مسؤول الصيانات');
  const [permissions, setPermissions] = useState<SupervisorPermissions>({
    ...DEFAULT_SUPERVISOR_PERMISSIONS,
  });

  const togglePasswordVisibility = (id: string) => {
    setShowPasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleStartCreate = () => {
    setIsCreating(true);
    setEditingSupervisor(null);
    setFullName('');
    setUsername('');
    setPassword('');
    setPhone('');
    setSpecialty('مسؤول الصيانات');
    setPermissions({ ...DEFAULT_SUPERVISOR_PERMISSIONS });
    setError(null);
  };

  const handleStartEdit = (sup: User) => {
    setEditingSupervisor(sup);
    setIsCreating(false);
    setFullName(sup.fullName);
    setUsername(sup.username);
    setPassword(sup.password || '');
    setPhone(sup.phone || '');
    setSpecialty(sup.specialty || 'مسؤول الصيانات');
    setPermissions(getEffectivePermissions(sup));
    setError(null);
  };

  const handleCancelForm = () => {
    setIsCreating(false);
    setEditingSupervisor(null);
    setError(null);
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

  const clearAllPermissions = () => {
    setPermissions({
      canDispatchTasks: false,
      canUseTaskBoard: false,
      canMonitorTasks: false,
      canViewEvaluation: false,
      canAccessWarehouse: false,
      canViewArchive: false,
      canManageTechnicians: false,
      canManageDeductions: false,
      canEditWhatsAppTemplate: false,
      canSettleDebts: false,
      canViewLocations: false,
      canViewFollowUp: false,
      canViewActivations: false,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('يرجى إدخال اسم مسؤول الصيانات الكامل');
      return;
    }
    if (!username.trim()) {
      setError('يرجى إدخال اسم المستخدم لتسجيل الدخول');
      return;
    }
    if (!password.trim()) {
      setError('يرجى إدخال كلمة المرور');
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    const duplicate = allUsers.find(
      (u) => u.username.trim().toLowerCase() === cleanUsername && u.id !== editingSupervisor?.id
    );
    if (duplicate) {
      setError('اسم المستخدم هذا مسجل مسبقاً لحساب آخر، يرجى اختيار اسم مستخدم فريد.');
      return;
    }

    const supToSave: User = {
      id: editingSupervisor ? editingSupervisor.id : `sup_${Date.now()}`,
      fullName: fullName.trim(),
      username: cleanUsername,
      password: password.trim(),
      phone: phone.trim() || '—',
      specialty: specialty.trim() || 'مسؤول الصيانات',
      role: 'supervisor',
      status: editingSupervisor ? editingSupervisor.status : 'available',
      permissions: { ...permissions },
    };

    try {
      setIsSubmitting(true);
      await onSaveSupervisor(supToSave);
      setSuccessToast(
        editingSupervisor
          ? `تم تحديث حساب وصلاحيات (${supToSave.fullName}) بنجاح!`
          : `تم إنشاء حساب مسؤول الصيانات (${supToSave.fullName}) بنجاح!`
      );
      setTimeout(() => setSuccessToast(null), 3500);
      setIsCreating(false);
      setEditingSupervisor(null);
    } catch (err) {
      console.error(err);
      setError('حدث خطأ أثناء حفظ بيانات مسؤول الصيانات في فايبر بيس.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (sup: User) => {
    if (confirm(`هل أنت متأكد من حذف حساب مسؤول الصيانات (${sup.fullName}) نهائياً؟`)) {
      try {
        setIsSubmitting(true);
        await onDeleteSupervisor(sup.id);
        setSuccessToast(`تم حذف حساب (${sup.fullName}) من النظام.`);
        setTimeout(() => setSuccessToast(null), 3000);
      } catch (err) {
        console.error(err);
        setError('تعذر حذف الحساب، يرجى المحاولة مرة أخرى.');
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const pagePermissions = SUPERVISOR_PERMISSION_ITEMS.filter((p) => p.category === 'pages');
  const adminPermissions = SUPERVISOR_PERMISSION_ITEMS.filter((p) => p.category === 'admin');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-slate-900/50 dark:bg-slate-950/85 backdrop-blur-md">
      <div
        className="relative w-full max-w-[calc(100vw-1.25rem)] sm:max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl sm:rounded-3xl shadow-2xl p-4 sm:p-8 text-slate-900 dark:text-slate-100 max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200"
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 sm:pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 flex items-center justify-center shadow-inner shrink-0">
              <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                حسابات وصلاحيات مسؤولي الصيانات
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 truncate">
                إنشاء حساب مسؤول الصيانات والتحكم الكامل بصلاحيات الصفحات والإعدادات والذمم
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 sm:p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Alert */}
        {successToast && (
          <div className="mt-4 p-3.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-xl text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {/* Create / Edit Form */}
        {isCreating || editingSupervisor ? (
          <div className="mt-5 p-4 sm:p-6 bg-slate-50 dark:bg-slate-950 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl shadow-lg space-y-5 animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {editingSupervisor
                    ? `تعديل حساب وصلاحيات: ${editingSupervisor.fullName}`
                    : 'إضافة حساب مسؤول صيانات جديد'}
                </span>
              </h3>
              <button
                type="button"
                onClick={handleCancelForm}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                إلغاء
              </button>
            </div>

            {error && (
              <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Credentials Section */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    الاسم الكامل <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثال: علي حسين - مسؤول الصيانات"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    رقم الهاتف (اختياري)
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
                    اسم المستخدم لتسجيل الدخول <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="مثال: supervisor1"
                    dir="ltr"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 text-right font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    كلمة المرور <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 text-right font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  المسمى الوظيفي
                </label>
                <input
                  type="text"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="مسؤول الصيانات"
                  className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Granular Permissions Control Panel */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      تحديد صلاحيات الحساب
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => applyPreset(FULL_MANAGER_PERMISSIONS)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold border border-emerald-200 dark:border-emerald-500/30"
                    >
                      تحديد الكل
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(OPERATIONS_ONLY_PERMISSIONS)}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold border border-indigo-200 dark:border-indigo-500/30"
                    >
                      المهام والمتابعة فقط
                    </button>
                    <button
                      type="button"
                      onClick={clearAllPermissions}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold border border-slate-200 dark:border-slate-700"
                    >
                      إلغاء الكل
                    </button>
                  </div>
                </div>

                {/* Pages Permissions */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    صلاحيات الوصول إلى الصفحات:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pagePermissions.map((item) => {
                      const active = !!permissions[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => togglePermission(item.key)}
                          className={`p-3 rounded-xl border text-right transition-all flex items-start gap-2.5 ${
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

                {/* Admin & Settlement Permissions */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    صلاحيات الإدارة والحسابات والذمم المالية:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {adminPermissions.map((item) => {
                      const active = !!permissions[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => togglePermission(item.key)}
                          className={`p-3 rounded-xl border text-right transition-all flex items-start gap-2.5 ${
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
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleCancelForm}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? 'جاري الحفظ...'
                      : editingSupervisor
                      ? 'حفظ التعديلات والصلاحيات'
                      : 'إنشاء حساب مسؤول الصيانات'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-400">
              إجمالي حسابات مسؤولي الصيانات:{' '}
              <strong className="text-slate-900 dark:text-white tabular-nums">{supervisors.length}</strong>
            </span>
            <button
              type="button"
              onClick={handleStartCreate}
              className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold rounded-xl shadow-md transition-all"
            >
              <UserPlus className="w-4 h-4" />
              <span>إضافة مسؤول صيانات جديد</span>
            </button>
          </div>
        )}

        {/* Supervisors List */}
        <div className="mt-5 space-y-3">
          {supervisors.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800">
              لا يوجد حسابات «مسؤول الصيانات» مضافة حالياً. اضغط على &quot;إضافة مسؤول صيانات جديد&quot; لإنشاء حساب وتحديد صلاحياته.
            </div>
          ) : (
            supervisors.map((sup) => {
              const isPasswordVisible = !!showPasswords[sup.id];
              const effectivePerms = getEffectivePermissions(sup);
              const activeItems = SUPERVISOR_PERMISSION_ITEMS.filter((item) => effectivePerms[item.key]);

              return (
                <div
                  key={sup.id}
                  className="p-4 bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{sup.fullName}</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                          {sup.specialty || 'مسؤول الصيانات'}
                        </span>
                      </div>

                      <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span>اسم المستخدم:</span>
                          <code
                            className="text-indigo-700 dark:text-indigo-300 font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800"
                            dir="ltr"
                          >
                            {sup.username}
                          </code>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span>كلمة المرور:</span>
                          <code
                            className="text-slate-800 dark:text-slate-200 font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800"
                            dir="ltr"
                          >
                            {isPasswordVisible ? sup.password || '123' : '••••••••'}
                          </code>
                          <button
                            type="button"
                            onClick={() => togglePasswordVisibility(sup.id)}
                            className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                            title={isPasswordVisible ? 'إخفاء' : 'إظهار'}
                          >
                            {isPasswordVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>

                        {sup.phone && sup.phone !== '—' && (
                          <div className="flex items-center gap-1">
                            <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="font-mono" dir="ltr">
                              {sup.phone}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(sup)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 dark:bg-indigo-600/15 dark:hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white border border-indigo-200 dark:border-indigo-500/20 text-xs font-semibold transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل / الصلاحيات</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(sup)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 dark:bg-rose-500/10 dark:hover:bg-rose-600 text-rose-700 dark:text-rose-400 hover:text-white border border-rose-200 dark:border-rose-500/20 text-xs font-semibold transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>

                  {/* Active Permissions Summary Badges */}
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80 flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 ml-1">
                      الصلاحيات المفعّلة ({activeItems.length}/{SUPERVISOR_PERMISSION_ITEMS.length}):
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
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 text-left">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 transition-colors"
          >
            إغلاق النافذة
          </button>
        </div>
      </div>
    </div>
  );
};
