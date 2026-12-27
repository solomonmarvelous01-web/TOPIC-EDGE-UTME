const PLACEHOLDER_PATTERNS: RegExp[] = [
  /review and add explanation/i,
  /explanation pending/i,
  /pending explanation/i,
  /see (?:the )?(?:verified )?answer key/i,
  /imported from pdf/i,
  /write a short,?\s*clear/i,
  /^no explanation/i,
  /^pending\b/i,
  /^correct (?:answer|option) is [abcd]\b.*(?:review|edit|anytime)/i,
  /^correct (?:answer|option) is [abcd]\.?$/i,
  /^n\/?a$/i,
  /^none$/i,
  /^tbd$/i,
  /^todo$/i,
  /^-+$/,
];

/**
 * Returns true when a CBT question's explanation is empty, too short to be
 * useful, or still holds an import placeholder.
 */
export function isPlaceholderExplanation(text?: string | null): boolean {
  const cleaned = String(text ?? '').trim();
  if (cleaned.length < 8) return true;
  return PLACEHOLDER_PATTERNS.some((re) => re.test(cleaned));
}

const HIDDEN_SOURCE_REF_PATTERNS: RegExp[] = [
  /^pdf\s*\/?\s*text(\s+import)?$/i,
  /^pdf\s+import$/i,
  /^text\s+import$/i,
  /^bulk\s+import$/i,
  /^original\s+practice\s+item$/i,
  /^admin\s+entry$/i,
  /^pending\s+verification\s+note$/i,
  /^ai-generated\b/i,
];

/**
 * Strips generic internal import labels (like "PDF / Text import") so students
 * only see real exam references (e.g., "1990 · No. 14" or "JAMB 2018").
 */
export function getPublicSourceReference(ref?: string | null): string | null {
  const cleaned = String(ref ?? '').trim();
  if (!cleaned) return null;
  if (HIDDEN_SOURCE_REF_PATTERNS.some((re) => re.test(cleaned))) return null;
  return cleaned;
}
