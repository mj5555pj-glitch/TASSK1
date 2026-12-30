import { AllowedTaskType } from '../types';
import { extractUsernameFromText } from './usernamePattern';

export interface ParsedTaskPasteResult {
  subscriberName: string | null;
  phone: string | null;
  bg: string | null;
  detectedTaskType: AllowedTaskType | null;
  remainingNotes: string;
  didExtractAny: boolean;
}

const BIDI_CHARS_RE = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const DIACRITICS_RE = /[\u064b-\u065f\u0670\u0640]/g;

function toAsciiDigits(str: string): string {
  return str
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function normalizeArabicForMatch(str: string): string {
  return toAsciiDigits(str)
    .replace(BIDI_CHARS_RE, '')
    .replace(DIACRITICS_RE, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase();
}

function detectTaskTypeFromText(rawText: string): AllowedTaskType | null {
  const norm = normalizeArabicForMatch(rawText);
  const deliveryMatch = norm.match(/(?:دلفري|دليفري|ديليفري|دلفر|\bdelivery\b)/i);
  const installMatch = norm.match(/(?:تنصيب|\binstall(?:ation)?\b)/i);
  const weaknessMatch = norm.match(/(?:ضعف\s+(?:في\s+|ب)?(?:ال)?خدمه|الضعف|ضعف)/i);

  const candidates: Array<{ type: AllowedTaskType; index: number }> = [];
  if (deliveryMatch && deliveryMatch.index !== undefined) {
    candidates.push({ type: 'دلفري', index: deliveryMatch.index });
  }
  if (installMatch && installMatch.index !== undefined) {
    candidates.push({ type: 'تنصيب', index: installMatch.index });
  }
  if (weaknessMatch && weaknessMatch.index !== undefined) {
    candidates.push({ type: 'ضعف', index: weaknessMatch.index });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.index - b.index);
  return candidates[0].type;
}

function normalizePhoneDigits(rawPhone: string): string {
  const digits = toAsciiDigits(rawPhone).replace(/[^\d]/g, '');
  if (digits.startsWith('009647') && digits.length >= 15) {
    return '0' + digits.slice(5, 15);
  }
  if (digits.startsWith('96407') && digits.length >= 14) {
    return digits.slice(3, 14);
  }
  if (digits.startsWith('9647') && digits.length >= 13) {
    return '0' + digits.slice(3, 13);
  }
  if (digits.startsWith('7') && digits.length === 10) {
    return '0' + digits;
  }
  return digits;
}

function isDigitChar(ch: string | undefined): boolean {
  return Boolean(ch && /[0-9٠-٩۰-۹]/.test(ch));
}

const NON_NAME_KEYWORDS = new Set([
  'صيانه',
  'تنصيب',
  'تاسيس',
  'تركيب',
  'دلفري',
  'دليفري',
  'ديليفري',
  'دلفر',
  'توصيل',
  'ضعف',
  'بطء',
  'بطيء',
  'فصل',
  'فصلات',
  'يفصل',
  'تقطع',
  'تقطعات',
  'يقطع',
  'متوقف',
  'متوقفه',
  'انقطاع',
  'مقطوع',
  'طافي',
  'برمجه',
  'راوتر',
  'نانو',
  'كيبل',
  'كابل',
  'سلك',
  'واير',
  'اشاره',
  'خدمه',
  'انترنت',
  'نت',
  'اشتراك',
  'كارت',
  'تجديد',
  'مبلغ',
  'تحصيل',
  'دينار',
  'الف',
  'ملاحظه',
  'ملاحظات',
  'عنوان',
  'العنوان',
  'شارع',
  'محله',
  'زقاق',
  'دار',
  'قرب',
  'مقابل',
  'منطقه',
  'مشكله',
  'مشاكل',
  'عطل',
  'اعطال',
  'نقل',
  'تبديل',
  'تغيير',
  'تحديث',
  'فحص',
  'شحن',
  'تفعيل',
  'يوزر',
  'باسورد',
  'رمز',
  'حساب',
  'مستخدم',
  'جديد',
  'جديده',
  'سرعه',
  'ماكو',
  'لايوجد',
  'بدون',
  'بوكس',
  'فايبر',
  'برج',
  'ابراج',
  'سكتور',
  'كابينه',
  'ضوئي',
  'حي',
  'مدينه',
  'مجمع',
  'سوق',
  'اسواق',
  'جامع',
  'مسجد',
  'حسينيه',
  'مدرسه',
  'كليه',
  'جامعه',
  'مستشفي',
  'عماره',
  'بنايه',
  'طابق',
  'شقه',
  'فرع',
  'تقاطع',
  'ساحه',
  'جسر',
  'فلكه',
  'كراج',
  'معمل',
  'شركه',
  'مكتب',
  'محل',
  'صيدليه',
  'مول',
  'حديقه',
  'خلف',
  'امام',
  'بجانب',
  'مجاور',
  'delivery',
  'install',
  'router',
  'cable',
  'fiber',
  'internet',
  'user',
  'username',
  'bg',
  'null',
  'undefined',
]);

function cleanNameText(raw: string): string {
  return raw
    .replace(BIDI_CHARS_RE, '')
    .replace(/\b(?:null|undefined)\b/gi, ' ')
    .replace(/^[\s:：\-–—|,،/\\•*()"'«»]+|[\s:：\-–—|,،/\\•*()"'«»]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLikelyPersonName(raw: string, allowSingleWord = false): boolean {
  const cleaned = cleanNameText(raw);
  if (!cleaned || cleaned.length < 2 || cleaned.length > 75) return false;
  if (cleaned.includes('@') || /https?:\/\/|www\./i.test(cleaned)) return false;
  if (/[0-9٠-٩۰-۹]/.test(cleaned)) return false;
  if (!/[\u0621-\u064aA-Za-z]/.test(cleaned)) return false;

  const words = cleaned.split(/\s+/).filter(Boolean);
  const minWords = allowSingleWord ? 1 : 2;
  if (words.length < minWords || words.length > 6) return false;

  for (const w of words) {
    const normWord = normalizeArabicForMatch(w).replace(/[^\u0621-\u064aa-z]/g, '');
    if (!normWord) continue;
    if (NON_NAME_KEYWORDS.has(normWord)) return false;
    if (normWord.startsWith('ال') && normWord.length > 3 && NON_NAME_KEYWORDS.has(normWord.slice(2))) {
      return false;
    }
  }

  return true;
}

function cleanupNotesText(text: string): string {
  const cleanedLines = text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(BIDI_CHARS_RE, '')
        .replace(
          /^\s*(?:bg|البي\s*جي|بي\s*جي|user(?:\s*name)?|account|id|اليوزر|يوزر|اسم\s+المستخدم|الحساب|رقم\s+الهاتف|رقم\s+الموبايل|رقم\s+الجوال|رقم\s+التلفون|الهاتف|الموبايل|موبايل|التلفون|تلفون|تليفون|جوال|هاتف|الرقم|رقم|اسم\s+المشترك|اسم\s+العميل|اسم\s+الزبون|المشترك|العميل|الزبون|الاسم|اسم|phone|tel|mobile|name)\s*[:：\-–—]*\s*$/i,
          ''
        )
        .replace(/\b(?:null|undefined)\b/gi, ' ')
        .replace(/\t+/g, ' ')
        .replace(/[ ]{2,}/g, ' ')
        .replace(/^[\s\-–—|,،]+|[\s\-–—|,،]+$/g, '')
        .trim()
    )
    .filter((line) => line.length > 0);

  return cleanedLines.join('\n').trim();
}

/**
 * Finds the first Iraqi mobile phone (or explicitly labeled phone) without lookbehinds
 * so it stays compatible with older mobile Safari / WebView engines.
 */
function findPhoneInText(text: string): { fullStart: number; fullEnd: number; normalized: string } | null {
  const phoneLabelPart =
    '(?:(?:رقم\\s+الهاتف|رقم\\s+الموبايل|رقم\\s+الجوال|رقم\\s+التلفون|الهاتف|الموبايل|موبايل|التلفون|تلفون|تليفون|جوال|هاتف|الرقم|رقم|اتصال|تواصل|phone|tel|mobile)\\s*[:：\\-–—]*\\s*)';
  const d = '[0-9٠-٩۰-۹]';
  const sep = '[\\s\\-./()]*';
  const iraqiPhoneCore = `(?:(?:\\+|00|٠٠|۰۰)?(?:964|٩٦٤|۹۶۴)${sep}[0٠۰]?|[0٠۰])?[7٧۷][3-9٣-٩۳-۹](?:${sep}${d}){8}`;

  const iraqiRe = new RegExp(`(${phoneLabelPart}?)(${iraqiPhoneCore})`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = iraqiRe.exec(text)) !== null) {
    const labelPart = m[1] || '';
    const phonePart = m[2] || '';
    const phoneStart = m.index + labelPart.length;
    const phoneEnd = phoneStart + phonePart.length;
    if (isDigitChar(text[phoneStart - 1]) || isDigitChar(text[phoneEnd])) {
      continue;
    }
    const normalized = normalizePhoneDigits(phonePart);
    if (normalized.length >= 10 && normalized.length <= 15) {
      return {
        fullStart: m.index,
        fullEnd: m.index + m[0].length,
        normalized,
      };
    }
  }

  const labeledGenericRe = new RegExp(
    `(${phoneLabelPart})(\\+?${d}(?:${sep}${d}){8,13})`,
    'gi'
  );
  while ((m = labeledGenericRe.exec(text)) !== null) {
    const labelPart = m[1] || '';
    const phonePart = m[2] || '';
    const phoneStart = m.index + labelPart.length;
    const phoneEnd = phoneStart + phonePart.length;
    if (isDigitChar(text[phoneStart - 1]) || isDigitChar(text[phoneEnd])) {
      continue;
    }
    const normalized = normalizePhoneDigits(phonePart);
    if (normalized.length >= 10 && normalized.length <= 15) {
      return {
        fullStart: m.index,
        fullEnd: m.index + m[0].length,
        normalized,
      };
    }
  }

  return null;
}

/**
 * Parses text pasted into the Notes field on the Dispatch page:
 * - Cuts username (using optional company-configured example + labels + @ patterns) -> returns bg
 * - Cuts phone number -> returns normalized phone
 * - Cuts subscriber name -> returns subscriberName
 * - Detects 'ضعف', 'تنصيب' or 'دلفري' -> returns detectedTaskType
 * - Returns cleaned remainingNotes with username, phone & name removed
 */
export function parsePastedTaskNotes(
  rawText: string,
  usernameExample?: string | null
): ParsedTaskPasteResult {
  const cleanedInput = rawText.replace(BIDI_CHARS_RE, '');
  if (!cleanedInput.trim()) {
    return {
      subscriberName: null,
      phone: null,
      bg: null,
      detectedTaskType: null,
      remainingNotes: '',
      didExtractAny: false,
    };
  }

  const detectedTaskType = detectTaskTypeFromText(cleanedInput);
  let working = cleanedInput;
  let extractedBg: string | null = null;
  let extractedPhone: string | null = null;
  let extractedName: string | null = null;
  let phoneCutLineIndex = -1;
  let inlineBeforePhone = '';
  let inlineAfterPhone = '';

  const cleanExample = (usernameExample || '').trim();
  const exampleIsNumericOnly = /^[0-9٠-٩۰-۹]+$/.test(cleanExample);

  // 0. If the company example contains "@" or non-numeric chars, extract username before phone
  // (numeric-only examples run AFTER phone extraction so Iraqi phone numbers are never mistaken for IDs).
  if (!exampleIsNumericOnly) {
    const bgMatch = extractUsernameFromText(working, cleanExample, {
      allowNumericFallback: false,
    });
    if (bgMatch) {
      extractedBg = bgMatch.value;
      working = working.slice(0, bgMatch.fullStart) + ' ' + working.slice(bgMatch.fullEnd);
    }
  }

  // 1. Extract & cut phone number
  const phoneMatch = findPhoneInText(working);
  if (phoneMatch) {
    extractedPhone = phoneMatch.normalized;
    const beforeAll = working.slice(0, phoneMatch.fullStart);
    const afterAll = working.slice(phoneMatch.fullEnd);
    const beforeLines = beforeAll.split(/\r?\n/);
    phoneCutLineIndex = beforeLines.length - 1;
    inlineBeforePhone = beforeLines[beforeLines.length - 1] || '';
    inlineAfterPhone = afterAll.split(/\r?\n/)[0] || '';
    working = beforeAll + ' ' + afterAll;
  }

  // 1b. Second username pass (handles numeric-only manager examples safely after phone is cut)
  if (!extractedBg) {
    const bgMatchAfter = extractUsernameFromText(working, cleanExample, {
      allowNumericFallback: true,
    });
    if (bgMatchAfter) {
      extractedBg = bgMatchAfter.value;
      const beforeAll = working.slice(0, bgMatchAfter.fullStart);
      const afterAll = working.slice(bgMatchAfter.fullEnd);
      if (phoneCutLineIndex < 0) {
        const beforeLines = beforeAll.split(/\r?\n/);
        phoneCutLineIndex = beforeLines.length - 1;
        inlineBeforePhone = beforeLines[beforeLines.length - 1] || '';
        inlineAfterPhone = afterAll.split(/\r?\n/)[0] || '';
      }
      working = beforeAll + ' ' + afterAll;
    }
  }

  // 2. Extract & cut subscriber name
  // Priority A: Explicit label on same line (excluding اسم المستخدم / اسم الفني / اسم المنطقة / اسم البرج)
  const labeledNameRe =
    /(?:^|[\n\r\t|])\s*(?:اسم\s+المشترك|اسم\s+العميل|اسم\s+الزبون|اسم\s+صاحب\s+الاشتراك|المشترك|العميل|الزبون|الاسم|الأسـم|اسم|name)\s*[:：\-–—]+\s*([^\n\r\t|]+)/i;
  const labeledMatch = working.match(labeledNameRe);
  if (labeledMatch && typeof labeledMatch.index === 'number') {
    const candidate = cleanNameText(labeledMatch[1]);
    if (isLikelyPersonName(candidate, true)) {
      extractedName = candidate;
      const cutStart = labeledMatch.index + (labeledMatch[0].startsWith('\n') || labeledMatch[0].startsWith('\r') ? 1 : 0);
      working =
        working.slice(0, cutStart) +
        working.slice(labeledMatch.index + labeledMatch[0].length);
    }
  }

  // Priority A2: Explicit label followed by name on the next line (e.g. "اسم المشترك:\nعلي حسن")
  if (!extractedName) {
    const multiLineLabelRe =
      /(?:^|[\n\r])\s*(?:اسم\s+المشترك|اسم\s+العميل|اسم\s+الزبون|المشترك|العميل|الزبون|الاسم|اسم|name)\s*[:：\-–—]*\s*\r?\n\s*([^\n\r\t|]+)/i;
    const multiMatch = working.match(multiLineLabelRe);
    if (multiMatch && typeof multiMatch.index === 'number') {
      const candidate = cleanNameText(multiMatch[1]);
      if (isLikelyPersonName(candidate, true)) {
        extractedName = candidate;
        const cutStart = multiMatch.index + (multiMatch[0].startsWith('\n') || multiMatch[0].startsWith('\r') ? 1 : 0);
        working =
          working.slice(0, cutStart) +
          working.slice(multiMatch.index + multiMatch[0].length);
      }
    }
  }

  // Priority B: Tab or pipe separated segments (SAS / Excel copy-paste)
  if (!extractedName && /[\t|]/.test(working)) {
    const lines = working.split(/\r?\n/);
    for (let li = 0; li < lines.length && !extractedName; li++) {
      if (!/[\t|]/.test(lines[li])) continue;
      const delim = lines[li].includes('\t') ? '\t' : '|';
      const segs = lines[li].split(delim);
      for (let si = 0; si < segs.length; si++) {
        const candidate = cleanNameText(segs[si]);
        if (isLikelyPersonName(candidate, false)) {
          extractedName = candidate;
          segs.splice(si, 1);
          lines[li] = segs.join(' ');
          working = lines.join('\n');
          break;
        }
      }
    }
  }

  // Priority C: Standalone unlabeled name line (prefer line just before phone, else top-down)
  if (!extractedName) {
    const lines = working.split(/\r?\n/);
    const checkOrder: number[] = [];
    if (phoneCutLineIndex > 0 && phoneCutLineIndex - 1 < lines.length) {
      checkOrder.push(phoneCutLineIndex - 1);
    }
    if (phoneCutLineIndex >= 0 && phoneCutLineIndex < lines.length) {
      checkOrder.push(phoneCutLineIndex);
    }
    for (let i = 0; i < lines.length; i++) {
      if (!checkOrder.includes(i)) checkOrder.push(i);
    }

    for (const idx of checkOrder) {
      const candidate = cleanNameText(lines[idx] || '');
      if (isLikelyPersonName(candidate, false)) {
        extractedName = candidate;
        lines.splice(idx, 1);
        working = lines.join('\n');
        break;
      }
    }
  }

  // Priority D: Inline text right before (or after) the cut phone on the same line
  if (!extractedName && extractedPhone && phoneCutLineIndex >= 0) {
    const beforeClean = cleanNameText(inlineBeforePhone);
    const afterClean = cleanNameText(inlineAfterPhone);

    if (isLikelyPersonName(beforeClean, false)) {
      extractedName = beforeClean;
      const lines = working.split(/\r?\n/);
      if (lines[phoneCutLineIndex]) {
        lines[phoneCutLineIndex] = lines[phoneCutLineIndex].replace(inlineBeforePhone, ' ');
        working = lines.join('\n');
      }
    } else if (beforeClean) {
      // Check trailing 2-4 clean words right before the phone (e.g. "تنصيب علي حسن محمد 0770...")
      const beforeWords = beforeClean.split(/\s+/);
      for (let count = Math.min(4, beforeWords.length); count >= 2; count--) {
        const tail = beforeWords.slice(beforeWords.length - count).join(' ');
        if (isLikelyPersonName(tail, false)) {
          extractedName = tail;
          const lines = working.split(/\r?\n/);
          if (lines[phoneCutLineIndex]) {
            lines[phoneCutLineIndex] = lines[phoneCutLineIndex].replace(tail, ' ');
            working = lines.join('\n');
          }
          break;
        }
      }
    }

    if (!extractedName && isLikelyPersonName(afterClean, false)) {
      extractedName = afterClean;
      const lines = working.split(/\r?\n/);
      if (lines[phoneCutLineIndex]) {
        lines[phoneCutLineIndex] = lines[phoneCutLineIndex].replace(inlineAfterPhone, ' ');
        working = lines.join('\n');
      }
    }
  }

  // Priority E: Leading name before a separator like " - " or " / " or "," on the first line
  if (!extractedName) {
    const lines = working.split(/\r?\n/);
    for (let li = 0; li < lines.length && !extractedName; li++) {
      const sepMatch = lines[li].match(/^([^,\-–—/،]+?)(\s*[\-–—/،,]\s*)(.+)$/);
      if (sepMatch) {
        const candidate = cleanNameText(sepMatch[1]);
        if (isLikelyPersonName(candidate, false)) {
          extractedName = candidate;
          lines[li] = sepMatch[3];
          working = lines.join('\n');
          break;
        }
      }
    }
  }

  const remainingNotes = cleanupNotesText(working);
  const didExtractAny = Boolean(extractedBg || extractedPhone || extractedName || detectedTaskType);

  return {
    subscriberName: extractedName,
    phone: extractedPhone,
    bg: extractedBg,
    detectedTaskType,
    remainingNotes,
    didExtractAny,
  };
}
