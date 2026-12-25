import React from 'react';
import { User } from '../types';
import { Ban, LogOut } from 'lucide-react';
import { ThemeToggleButton } from './ThemeToggleButton';
import { AppTheme } from '../utils/theme';

interface Props {
  user: User;
  onLogout: () => void;
  theme: AppTheme;
  onToggleTheme: () => void;
}

export const DisabledAccountCard: React.FC<Props> = ({
  onLogout,
  theme,
  onToggleTheme,
}) => {
  return (
    <div
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-center items-center px-4 py-8 relative overflow-hidden transition-colors duration-200"
      dir="rtl"
    >
      <div className="absolute top-4 left-4 right-4 z-20 flex items-center justify-start pointer-events-none">
        <div className="pointer-events-auto">
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} variant="card" />
        </div>
      </div>

      <div className="w-full max-w-sm relative z-10 bg-white/95 dark:bg-slate-900/95 border-2 border-rose-200 dark:border-rose-500/35 rounded-3xl p-7 shadow-2xl text-center space-y-5 backdrop-blur-md">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400">
          <Ban className="w-8 h-8" />
        </div>

        <h1 className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400">
          الحساب غير مفعل
        </h1>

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
