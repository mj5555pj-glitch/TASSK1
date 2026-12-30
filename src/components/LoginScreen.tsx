import React, { useState } from 'react';
import { SubscriptionPricingSettings, User } from '../types';
import {
  Wifi,
  Lock,
  User as UserIcon,
  ArrowLeft,
  Clock,
  PhoneCall,
  Calendar,
  ShieldAlert,
  Ban,
  Smartphone,
  Banknote,
  Phone,
  MessageCircle,
  Sparkles,
  Building2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { DEFAULT_USERS } from '../utils/storage';
import { SUBSCRIPTION_PLANS } from '../utils/company';
import { buildWhatsAppDirectUrl, normalizePhoneForWhatsApp } from '../utils/whatsapp';
import { isAccountActive } from '../utils/permissions';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggleButton } from './ThemeToggleButton';
import { AppTheme } from '../utils/theme';

interface Props {
  users: User[];
  onLogin: (user: User) => Promise<string | null> | string | null | void;
  onRegisterTrial?: (params: {
    companyName: string;
    fullName: string;
    username: string;
    password: string;
    phone: string;
  }) => Promise<string | null>;
  theme: AppTheme;
  onToggleTheme: () => void;
  initialShowDisabled?: boolean;
  onClearDisabledNotice?: () => void;
  credentialsChangedNotice?: boolean;
  onClearCredentialsNotice?: () => void;
  sessionRevokedNotice?: boolean;
  onClearSessionRevokedNotice?: () => void;
  subscriptionPricing?: SubscriptionPricingSettings;
}

