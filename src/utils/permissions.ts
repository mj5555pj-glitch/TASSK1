import { PageView, SupervisorPermissions, SupervisorType, User, UserRole } from '../types';

export const EMPTY_PERMISSIONS: SupervisorPermissions = {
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
};

export const FULL_MANAGER_PERMISSIONS: SupervisorPermissions = {
  canDispatchTasks: true,
  canUseTaskBoard: true,
  canMonitorTasks: true,
  canViewEvaluation: true,
  canAccessWarehouse: true,
  canViewArchive: true,
  canManageTechnicians: true,
  canManageDeductions: true,
  canEditWhatsAppTemplate: true,
  canSettleDebts: true,
  canViewLocations: true,
  canViewFollowUp: true,
  canViewActivations: true,
};

export const DEFAULT_SUPERVISOR_PERMISSIONS: SupervisorPermissions = {
  canDispatchTasks: true,
  canUseTaskBoard: true,
  canMonitorTasks: true,
  canViewEvaluation: true,
  canAccessWarehouse: false,
  canViewArchive: true,
  canManageTechnicians: false,
  canManageDeductions: false,
  canEditWhatsAppTemplate: false,
  canSettleDebts: false,
  canViewLocations: true,
  canViewFollowUp: false,
  canViewActivations: true,
};

export const ACCOUNTS_SUPERVISOR_PERMISSIONS: SupervisorPermissions = {
  canDispatchTasks: false,
  canUseTaskBoard: false,
  canMonitorTasks: true,
  canViewEvaluation: true,
  canAccessWarehouse: true,
  canViewArchive: true,
  canManageTechnicians: false,
  canManageDeductions: true,
  canEditWhatsAppTemplate: false,
  canSettleDebts: true,
  canViewLocations: false,
  canViewFollowUp: false,
  canViewActivations: true,
};

export const OPERATIONS_ONLY_PERMISSIONS: SupervisorPermissions = {
  canDispatchTasks: true,
  canUseTaskBoard: true,
  canMonitorTasks: true,
  canViewEvaluation: false,
  canAccessWarehouse: false,
  canViewArchive: false,
  canManageTechnicians: false,
  canManageDeductions: false,
  canEditWhatsAppTemplate: false,
  canSettleDebts: false,
  canViewLocations: true,
  canViewFollowUp: false,
  canViewActivations: false,
};

export const DEFAULT_FOLLOW_UP_PERMISSIONS: SupervisorPermissions = {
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
  canViewFollowUp: true,
  canViewActivations: false,
};

export const FOLLOW_UP_EXTENDED_PERMISSIONS: SupervisorPermissions = {
  canDispatchTasks: false,
  canUseTaskBoard: false,
  canMonitorTasks: true,
  canViewEvaluation: false,
  canAccessWarehouse: false,
  canViewArchive: true,
  canManageTechnicians: false,
  canManageDeductions: false,
  canEditWhatsAppTemplate: false,
  canSettleDebts: false,
  canViewLocations: false,
  canViewFollowUp: true,
  canViewActivations: false,
};

export interface AccountRoleMeta {
  role: UserRole;
  label: string;
  pluralLabel: string;
  description: string;
  defaultSpecialty: string;
  idPrefix: string;
  defaultPermissions: SupervisorPermissions;
  badgeClass: string;
  cardActiveClass: string;
  iconBgClass: string;
}

export const ACCOUNT_ROLE_ORDER: UserRole[] = [
  'manager',
  'supervisor',
  'follow_up',
  'technician',
];

export const COMPANY_EMPLOYEE_ROLE_ORDER: UserRole[] = [
  'supervisor',
  'follow_up',
  'technician',
];

