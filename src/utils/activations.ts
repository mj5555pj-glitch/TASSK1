import * as XLSX from 'xlsx';
import {
  ACTIVATION_OUTLET_CHANNELS,
  ActivationChannel,
  ActivationRecord,
  MaintenanceTask,
  OutletCollectionStatus,
} from '../types';
import {
  buildWhatsAppDirectUrl,
  normalizePhoneForWhatsApp,
  WhatsAppOpenMode,
} from './whatsapp';

/**
 * Returns local calendar date key YYYY-MM-DD (so day-by-day grouping matches user's local day)
 */
export function getLocalDateKey(input?: Date | string): string {
  const date = input ? (input instanceof Date ? input : new Date(input)) : new Date();
  if (Number.isNaN(date.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  date.setDate(date.getDate() + deltaDays);
  return getLocalDateKey(date);
}

export function formatArabicDayHeading(dateKey: string): string {
  const todayKey = getLocalDateKey(new Date());
  const yesterdayKey = shiftDateKey(todayKey, -1);

  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  const formatted = new Intl.DateTimeFormat('ar-IQ', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);

  if (dateKey === todayKey) return `اليوم — ${formatted}`;
  if (dateKey === yesterdayKey) return `أمس — ${formatted}`;
  return formatted;
}

export function formatTimeOnlyArabic(isoString?: string): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-IQ', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export const DEFAULT_ACTIVATION_WHATSAPP_TEMPLATE =
  `الاسم: {اسم_المشترك}\nيوزر: {BG}\nالسعر: {السعر}`;

export const ACTIVATION_WHATSAPP_PLACEHOLDERS: ReadonlyArray<{ token: string; label: string }> = [
  { token: '{اسم_المشترك}', label: 'اسم المشترك' },
  { token: '{BG}', label: 'يوزر' },
  { token: '{السعر}', label: 'السعر' },
  { token: '{القناة}', label: 'التفعيل عن طريق' },
  { token: '{الفني}', label: 'الفني المستلم' },
  { token: '{رقم_الوصل}', label: 'رقم الوصل' },
  { token: '{الملاحظات}', label: 'الملاحظات' },
];

export interface ActivationMessageData {
  subscriberName: string;
  bg: string;
  price: number;
  channel?: ActivationChannel;
  deliveryTechnicianName?: string;
  receiptNumber?: string;
  notes?: string;
}

/**
 * Builds the WhatsApp message for an activation using the editable template
 * saved in Settings (falling back to Name, BG, and Price only).
 */
export function buildActivationWhatsAppMessage(
  record: ActivationMessageData,
  customTemplate?: string
): string {
  const rawTemplate =
    customTemplate && customTemplate.trim().length > 0
      ? customTemplate
      : DEFAULT_ACTIVATION_WHATSAPP_TEMPLATE;

  let msg = rawTemplate
    .replace(/\{اسم_المشترك\}/g, record.subscriberName.trim())
    .replace(/\{BG\}/gi, record.bg.trim())
    .replace(/\{السعر\}/g, String(record.price))
    .replace(/\{القناة\}/g, (record.channel || '').trim())
    .replace(/\{الفني\}/g, (record.deliveryTechnicianName || '').trim())
    .replace(/\{رقم_الوصل\}/g, (record.receiptNumber || '').trim())
    .replace(/\{الملاحظات\}/g, (record.notes || '').trim());

  // Clean up duplicate blank lines caused by empty optional placeholders
  msg = msg
    .split('\n')
    .reduce<string[]>((acc, line) => {
      const isBlank = line.trim() === '';
      const prevIsBlank = acc.length > 0 && acc[acc.length - 1].trim() === '';
      if (isBlank && prevIsBlank) return acc;
      acc.push(line);
      return acc;
    }, [])
    .join('\n')
    .trim();

  return msg;
}

export function getActivationWhatsAppUrl(
  targetPhone: string,
  record: ActivationMessageData,
  dialCode: string = '964',
  mode: WhatsAppOpenMode = 'auto',
  customTemplate?: string
): string {
  const cleanNumber = normalizePhoneForWhatsApp(targetPhone, dialCode);
  const text = buildActivationWhatsAppMessage(record, customTemplate);
  return buildWhatsAppDirectUrl(cleanNumber, text, mode);
}

export function getChannelBadgeClasses(channel: ActivationChannel): string {
  switch (channel) {
    case 'الشوب':
      return 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30';
    case 'دلفري':
      return 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';
    case 'منفذ اسواق حمودي':
      return 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30';
    case 'منفذ اسواق الخير':
      return 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30';
    case 'منفذ اسواق ابو نورس':
      return 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30';
    case 'منفذ مكتبه شغف':
      return 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

export function isOutletChannel(channel: ActivationChannel): boolean {
  return ACTIVATION_OUTLET_CHANNELS.includes(channel);
}

export function getOutletShortName(channel: ActivationChannel): string {
  switch (channel) {
    case 'منفذ مكتبه شغف':
      return 'شغف';
    case 'منفذ اسواق حمودي':
      return 'حمودي';
    case 'منفذ اسواق ابو نورس':
      return 'ابو نورس';
    case 'منفذ اسواق الخير':
      return 'الخير';
    default:
      return channel;
  }
}

export function getEffectiveOutletStatus(record: ActivationRecord): OutletCollectionStatus | null {
  if (record.channel === 'دلفري') {
    return record.outletCollectionStatus === 'settled' ? 'settled' : 'with_technician';
  }
  if (!isOutletChannel(record.channel)) return null;
  if (record.outletCollectionStatus === 'settled') return 'settled';
  if (record.outletCollectionStatus === 'with_technician') return 'with_technician';
  return 'pending_outlet';
}

export function getOutletStatusLabelAr(record: ActivationRecord): string {
  const status = getEffectiveOutletStatus(record);
  if (!status) return '—';
  if (status === 'pending_outlet') return 'عند المنفذ';
  if (status === 'with_technician') {
    const techName = record.outletCollectorTechName || record.deliveryTechnicianName;
    return techName ? `بذمة الفني: ${techName}` : 'بذمة الفني';
  }
  return 'مُصفّى';
}

/**
 * Exact copy-ready cliché when dispatching a technician to collect receipts from an outlet.
 */
export function buildOutletCollectionCliche(technicianName: string): string {
  const cleanName = technicianName.trim() || 'الفني';
  return `تم ارسال الفني (${cleanName}) لغرض استلام مبلغ الوصولات`;
}

/**
 * Converts activation price shorthand (e.g. 35, 45, 65, 100) into full IQD (35000, 45000, ...).
 * If the value is already >= 1000, it is kept as full IQD.
 */
export function activationPriceToIqd(price: number): number {
  const num = Number(price) || 0;
  if (num <= 0) return 0;
  return num < 1000 ? Math.round(num * 1000) : Math.round(num);
}

/**
 * Builds the task notes when creating a technician delivery task for outlet receipt collection.
 * Single activation: "استلام مبلغ الوصل" + details.
 * Multiple activations: lists each activation's details cleanly (capped within 950 chars).
 */
export function buildOutletCollectionTaskNotes(
  records: Array<Pick<ActivationRecord, 'subscriberName' | 'bg' | 'price' | 'receiptNumber'>>
): string {
  if (records.length === 0) return 'استلام مبلغ الوصل';

  if (records.length === 1) {
    const r = records[0];
    const iqd = activationPriceToIqd(r.price).toLocaleString('en-US');
    const parts = [
      'استلام مبلغ الوصل',
      `المشترك: ${r.subscriberName}`,
      `يوزر: ${r.bg}`,
      `المبلغ: ${iqd} د.ع`,
    ];
    if (r.receiptNumber && r.receiptNumber.trim()) {
      parts.push(`وصل: ${r.receiptNumber.trim()}`);
    }
    return parts.join(' - ').slice(0, 950);
  }

  const header = `استلام مبلغ الوصولات (${records.length} تفعيلات):`;
  const lines: string[] = [header];
  const MAX_LEN = 940;

  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    const iqd = activationPriceToIqd(r.price).toLocaleString('en-US');
    const receiptPart =
      r.receiptNumber && r.receiptNumber.trim() ? ` | وصل: ${r.receiptNumber.trim()}` : '';
    const line = `${i + 1}) ${r.subscriberName} | ${r.bg} | ${iqd} د.ع${receiptPart}`;
    const remaining = records.length - i;
    const footerReserve = remaining > 1 ? `\n... وعدد (${remaining}) تفعيلات أخرى` : '';
    const currentLen = lines.join('\n').length;
    if (currentLen + line.length + 1 + footerReserve.length > MAX_LEN) {
      lines.push(`... وعدد (${remaining}) تفعيلات أخرى`);
      break;
    }
    lines.push(line);
  }

  return lines.join('\n').slice(0, 980);
}

/**
 * Reliable clipboard copy helper that works across desktop, mobile, and iframe contexts.
 */
export function copyTextToClipboard(text: string): boolean {
  if (!text) return false;
  let copiedSync = false;

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    copiedSync = document.execCommand('copy');
    document.body.removeChild(textarea);
  } catch {
    copiedSync = false;
  }

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(text).catch(() => {});
      return true;
    }
  } catch {
    // Fallback result already computed
  }

  return copiedSync;
}

