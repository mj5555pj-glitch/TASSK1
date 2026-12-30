import React from 'react';
import { CalendarX2, LogOut } from 'lucide-react';
import { CompanyRecord, User } from '../types';
import { formatCompanyDate } from '../utils/company';
import { ThemeToggleButton } from './ThemeToggleButton';
import { AppTheme } from '../utils/theme';

interface Props {
  user: User;
  company?: CompanyRecord | null;
  onLogout: () => void;
  theme: AppTheme;
  onToggleTheme: () => void;
}

export const SubscriptionExpiredCard: React.FC<Props> = ({
  user,
  company,
  onLogout,
  theme,
  onToggleTheme,
}) => {
  const companyLabel = company?.name || user.companyName || '';
  return (
    <div
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center px-4 py-8 relative overflow-hidden"
      dir="rtl"
    >
      <div className="absolute top-4 left-4 z-20">
        <ThemeToggleButton theme={theme} onToggle={onToggleTheme} variant="card" />
      </div>

      <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/95 border-2 border-amber-200 dark:border-amber-500/35 rounded-2xl p-6 sm:p-8 shadow-xl text-center space-y-5 animate-in fade-in">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
          <CalendarX2 className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-black text-amber-700 dark:text-amber-400">
            انتهت صلاحية الاشتراك
          </h2>
          {companyLabel && (
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
              {companyLabel}
            </p>
          )}
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            يرجى التواصل مع مالك منصة <strong className="text-slate-900 dark:text-white">SnapTask</strong> لتجديد مدة الاشتراك وإعادة تفعيل الوصول.
          </p>
          {company?.subscriptionExpiresAt && (
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 pt-1">
              تاريخ الانتهاء: {formatCompanyDate(company.subscriptionExpiresAt)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );
};
