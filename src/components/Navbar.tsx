import React, { useState, useRef, useEffect } from 'react';
import { User, PageView, TechnicianSubPage, NavOrderKey } from '../types';
import { getEffectivePermissions } from '../utils/permissions';
import { formatDeductionAmount } from '../utils/deductions';
import { normalizeNavOrder } from '../utils/cardOrder';
import {
  Wifi,
  LogOut,
  Shield,
  ShieldCheck,
  Wrench,
  Send,
  ClipboardList,
  Activity,
  Archive,
  MessageSquare,
  Wallet,
  Settings,
  ChevronDown,
  ChevronLeft,
  Package,
  PackagePlus,
  Trophy,
  MapPin,
  Users,
  GraduationCap,
  ClipboardCheck,
  Zap,
  LayoutGrid,
  Database,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggleButton } from './ThemeToggleButton';
import { NotificationBellButton } from './NotificationSettingsBanner';
import { AppTheme } from '../utils/theme';

interface Props {
  currentUser: User;
  currentPage: PageView;
  onPageChange: (page: PageView) => void;
  onLogout: () => void;
  theme: AppTheme;
  onToggleTheme: () => void;
  readyTasksCount?: number;
  pendingCount?: number;
  inProgressCount?: number;
  followUpPendingCount?: number;
  pendingMaterialRequestsCount?: number;
  techSubPage?: TechnicianSubPage;
  onTechSubPageChange?: (subPage: TechnicianSubPage) => void;
  techBroadcastCount?: number;
  techDeductionBalance?: number;
  techDeductionUnitLabel?: string;
  onOpenTechManagement?: () => void;
  onOpenSupervisorsManagement?: () => void;
  onOpenFollowUpAccounts?: () => void;
  onOpenManagerAccount?: () => void;
  onOpenWhatsAppTemplate?: () => void;
  onOpenDeductions?: () => void;
  navOrder?: NavOrderKey[];
  onOpenCardOrder?: () => void;
  onOpenFirebaseUsage?: () => void;
}

const MOBILE_GRID_COLS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
  7: 'grid-cols-4',
  8: 'grid-cols-4',
  9: 'grid-cols-5',
  10: 'grid-cols-5',
  11: 'grid-cols-4',
};