/**
 * Exports activation records to a genuine RTL Excel (.xlsx) workbook with a totals row.
 */
export function exportActivationsToExcel(
  records: ActivationRecord[],
  sheetTitle: string,
  fileName: string
): void {
  const headers = [
    'ت',
    'التاريخ',
    'الوقت',
    'اسم المشترك',
    'يوزر',
    'السعر',
    'التفعيل عن طريق',
    'الفني المستلم للمبلغ',
    'حالة تحصيل المنفذ',
    'رقم الوصل',
    'الملاحظات',
    'سُجّل بواسطة',
  ];

  const rows = records.map((rec, idx) => [
    idx + 1,
    rec.dateKey,
    formatTimeOnlyArabic(rec.createdAt),
    rec.subscriberName,
    rec.bg,
    Number(rec.price) || 0,
    rec.channel,
    rec.channel === 'دلفري'
      ? rec.deliveryTechnicianName || '—'
      : rec.outletCollectorTechName || '—',
    getOutletStatusLabelAr(rec),
    rec.receiptNumber || '—',
    rec.notes || '',
    rec.createdByName || '',
  ]);

  const totalPrice = records.reduce((sum, rec) => sum + (Number(rec.price) || 0), 0);
  const summaryRow = [
    '',
    'الإجمالي',
    '',
    `${records.length} تفعيل`,
    '',
    totalPrice,
    '',
    '',
    '',
    '',
    '',
    '',
  ];

  const aoa = [headers, ...rows, summaryRow];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  ws['!cols'] = [
    { wch: 6 },
    { wch: 13 },
    { wch: 12 },
    { wch: 24 },
    { wch: 22 },
    { wch: 10 },
    { wch: 20 },
    { wch: 20 },
    { wch: 22 },
    { wch: 14 },
    { wch: 28 },
    { wch: 18 },
  ];

  ws['!views'] = [{ rightToLeft: true }];

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  const safeSheetName = sheetTitle.replace(/[\\/?*[\]:]/g, '-').slice(0, 31) || 'التفعيلات';
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);

  const finalName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, finalName);
}

