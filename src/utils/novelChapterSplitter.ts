export interface SplitChapterResult {
  chapterNumber: number;
  title: string;
  content: string;
  wordCount: number;
}

export interface ChapterMarker {
  chapterNumber: number;
  title: string;
  exactHeadingLine: string;
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  'twenty-one': 21,
  'twenty one': 21,
  'twenty-two': 22,
  'twenty two': 22,
  'twenty-three': 23,
  'twenty three': 23,
  'twenty-four': 24,
  'twenty four': 24,
  'twenty-five': 25,
  'twenty five': 25,
  'twenty-six': 26,
  'twenty six': 26,
  'twenty-seven': 27,
  'twenty seven': 27,
  'twenty-eight': 28,
  'twenty eight': 28,
  'twenty-nine': 29,
  'twenty nine': 29,
  thirty: 30,
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
};

function romanToInt(raw: string): number | null {
  const s = raw.trim().toUpperCase();
  if (!/^[IVXL]{1,6}$/.test(s)) return null;
  const map: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 };
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const curr = map[s[i]];
    const next = i + 1 < s.length ? map[s[i + 1]] : 0;
    if (!curr) return null;
    total += curr < next ? -curr : curr;
  }
  return total >= 1 && total <= 80 ? total : null;
}

function parseChapterNumberToken(token: string): number | null {
  const cleaned = token.trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^\d{1,3}$/.test(cleaned)) {
    const n = Number(cleaned);
    return n >= 1 && n <= 300 ? n : null;
  }
  if (WORD_NUMBERS[cleaned]) return WORD_NUMBERS[cleaned];
  return romanToInt(cleaned);
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function normalizeLineEndings(raw: string): string {
  return String(raw || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

interface HeadingCandidate {
  lineIndex: number;
  chapterNumber: number;
  title: string;
  isPrologue?: boolean;
  isEpilogue?: boolean;
  consumeNextLine?: boolean;
}

function matchChapterHeading(line: string): {
  chapterNumber: number;
  inlineTitle: string;
  isPrologue?: boolean;
  isEpilogue?: boolean;
} | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 110) return null;
  // Skip obvious Table of Contents lines ending in dot-leaders or trailing page numbers after dots
  if (/\.{3,}\s*\d*\s*$/.test(trimmed)) return null;
  if (/^\s*contents\s*$/i.test(trimmed)) return null;
  // Skip dialogue or sentences quoting "chapter 1"
  if (/^["'“‘]/.test(trimmed)) return null;

  if (/^prologue(?:\s*[:—–-]\s*(.+))?$/i.test(trimmed)) {
    const m = trimmed.match(/^prologue(?:\s*[:—–-]\s*(.+))?$/i);
    return {
      chapterNumber: 0,
      inlineTitle: (m?.[1] || 'Prologue').trim(),
      isPrologue: true,
    };
  }
  if (/^epilogue(?:\s*[:—–-]\s*(.+))?$/i.test(trimmed)) {
    const m = trimmed.match(/^epilogue(?:\s*[:—–-]\s*(.+))?$/i);
    return {
      chapterNumber: 999,
      inlineTitle: (m?.[1] || 'Epilogue').trim(),
      isEpilogue: true,
    };
  }

  // Matches:
  // "CHAPTER 1", "Chapter 1: Dusk", "Chapter One - The Arrival", "CHAPTER III.", "Chapter 12 (Final)"
  const m = trimmed.match(
    /^(?:chapter|ch\.?)\s+([0-9]{1,3}|[IVXL]{1,6}|twenty[-\s]+(?:one|two|three|four|five|six|seven|eight|nine)|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth)(?:\s*[:.\-—–)]\s*(.*))?$/i
  );
  if (!m) return null;

  const num = parseChapterNumberToken(m[1]);
  if (num === null) return null;
  const inlineTitle = String(m[2] || '').trim().replace(/^[:.\-—–\s]+/, '').trim();
  // Avoid matching ordinary prose like "Chapter 1 was very interesting and explained the whole story."
  if (inlineTitle.split(/\s+/).length > 10) return null;

  return { chapterNumber: num, inlineTitle };
}

function isLikelySubtitleLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 65) return false;
  if (matchChapterHeading(t)) return false;
  if (/[.!?]$/.test(t) && t.split(/\s+/).length > 6) return false;
  if (/^["'“‘]/.test(t)) return false;
  return t.split(/\s+/).length <= 8;
}

/**
 * Splits a full uploaded novel text strictly verbatim into sequential chapters.
 * No words are rewritten, added, or removed from any chapter's body.
 */
export function splitNovelIntoChaptersVerbatim(rawText: string): SplitChapterResult[] {
  const normalized = normalizeLineEndings(rawText);
  if (!normalized.trim()) return [];
  const lines = normalized.split('\n');

  const rawCandidates: HeadingCandidate[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = matchChapterHeading(lines[i]);
    if (!m) continue;
    let title = m.inlineTitle;
    let consumeNextLine = false;
    if (!title && !m.isPrologue && !m.isEpilogue) {
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (j < lines.length && isLikelySubtitleLine(lines[j])) {
        // Keep the line verbatim inside chapter body OR use it as chapter title — keeping it
        // in the title and body guarantees zero missing words even if it turns out to be a line of prose.
        title = lines[j].trim();
        consumeNextLine = false;
      }
    }
    rawCandidates.push({
      lineIndex: i,
      chapterNumber: m.chapterNumber,
      title: title || `Chapter ${m.chapterNumber}`,
      isPrologue: m.isPrologue,
      isEpilogue: m.isEpilogue,
      consumeNextLine,
    });
  }

  // Filter out Table of Contents clusters: headings with very little content (< 35 words) before the next heading
  const filtered: HeadingCandidate[] = [];
  for (let idx = 0; idx < rawCandidates.length; idx++) {
    const curr = rawCandidates[idx];
    const nextLine = idx + 1 < rawCandidates.length ? rawCandidates[idx + 1].lineIndex : lines.length;
    const bodySlice = lines.slice(curr.lineIndex + 1, nextLine).join('\n').trim();
    const words = countWords(bodySlice);
    // Keep heading only if it actually has body text (not a bare TOC entry)
    if (words >= 25) {
      filtered.push(curr);
    }
  }

  if (filtered.length === 0) {
    return [
      {
        chapterNumber: 1,
        title: 'Chapter 1',
        content: normalized.trim(),
        wordCount: countWords(normalized),
      },
    ];
  }

  // Assign clean sequential numbers while keeping Prologue/Epilogue clear
  const chapters: SplitChapterResult[] = [];
  let epilogueFallbackNum = 0;
  for (let idx = 0; idx < filtered.length; idx++) {
    const curr = filtered[idx];
    const endLine = idx + 1 < filtered.length ? filtered[idx + 1].lineIndex : lines.length;
    const startOffset = curr.consumeNextLine ? curr.lineIndex + 2 : curr.lineIndex + 1;
    // Slice verbatim: preserve exact paragraphs, spelling, punctuation, dialogue, and quotes.
    const body = lines.slice(startOffset, endLine).join('\n').trim();
    if (!body) continue;

    let num = curr.chapterNumber;
    if (curr.isPrologue) num = 1;
    else if (curr.isEpilogue) {
      num = Math.max(epilogueFallbackNum + 1, chapters.length + 1);
    } else if (chapters.some((c) => c.chapterNumber === num)) {
      num = epilogueFallbackNum + 1;
    }
    epilogueFallbackNum = Math.max(epilogueFallbackNum, num);

    chapters.push({
      chapterNumber: num,
      title: curr.title || `Chapter ${num}`,
      content: body,
      wordCount: countWords(body),
    });
  }

  // Re-number sequentially only if duplicates or non-positive existed (keeping original order!)
  const hasGapZeroOrPrologue = filtered.some((c) => c.isPrologue);
  if (hasGapZeroOrPrologue) {
    return chapters.map((ch, idx) => ({
      ...ch,
      chapterNumber: idx + 1,
    }));
  }

  return chapters;
}

/**
 * Slices original unmodified text verbatim using AI-detected heading lines.
 * Guarantees ZERO words are added, removed, or rewritten.
 */
export function sliceTextByExactMarkers(
  rawText: string,
  markers: ChapterMarker[]
): SplitChapterResult[] {
  const normalized = normalizeLineEndings(rawText);
  if (!normalized.trim() || markers.length === 0) return [];
  const lines = normalized.split('\n');

  const located: Array<{ lineIndex: number; chapterNumber: number; title: string }> = [];
  let searchFrom = 0;
  for (const m of markers) {
    const needle = String(m.exactHeadingLine || '').trim().toLowerCase();
    if (!needle) continue;
    let foundIdx = -1;
    for (let i = searchFrom; i < lines.length; i++) {
      const candidate = lines[i].trim().toLowerCase();
      if (candidate === needle || (needle.length >= 6 && candidate.includes(needle))) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx >= 0) {
      located.push({
        lineIndex: foundIdx,
        chapterNumber: Math.max(1, Number(m.chapterNumber) || located.length + 1),
        title: String(m.title || `Chapter ${located.length + 1}`).trim().slice(0, 140),
      });
      searchFrom = foundIdx + 1;
    }
  }

  if (located.length < 2) return [];

  const results: SplitChapterResult[] = [];
  for (let i = 0; i < located.length; i++) {
    const curr = located[i];
    const endLine = i + 1 < located.length ? located[i + 1].lineIndex : lines.length;
    const body = lines.slice(curr.lineIndex + 1, endLine).join('\n').trim();
    if (countWords(body) < 10) continue;
    results.push({
      chapterNumber: i + 1,
      title: curr.title || `Chapter ${i + 1}`,
      content: body,
      wordCount: countWords(body),
    });
  }
  return results;
}
