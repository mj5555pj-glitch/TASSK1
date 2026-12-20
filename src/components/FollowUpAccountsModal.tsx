import React, { useState } from 'react';
import { SupervisorPermissions, User } from '../types';
import {
  DEFAULT_FOLLOW_UP_PERMISSIONS,
  FOLLOW_UP_EXTENDED_PERMISSIONS,
  FULL_MANAGER_PERMISSIONS,
  SUPERVISOR_PERMISSION_ITEMS,
  getEffectivePermissions,
} from '../utils/permissions';
import {
  ClipboardCheck,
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
  followUpUsers: User[];
  allUsers: User[];
  onSaveUser: (user: User) => Promise<void>;
  onDeleteUser: (userId: string) => Promise<void>;
  onClose: () => void;
}

export const FollowUpAccountsModal: React.FC<Props> = ({
  followUpUsers,
  allUsers,
  onSaveUser,
  onDeleteUser,
  onClose,
}) => {
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const [fullName, setFullName] = useState('قسم المتابعة');
  const [username, setUsername] = useState('followup');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('قسم المتابعة والتصديق');
  const [permissions, setPermissions] = useState<SupervisorPermissions>({
    ...DEFAULT_FOLLOW_UP_PERMISSIONS,
  });

  const togglePasswordVisibility = (id: string) => {
    setShowPasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleStartCreate = () => {
    setIsCreating(true);
    setEditingUser(null);
    setFullName(followUpUsers.length === 0 ? 'قسم المتابعة' : '');
    setUsername(followUpUsers.length === 0 ? 'followup' : '');
    setPassword('');
    setPhone('');
    setSpecialty('قسم المتابعة والتصديق');
    setPermissions({ ...DEFAULT_FOLLOW_UP_PERMISSIONS });
    setError(null);
  };

  const handleStartEdit = (user: User) => {
    setEditingUser(user);
    setIsCreating(false);
    setFullName(user.fullName);
    setUsername(user.username);
    setPassword(user.password || '');
    setPhone(user.phone === '—' ? '' : user.phone || '');
    setSpecialty(user.specialty || 'قسم المتابعة والتصديق');
    setPermissions(getEffectivePermissions(user));
    setError(null);
  };

  const handleCancelForm = () => {
    setIsCreating(false);
    setEditingUser(null);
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
      setError('يرجى إدخال اسم الحساب (مثال: قسم المتابعة)');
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
      (u) => u.username.trim().toLowerCase() === cleanUsername && u.id !== editingUser?.id
    );
    if (duplicate) {
      setError('اسم المستخدم هذا مسجل مسبقاً لحساب آخر، يرجى اختيار اسم مستخدم مختلف.');
      return;
    }

    const userToSave: User = {
      id: editingUser ? editingUser.id : `flw_${Date.now()}`,
      fullName: fullName.trim(),
      username: cleanUsername,
      password: password.trim(),
      phone: phone.trim() || '—',
      specialty: specialty.trim() || 'قسم المتابعة والتصديق',
      role: 'follow_up',
      status: editingUser ? editingUser.status : 'available',
      permissions: { ...permissions },
    };

    try {
      setIsSubmitting(true);
      await onSaveUser(userToSave);
      setSuccessToast(
        editingUser
          ? `تم تحديث حساب وصلاحيات (${userToSave.fullName}) بنجاح!`
          : `تم إنشاء حساب قسم المتابعة (${userToSave.fullName}) بنجاح!`
      );
      setTimeout(() => setSuccessToast(null), 3500);
      setIsCreating(false);
      setEditingUser(null);
    } catch (err) {
      console.error(err);
      setError('حدث خطأ أثناء حفظ بيانات حساب قسم المتابعة.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async (user: User) => {
    try {
      setIsSubmitting(true);
      await onDeleteUser(user.id);
      setConfirmDeleteId(null);
      setSuccessToast(`تم حذف حساب (${user.fullName}) من النظام.`);
      setTimeout(() => setSuccessToast(null), 3000);
    } catch (err) {
      console.error(err);
      setError('تعذر حذف الحساب، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSubmitting(false);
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
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-500/25 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                حسابات وصلاحيات قسم المتابعة
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 truncate">
                إنشاء حساب قسم المتابعة والتحكم الكامل بصلاحيات الصفحات والإعدادات والذمم
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 sm:p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Toast */}
        {successToast && (
          <div className="mt-4 p-3.5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-xl text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {/* Create / Edit Form */}
        {isCreating || editingUser ? (
          <div className="mt-5 p-4 sm:p-6 bg-slate-50 dark:bg-slate-950 border border-sky-200 dark:border-sky-500/30 rounded-2xl shadow-lg space-y-5 animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-sky-700 dark:text-sky-300 flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4" />
                <span>
                  {editingUser
                    ? `تعديل حساب وصلاحيات: ${editingUser.fullName}`
                    : 'إضافة حساب قسم المتابعة'}
                </span>
              </h3>
              <button
                type="button"
                onClick={handleCancelForm}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    اسم الحساب <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="قسم المتابعة"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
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
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 text-right font-mono focus:outline-none focus:border-sky-500"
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
                    placeholder="followup"
                    dir="ltr"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 text-right font-mono focus:outline-none focus:border-sky-500"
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
                    placeholder="أدخل كلمة مرور قوية"
                    dir="ltr"
                    className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 text-right font-mono focus:outline-none focus:border-sky-500"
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
                  placeholder="قسم المتابعة والتصديق"
                  className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                />
              </div>

              {/* Granular Permissions Control Panel */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      تحديد صلاحيات قسم المتابعة
                    </span>
                  </div>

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
                      onClick={() => applyPreset(FOLLOW_UP_EXTENDED_PERMISSIONS)}
                      className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[11px] font-bold border border-sky-200 dark:border-sky-500/30 cursor-pointer"
                    >
                      التصديق والمتابعة والأرشيف
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPreset(DEFAULT_FOLLOW_UP_PERMISSIONS)}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold border border-indigo-200 dark:border-indigo-500/30 cursor-pointer"
                    >
                      قسم المتابعة فقط
                    </button>
                    <button
                      type="button"
                      onClick={clearAllPermissions}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold border border-slate-200 dark:border-slate-700 cursor-pointer"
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
                          className={`p-3 rounded-xl border text-right transition-all flex items-start gap-2.5 cursor-pointer ${
                            active
                              ? 'bg-sky-50 dark:bg-sky-500/15 border-sky-400 dark:border-sky-500/50 text-slate-900 dark:text-white'
                              : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 opacity-80 hover:opacity-100'
                          }`}
                        >
                          {active ? (
                            <CheckSquare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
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
              </div>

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
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-500 active:bg-sky-700 text-white text-xs font-bold rounded-xl transition-all shadow-md flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? 'جاري الحفظ...'
                      : editingUser
                      ? 'حفظ التعديلات والصلاحيات'
                      : 'إنشاء حساب قسم المتابعة'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-400">
              إجمالي حسابات قسم المتابعة:{' '}
              <strong className="text-slate-900 dark:text-white tabular-nums">{followUpUsers.length}</strong>
            </span>
            <button
              type="button"
              onClick={handleStartCreate}
              className="flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>إضافة حساب قسم المتابعة</span>
            </button>
          </div>
        )}

        {/* List */}
        <div className="mt-5 space-y-3">
          {followUpUsers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800">
              لا يوجد حساب لقسم المتابعة مضاف حالياً. اضغط على &quot;إضافة حساب قسم المتابعة&quot; لإنشاء الحساب وتحديد صلاحياته.
            </div>
          ) : (
            followUpUsers.map((user) => {
              const isPasswordVisible = !!showPasswords[user.id];
              const isConfirmingDelete = confirmDeleteId === user.id;
              const effectivePerms = getEffectivePermissions(user);
              const activeItems = SUPERVISOR_PERMISSION_ITEMS.filter((item) => effectivePerms[item.key]);

              return (
                <div
                  key={user.id}
                  className="p-4 bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{user.fullName}</span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
                          {user.specialty || 'قسم المتابعة والتصديق'}
                        </span>
                      </div>

                      <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                          <span>اسم المستخدم:</span>
                          <code
                            className="text-sky-700 dark:text-sky-300 font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800"
                            dir="ltr"
                          >
                            {user.username}
                          </code>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span>كلمة المرور:</span>
                          <code
                            className="text-slate-800 dark:text-slate-200 font-mono bg-white dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800"
                            dir="ltr"
                          >
                            {isPasswordVisible ? user.password || '—' : '••••••••'}
                          </code>
                          <button
                            type="button"
                            onClick={() => togglePasswordVisibility(user.id)}
                            className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            title={isPasswordVisible ? 'إخفاء' : 'إظهار'}
                          >
                            {isPasswordVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>

                        {user.phone && user.phone !== '—' && (
                          <div className="flex items-center gap-1">
                            <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="font-mono" dir="ltr">
                              {user.phone}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleConfirmDelete(user)}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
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
                          <button
                            type="button"
                            onClick={() => handleStartEdit(user)}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-600 dark:bg-sky-500/15 dark:hover:bg-sky-600 text-sky-700 dark:text-sky-300 hover:text-white border border-sky-200 dark:border-sky-500/25 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>تعديل / الصلاحيات</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(user.id)}
                            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 dark:bg-rose-500/10 dark:hover:bg-rose-600 text-rose-700 dark:text-rose-400 hover:text-white border border-rose-200 dark:border-rose-500/20 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        </>
                      )}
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
            className="px-5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
          >
            إغلاق النافذة
          </button>
        </div>
      </div>
    </div>
  );
};