const BG_BIDI_RE = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

export function normalizeBgForMatch(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(BG_BIDI_RE, '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
}

function normalizeBgHaystack(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(BG_BIDI_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function taskMatchesBg(task: MaintenanceTask, normBg: string, tokenRe: RegExp): boolean {
  if (task.bg) {
    const taskNormBg = normalizeBgForMatch(task.bg);
    if (taskNormBg && taskNormBg === normBg) return true;
  }
  const haystack = normalizeBgHaystack(`${task.subscriberName || ''}\n${task.notes || ''}`);
  return haystack.length > 0 && tokenRe.test(haystack);
}

/**
 * Finds an existing non-rejected task that contains the exact same BG token
 * (in bg field, subscriberName, or notes), avoiding partial substring false positives.
 */
export function findExistingTaskByBg(
  tasks: MaintenanceTask[],
  rawBg: string,
  preferredTechId?: string
): MaintenanceTask | null {
  const normBg = normalizeBgForMatch(rawBg || '');
  if (normBg.length < 2 || !Array.isArray(tasks) || tasks.length === 0) {
    return null;
  }

  const escaped = normBg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenRe = new RegExp(
    `(?:^|[\\s:;|,=،()\\[\\]{}/\\\\])${escaped}(?:$|[\\s:;|,=،()\\[\\]{}/\\\\])`,
    'i'
  );

  const matches = tasks.filter(
    (task) => task && task.status !== 'rejected' && taskMatchesBg(task, normBg, tokenRe)
  );

  if (matches.length === 0) return null;

  const techId = (preferredTechId || '').trim();
  matches.sort((a, b) => {
    const aExactBg = a.bg && normalizeBgForMatch(a.bg) === normBg ? 1 : 0;
    const bExactBg = b.bg && normalizeBgForMatch(b.bg) === normBg ? 1 : 0;
    if (aExactBg !== bExactBg) return bExactBg - aExactBg;

    const aTech = techId && a.assignedToId === techId ? 1 : 0;
    const bTech = techId && b.assignedToId === techId ? 1 : 0;
    if (aTech !== bTech) return bTech - aTech;

    const aUnsettled = a.collectionSettled ? 0 : 1;
    const bUnsettled = b.collectionSettled ? 0 : 1;
    if (aUnsettled !== bUnsettled) return bUnsettled - aUnsettled;

    const aDelivery = a.taskType === 'دلفري' ? 1 : 0;
    const bDelivery = b.taskType === 'دلفري' ? 1 : 0;
    if (aDelivery !== bDelivery) return bDelivery - aDelivery;

    const aActive = a.status !== 'completed' ? 1 : 0;
    const bActive = b.status !== 'completed' ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;

    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });

  return matches[0];
}

/**
 * Finds all previous tasks (of ANY status, including completed and rejected)
 * matching the exact same BG, sorted with active tasks first then newest first.
 */
export function findPreviousTasksByBg(
  tasks: MaintenanceTask[],
  rawBg: string
): MaintenanceTask[] {
  const normBg = normalizeBgForMatch(rawBg || '');
  if (normBg.length < 3 || !Array.isArray(tasks) || tasks.length === 0) {
    return [];
  }

  const escaped = normBg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tokenRe = new RegExp(
    `(?:^|[\\s:;|,=،()\\[\\]{}/\\\\])${escaped}(?:$|[\\s:;|,=،()\\[\\]{}/\\\\])`,
    'i'
  );

  const matches = tasks.filter(
    (task) => task && taskMatchesBg(task, normBg, tokenRe)
  );

  if (matches.length <= 1) return matches;

  const statusWeight = (status: MaintenanceTask['status']) => {
    switch (status) {
      case 'in_progress':
      case 'pending':
      case 'paused':
      case 'suspended':
      case 'ready':
        return 3;
      case 'completed':
        return 2;
      case 'rejected':
        return 1;
      default:
        return 0;
    }
  };

  return matches.sort((a, b) => {
    const aExactBg = a.bg && normalizeBgForMatch(a.bg) === normBg ? 1 : 0;
    const bExactBg = b.bg && normalizeBgForMatch(b.bg) === normBg ? 1 : 0;
    if (aExactBg !== bExactBg) return bExactBg - aExactBg;

    const aWeight = statusWeight(a.status);
    const bWeight = statusWeight(b.status);
    if (aWeight !== bWeight) return bWeight - aWeight;

    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}