export const Navbar: React.FC<Props> = ({
  currentUser,
  currentPage,
  onPageChange,
  onLogout,
  theme,
  onToggleTheme,
  readyTasksCount = 0,
  pendingCount = 0,
  inProgressCount = 0,
  followUpPendingCount = 0,
  pendingMaterialRequestsCount = 0,
  techSubPage = 'home',
  onTechSubPageChange,
  techBroadcastCount = 0,
  techDeductionBalance = 0,
  techDeductionUnitLabel = 'د.ع',
  onOpenTechManagement,
  onOpenSupervisorsManagement,
  onOpenFollowUpAccounts,
  onOpenManagerAccount,
  onOpenWhatsAppTemplate,
  onOpenDeductions,
  navOrder,
  onOpenCardOrder,
  onOpenFirebaseUsage,
}) => {
  const isManager = currentUser.role === 'manager';
  const isSupervisor = currentUser.role === 'supervisor';
  const isFollowUp = currentUser.role === 'follow_up';
  const isTechnician = currentUser.role === 'technician';
  const isStaff = isManager || isSupervisor;
  const isDesktopNavUser = isStaff || isFollowUp;
  const perms = getEffectivePermissions(currentUser);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);

  const canShowSupervisors = isManager && !!onOpenSupervisorsManagement;
  const canShowFollowUpAccounts = isManager && !!onOpenFollowUpAccounts;
  const canShowTechs = (isManager || perms.canManageTechnicians) && !!onOpenTechManagement;
  const canShowWhatsApp = (isManager || perms.canEditWhatsAppTemplate) && !!onOpenWhatsAppTemplate;
  const canShowDeductions = (isManager || perms.canManageDeductions) && !!onOpenDeductions;
  const canShowCardOrder = isManager && !!onOpenCardOrder;
  const canShowFirebaseUsage = isManager && !!onOpenFirebaseUsage;

  const hasSettingsItems =
    canShowSupervisors ||
    canShowFollowUpAccounts ||
    canShowTechs ||
    canShowWhatsApp ||
    canShowDeductions ||
    canShowCardOrder ||
    canShowFirebaseUsage;

  const orderedNavKeys = normalizeNavOrder(navOrder);

  const showStandaloneRequestsTab = isSupervisor && !perms.canAccessWarehouse;

  const visibleTabsCount =
    (perms.canDispatchTasks ? 1 : 0) +
    (perms.canUseTaskBoard ? 1 : 0) +
    (perms.canMonitorTasks ? 1 : 0) +
    (perms.canViewFollowUp ? 1 : 0) +
    (perms.canViewActivations ? 1 : 0) +
    (perms.canViewEvaluation ? 1 : 0) +
    (isStaff ? 1 : 0) +
    (perms.canAccessWarehouse ? 1 : 0) +
    (showStandaloneRequestsTab ? 1 : 0) +
    (perms.canViewLocations ? 1 : 0) +
    (perms.canViewArchive ? 1 : 0) +
    (hasSettingsItems ? 1 : 0);

  const mobileGridClass =
    MOBILE_GRID_COLS[Math.max(1, Math.min(11, visibleTabsCount))] || 'grid-cols-5';

  useEffect(() => {
    if (!settingsOpen) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setSettingsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSettingsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [settingsOpen]);

  const handleSelectPage = (page: PageView) => {
    setSettingsOpen(false);
    onPageChange(page);
  };

  const renderSettingsMenuItems = () => (
    <div className="space-y-1.5">
      <div className="px-2.5 pt-1 pb-1 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <span className="text-[12px] font-bold text-slate-500 dark:text-slate-400">
          الإعدادات والإدارة
        </span>
      </div>

      {canShowSupervisors && (
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false);
            onOpenSupervisorsManagement?.();
          }}
          className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50 dark:bg-slate-950/60 dark:hover:bg-indigo-500/10 border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-500/30 transition-all text-right cursor-pointer group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-300">
                مسؤولي الصيانات
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                إضافة حساب مسؤول الصيانات وتحديد صلاحياته
              </div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 shrink-0" />
        </button>
      )}

      {canShowFollowUpAccounts && (
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false);
            onOpenFollowUpAccounts?.();
          }}
          className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-sky-50 dark:bg-slate-950/60 dark:hover:bg-sky-500/10 border border-slate-200/80 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-500/30 transition-all text-right cursor-pointer group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-500/15 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-500/30 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-sky-700 dark:group-hover:text-sky-300">
                قسم المتابعة
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                إدارة حساب قسم المتابعة وتصديق المهام
              </div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-sky-600 dark:group-hover:text-sky-400 shrink-0" />
        </button>
      )}

      {canShowTechs && (
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false);
            onOpenTechManagement?.();
          }}
          className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50 dark:bg-slate-950/60 dark:hover:bg-emerald-500/10 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/30 transition-all text-right cursor-pointer group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                الفنيين
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                إدارة حسابات الفنيين وكلمات المرور
              </div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 shrink-0" />
        </button>
      )}

      {canShowWhatsApp && (
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false);
            onOpenWhatsAppTemplate?.();
          }}
          className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-teal-50 dark:bg-slate-950/60 dark:hover:bg-teal-500/10 border border-slate-200/80 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-500/30 transition-all text-right cursor-pointer group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400 border border-teal-200 dark:border-teal-500/30 flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-300">
                الواتساب
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                رسالة الفني، المتابعة، ورقم التفعيلات عبر الواتساب
              </div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-teal-600 dark:group-hover:text-teal-400 shrink-0" />
        </button>
      )}

      {canShowDeductions && (
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false);
            onOpenDeductions?.();
          }}
          className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-rose-50 dark:bg-slate-950/60 dark:hover:bg-rose-500/10 border border-slate-200/80 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-500/30 transition-all text-right cursor-pointer group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-rose-700 dark:group-hover:text-rose-300">
                الخصومات
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                رصيد خصومات الموظفين وإعدادات التأخير
              </div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-rose-600 dark:group-hover:text-rose-400 shrink-0" />
        </button>
      )}

      {canShowCardOrder && (
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false);
            onOpenCardOrder?.();
          }}
          className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-violet-50 dark:bg-slate-950/60 dark:hover:bg-violet-500/10 border border-slate-200/80 dark:border-slate-800 hover:border-violet-300 dark:hover:border-violet-500/30 transition-all text-right cursor-pointer group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-500/15 text-violet-700 dark:text-violet-400 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center shrink-0">
              <LayoutGrid className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-violet-700 dark:group-hover:text-violet-300">
                ترتيب البطاقات
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                تغيير ترتيب صفحات الشريط العلوي وبطاقات الفني
              </div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-violet-600 dark:group-hover:text-violet-400 shrink-0" />
        </button>
      )}

      {canShowFirebaseUsage && (
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false);
            onOpenFirebaseUsage?.();
          }}
          className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 hover:bg-amber-50 dark:bg-slate-950/60 dark:hover:bg-amber-500/10 border border-slate-200/80 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-500/30 transition-all text-right cursor-pointer group"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-amber-700 dark:group-hover:text-amber-300">
                استخدام فايربيس
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                مراقبة القراءة والكتابة والريل تايم والخطة المجانية
              </div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-amber-600 dark:group-hover:text-amber-400 shrink-0" />
        </button>
      )}
    </div>
  );

  const renderDesktopNavItems = (compactMode: boolean) => (
    <>
      {orderedNavKeys.map((key) => {
        switch (key) {
          case 'dispatch':
            return (
              perms.canDispatchTasks && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('dispatch')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'dispatch'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Send className="w-3 h-3 shrink-0" />
                  <span className={compactMode ? 'hidden xl:inline' : ''}>إرسال المهام</span>
                  {compactMode && <span className="xl:hidden">إرسال</span>}
                </button>
              )
            );
          case 'task_board':
            return (
              perms.canUseTaskBoard && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('task_board')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'task_board'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <ClipboardList
                    className={`w-3 h-3 shrink-0 ${
                      currentPage === 'task_board'
                        ? 'text-white'
                        : 'text-indigo-600 dark:text-indigo-400'
                    }`}
                  />
                  <span className={compactMode ? 'hidden xl:inline' : ''}>لوحة المهام</span>
                  {compactMode && <span className="xl:hidden">اللوحة</span>}
                  {readyTasksCount > 0 && (
                    <span
                      className={`px-1 rounded-full text-[10px] font-black tabular-nums leading-none py-0.5 ${
                        currentPage === 'task_board'
                          ? 'bg-white text-indigo-700'
                          : 'bg-indigo-600 text-white'
                      }`}
                    >
                      {readyTasksCount}
                    </span>
                  )}
                </button>
              )
            );
          case 'monitoring':
            return (
              perms.canMonitorTasks && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('monitoring')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'monitoring'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Activity
                    className={`w-3 h-3 shrink-0 ${
                      currentPage === 'monitoring'
                        ? 'text-amber-200'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <span>المتابعة</span>
                  {(pendingCount > 0 || inProgressCount > 0) && (
                    <span className="px-1 rounded-full text-[10px] bg-amber-500 text-slate-950 font-black tabular-nums leading-none py-0.5">
                      {pendingCount + inProgressCount}
                    </span>
                  )}
                </button>
              )
            );
          case 'follow_up':
            return (
              perms.canViewFollowUp && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('follow_up')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'follow_up'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <ClipboardCheck
                    className={`w-3 h-3 shrink-0 ${
                      currentPage === 'follow_up'
                        ? 'text-white'
                        : 'text-sky-600 dark:text-sky-400'
                    }`}
                  />
                  <span>قسم المتابعة</span>
                  {followUpPendingCount > 0 && (
                    <span
                      className={`px-1 rounded-full text-[10px] font-black tabular-nums leading-none py-0.5 ${
                        currentPage === 'follow_up'
                          ? 'bg-white text-sky-700'
                          : 'bg-sky-600 text-white'
                      }`}
                    >
                      {followUpPendingCount}
                    </span>
                  )}
                </button>
              )
            );
          case 'activations':
            return (
              perms.canViewActivations && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('activations')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'activations'
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Zap
                    className={`w-3 h-3 shrink-0 ${
                      currentPage === 'activations'
                        ? 'text-white'
                        : 'text-teal-600 dark:text-teal-400'
                    }`}
                  />
                  <span>التفعيلات</span>
                </button>
              )
            );
          case 'evaluation':
            return (
              perms.canViewEvaluation && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('evaluation')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'evaluation'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Trophy
                    className={`w-3 h-3 shrink-0 ${
                      currentPage === 'evaluation'
                        ? 'text-amber-200'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <span>التقييم</span>
                </button>
              )
            );
          case 'quiz_results':
            return (
              isStaff && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('quiz_results')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'quiz_results'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                  title="ترتيب أفضل الفنيين في اختبارات الشبكات"
                >
                  <GraduationCap
                    className={`w-3 h-3 shrink-0 ${
                      currentPage === 'quiz_results'
                        ? 'text-white'
                        : 'text-blue-600 dark:text-blue-400'
                    }`}
                  />
                  <span>الاختبارات</span>
                </button>
              )
            );
          case 'warehouse':
            return (
              perms.canAccessWarehouse && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('warehouse')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'warehouse'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Package
                    className={`w-3 h-3 shrink-0 ${
                      currentPage === 'warehouse'
                        ? 'text-white'
                        : 'text-indigo-600 dark:text-indigo-400'
                    }`}
                  />
                  <span>المخزن</span>
                  {pendingMaterialRequestsCount > 0 && (
                    <span
                      className={`px-1 rounded-full text-[10px] font-black tabular-nums leading-none py-0.5 ${
                        currentPage === 'warehouse'
                          ? 'bg-white text-blue-700'
                          : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      {pendingMaterialRequestsCount}
                    </span>
                  )}
                </button>
              )
            );
          case 'material_requests':
            return (
              showStandaloneRequestsTab && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('material_requests')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'material_requests'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <PackagePlus
                    className={`w-3 h-3 shrink-0 ${
                      currentPage === 'material_requests'
                        ? 'text-white'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <span className={compactMode ? 'hidden xl:inline' : ''}>طلبات المخزن</span>
                  {compactMode && <span className="xl:hidden">طلبات</span>}
                  {pendingMaterialRequestsCount > 0 && (
                    <span
                      className={`px-1 rounded-full text-[10px] font-black tabular-nums leading-none py-0.5 ${
                        currentPage === 'material_requests'
                          ? 'bg-white text-amber-700'
                          : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      {pendingMaterialRequestsCount}
                    </span>
                  )}
                </button>
              )
            );
          case 'technician_locations':
            return (
              perms.canViewLocations && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('technician_locations')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'technician_locations'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <MapPin
                    className={`w-3 h-3 shrink-0 ${
                      currentPage === 'technician_locations'
                        ? 'text-white'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <span className={compactMode ? 'hidden xl:inline' : ''}>موقع الفنيين</span>
                  {compactMode && <span className="xl:hidden">المواقع</span>}
                </button>
              )
            );
          case 'archive':
            return (
              perms.canViewArchive && (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectPage('archive')}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
                    currentPage === 'archive'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Archive className="w-3 h-3 shrink-0" />
                  <span>الأرشيف</span>
                </button>
              )
            );
          default:
            return null;
        }
      })}

      {hasSettingsItems && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            aria-expanded={settingsOpen}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-bold transition-all whitespace-nowrap cursor-pointer leading-tight ${
              settingsOpen
                ? 'bg-slate-900 dark:bg-slate-800 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70'
            }`}
            title="الإعدادات والإدارة"
          >
            <Settings
              className={`w-3 h-3 transition-transform duration-200 ${
                settingsOpen
                  ? 'rotate-45 text-amber-400'
                  : 'text-indigo-600 dark:text-indigo-400'
              }`}
            />
            <span>الإعدادات</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-200 ${
                settingsOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {settingsOpen && (
            <div className="absolute top-full left-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2.5 z-50 animate-in fade-in zoom-in-95 duration-150">
              {renderSettingsMenuItems()}
            </div>
          )}
        </div>
      )}
    </>
  );

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-sm shadow-slate-200/40 dark:shadow-slate-950/40 transition-colors duration-200"
    >
      <div className="max-w-screen-2xl mx-auto px-2.5 sm:px-4 relative min-w-0">
        {/* Main Row: Single slim strip on lg+ desktop, top bar on sm-md / mobile */}
        <div className="min-h-12 py-1 flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          {/* App Brand */}
          <div
            onClick={() => {
              if (isTechnician && onTechSubPageChange) {
                onTechSubPageChange('home');
              }
            }}
            role={isTechnician ? 'button' : undefined}
            tabIndex={isTechnician ? 0 : undefined}
            onKeyDown={(e) => {
              if (isTechnician && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                onTechSubPageChange?.('home');
              }
            }}
            title={isTechnician ? 'العودة للرئيسية' : undefined}
            className={`flex items-center gap-2 min-w-0 shrink ${isTechnician ? 'cursor-pointer' : ''}`}
          >
            <div className="flex items-center justify-center w-7 h-7 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-xs shrink-0">
              <Wifi className="w-3.5 h-3.5" />
            </div>
            <span
              className={`text-[12px] font-extrabold tracking-tight text-slate-900 dark:text-white truncate max-w-[140px] sm:max-w-[180px] lg:max-w-[155px] 2xl:max-w-none ${
                isTechnician ? 'hidden sm:inline' : ''
              }`}
            >
              متابعه التاسكات (هشام)
            </span>
          </div>

          {/* Inline Navigation for Computer Screens (lg: 1024px+) */}
          {isDesktopNavUser && visibleTabsCount > 0 && (
            <nav
              aria-label="التنقل الرئيسي"
              className="hidden lg:flex items-center justify-center flex-wrap gap-0.5 xl:gap-1 min-w-0 flex-1"
            >
              {renderDesktopNavItems(true)}
            </nav>
          )}

          {/* Technician Top-Bar Icon Cluster: Public Tasks (with badge), Deductions, Evaluation, Notifications */}
          {isTechnician && onTechSubPageChange && (
            <nav
              aria-label="اختصارات الفني"
              className="flex items-center justify-center gap-1 sm:gap-1.5 shrink-0"
            >
              {/* المهام العامة المرسلة للكل */}
              <button
                type="button"
                onClick={() =>
                  onTechSubPageChange(techSubPage === 'broadcast' ? 'home' : 'broadcast')
                }
                aria-label="المهام العامة المرسلة للكل"
                title={
                  techBroadcastCount > 0
                    ? `المهام العامة المرسلة للكل (${techBroadcastCount} متاحة)`
                    : 'المهام العامة المرسلة للكل'
                }
                className={`relative flex items-center justify-center w-9 h-8 sm:w-auto sm:px-2.5 sm:gap-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                  techSubPage === 'broadcast'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : techBroadcastCount > 0
                      ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border-emerald-300 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline whitespace-nowrap">المهام العامة</span>
                {techBroadcastCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-black tabular-nums flex items-center justify-center shadow-sm ring-2 ring-white dark:ring-slate-900">
                    {techBroadcastCount}
                  </span>
                )}
              </button>

              {/* رصيد الخصومات */}
              <button
                type="button"
                onClick={() =>
                  onTechSubPageChange(techSubPage === 'deductions' ? 'home' : 'deductions')
                }
                aria-label="رصيد الخصومات"
                title={`رصيد الخصومات: ${formatDeductionAmount(techDeductionBalance, techDeductionUnitLabel)}`}
                className={`relative flex items-center justify-center w-9 h-8 sm:w-auto sm:px-2.5 sm:gap-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                  techSubPage === 'deductions'
                    ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                    : techDeductionBalance > 0
                      ? 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 border-rose-300 dark:border-rose-500/35 text-rose-700 dark:text-rose-300'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Wallet className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline whitespace-nowrap">الخصومات</span>
                {techDeductionBalance > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-600 ring-2 ring-white dark:ring-slate-900"
                  />
                )}
              </button>

              {/* تقييم الأداء */}
              <button
                type="button"
                onClick={() =>
                  onTechSubPageChange(techSubPage === 'evaluation' ? 'home' : 'evaluation')
                }
                aria-label="تقييم الأداء"
                title="صفحة تقييم الأداء الأسبوعي"
                className={`flex items-center justify-center w-9 h-8 sm:w-auto sm:px-2.5 sm:gap-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                  techSubPage === 'evaluation'
                    ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                    : 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300'
                }`}
              >
                <Trophy className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline whitespace-nowrap">تقييم الأداء</span>
              </button>

              {/* اختبارات الفني */}
              <button
                type="button"
                onClick={() =>
                  onTechSubPageChange(techSubPage === 'quiz' ? 'home' : 'quiz')
                }
                aria-label="اختبارات الفني"
                title="صفحة اختبارات مشاكل الإنترنت والراوترات"
                className={`flex items-center justify-center w-9 h-8 sm:w-auto sm:px-2.5 sm:gap-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                  techSubPage === 'quiz'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300'
                }`}
              >
                <GraduationCap className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline whitespace-nowrap">الاختبارات</span>
              </button>

              {/* الإشعارات الفورية */}
              <NotificationBellButton />
            </nav>
          )}

          {/* Compact Utility Cluster */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {isManager ? (
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  onOpenManagerAccount?.();
                }}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-300 dark:border-amber-500/30 text-[12px] text-amber-900 dark:text-amber-200 transition-all cursor-pointer group leading-tight"
                title={`حساب المدير: ${currentUser.fullName}`}
              >
                <Shield className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-slate-900 dark:text-white font-bold hidden 2xl:inline max-w-[110px] truncate">
                  {currentUser.fullName}
                </span>
                <span className="text-amber-800 dark:text-amber-200 font-bold shrink-0">
                  حسابي
                </span>
              </button>
            ) : isSupervisor ? (
              <div
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 text-[12px] leading-tight"
                title={currentUser.fullName}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="text-slate-900 dark:text-white font-bold hidden 2xl:inline max-w-[100px] truncate">
                  {currentUser.fullName}
                </span>
                <span className="text-indigo-800 dark:text-indigo-300 font-bold shrink-0">
                  مسؤول الصيانات
                </span>
              </div>
            ) : isFollowUp ? (
              <div
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-[12px] leading-tight"
                title={currentUser.fullName}
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="text-sky-800 dark:text-sky-300 font-bold shrink-0">
                  قسم المتابعة
                </span>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700/70 text-[12px] leading-tight">
                <Wrench className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-slate-900 dark:text-white font-bold max-w-[110px] truncate">
                  {currentUser.fullName}
                </span>
              </div>
            )}

            <ThemeToggleButton theme={theme} onToggle={onToggleTheme} variant="navbar" />

            <PWAInstallButton variant="navbar" />

            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-red-500/10 dark:hover:bg-red-500/20 border border-rose-200 dark:border-red-500/20 text-rose-700 dark:text-red-300 hover:text-rose-900 dark:hover:text-red-200 text-[12px] font-bold transition-colors cursor-pointer whitespace-nowrap leading-tight"
              title="تسجيل الخروج"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>

        {/* Tablet / Narrow Desktop Navigation Strip (sm to <lg only: 640px-1023px) */}
        {isDesktopNavUser && visibleTabsCount > 0 && (
          <nav
            aria-label="التنقل"
            className="hidden sm:flex lg:hidden items-center flex-wrap gap-1 border-t border-slate-200/80 dark:border-slate-800/80 py-1 min-w-0"
          >
            {renderDesktopNavItems(false)}
          </nav>
        )}

        {/* Mobile Sub-Navigation Grid */}
        {isDesktopNavUser && visibleTabsCount > 0 && (
          <div
            className={`grid ${mobileGridClass} gap-0.5 sm:hidden border-t border-slate-200 dark:border-slate-800/80 py-1.5 text-[10px] w-full`}
          >
            {orderedNavKeys.map((key) => {
              switch (key) {
                case 'dispatch':
                  return (
                    perms.canDispatchTasks && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('dispatch')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all ${
                          currentPage === 'dispatch'
                            ? 'bg-blue-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Send className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">إرسال</span>
                      </button>
                    )
                  );
                case 'task_board':
                  return (
                    perms.canUseTaskBoard && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('task_board')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all relative ${
                          currentPage === 'task_board'
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <ClipboardList className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">اللوحة</span>
                        {readyTasksCount > 0 && (
                          <span className="absolute top-0.5 right-0.5 px-1 rounded-full text-[8px] bg-indigo-600 text-white font-black tabular-nums">
                            {readyTasksCount}
                          </span>
                        )}
                      </button>
                    )
                  );
                case 'monitoring':
                  return (
                    perms.canMonitorTasks && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('monitoring')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all relative ${
                          currentPage === 'monitoring'
                            ? 'bg-blue-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Activity className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">المتابعة</span>
                        {(pendingCount > 0 || inProgressCount > 0) && (
                          <span className="absolute top-0.5 right-0.5 px-1 rounded-full text-[8px] bg-amber-500 text-slate-950 font-black tabular-nums">
                            {pendingCount + inProgressCount}
                          </span>
                        )}
                      </button>
                    )
                  );
                case 'follow_up':
                  return (
                    perms.canViewFollowUp && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('follow_up')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all relative ${
                          currentPage === 'follow_up'
                            ? 'bg-sky-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <ClipboardCheck className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">التصديق</span>
                        {followUpPendingCount > 0 && (
                          <span className="absolute top-0.5 right-0.5 px-1 rounded-full text-[8px] bg-sky-600 text-white font-black tabular-nums">
                            {followUpPendingCount}
                          </span>
                        )}
                      </button>
                    )
                  );
                case 'activations':
                  return (
                    perms.canViewActivations && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('activations')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all ${
                          currentPage === 'activations'
                            ? 'bg-teal-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">التفعيلات</span>
                      </button>
                    )
                  );
                case 'evaluation':
                  return (
                    perms.canViewEvaluation && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('evaluation')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all ${
                          currentPage === 'evaluation'
                            ? 'bg-blue-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Trophy className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">التقييم</span>
                      </button>
                    )
                  );
                case 'quiz_results':
                  return (
                    isStaff && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('quiz_results')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all ${
                          currentPage === 'quiz_results'
                            ? 'bg-blue-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <GraduationCap className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">الاختبارات</span>
                      </button>
                    )
                  );
                case 'warehouse':
                  return (
                    perms.canAccessWarehouse && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('warehouse')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all relative ${
                          currentPage === 'warehouse'
                            ? 'bg-blue-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Package className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">المخزن</span>
                        {pendingMaterialRequestsCount > 0 && (
                          <span className="absolute top-0.5 right-0.5 px-1 rounded-full text-[8px] bg-amber-500 text-slate-950 font-black tabular-nums">
                            {pendingMaterialRequestsCount}
                          </span>
                        )}
                      </button>
                    )
                  );
                case 'material_requests':
                  return (
                    showStandaloneRequestsTab && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('material_requests')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all relative ${
                          currentPage === 'material_requests'
                            ? 'bg-amber-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <PackagePlus className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">طلبات المخزن</span>
                        {pendingMaterialRequestsCount > 0 && (
                          <span className="absolute top-0.5 right-0.5 px-1 rounded-full text-[8px] bg-amber-500 text-slate-950 font-black tabular-nums">
                            {pendingMaterialRequestsCount}
                          </span>
                        )}
                      </button>
                    )
                  );
                case 'technician_locations':
                  return (
                    perms.canViewLocations && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('technician_locations')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all ${
                          currentPage === 'technician_locations'
                            ? 'bg-blue-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">موقع الفنيين</span>
                      </button>
                    )
                  );
                case 'archive':
                  return (
                    perms.canViewArchive && (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleSelectPage('archive')}
                        className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all ${
                          currentPage === 'archive'
                            ? 'bg-blue-600 text-white font-bold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Archive className="w-3.5 h-3.5 mb-0.5" />
                        <span className="truncate w-full text-center">الأرشيف</span>
                      </button>
                    )
                  );
                default:
                  return null;
              }
            })}

            {hasSettingsItems && (
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-expanded={settingsOpen}
                className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-all ${
                  settingsOpen
                    ? 'bg-slate-900 dark:bg-slate-800 text-white font-bold'
                    : 'text-indigo-700 dark:text-indigo-400 font-bold hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Settings
                  className={`w-3.5 h-3.5 mb-0.5 transition-transform duration-200 ${
                    settingsOpen ? 'rotate-45 text-amber-400' : ''
                  }`}
                />
                <span className="truncate w-full text-center">الإعدادات</span>
              </button>
            )}
          </div>
        )}

        {/* Mobile Floating Settings Card */}
        {isStaff && settingsOpen && hasSettingsItems && (
          <div className="sm:hidden absolute top-full left-2.5 right-2.5 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
            {renderSettingsMenuItems()}
          </div>
        )}
      </div>
    </header>
  );
};
