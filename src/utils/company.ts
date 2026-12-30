import { CompanyRecord, PageView, SubscriptionPlanId, User } from '../types';

export interface SubscriptionPlanMeta {
  id: SubscriptionPlanId;
  label: string;
  shortLabel: string;
  durationMonths: number;
  durationDays: number;
  description: string;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanMeta[] = [
  {
    id: '1w',
    label: 'أسبوع واحد',
    shortLabel: 'أسبوع',
    durationMonths: 0,
    durationDays: 7,
    description: 'اشتراك أسبوعي (7 أيام)',
  },
  {
    id: '1m',
    label: 'شهر واحد',
    shortLabel: 'شهر',
    durationMonths: 1,
    durationDays: 30,
    description: 'اشتراك شهري (30 يوماً)',
  },
  {
    id: '6m',
    label: 'ستة أشهر',
    shortLabel: '6 أشهر',
    durationMonths: 6,
    durationDays: 180,
    description: 'اشتراك نصف سنوي (180 يوماً)',
  },
  {
    id: '1y',
    label: 'سنة واحدة',
    shortLabel: 'سنة',
    durationMonths: 12,
    durationDays: 365,
    description: 'اشتراك سنوي (365 يوماً)',
  },
  {
    id: '3y',
    label: 'ثلاث سنوات',
    shortLabel: '3 سنوات',
    durationMonths: 36,
    durationDays: 1095,
    description: 'اشتراك لمدة 3 سنوات',
  },
];

export const SUBSCRIPTION_PLAN_MAP: Record<SubscriptionPlanId, SubscriptionPlanMeta> = {
  '1w': SUBSCRIPTION_PLANS[0],
  '1m': SUBSCRIPTION_PLANS[1],
  '6m': SUBSCRIPTION_PLANS[2],
  '1y': SUBSCRIPTION_PLANS[3],
  '3y': SUBSCRIPTION_PLANS[4],
};

export interface CompanyControllablePageMeta {
  id: PageView;
  label: string;
  description: string;
}

export const COMPANY_CONTROLLABLE_PAGES: CompanyControllablePageMeta[] = [
  { id: 'dispatch', label: 'إرسال المهام', description: 'إرسال وتوجيه المهام الجديدة للفنيين' },
  { id: 'task_board', label: 'لوحة المهام', description: 'تجهيز وتنظيم المهام قبل التوجيه' },
  { id: 'monitoring', label: 'المتابعة المباشرة', description: 'مراقبة المهام الجارية وحالات الفنيين' },
  { id: 'follow_up', label: 'قسم المتابعة', description: 'متابعة المشتركين والتأكد من جودة الخدمة' },
  { id: 'activations', label: 'التفعيلات', description: 'تسجيل التفعيلات اليومية والمنافذ وتقاريرها' },
  { id: 'evaluation', label: 'التقييم', description: 'تقييم أداء الفنيين ومعدل الإنجاز والبطل الأسبوعي' },
  { id: 'quiz_results', label: 'نتائج الاختبارات', description: 'نتائج اختبارات الفنيين ولوحة الترتيب' },
  { id: 'warehouse', label: 'المخزن', description: 'إدارة المواد والذمم وعهدة الفنيين' },
  { id: 'material_requests', label: 'طلبات المواد', description: 'مراجعة واعتماد طلبات المواد من الفنيين' },
  { id: 'technician_locations', label: 'موقع الفنيين', description: 'تتبع مواقع الفنيين على الخريطة الحية' },
  { id: 'archive', label: 'الأرشيف', description: 'سجل المهام المكتملة والتصدير إلى Excel' },
];

export function isPageDisabledForCompany(
  company: Pick<CompanyRecord, 'disabledPages'> | null | undefined,
  page: PageView
): boolean {
  if (!company || !Array.isArray(company.disabledPages) || company.disabledPages.length === 0) {
    return false;
  }
  return company.disabledPages.includes(page);
}

let activeCompanyId: string | null = null;

export function setActiveCompanyId(companyId: string | null | undefined): void {
  const clean = typeof companyId === 'string' ? companyId.trim() : '';
  activeCompanyId = clean || null;
}

export function getActiveCompanyId(): string | null {
  return activeCompanyId;
}

export function scopedSettingsDocId(baseDocId: string, companyId?: string | null): string {
  const cid = (companyId ?? activeCompanyId ?? '').trim();
  return cid ? `${cid}__${baseDocId}` : baseDocId;
}

export function scopedLocalKey(baseKey: string, companyId?: string | null): string {
  const cid = (companyId ?? activeCompanyId ?? '').trim();
  return cid ? `${baseKey}__${cid}` : baseKey;
}

export function matchesCompany(
  record: { companyId?: string | null } | null | undefined,
  companyId: string | null | undefined
): boolean {
  const cid = (companyId ?? '').trim();
  if (!cid || !record) return false;
  return (record.companyId ?? '').trim() === cid;
}

export function withCompanyId<T extends object>(
  data: T,
  explicitCompanyId?: string | null
): T {
  const existingVal = (data as { companyId?: unknown }).companyId;
  const existing = typeof existingVal === 'string' ? existingVal.trim() : '';
  const cid = existing || (explicitCompanyId ?? activeCompanyId ?? '').trim();
  if (!cid) return data;
  return { ...data, companyId: cid };
}

export function getPlanMeta(plan: SubscriptionPlanId | string | undefined): SubscriptionPlanMeta {
  if (plan === '1w' || plan === '6m' || plan === '1y' || plan === '3y' || plan === '1m') {
    return SUBSCRIPTION_PLAN_MAP[plan];
  }
  return SUBSCRIPTION_PLAN_MAP['1m'];
}

export function calculateSubscriptionExpiry(
  plan: SubscriptionPlanId,
  baseDate: Date | string = new Date()
): string {
  const meta = getPlanMeta(plan);
  const start = baseDate instanceof Date ? new Date(baseDate.getTime()) : new Date(baseDate);
  const validStart = Number.isNaN(start.getTime()) ? new Date() : start;
  const end = new Date(validStart.getTime());
  if (meta.durationMonths > 0) {
    end.setMonth(end.getMonth() + meta.durationMonths);
  } else {
    end.setDate(end.getDate() + meta.durationDays);
  }
  return end.toISOString();
}

export function getRemainingDays(expiresAt: string | null | undefined, nowMs = Date.now()): number {
  if (!expiresAt) return 0;
  const expMs = new Date(expiresAt).getTime();
  if (Number.isNaN(expMs)) return 0;
  const diff = expMs - nowMs;
  if (diff <= 0) return 0;
  return Math.ceil(diff / (24 * 60 * 60 * 1000));
}

export function isCompanyExpired(
  company: Pick<CompanyRecord, 'subscriptionExpiresAt'> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!company) return false;
  if (!company.subscriptionExpiresAt) return true;
  const expMs = new Date(company.subscriptionExpiresAt).getTime();
  if (Number.isNaN(expMs)) return true;
  return nowMs >= expMs;
}

