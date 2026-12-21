import * as XLSX from 'xlsx';
import {
  ACTIVATION_OUTLET_CHANNELS,
  ActivationChannel,
  ActivationRecord,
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
  `الاسم: {اسم_المشترك}\nBG: {BG}\nالسعر: {السعر}`;

export const ACTIVATION_WHATSAPP_PLACEHOLDERS: ReadonlyArray<{ token: string; label: string }> = [
  { token: '{اسم_المشترك}', label: 'اسم المشترك' },
  { token: '{BG}', label: 'BG' },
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
    'BG',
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
