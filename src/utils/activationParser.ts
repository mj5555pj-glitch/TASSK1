export interface ParsedActivationPasteResult {
  subscriberName: string | null;
  bg: string | null;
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

const NON_NAME_KEYWORDS = new Set([
  'تفعيل',
  'تجديد',
  'اشتراك',
  'الشوب',
  'شوب',
  'دلفري',
  'دليفري',
  'منفذ',
  'اسواق',
  'مكتبه',
  'حمودي',
  'الخير',
  'شغف',
  'نورس',
  'سعر',
  'السعر',
  'مبلغ',
  'المبلغ',
  'وصل',
  'الوصل',
  'رقم',
  'ملاحظه',
  'ملاحظات',
  'يوزر',
  'باسورد',
  'حساب',
  'مستخدم',
  'صيانه',
  'تنصيب',
  'انترنت',
  'دينار',
  'الف',
  'فقط',
  'مدفوع',
  'اجل',
  'كاش',
  'اسم',
  'المشترك',
  'العميل',
  'الزبون',
  'user',
  'username',
  'bg',
  'price',
  'note',
  'notes',
  'name',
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
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(BIDI_CHARS_RE, '')
        .replace(
          /^\s*(?:bg|user(?:name)?|اليوزر|اسم\s+المستخدم|الحساب|اسم\s+المشترك|اسم\s+العميل|اسم\s+الزبون|المشترك|العميل|الزبون|الاسم|اسم|name)\s*[:：\-–—]*\s*$/i,
          ''
        )
        .replace(/\b(?:null|undefined)\b/gi, ' ')
        .replace(/\t+/g, ' ')
        .replace(/[ ]{2,}/g, ' ')
        .replace(/^[\s\-–—|,،/\\]+|[\s\-–—|,،/\\]+$/g, '')
        .trim()
    )
    .filter((line) => line.length > 0)
    .join('\n')
    .trim();
}

/**
 * Parses text pasted into the Notes field on the Activations page:
 * - Cuts BG username (e.g. bg-11-11-11@hr) -> returns bg
 * - Cuts subscriber name -> returns subscriberName
 * - Returns cleaned remainingNotes with BG & name removed
 */
export function parsePastedActivationNotes(rawText: string): ParsedActivationPasteResult {
  const cleanedInput = rawText.replace(BIDI_CHARS_RE, '');
  if (!cleanedInput.trim()) {
    return {
      subscriberName: null,
      bg: null,
      remainingNotes: '',
      didExtractAny: false,
    };
  }

  let working = cleanedInput;
  let extractedBg: string | null = null;
  let extractedName: string | null = null;
  let bgCutLineIndex = -1;
  let inlineBeforeBg = '';
  let inlineAfterBg = '';

  // 1. Extract & cut BG (e.g., bg-11-11-11@hr, BG_12_34@hr, labeled BG: xxx)
  const bgLabelPart = '(?:(?:اسم\\s+المستخدم|اليوزر|يوزر|الحساب|user(?:name)?|id|bg\\s*code|البي\\s*جي|بي\\s*جي)\\s*[:：\\-–—]*\\s*)?';
  const bgPriorityRe = new RegExp(
    `(${bgLabelPart})(bg[-_a-z0-9.]+@[a-z0-9._-]+)`,
    'i'
  );
  const bgSpacedRe = new RegExp(
    `(${bgLabelPart})(bg\\s*[-_]?\\s*[0-9٠-٩۰-۹]+(?:\\s*[-_.]\\s*[0-9٠-٩۰-۹]+)+\\s*@\\s*[a-z0-9._-]+)`,
    'i'
  );
  const genericAccountRe = new RegExp(
    `(${bgLabelPart})([a-z][a-z0-9._-]{2,}@[a-z0-9.-]+)`,
    'i'
  );
  const labeledBgOnlyRe =
    /((?:bg|البي\s*جي|بي\s*جي)\s*[:：\-–—]+\s*)([a-z0-9._@-]+)/i;

  const bgMatch =
    working.match(bgPriorityRe) ||
    working.match(bgSpacedRe) ||
    working.match(genericAccountRe) ||
    working.match(labeledBgOnlyRe);

  if (bgMatch && typeof bgMatch.index === 'number') {
    const fullMatch = bgMatch[0];
    const candidateBg = toAsciiDigits(bgMatch[2]).replace(/\s+/g, '').trim();
    if (candidateBg.length >= 3) {
      extractedBg = candidateBg;

      const beforeAll = working.slice(0, bgMatch.index);
      const afterAll = working.slice(bgMatch.index + fullMatch.length);
      const beforeLines = beforeAll.split(/\r?\n/);
      bgCutLineIndex = beforeLines.length - 1;
      inlineBeforeBg = beforeLines[beforeLines.length - 1] || '';
      inlineAfterBg = afterAll.split(/\r?\n/)[0] || '';

      working = beforeAll + ' ' + afterAll;
    }
  }

  // 2. Extract & cut subscriber name
  // Priority A: Explicit label on same line
  const labeledNameRe =
    /(?:^|[\n\r\t|])\s*(?:اسم\s+المشترك|اسم\s+العميل|اسم\s+الزبون|اسم\s+صاحب\s+الاشتراك|المشترك|العميل|الزبون|الاسم|الأسـم|اسم|name)\s*[:：\-–—]+\s*([^\n\r\t|]+)/i;
  const labeledMatch = working.match(labeledNameRe);
  if (labeledMatch && typeof labeledMatch.index === 'number') {
    const candidate = cleanNameText(labeledMatch[1]);
    if (isLikelyPersonName(candidate, true)) {
      extractedName = candidate;
      const cutStart =
        labeledMatch.index +
        (labeledMatch[0].startsWith('\n') || labeledMatch[0].startsWith('\r') ? 1 : 0);
      working =
        working.slice(0, cutStart) + working.slice(labeledMatch.index + labeledMatch[0].length);
    }
  }

  // Priority A2: Explicit label followed by name on next line
  if (!extractedName) {
    const multiLineLabelRe =
      /(?:^|[\n\r])\s*(?:اسم\s+المشترك|اسم\s+العميل|اسم\s+الزبون|المشترك|العميل|الزبون|الاسم|اسم|name)\s*[:：\-–—]*\s*\r?\n\s*([^\n\r\t|]+)/i;
    const multiMatch = working.match(multiLineLabelRe);
    if (multiMatch && typeof multiMatch.index === 'number') {
      const candidate = cleanNameText(multiMatch[1]);
      if (isLikelyPersonName(candidate, true)) {
        extractedName = candidate;
        const cutStart =
          multiMatch.index +
          (multiMatch[0].startsWith('\n') || multiMatch[0].startsWith('\r') ? 1 : 0);
        working =
          working.slice(0, cutStart) + working.slice(multiMatch.index + multiMatch[0].length);
      }
    }
  }

  // Priority B: Tab or pipe separated segments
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

  // Priority C: Standalone unlabeled name line (prefer line just before BG)
  if (!extractedName) {
    const lines = working.split(/\r?\n/);
    const checkOrder: number[] = [];
    if (bgCutLineIndex > 0 && bgCutLineIndex - 1 < lines.length) {
      checkOrder.push(bgCutLineIndex - 1);
    }
    if (bgCutLineIndex >= 0 && bgCutLineIndex < lines.length) {
      checkOrder.push(bgCutLineIndex);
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

  // Priority D: Inline text right before or after the cut BG on the same line
  if (!extractedName && extractedBg && bgCutLineIndex >= 0) {
    const beforeClean = cleanNameText(inlineBeforeBg);
    const afterClean = cleanNameText(inlineAfterBg);

    if (isLikelyPersonName(beforeClean, true)) {
      extractedName = beforeClean;
      const lines = working.split(/\r?\n/);
      if (lines[bgCutLineIndex]) {
        lines[bgCutLineIndex] = lines[bgCutLineIndex].replace(inlineBeforeBg, ' ');
        working = lines.join('\n');
      }
    } else if (beforeClean) {
      const beforeWords = beforeClean.split(/\s+/);
      for (let count = Math.min(4, beforeWords.length); count >= 2; count--) {
        const tail = beforeWords.slice(beforeWords.length - count).join(' ');
        if (isLikelyPersonName(tail, false)) {
          extractedName = tail;
          const lines = working.split(/\r?\n/);
          if (lines[bgCutLineIndex]) {
            lines[bgCutLineIndex] = lines[bgCutLineIndex].replace(tail, ' ');
            working = lines.join('\n');
          }
          break;
        }
      }
    }

    if (!extractedName && isLikelyPersonName(afterClean, true)) {
      extractedName = afterClean;
      const lines = working.split(/\r?\n/);
      if (lines[bgCutLineIndex]) {
        lines[bgCutLineIndex] = lines[bgCutLineIndex].replace(inlineAfterBg, ' ');
        working = lines.join('\n');
      }
    }
  }

  // Priority E: Leading name before separator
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
  const didExtractAny = Boolean(extractedBg || extractedName);

  return {
    subscriberName: extractedName,
    bg: extractedBg,
    remainingNotes,
    didExtractAny,
  };
}
