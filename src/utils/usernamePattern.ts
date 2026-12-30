/**
 * Shared dynamic username extractor for smart paste in Dispatch & Activations.
 * Builds safe (no-lookbehind) regex matchers from a manager-configured example
 * such as "bg-11-11-11@hr", "fd_12345@net", "st-1234", "usr1020", or "123456".
 */

const DIGIT_CLASS = '[0-9٠-٩۰-۹]';

function toAsciiDigits(str: string): string {
  return str
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isTokenBoundaryChar(ch: string | undefined): boolean {
  if (!ch) return true;
  return !/[a-zA-Z0-9٠-٩۰-۹_\-\.@\u0621-\u064a]/.test(ch);
}

/**
 * Normalizes a matched username token: converts Arabic/Persian digits to ASCII
 * and strips internal spaces inserted around separators.
 */
function normalizeMatchedUsername(raw: string): string {
  return toAsciiDigits(raw)
    .replace(/\s+/g, '')
    .replace(/^[:：\-–—|,،/\\•*()"'«»]+|[:：\-–—|,،/\\•*()"'«»]+$/g, '')
    .trim();
}

/**
 * Builds a regex source string that matches the structural shape of a given part
 * (letters, digit runs, and separators).
 */
function buildPartShapePattern(
  part: string,
  options: { strictLetters: boolean; flexibleDigitLength: boolean }
): string {
  const ascii = toAsciiDigits(part).trim();
  const tokens = ascii.match(/[a-zA-Z]+|[\u0621-\u064a]+|[0-9]+|[-_.]/g) || [];
  let out = '';

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (/^[0-9]+$/.test(tok)) {
      if (options.flexibleDigitLength) {
        out += `${DIGIT_CLASS}+`;
      } else {
        const minLen = Math.max(1, tok.length - 1);
        const maxLen = tok.length + 3;
        out += `${DIGIT_CLASS}{${minLen},${maxLen}}`;
      }
    } else if (/^[a-zA-Z]+$/.test(tok)) {
      if (options.strictLetters) {
        out += escapeRegExp(tok);
      } else {
        const len = tok.length;
        const minLen = Math.max(1, len === 1 ? 1 : 2);
        out += `[a-zA-Z]{${minLen},${Math.max(len + 4, 12)}}`;
      }
    } else if (/^[\u0621-\u064a]+$/.test(tok)) {
      out += options.strictLetters ? escapeRegExp(tok) : `[\\u0621-\\u064a]+`;
    } else if (tok === '-' || tok === '_' || tok === '.') {
      out += `\\s*${escapeRegExp(tok)}\\s*`;
    }
  }

  return out;
}

/**
 * Finds the first match of `pattern` in `text` whose surrounding characters
 * are valid token boundaries (avoids ES2018 lookbehind so older iOS Safari works).
 */
function findBoundaryMatch(
  text: string,
  re: RegExp,
  options?: { allowNumericOnly?: boolean; skipIfLooksLikePhone?: boolean }
): { start: number; end: number; value: string; fullStart: number; fullEnd: number } | null {
  const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
  const globalRe = new RegExp(re.source, flags);
  let m: RegExpExecArray | null;

  while ((m = globalRe.exec(text)) !== null) {
    const fullMatch = m[0];
    if (!fullMatch) {
      globalRe.lastIndex += 1;
      continue;
    }

    const labelPart = m[1] || '';
    const candidateRaw = m[2] ?? fullMatch;
    const candidateStart = m.index + labelPart.length;
    const candidateEnd = candidateStart + candidateRaw.length;
    const beforeChar = candidateStart > 0 ? text[candidateStart - 1] : undefined;
    const afterChar = candidateEnd < text.length ? text[candidateEnd] : undefined;

    // If there is no explicit label, require valid token boundaries
    if (!labelPart.trim() && (!isTokenBoundaryChar(beforeChar) || !isTokenBoundaryChar(afterChar))) {
      continue;
    }

    const value = normalizeMatchedUsername(candidateRaw);
    if (value.length < 3) continue;

    // Skip obvious email providers if matching generic @ tokens without a custom example
    if (/@(?:gmail|yahoo|hotmail|outlook|icloud|live)\./i.test(value)) {
      continue;
    }

    // Avoid swallowing Iraqi mobile phone numbers when pattern is numeric-only
    const digitsOnly = value.replace(/[^\d]/g, '');
    if (options?.skipIfLooksLikePhone && digitsOnly.length === value.length) {
      if (
        (digitsOnly.startsWith('07') && digitsOnly.length >= 10 && digitsOnly.length <= 11) ||
        (digitsOnly.startsWith('9647') && digitsOnly.length >= 12 && digitsOnly.length <= 13) ||
        (digitsOnly.startsWith('7') && digitsOnly.length === 10)
      ) {
        continue;
      }
    }

    if (!options?.allowNumericOnly && digitsOnly.length === value.length) {
      continue;
    }

    return {
      start: candidateStart,
      end: candidateEnd,
      value,
      fullStart: m.index,
      fullEnd: m.index + fullMatch.length,
    };
  }

  return null;
}

const USERNAME_LABEL_SOURCE =
  '(?:(?:اسم\\s+المستخدم|اليوزر|يوزر|الحساب|user(?:\\s*name)?|account|id|bg\\s*code|البي\\s*جي|بي\\s*جي|bg)\\s*[:：\\-–—]*\\s*)';

/**
 * Extracts a subscriber username from free text using:
 * 1) Explicit company example (if configured by manager)
 * 2) Explicit Arabic/English label (يوزر:, user:, bg:, ...)
 * 3) Standard ISP account formats containing "@"
 */
export function extractUsernameFromText(
  text: string,
  usernameExample?: string | null,
  options?: { allowNumericFallback?: boolean }
): { value: string; fullStart: number; fullEnd: number } | null {
  const cleanExample = (usernameExample || '').trim();

  // 1. Explicit manager-configured example match (highest priority when set)
  if (cleanExample.length >= 2) {
    const asciiEx = toAsciiDigits(cleanExample);
    const hasAt = asciiEx.includes('@');

    if (hasAt) {
      const atIdx = asciiEx.indexOf('@');
      const localPart = asciiEx.slice(0, atIdx).trim();
      const domainPart = asciiEx.slice(atIdx + 1).trim();

      const localStrict = buildPartShapePattern(localPart, {
        strictLetters: true,
        flexibleDigitLength: true,
      });
      const localLoose = buildPartShapePattern(localPart, {
        strictLetters: false,
        flexibleDigitLength: true,
      });
      const domainStrict = domainPart
        ? escapeRegExp(domainPart)
        : '[a-zA-Z0-9._-]+';

      // Exact prefix + exact domain (e.g. bg-11-11-11@hr -> matches bg-45-9-100@hr)
      if (localStrict) {
        const re1 = new RegExp(
          `(${USERNAME_LABEL_SOURCE}?)(${localStrict}\\s*@\\s*${domainStrict})`,
          'gi'
        );
        const m1 = findBoundaryMatch(text, re1, { allowNumericOnly: true });
        if (m1) return { value: m1.value, fullStart: m1.fullStart, fullEnd: m1.fullEnd };

        // Exact prefix + any domain (e.g. bg-45-9-100@net)
        const re2 = new RegExp(
          `(${USERNAME_LABEL_SOURCE}?)(${localStrict}\\s*@\\s*[a-zA-Z0-9._-]+)`,
          'gi'
        );
        const m2 = findBoundaryMatch(text, re2, { allowNumericOnly: true });
        if (m2) return { value: m2.value, fullStart: m2.fullStart, fullEnd: m2.fullEnd };
      }

      // Same structural shape + exact domain (e.g. xx-11-11-11@hr)
      if (localLoose) {
        const re3 = new RegExp(
          `(${USERNAME_LABEL_SOURCE}?)(${localLoose}\\s*@\\s*${domainStrict})`,
          'gi'
        );
        const m3 = findBoundaryMatch(text, re3, { allowNumericOnly: true });
        if (m3) return { value: m3.value, fullStart: m3.fullStart, fullEnd: m3.fullEnd };
      }
    } else {
      // Non-@ example (e.g. fd-11-22-33, ab_1234, u12345, ali.hasan, 123456)
      const isNumericOnly = /^[0-9]+$/.test(asciiEx);

      if (isNumericOnly) {
        if (options?.allowNumericFallback !== false && asciiEx.length >= 4) {
          const minLen = Math.max(3, asciiEx.length - 1);
          const maxLen = Math.max(asciiEx.length + 3, 9);
          // Match labeled first
          const labeledNumRe = new RegExp(
            `(${USERNAME_LABEL_SOURCE})(${DIGIT_CLASS}{${minLen},${maxLen}})`,
            'gi'
          );
          const mLabel = findBoundaryMatch(text, labeledNumRe, {
            allowNumericOnly: true,
            skipIfLooksLikePhone: true,
          });
          if (mLabel) return { value: mLabel.value, fullStart: mLabel.fullStart, fullEnd: mLabel.fullEnd };

          // Match standalone numeric ID not resembling an Iraqi mobile number
          const plainNumRe = new RegExp(`()(${DIGIT_CLASS}{${minLen},${maxLen}})`, 'g');
          const mPlain = findBoundaryMatch(text, plainNumRe, {
            allowNumericOnly: true,
            skipIfLooksLikePhone: true,
          });
          if (mPlain) return { value: mPlain.value, fullStart: mPlain.fullStart, fullEnd: mPlain.fullEnd };
        }
      } else {
        const strictShape = buildPartShapePattern(asciiEx, {
          strictLetters: true,
          flexibleDigitLength: true,
        });
        const looseShape = buildPartShapePattern(asciiEx, {
          strictLetters: false,
          flexibleDigitLength: true,
        });
        const hasDigit = /[0-9]/.test(asciiEx);
        const hasSep = /[-_.]/.test(asciiEx);

        if (strictShape) {
          const reStrict = new RegExp(`(${USERNAME_LABEL_SOURCE}?)(${strictShape})`, 'gi');
          const mStrict = findBoundaryMatch(text, reStrict, {
            allowNumericOnly: false,
            skipIfLooksLikePhone: true,
          });
          if (mStrict) {
            return { value: mStrict.value, fullStart: mStrict.fullStart, fullEnd: mStrict.fullEnd };
          }
        }

        // Only allow loose structural matching when example has digits or separators
        // so normal Arabic words are never accidentally treated as usernames.
        if (looseShape && (hasDigit || hasSep)) {
          const reLoose = new RegExp(`(${USERNAME_LABEL_SOURCE}?)(${looseShape})`, 'gi');
          const mLoose = findBoundaryMatch(text, reLoose, {
            allowNumericOnly: false,
            skipIfLooksLikePhone: true,
          });
          if (mLoose) {
            return { value: mLoose.value, fullStart: mLoose.fullStart, fullEnd: mLoose.fullEnd };
          }
        }
      }
    }
  }

  // 2. Built-in @ formats first (so prefixes like "bg-10-20-30@hr" or "user-12@net" are NEVER stripped as labels)
  const bgPriorityRe = new RegExp(
    `(${USERNAME_LABEL_SOURCE}?)(bg[-_a-zA-Z0-9٠-٩۰-۹.]+@[a-zA-Z0-9._-]+)`,
    'gi'
  );
  const mBg = findBoundaryMatch(text, bgPriorityRe, { allowNumericOnly: true });
  if (mBg) return { value: mBg.value, fullStart: mBg.fullStart, fullEnd: mBg.fullEnd };

  const bgSpacedRe = new RegExp(
    `(${USERNAME_LABEL_SOURCE}?)(bg\\s*[-_]?\\s*${DIGIT_CLASS}+(?:\\s*[-_.]\\s*${DIGIT_CLASS}+)+\\s*@\\s*[a-zA-Z0-9._-]+)`,
    'gi'
  );
  const mBgSpaced = findBoundaryMatch(text, bgSpacedRe, { allowNumericOnly: true });
  if (mBgSpaced) {
    return { value: mBgSpaced.value, fullStart: mBgSpaced.fullStart, fullEnd: mBgSpaced.fullEnd };
  }

  // Generic ISP account with @ (also allows digits-first like 11-22-33@hr or 12345@isp)
  const genericAtRe = new RegExp(
    `(${USERNAME_LABEL_SOURCE}?)([a-zA-Z0-9٠-٩۰-۹][a-zA-Z0-9٠-٩۰-۹._-]{1,}@[a-zA-Z0-9._-]+)`,
    'gi'
  );
  const mAt = findBoundaryMatch(text, genericAtRe, { allowNumericOnly: true });
  if (mAt) return { value: mAt.value, fullStart: mAt.fullStart, fullEnd: mAt.fullEnd };

  // 3. Explicit label match for non-@ usernames (requires colon OR spaced dash so "bg-123" keeps its prefix)
  const requiredLabelRe =
    /((?:اسم\s+المستخدم|اليوزر|يوزر|الحساب|user(?:\s*name)?|account|id|bg\s*code|البي\s*جي|بي\s*جي|bg)(?:\s*[:：]\s*|\s+[\-–—]\s*))([a-zA-Z0-9٠-٩۰-۹][a-zA-Z0-9٠-٩۰-۹._@-]{2,})/gi;
  const mLabeled = findBoundaryMatch(text, requiredLabelRe, {
    allowNumericOnly: true,
    skipIfLooksLikePhone: true,
  });
  if (mLabeled) return { value: mLabeled.value, fullStart: mLabeled.fullStart, fullEnd: mLabeled.fullEnd };

  return null;
}

/**
 * Quick test helper to check whether pasted text likely contains a username
 * matching either the company example, common ISP @ formats, or explicit labels.
 */
export function mightContainUsername(text: string, usernameExample?: string | null): boolean {
  if (!text) return false;
  if (text.includes('@')) return true;
  if (/(?:اليوزر|يوزر|user(?:name)?|bg|حساب)/i.test(text)) return true;
  if (/bg[-_\s]*[0-9٠-٩۰-۹]/i.test(text)) return true;
  if (usernameExample && usernameExample.trim().length >= 2) {
    return Boolean(extractUsernameFromText(text, usernameExample, { allowNumericFallback: true }));
  }
  return false;
}