export const ACCOUNT_ROLE_META: Record<UserRole, AccountRoleMeta> = {
  owner: {
    role: 'owner',
    label: 'مالك',
    pluralLabel: 'الملاك',
    description: 'مالك منصة SnapTask المسؤول عن إضافة الشركات والمدراء وتحديد مدة الاشتراك',
    defaultSpecialty: 'مالك منصة SnapTask',
    idPrefix: 'own',
    defaultPermissions: FULL_MANAGER_PERMISSIONS,
    badgeClass:
      'bg-purple-50 dark:bg-purple-500/15 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-500/30',
    cardActiveClass:
      'bg-purple-50 dark:bg-purple-500/15 border-purple-400 dark:border-purple-500/50 text-purple-900 dark:text-purple-200',
    iconBgClass:
      'bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30',
  },
  manager: {
    role: 'manager',
    label: 'مدير',
    pluralLabel: 'المدراء',
    description: 'صلاحيات كاملة داخل شركته فقط وإدارة موظفيه واسم الشركة',
    defaultSpecialty: 'مدير الشركة',
    idPrefix: 'mgr',
    defaultPermissions: FULL_MANAGER_PERMISSIONS,
    badgeClass:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
    cardActiveClass:
      'bg-amber-50 dark:bg-amber-500/15 border-amber-400 dark:border-amber-500/50 text-amber-900 dark:text-amber-200',
    iconBgClass:
      'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  },
  supervisor: {
    role: 'supervisor',
    label: 'مشرف',
    pluralLabel: 'المشرفون',
    description: 'يُحدَّد بالأسفل كمسؤول صيانات أو مسؤول حسابات مع تخصيص صلاحياته',
    defaultSpecialty: 'مسؤول الصيانات',
    idPrefix: 'sup',
    defaultPermissions: DEFAULT_SUPERVISOR_PERMISSIONS,
    badgeClass:
      'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
    cardActiveClass:
      'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-400 dark:border-indigo-500/50 text-indigo-900 dark:text-indigo-200',
    iconBgClass:
      'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
  },
  follow_up: {
    role: 'follow_up',
    label: 'قسم المتابعة',
    pluralLabel: 'قسم المتابعة',
    description: 'تصديق المهام ومراجعتها مع إمكانية إضافة أي صلاحيات أخرى أدناه',
    defaultSpecialty: 'قسم المتابعة والتصديق',
    idPrefix: 'flw',
    defaultPermissions: DEFAULT_FOLLOW_UP_PERMISSIONS,
    badgeClass:
      'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
    cardActiveClass:
      'bg-sky-50 dark:bg-sky-500/15 border-sky-400 dark:border-sky-500/50 text-sky-900 dark:text-sky-200',
    iconBgClass:
      'bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
  },
  technician: {
    role: 'technician',
    label: 'فني صيانة',
    pluralLabel: 'الفنيون',
    description: 'واجهة الفني الميدانية لاستلام وتنفيذ المهام وفحص السرعة وطلب المواد',
    defaultSpecialty: 'صيانة شبكات وإنترنت',
    idPrefix: 'tech',
    defaultPermissions: EMPTY_PERMISSIONS,
    badgeClass:
      'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
    cardActiveClass:
      'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-500/50 text-emerald-900 dark:text-emerald-200',
    iconBgClass:
      'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  },
};

export interface SupervisorTypeMeta {
  type: SupervisorType;
  label: string;
  description: string;
  defaultSpecialty: string;
  defaultPermissions: SupervisorPermissions;
  badgeClass: string;
  cardActiveClass: string;
  iconBgClass: string;
}

export const SUPERVISOR_TYPE_ORDER: SupervisorType[] = ['maintenance', 'accounts'];

export const SUPERVISOR_TYPE_META: Record<SupervisorType, SupervisorTypeMeta> = {
  maintenance: {
    type: 'maintenance',
    label: 'مسؤول صيانات',
    description: 'إدارة إرسال المهام ولوحة المهام والمتابعة ومواقع الفنيين',
    defaultSpecialty: 'مسؤول الصيانات',
    defaultPermissions: DEFAULT_SUPERVISOR_PERMISSIONS,
    badgeClass:
      'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
    cardActiveClass:
      'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-400 dark:border-indigo-500/50 text-indigo-900 dark:text-indigo-200',
    iconBgClass:
      'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
  },
  accounts: {
    type: 'accounts',
    label: 'مسؤول حسابات',
    description: 'متابعة التفعيلات والمخزن والخصومات وتصفير الذمم المالية والأرشيف',
    defaultSpecialty: 'مسؤول الحسابات',
    defaultPermissions: ACCOUNTS_SUPERVISOR_PERMISSIONS,
    badgeClass:
      'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30',
    cardActiveClass:
      'bg-teal-50 dark:bg-teal-500/15 border-teal-400 dark:border-teal-500/50 text-teal-900 dark:text-teal-200',
    iconBgClass:
      'bg-teal-100 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30',
  },
};

export function getSupervisorType(
  user: Pick<User, 'supervisorType' | 'specialty'> | null | undefined
): SupervisorType {
  if (!user) return 'maintenance';
  if (user.supervisorType === 'accounts' || user.supervisorType === 'maintenance') {
    return user.supervisorType;
  }
  const spec = (user.specialty || '').trim();
  if (spec.includes('حساب')) return 'accounts';
  return 'maintenance';
}

export function getSupervisorLabel(
  user: Pick<User, 'supervisorType' | 'specialty'> | null | undefined
): string {
  return SUPERVISOR_TYPE_META[getSupervisorType(user)].defaultSpecialty;
}

export function getAccountRoleLabel(
  role?: UserRole | string,
  user?: Pick<User, 'supervisorType' | 'specialty'> | null
): string {
  switch (role) {
    case 'owner':
      return 'المالك';
    case 'manager':
      return 'المدير';
    case 'supervisor':
      return user ? getSupervisorLabel(user) : 'مشرف';
    case 'follow_up':
      return 'المتابعة';
    case 'technician':
      return 'فني';
    default:
      return '';
  }
}

export function isUserLocationTracked(
  user: Pick<User, 'role' | 'locationTrackingEnabled'> | null | undefined
): boolean {
  if (!user) return false;
  if (typeof user.locationTrackingEnabled === 'boolean') {
    return user.locationTrackingEnabled;
  }
  return user.role === 'technician' || user.role === 'supervisor';
}

export function isAccountActive(
  user: Pick<User, 'isActive'> | null | undefined
): boolean {
  if (!user) return false;
  return user.isActive !== false;
}

export interface PermissionItemMeta {
  key: keyof SupervisorPermissions;
  label: string;
  description: string;
  category: 'pages' | 'admin';
}

export const SUPERVISOR_PERMISSION_ITEMS: PermissionItemMeta[] = [
  {
    key: 'canDispatchTasks',
    label: 'إرسال المهام',
    description: 'إنشاء مهام جديدة وتوجيهها للفنيين أو رفعها للوحة المهام',
    category: 'pages',
  },
  {
    key: 'canUseTaskBoard',
    label: 'لوحة المهام (المهام الجاهزة)',
    description: 'استعراض المهام الجاهزة وتحديد الفني وإرسالها أو تعديلها',
    category: 'pages',
  },
  {
    key: 'canMonitorTasks',
    label: 'متابعة المهام',
    description: 'مراقبة المهام الجارية والمعلقة والمغلقة وإعادة توجيهها أو إنهائها',
    category: 'pages',
  },
  {
    key: 'canViewFollowUp',
    label: 'قسم المتابعة والتصديق',
    description: 'مراجعة وتصديق المهام المكتملة أو التي اتخذ الفني إجراءً عليها وإرسال رسائل المتابعة',
    category: 'pages',
  },
  {
    key: 'canViewActivations',
    label: 'التفعيلات',
    description: 'تسجيل التفعيلات اليومية وإرسالها عبر الواتساب وتصدير السجل إلى ملف إكسل',
    category: 'pages',
  },
  {
    key: 'canViewEvaluation',
    label: 'تقييم الفنيين',
    description: 'الاطلاع على ترتيب الفنيين الأسبوعي وإحصائيات الإنجاز والسرعة',
    category: 'pages',
  },
  {
    key: 'canAccessWarehouse',
    label: 'إدارة المخزن والمواد',
    description: 'إضافة مواد المخزن وتسليمها لعهدة الفنيين واسترجاعها',
    category: 'pages',
  },
  {
    key: 'canViewLocations',
    label: 'موقع الفنيين (الخريطة)',
    description: 'عرض مواقع الفنيين ومسؤولي الصيانات على الخريطة ومعرفة وقت آخر تحديث لموقع كل منهم',
    category: 'pages',
  },
  {
    key: 'canViewArchive',
    label: 'السجل والأرشيف',
    description: 'استعراض سجل المهام الكامل وتصدير ملفات البيانات',
    category: 'pages',
  },
  {
    key: 'canManageTechnicians',
    label: 'إدارة حسابات الفنيين',
    description: 'إضافة وتعديل وحذف حسابات الفنيين في النظام',
    category: 'admin',
  },
  {
    key: 'canManageDeductions',
    label: 'الخصومات والمكافآت',
    description: 'مراجعة خصومات التأخير وتعديل قواعد الخصم أو إعفائها',
    category: 'admin',
  },
  {
    key: 'canEditWhatsAppTemplate',
    label: 'قالب رسالة الواتساب',
    description: 'تعديل نص رسالة الواتساب المرسلة للمشتركين',
    category: 'admin',
  },
  {
    key: 'canSettleDebts',
    label: 'تصفير الذمم المالية',
    description: 'تصفير مبالغ التحصيل من المشتركين ومبالغ المواد المستهلكة',
    category: 'admin',
  },
];

export function getEffectivePermissions(user: User | null | undefined): SupervisorPermissions {
  if (!user) {
    return {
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
    };
  }

  if (user.role === 'owner' || user.role === 'manager') {
    return { ...FULL_MANAGER_PERMISSIONS };
  }

  if (user.role === 'follow_up') {
    return {
      ...DEFAULT_FOLLOW_UP_PERMISSIONS,
      ...(user.permissions || {}),
    };
  }

  if (user.role === 'supervisor') {
    return {
      ...DEFAULT_SUPERVISOR_PERMISSIONS,
      ...(user.permissions || {}),
    };
  }

  return {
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
  };
}

export function canAccessPage(
  user: User | null | undefined,
  page: PageView,
  disabledPages?: PageView[] | null
): boolean {
  if (!user) return false;
  if (user.role === 'technician') return page === 'technician_queue';
  if (page === 'technician_queue') return false;
  if (Array.isArray(disabledPages) && disabledPages.includes(page)) return false;
  if (user.role === 'manager') return true;

  const perms = getEffectivePermissions(user);
  switch (page) {
    case 'dispatch':
      return perms.canDispatchTasks;
    case 'task_board':
      return perms.canUseTaskBoard;
    case 'monitoring':
      return perms.canMonitorTasks;
    case 'follow_up':
      return perms.canViewFollowUp;
    case 'activations':
      return perms.canViewActivations;
    case 'evaluation':
      return perms.canViewEvaluation;
    case 'quiz_results':
      return user.role === 'supervisor';
    case 'warehouse':
      return perms.canAccessWarehouse;
    case 'material_requests':
      return user.role === 'supervisor';
    case 'technician_locations':
      return perms.canViewLocations;
    case 'archive':
      return perms.canViewArchive;
    default:
      return false;
  }
}

export function getFirstAllowedPage(
  user: User | null | undefined,
  disabledPages?: PageView[] | null
): PageView | null {
  if (!user) return null;
  if (user.role === 'technician') return 'technician_queue';

  const order: PageView[] =
    user.role === 'follow_up'
      ? [
          'follow_up',
          'activations',
          'monitoring',
          'archive',
          'dispatch',
          'task_board',
          'evaluation',
          'warehouse',
          'technician_locations',
        ]
      : [
          'dispatch',
          'task_board',
          'monitoring',
          'follow_up',
          'activations',
          'evaluation',
          'quiz_results',
          'warehouse',
          'material_requests',
          'technician_locations',
          'archive',
        ];
  for (const page of order) {
    if (canAccessPage(user, page, disabledPages)) {
      return page;
    }
  }
  return null;
}
