import { CollectionCategory } from '../types';

export function getCollectionCategory(taskType?: string): CollectionCategory {
  if (taskType === 'تنصيب') return 'installation';
  if (taskType === 'دلفري') return 'delivery';
  return 'other';
}

export function getCollectionCategoryLabel(category: CollectionCategory): string {
  switch (category) {
    case 'installation':
      return 'تنصيب';
    case 'delivery':
      return 'دلفري';
    default:
      return 'طلبات أخرى';
  }
}

export function getCollectionCategoryBadgeClasses(category: CollectionCategory): string {
  switch (category) {
    case 'installation':
      return 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';
    case 'delivery':
      return 'bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-500/30';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}