export type CompanyStatusKind = 'active' | 'expiring_soon' | 'expired' | 'disabled';

export function getCompanyStatus(
  company: CompanyRecord | null | undefined,
  nowMs = Date.now()
): CompanyStatusKind {
  if (!company) return 'expired';
  if (company.isActive === false) return 'disabled';
  if (isCompanyExpired(company, nowMs)) return 'expired';
  const days = getRemainingDays(company.subscriptionExpiresAt, nowMs);
  if (days <= 7) return 'expiring_soon';
  return 'active';
}

export function getCompanyStatusLabel(status: CompanyStatusKind): string {
  switch (status) {
    case 'active':
      return 'فعال';
    case 'expiring_soon':
      return 'قرب الانتهاء';
    case 'expired':
      return 'منتهي';
    case 'disabled':
      return 'متوقف';
  }
}

export function formatCompanyDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ar-IQ', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function isLegacyUnassignedManager(user: Partial<User> | null | undefined): boolean {
  if (!user) return false;
  const hasCompany = Boolean((user.companyId ?? '').trim());
  if (hasCompany) return false;
  return user.id === 'user_admin' || user.role === 'manager';
}

export function normalizeLegacyOwnerUsers(users: User[]): User[] {
  const hasExplicitOwner = users.some((u) => u.role === 'owner');
  if (hasExplicitOwner) return users;

  // Promote the primary legacy manager (preferring user_admin) to owner in memory until persisted
  const primaryCandidate =
    users.find((u) => u.id === 'user_admin' && !(u.companyId ?? '').trim()) ||
    users.find((u) => u.role === 'manager' && !(u.companyId ?? '').trim());

  if (!primaryCandidate) return users;

  return users.map((u) =>
    u.id === primaryCandidate.id
      ? {
          ...u,
          role: 'owner',
          companyId: undefined,
          companyName: undefined,
          specialty: u.specialty || 'مالك منصة SnapTask',
        }
      : u
  );
}
