import { CompanyRecord, UserRole } from '../types';

const DEVICE_ID_STORAGE_KEY = 'snaptask_device_id_v1';
const ACTIVE_SESSION_ID_STORAGE_KEY = 'snaptask_active_session_id_v1';

/**
 * Only non-management employees (technician, follow_up) are restricted to a single device session.
 * Owner, Manager, and Supervisor accounts are explicitly EXEMPT.
 */
export function isSingleDeviceRestrictedRole(role?: UserRole | null): boolean {
  return role === 'technician' || role === 'follow_up';
}

export function getDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    const next = `dev_${rand}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, next);
    return next;
  } catch {
    return `dev_mem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getDeviceLabel(): string {
  try {
    const ua = (navigator.userAgent || '').toLowerCase();
    if (/ipad/.test(ua)) return 'آيباد';
    if (/iphone/.test(ua)) return 'آيفون';
    if (/android/.test(ua)) return 'هاتف أندرويد';
    if (/windows|macintosh|linux/.test(ua)) return 'كمبيوتر';
    return 'جهاز آخر';
  } catch {
    return 'جهاز';
  }
}

export function getStoredActiveSessionId(): string | null {
  try {
    const val = localStorage.getItem(ACTIVE_SESSION_ID_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setStoredActiveSessionId(sessionId: string | null | undefined): void {
  try {
    if (sessionId && sessionId.trim()) {
      localStorage.setItem(ACTIVE_SESSION_ID_STORAGE_KEY, sessionId.trim());
    } else {
      localStorage.removeItem(ACTIVE_SESSION_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function createNewSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `sess_${Date.now()}_${rand}`;
}

export function getCompanyMaxEmployees(
  company?: Pick<CompanyRecord, 'maxEmployees'> | null
): number | null {
  if (!company) return null;
  const raw = Number(company.maxEmployees);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return Math.floor(raw);
}

export function isCompanyEmployeeLimitReached(
  company: Pick<CompanyRecord, 'maxEmployees'> | null | undefined,
  currentEmployeesCount: number
): boolean {
  const limit = getCompanyMaxEmployees(company);
  if (limit === null) return false;
  return currentEmployeesCount >= limit;
}
