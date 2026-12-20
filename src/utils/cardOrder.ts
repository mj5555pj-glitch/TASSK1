import { CardOrderSettings, NavOrderKey, TechCardOrderKey } from '../types';

export const DEFAULT_NAV_ORDER: NavOrderKey[] = [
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

export const DEFAULT_TECH_CARDS_ORDER: TechCardOrderKey[] = [
  'broadcast',
  'pending',
  'in_progress',
  'paused',
  'suspended',
  'rejected',
  'completed',
];

export const DEFAULT_CARD_ORDER_SETTINGS: CardOrderSettings = {
  navOrder: [...DEFAULT_NAV_ORDER],
  techCardsOrder: [...DEFAULT_TECH_CARDS_ORDER],
};

export interface NavCardMeta {
  key: NavOrderKey;
  label: string;
  description: string;
  accentClass: string;
}

export const NAV_CARD_META: Record<NavOrderKey, NavCardMeta> = {
  dispatch: {
    key: 'dispatch',
    label: 'إرسال المهام',
    description: 'إنشاء وإرسال مهام الصيانة الجديدة',
    accentClass: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
  },
  task_board: {
    key: 'task_board',
    label: 'لوحة المهام',
    description: 'المهام الجاهزة وتوزيعها على الفنيين',
    accentClass: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
  },
  monitoring: {
    key: 'monitoring',
    label: 'المتابعة',
    description: 'متابعة المهام الجارية والمعلقة والمغلقة',
    accentClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  },
  follow_up: {
    key: 'follow_up',
    label: 'قسم المتابعة',
    description: 'مراجعة وتصديق المهام المكتملة',
    accentClass: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
  },
  activations: {
    key: 'activations',
    label: 'التفعيلات',
    description: 'تسجيل التفعيلات اليومية وتصدير إكسل',
    accentClass: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30',
  },
  evaluation: {
    key: 'evaluation',
    label: 'التقييم',
    description: 'تقييم وترتيب الفنيين الأسبوعي',
    accentClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  },
  quiz_results: {
    key: 'quiz_results',
    label: 'الاختبارات',
    description: 'نتائج اختبارات الشبكات للفنيين',
    accentClass: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
  },
  warehouse: {
    key: 'warehouse',
    label: 'المخزن',
    description: 'إدارة المواد وعهدة الفنيين والذمم',
    accentClass: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30',
  },
  material_requests: {
    key: 'material_requests',
    label: 'طلبات المخزن',
    description: 'مراجعة طلبات المواد لمسؤول الصيانات',
    accentClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  },
  technician_locations: {
    key: 'technician_locations',
    label: 'موقع الفنيين',
    description: 'خريطة مواقع الفنيين المباشرة',
    accentClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  },
  archive: {
    key: 'archive',
    label: 'الأرشيف',
    description: 'السجل الكامل وتصدير البيانات',
    accentClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
};

export interface TechCardMeta {
  key: TechCardOrderKey;
  label: string;
  description: string;
  accentClass: string;
}

export const TECH_CARD_META: Record<TechCardOrderKey, TechCardMeta> = {
  broadcast: {
    key: 'broadcast',
    label: 'مرسلة للكل',
    description: 'المهام العامة المتاحة لجميع الفنيين',
    accentClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
  },
  pending: {
    key: 'pending',
    label: 'بانتظار قبولي',
    description: 'المهام الموجهة للفني بانتظار القبول',
    accentClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
  },
  in_progress: {
    key: 'in_progress',
    label: 'قيد التنفيذ',
    description: 'المهام الجارية حالياً بالموقع',
    accentClass: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30',
  },
  paused: {
    key: 'paused',
    label: 'متوقفة مؤقتاً',
    description: 'المهام المتوقفة مؤقتاً من قبل الفني',
    accentClass: 'bg-yellow-50 dark:bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border-yellow-300 dark:border-yellow-500/30',
  },
  suspended: {
    key: 'suspended',
    label: 'المهام المعلقة',
    description: 'المهام الموضوعة قيد التعليق',
    accentClass: 'bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/30',
  },
  rejected: {
    key: 'rejected',
    label: 'المغلقة',
    description: 'المهام المرفوضة أو المغلقة مع السبب',
    accentClass: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30',
  },
  completed: {
    key: 'completed',
    label: 'المنجزة',
    description: 'المهام المكتملة والمنجزة',
    accentClass: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30',
  },
};

function mergeOrder<T extends string>(stored: unknown, defaults: readonly T[]): T[] {
  const validSet = new Set<string>(defaults);
  const seen = new Set<T>();
  const result: T[] = [];

  if (Array.isArray(stored)) {
    for (const item of stored) {
      if (typeof item === 'string' && validSet.has(item)) {
        const typed = item as T;
        if (!seen.has(typed)) {
          seen.add(typed);
          result.push(typed);
        }
      }
    }
  }

  for (const fallback of defaults) {
    if (!seen.has(fallback)) {
      result.push(fallback);
    }
  }

  return result;
}

export function normalizeNavOrder(stored: unknown): NavOrderKey[] {
  return mergeOrder(stored, DEFAULT_NAV_ORDER);
}

export function normalizeTechCardsOrder(stored: unknown): TechCardOrderKey[] {
  return mergeOrder(stored, DEFAULT_TECH_CARDS_ORDER);
}

export function normalizeCardOrderSettings(raw: Partial<CardOrderSettings> | null | undefined): CardOrderSettings {
  return {
    navOrder: normalizeNavOrder(raw?.navOrder),
    techCardsOrder: normalizeTechCardsOrder(raw?.techCardsOrder),
    updatedAt: raw?.updatedAt,
    updatedBy: raw?.updatedBy,
  };
}
