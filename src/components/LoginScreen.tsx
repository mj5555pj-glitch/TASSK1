import React, { useState } from 'react';
import { User } from '../types';
import { Wifi, Lock, User as UserIcon, ArrowLeft, Clock, PhoneCall, Calendar, ShieldAlert, Ban, Smartphone } from 'lucide-react';
import { DEFAULT_USERS } from '../utils/storage';
import { isAccountActive } from '../utils/permissions';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggleButton } from './ThemeToggleButton';
import { AppTheme } from '../utils/theme';

interface Props {
  users: User[];
  onLogin: (user: User) => Promise<string | null> | string | null | void;
  theme: AppTheme;
  onToggleTheme: () => void;
  initialShowDisabled?: boolean;
  onClearDisabledNotice?: () => void;
  credentialsChangedNotice?: boolean;
  onClearCredentialsNotice?: () => void;
  sessionRevokedNotice?: boolean;
  onClearSessionRevokedNotice?: () => void;
}

// Convert Eastern Arabic & Persian numerals (٠-٩) to standard ASCII (0-9)
function normalizeDigits(str: string): string {
  return str.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
            .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

export const LoginScreen: React.FC<Props> = ({
  users,
  onLogin,
  theme,
  onToggleTheme,
  initialShowDisabled = false,
  onClearDisabledNotice,
  credentialsChangedNotice = false,
  onClearCredentialsNotice,
  sessionRevokedNotice = false,
  onClearSessionRevokedNotice,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [disabledAccount, setDisabledAccount] = useState<User | null>(null);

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
      </div>
    </div>
  );
};
