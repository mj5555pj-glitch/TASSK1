import { PageView, SupervisorPermissions, User } from '../types';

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

  if (user.role === 'manager') {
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

export function canAccessPage(user: User | null | undefined, page: PageView): boolean {
  if (!user) return false;
  if (user.role === 'technician') return page === 'technician_queue';
  if (user.role === 'manager') return page !== 'technician_queue';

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

export function getFirstAllowedPage(user: User | null | undefined): PageView | null {
  if (!user) return null;
  if (user.role === 'technician') return 'technician_queue';
  if (user.role === 'manager') return 'dispatch';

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
    if (canAccessPage(user, page)) {
      return page;
    }
  }
  return null;
}