// Convert Eastern Arabic & Persian numerals (٠-٩) to standard ASCII (0-9)
function normalizeDigits(str: string): string {
  return str.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
            .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

export const LoginScreen: React.FC<Props> = ({
  users,
  onLogin,
  onRegisterTrial,
  theme,
  onToggleTheme,
  initialShowDisabled = false,
  onClearDisabledNotice,
  credentialsChangedNotice = false,
  onClearCredentialsNotice,
  sessionRevokedNotice = false,
  onClearSessionRevokedNotice,
  subscriptionPricing,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [disabledAccount, setDisabledAccount] = useState<User | null>(null);

  // Self-service 1-week trial account creation state
  const [showTrialForm, setShowTrialForm] = useState(false);
  const [trialCompanyName, setTrialCompanyName] = useState('');
  const [trialFullName, setTrialFullName] = useState('');
  const [trialUsername, setTrialUsername] = useState('');
  const [trialPassword, setTrialPassword] = useState('');
  const [trialPhone, setTrialPhone] = useState('');
  const [showTrialPassword, setShowTrialPassword] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [isCreatingTrial, setIsCreatingTrial] = useState(false);

  // Pool of all users: use Firestore users; only add DEFAULT_USERS fallback if no owner or manager exists
  const pool = [...users];
  const hasAdminInUsers = pool.some(
    (u) => u.role === 'owner' || u.role === 'manager' || u.id === 'user_admin'
  );
  if (!hasAdminInUsers) {
    DEFAULT_USERS.forEach((def) => {
      if (!pool.some((u) => u.id === def.id || u.username.toLowerCase() === def.username.toLowerCase())) {
        pool.push(def);
      }
    });
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setError(null);

    const rawUser = normalizeDigits(username.trim().toLowerCase());
    const cleanPassword = normalizeDigits(password.trim());

    if (!rawUser) {
      setError('يرجى إدخال اسم المستخدم');
      return;
    }

    // 1. Direct username match
    let found = pool.find((u) => u.username.toLowerCase() === rawUser);

    // 2. ID match
    if (!found) {
      found = pool.find((u) => u.id.toLowerCase() === rawUser);
    }

    // 3. Full name match
    if (!found) {
      found = pool.find((u) => u.fullName.toLowerCase() === rawUser);
    }

    // 4. Owner/legacy admin aliases (only when account still uses default alias username)
    if (!found) {
      if (['admin', 'owner', 'مالك', 'المالك', 'مدير', 'المدير', 'manager'].some((a) => rawUser.includes(a))) {
        const ownerOrAdmin = pool.find(
          (u) => u.role === 'owner' || u.id === 'user_admin' || u.username.toLowerCase() === 'admin'
        );
        if (ownerOrAdmin) {
          const accUsername = ownerOrAdmin.username.trim().toLowerCase();
          if (['admin', 'manager', 'owner'].includes(accUsername) || accUsername === rawUser) {
            found = ownerOrAdmin;
          }
        }
      }
    }

    // 5. Partial full-name match if search term is > 2 characters
    if (!found && rawUser.length >= 3) {
      found = pool.find((u) => u.fullName.toLowerCase().includes(rawUser));
    }

    if (!found) {
      setError(`اسم المستخدم (${username.trim()}) غير مسجل في النظام. يرجى التحقق من صحة اسم المستخدم المدخل.`);
      return;
    }

    // Strictly verify password if configured on the account
    if (found.password && found.password.trim() !== cleanPassword) {
      setError('كلمة المرور غير صحيحة. يرجى التأكد من كتابة كلمة المرور الصحيحة.');
      return;
    }

    // Block login for accounts disabled by the manager and show the "غير مفعل" card
    if (!isAccountActive(found)) {
      setDisabledAccount(found);
      setError(null);
      return;
    }

    // Log the user in (await single-device session verification when applicable)
    setDisabledAccount(null);
    onClearCredentialsNotice?.();
    onClearSessionRevokedNotice?.();
    try {
      setIsLoggingIn(true);
      const loginError = await onLogin(found);
      if (typeof loginError === 'string' && loginError.trim()) {
        setError(loginError.trim());
      }
    } catch (err) {
      console.error('Login error:', err);
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'تعذر إتمام تسجيل الدخول، يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleTrialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRegisterTrial || isCreatingTrial) return;
    setTrialError(null);

    const cleanCompany = trialCompanyName.trim();
    const cleanFullName = trialFullName.trim();
    const cleanUser = normalizeDigits(trialUsername.trim().toLowerCase());
    const cleanPass = normalizeDigits(trialPassword.trim());
    const cleanPhone = normalizeDigits(trialPhone.trim());

    if (!cleanCompany) {
      setTrialError('يرجى إدخال اسم الشركة.');
      return;
    }
    if (!cleanFullName) {
      setTrialError('يرجى إدخال الاسم الكامل.');
      return;
    }
    if (!cleanUser || cleanUser.length < 3) {
      setTrialError('اسم المستخدم يجب أن لا يقل عن 3 أحرف.');
      return;
    }
    if (!cleanPass || cleanPass.length < 4) {
      setTrialError('كلمة المرور يجب أن لا تقل عن 4 أحرف أو أرقام.');
      return;
    }
    if (!cleanPhone) {
      setTrialError('يرجى إدخال رقم الهاتف.');
      return;
    }

    const duplicate = pool.find((u) => u.username.trim().toLowerCase() === cleanUser);
    if (duplicate) {
      setTrialError(`اسم المستخدم (${cleanUser}) مستخدم مسبقاً. يرجى اختيار اسم آخر.`);
      return;
    }

    try {
      setIsCreatingTrial(true);
      const errMsg = await onRegisterTrial({
        companyName: cleanCompany,
        fullName: cleanFullName,
        username: cleanUser,
        password: cleanPass,
        phone: cleanPhone,
      });
      if (typeof errMsg === 'string' && errMsg.trim()) {
        setTrialError(errMsg.trim());
      }
    } catch (err) {
      console.error('Trial signup error:', err);
      setTrialError('تعذر إنشاء الحساب التجريبي، يرجى المحاولة مرة أخرى.');
    } finally {
      setIsCreatingTrial(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-center items-center px-4 py-8 relative overflow-hidden transition-colors duration-200" dir="rtl">
      {/* Top actions: Theme toggle + Install app banner */}
      <div className="absolute top-4 left-4 right-4 z-20 flex items-center justify-between pointer-events-none">
        <div className="pointer-events-auto">
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} variant="card" />
        </div>
        <div className="pointer-events-auto">
          <PWAInstallButton variant="card" />
        </div>
      </div>

      {/* Background ambient lighting */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-blue-500/10 dark:bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-indigo-500/10 dark:bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10 mt-8 sm:mt-0">
        {/* Header Branding */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-xl shadow-blue-500/20 mb-4 ring-4 ring-blue-500/10">
            <Wifi className="w-8 h-8" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white mb-2">
            SnapTask
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            بوابة تسجيل الدخول الموحدة لإدارة الشركات، المهام الميدانية، المتابعة والمخزن
          </p>
        </div>

        {/* Login Card / Disabled Account Card */}
        {disabledAccount || initialShowDisabled ? (
          <div className="bg-white/95 dark:bg-slate-900/95 border-2 border-rose-200 dark:border-rose-500/35 rounded-2xl p-6 sm:p-7 shadow-xl dark:shadow-2xl backdrop-blur-md text-center space-y-5 animate-in fade-in">
            <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400">
              <Ban className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-black text-rose-600 dark:text-rose-400">
              الحساب غير مفعل
            </h2>
            <button
              type="button"
              onClick={() => {
                setDisabledAccount(null);
                setPassword('');
                onClearDisabledNotice?.();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
            >
              العودة لتسجيل الدخول
            </button>
          </div>
        ) : showTrialForm && onRegisterTrial ? (
        <div className="bg-white/95 dark:bg-slate-900/90 border border-emerald-200 dark:border-emerald-500/35 rounded-2xl p-5 sm:p-7 shadow-xl dark:shadow-2xl backdrop-blur-md space-y-4 animate-in fade-in">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                  حساب تجريبي مجاني (لمدة أسبوع)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  جرّب SnapTask لمدة 7 أيام فوراً (حتى 3 موظفين من غير حساب المدير)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowTrialForm(false);
                setTrialError(null);
              }}
              className="text-xs font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer shrink-0"
            >
              رجوع
            </button>
          </div>

          <form onSubmit={handleTrialSubmit} className="space-y-3">
            {trialError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                <span>{trialError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                اسم الشركة <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                  <Building2 className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={trialCompanyName}
                  onChange={(e) => setTrialCompanyName(e.target.value)}
                  placeholder="مثال: شركة النخبة للإنترنت"
                  className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                الاسم الكامل <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                  <UserIcon className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={trialFullName}
                  onChange={(e) => setTrialFullName(e.target.value)}
                  placeholder="اسم مدير الحساب"
                  className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  اسم المستخدم <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={trialUsername}
                  onChange={(e) => setTrialUsername(e.target.value)}
                  placeholder="company_admin"
                  dir="ltr"
                  autoComplete="off"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono text-right text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  كلمة المرور <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showTrialPassword ? 'text' : 'password'}
                    value={trialPassword}
                    onChange={(e) => setTrialPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    autoComplete="new-password"
                    className="w-full pr-3 pl-9 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono text-right text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowTrialPassword((prev) => !prev)}
                    className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    {showTrialPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                رقم الهاتف <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-400">
                  <Phone className="w-4 h-4" />
                </div>
                <input
                  type="tel"
                  value={trialPhone}
                  onChange={(e) => setTrialPhone(e.target.value)}
                  placeholder="07701234567"
                  dir="ltr"
                  className="w-full pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-mono text-right text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isCreatingTrial}
              className="w-full mt-2 flex items-center justify-center gap-2 py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm rounded-xl transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isCreatingTrial ? 'جاري إنشاء الحساب التجريبي...' : 'إنشاء الحساب التجريبي'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowTrialForm(false);
                setTrialError(null);
              }}
              className="w-full py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              لدي حساب بالفعل — العودة لتسجيل الدخول
            </button>
          </form>
        </div>
        ) : (
        <div className="bg-white/95 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 shadow-xl dark:shadow-2xl backdrop-blur-md">
          <form onSubmit={handleSubmit} className="space-y-4">
            {credentialsChangedNotice && !error && (
              <div className="p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 rounded-xl text-xs text-amber-800 dark:text-amber-300 font-semibold flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                <span>تم تغيير اسم المستخدم أو كلمة المرور — يرجى تسجيل الدخول بالبيانات الجديدة.</span>
              </div>
            )}

            {sessionRevokedNotice && !credentialsChangedNotice && !error && (
              <div className="p-3 bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 rounded-xl text-xs text-sky-800 dark:text-sky-300 font-semibold flex items-start gap-2">
                <Smartphone className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400 mt-0.5" />
                <span>تم إنهاء جلسة هذا الجهاز أو فك ارتباطه — يرجى تسجيل الدخول مرة أخرى.</span>
              </div>
            )}

            {error && (
              <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                اسم المستخدم
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-400">
                  <UserIcon className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="أدخل اسم المستخدم"
                  className="w-full pr-10 pl-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-10 pl-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full mt-2 flex items-center justify-center gap-2 py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:from-blue-700 active:to-indigo-700 text-white font-bold text-sm rounded-xl transition-all shadow-lg shadow-blue-600/25 disabled:opacity-60 cursor-pointer"
            >
              <span>{isLoggingIn ? 'جاري التحقق من الحساب...' : 'تسجيل الدخول'}</span>
              {!isLoggingIn && <ArrowLeft className="w-4 h-4" />}
            </button>
          </form>

          {onRegisterTrial && (
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setTrialError(null);
                  setShowTrialForm(true);
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/35 font-bold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>إنشاء حساب تجريبي لمدة أسبوع</span>
              </button>
            </div>
          )}
        </div>
        )}

        {/* Feature Highlights - 3 columns on tablet/desktop, stacked or 3-box on mobile */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-center text-[11px] text-slate-600 dark:text-slate-400">
          <div className="p-2 sm:p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800/80 flex sm:flex-col items-center justify-center gap-2 sm:gap-0 shadow-xs dark:shadow-none">
            <Clock className="w-4 h-4 sm:mx-auto sm:mb-1 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>توثيق وقت الإرسال والقبول والإنجاز</span>
          </div>
          <div className="p-2 sm:p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800/80 flex sm:flex-col items-center justify-center gap-2 sm:gap-0 shadow-xs dark:shadow-none">
            <PhoneCall className="w-4 h-4 sm:mx-auto sm:mb-1 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>اتصال ورسائل واتساب مسبقة الصياغة</span>
          </div>
          <div className="p-2 sm:p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800/80 flex sm:flex-col items-center justify-center gap-2 sm:gap-0 shadow-xs dark:shadow-none">
            <Calendar className="w-4 h-4 sm:mx-auto sm:mb-1 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>حفظ السجلات لأسبوع وحذف تلقائي</span>
          </div>
        </div>

        {/* Subscription Plans Pricing & Contact Phone (configured by Owner & Manager) */}
        {(() => {
          const pricedPlans = SUBSCRIPTION_PLANS.map((plan) => ({
            plan,
            price: subscriptionPricing?.prices?.[plan.id] ?? null,
          })).filter(
            (item): item is { plan: (typeof SUBSCRIPTION_PLANS)[number]; price: number } =>
              typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0
          );
          const currency = (subscriptionPricing?.currency || '').trim() || 'د.ع';
          const contactPhone = (subscriptionPricing?.contactPhone || '').trim();
          const telHref = contactPhone
            ? `tel:${contactPhone.replace(/[^0-9+]/g, '')}`
            : '';
          const waPhone = contactPhone ? normalizePhoneForWhatsApp(contactPhone) : '';
          const waHref = waPhone
            ? buildWhatsAppDirectUrl(
                waPhone,
                'مرحباً، أود الاستفسار عن الاشتراك في تطبيق SnapTask',
                'wa_me'
              )
            : '';

          if (pricedPlans.length === 0 && !contactPhone) return null;

          return (
            <div className="mt-4 bg-white/95 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-lg dark:shadow-xl backdrop-blur-md space-y-3.5">
              {pricedPlans.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                        <Banknote className="w-4 h-4" />
                      </div>
                      <h2 className="text-sm font-black text-slate-900 dark:text-white">
                        أسعار الاشتراكات
                      </h2>
                    </div>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      باقات SnapTask
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {pricedPlans.map(({ plan, price }) => (
                      <div
                        key={plan.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center"
                      >
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {plan.label}
                        </span>
                        <span className="mt-1 text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {price.toLocaleString('en-US')}{' '}
                          <span className="text-[11px] font-bold">{currency}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {contactPhone && (
                <div
                  className={`${
                    pricedPlans.length > 0 ? 'pt-3 border-t border-slate-200 dark:border-slate-800' : ''
                  } flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                      <Phone className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        للاشتراك والتواصل
                      </div>
                      <div
                        className="text-sm font-black text-slate-900 dark:text-white font-mono truncate"
                        dir="ltr"
                      >
                        {contactPhone}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {telHref && (
                      <a
                        href={telHref}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>اتصال</span>
                      </a>
                    )}
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>واتساب</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
