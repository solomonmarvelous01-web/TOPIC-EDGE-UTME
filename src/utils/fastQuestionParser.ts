export interface FastParsedQuestion {
  questionNumber: number;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: string;
  answerMissing: boolean;
  explanation: string;
  year: string;
  topic: string;
}

export interface FastParseResult {
  questions: FastParsedQuestion[];
  expectedTotal: number;
  maxQuestionNumber: number;
  answerKeyCount: number;
}

/**
 * Normalizes messy PDF/Word extracted text (non-breaking spaces, form feeds,
 * ligatures, zero-width chars, smart quotes) without altering meaning.
 */
export function normalizePdfRawText(rawText: string): string {
  return String(rawText || '')
    .replace(/\uFEFF/g, '')
    .replace(/[\u200B-\u200D\u2060]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\f/g, '\n\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

/**
 * Deduplication key that includes normalized question stem + options A & B
 * so comprehension/passage questions sharing an instruction prefix never collide.
 */
export function buildQuestionDedupeKey(
  question: string,
  optA = '',
  optB = ''
): string {
  const norm = (s: string) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const qNorm = norm(question);
  const aNorm = norm(optA).slice(0, 60);
  const bNorm = norm(optB).slice(0, 60);
  if (aNorm || bNorm) {
    return `${qNorm.slice(0, 260)}||${aNorm}||${bNorm}`;
  }
  return qNorm.slice(0, 260);
}

/**
 * Detects the highest sequential question number (supports 1..2000+, not capped at 200).
 */
export function detectHighestQuestionNumber(text: string): number {
  const cleaned = normalizePdfRawText(text);
  if (!cleaned) return 0;
  const matches = cleaned.matchAll(
    /(?:^|\n)\s*(?:Q(?:uestion)?\.?\s*)?(\d{1,4})\s*[.):]\s*(?=\S)/gim
  );
  const seen = new Set<number>();
  for (const m of matches) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n >= 1 && n <= 2500) {
      // Skip likely 4-digit years like "2018." or "1999:"
      if (n >= 1970 && n <= 2035) continue;
      seen.add(n);
    }
  }
  if (seen.size < 3) return 0;
  const sorted = Array.from(seen).sort((a, b) => a - b);
  let ceiling = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - ceiling <= 20) {
      ceiling = sorted[i];
    }
  }
  return ceiling;
}

/**
 * Estimates total questions in a document even when numbering restarts per year/section
 * (e.g. 2015: 1-50, 2016: 1-50, ..., 2022: 1-50 = 400 questions).
 */
export function estimateExpectedQuestionCount(text: string): number {
  const cleaned = normalizePdfRawText(text);
  if (!cleaned) return 0;

  const lines = cleaned.split('\n');
  let headerCount = 0;
  let prevNum = 0;
  let optionARuns = 0;
  let sectionBase = 0;
  let estimatedBySequence = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Count standalone or inline option A markers as a strong cross-check
    if (/^\(?[Aa][.)]\s*\S/.test(line) || /\?\s+\(?[Aa][.)]\s*\S/.test(line)) {
      optionARuns += 1;
    }

    const qm = line.match(
      /^(?:Q(?:uestion)?\.?\s*)?(\d{1,4})\s*(?:[.)]:?|:|-)\s*(?=[A-Za-z"'(\[])/i
    );
    if (!qm) continue;
    const num = Number(qm[1]);
    if (!Number.isFinite(num) || num < 1 || num > 2500) continue;
    if (num >= 1970 && num <= 2035) continue;

    // Reject obvious decimal/currency lines like "2. 5 mg" or tiny numbered sub-steps if huge jump backwards
    if (num === 1 && prevNum >= 5) {
      sectionBase += prevNum;
      headerCount += 1;
      prevNum = num;
      estimatedBySequence = Math.max(estimatedBySequence, sectionBase + num);
      continue;
    }
    if (num > prevNum && num - prevNum <= 25) {
      headerCount += 1;
      prevNum = num;
      estimatedBySequence = Math.max(estimatedBySequence, sectionBase + num);
    } else if (prevNum === 0 && num <= 10) {
      headerCount += 1;
      prevNum = num;
      estimatedBySequence = Math.max(estimatedBySequence, num);
    }
  }

  const maxSeq = detectHighestQuestionNumber(cleaned);
  return Math.max(maxSeq, estimatedBySequence, headerCount >= 3 ? Math.min(headerCount, optionARuns || headerCount) : 0);
}

/**
 * Extracts one or more Answer Key sections from a paper and removes pure key blocks
 * from the body so they do not masquerade as questions.
 */
function extractAnswerKeys(text: string): {
  body: string;
  keyMap: Map<number, string>;
  sectionKeys: Array<Map<number, string>>;
} {
  const keyMap = new Map<number, string>();
  const sectionKeys: Array<Map<number, string>> = [];

  // Match heading like "Answer Key", "ANSWERS", "Marking Scheme", "Answers to Questions"
  const headingRegex =
    /(?:^|\n)\s*(?:#+\s*)?(?:answer\s+keys?|correct\s+answers?|marking\s+scheme|answers?\s+to\s+[^\n]{1,40}|answers?)\s*[:=-]?\s*(?:\n|$)/gi;

  const matches = Array.from(text.matchAll(headingRegex));
  if (matches.length === 0) {
    return { body: text, keyMap, sectionKeys };
  }

  // Only treat as an answer key section if the block immediately after contains >= 3 "N. A" / "N-B" / "NA" pairs
  const validRanges: Array<{ start: number; end: number }> = [];

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const startIdx = m.index ?? 0;
    const contentStart = startIdx + m[0].length;
    const nextMatchStart =
      i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
    const candidate = text.slice(contentStart, Math.min(nextMatchStart, startIdx + 25_000));

    // Stop key block early if a new full question stem appears with options
    const nextQuestionStart = candidate.search(
      /\n\s*(?:Topic\s*[:=-]|Q(?:uestion)?\s*1[.):]\s+[A-Z]|(?:\d{4}\s+)?(?:JAMB|UTME|WAEC|NECO)\b[^\n]{0,30}\n\s*1[.)])/i
    );
    const keySlice = nextQuestionStart >= 0 ? candidate.slice(0, nextQuestionStart) : candidate;

    const pairs: Array<[number, string]> = [];
    const pairMatches = keySlice.matchAll(
      /(?:^|[\s,;|])(\d{1,4})\s*(?:[.):=-]|\s)\s*\(?([A-Da-d])\)?(?=$|[\s,;|.])/gm
    );
    for (const pm of pairMatches) {
      const n = Number(pm[1]);
      if (Number.isFinite(n) && n >= 1 && n <= 2500) {
        pairs.push([n, pm[2].toUpperCase()]);
      }
    }

    // Also detect ultra-compact pairs like "1A 2B 3C 4D"
    if (pairs.length < 3) {
      const compactMatches = keySlice.matchAll(/(?:^|[\s,;|])(\d{1,4})([A-Da-d])(?=$|[\s,;|])/gm);
      for (const cm of compactMatches) {
        const n = Number(cm[1]);
        if (Number.isFinite(n) && n >= 1 && n <= 2500) {
          pairs.push([n, cm[2].toUpperCase()]);
        }
      }
    }

    if (pairs.length >= 3) {
      const localMap = new Map<number, string>();
      for (const [n, ans] of pairs) {
        localMap.set(n, ans);
        if (!keyMap.has(n)) keyMap.set(n, ans);
      }
      sectionKeys.push(localMap);
      validRanges.push({
        start: startIdx,
        end: contentStart + (nextQuestionStart >= 0 ? nextQuestionStart : keySlice.length),
      });
    }
  }

  if (validRanges.length === 0) {
    return { body: text, keyMap, sectionKeys };
  }

  // Strip validated answer-key blocks from main body
  let body = '';
  let cursor = 0;
  for (const r of validRanges) {
    if (r.start > cursor) {
      body += text.slice(cursor, r.start) + '\n';
    }
    cursor = Math.max(cursor, r.end);
  }
  if (cursor < text.length) {
    body += text.slice(cursor);
  }

  return { body, keyMap, sectionKeys };
}

/**
 * Splits inline options (including inline A. after a question stem/question mark)
 * onto separate lines so messy PDFs parse cleanly at full speed.
 */
function preprocessLines(body: string): string[] {
  const preJoined = body
    // Join standalone option markers like "A.\nHeart" -> "A. Heart" (common in unpdf table/column extraction)
    .replace(/(^|\n)[ \t]*(\(?[A-Ea-e][.)])[ \t]*\n+[ \t]*([^\n]+)/g, '$1$2 $3')
    // Join standalone question numbers like "12.\nWhich cell..." -> "12. Which cell..."
    .replace(/(^|\n)[ \t]*((?:Q(?:uestion)?\.?\s*)?\d{1,4}[.)])[ \t]*\n+[ \t]*([^\n]+)/gi, '$1$2 $3');

  const expanded = preJoined
    // Break inline Answer / Explanation labels onto their own line
    .replace(
      /[ \t]+((?:Correct\s+Answer|Answer|Ans\.?|Key)\s*[:=-]\s*\(?[A-Da-d]\)?)/gi,
      '\n$1'
    )
    .replace(/[ \t]+((?:Explanation|Solution|Reason|Hint)\s*[:=-])/gi, '\n$1')
    // Break inline option A when preceded by '?', ':', '___', or >= 2 spaces
    .replace(/([?:]|_{2,}|[ \t]{2,})[ \t]*(\(?[Aa][.)]\s*[^\n])/g, '$1\n$2')
    // Break inline options B, C, D, E onto separate lines
    .replace(/[ \t]+(\(?[B-Eb-e][.)]\s*)/g, '\n$1')
    // Break inline numbered questions jammed on one line after previous option/answer (e.g. "...Kidney 2. Which...")
    .replace(
      /([.?!)\]"'])\s+((?:Q(?:uestion)?\.?\s*)?\d{1,4}\s*[.)]\s+[A-Z"'])/g,
      (full, punct, nextQ) => {
        // Avoid splitting "e.g. 2. mg" — require punctuation followed by plausible question marker
        if (/\b(?:e\.g|i\.e|vs|no|fig|vol|ch|p|pp)$/i.test(full.slice(0, -nextQ.length))) {
          return full;
        }
        return `${punct}\n${nextQ}`;
      }
    );

  return expanded.split('\n').map((l) => l.trim());
}

/**
 * Ultra-fast, fault-tolerant local parser for JAMB / WAEC / NECO / TopicEdge PDFs & text.
 * Handles 200-500+ questions in < 20ms with zero network calls or AI output truncation.
 */
export function parsePlainQuestionsFastDetailed(rawText: string): FastParseResult {
  const cleaned = normalizePdfRawText(rawText);
  if (!cleaned || cleaned.trim().length < 25) {
    return { questions: [], expectedTotal: 0, maxQuestionNumber: 0, answerKeyCount: 0 };
  }

  const { body, keyMap } = extractAnswerKeys(cleaned);
  const lines = preprocessLines(body);
  const maxQuestionNumber = detectHighestQuestionNumber(body);
  const expectedFromText = estimateExpectedQuestionCount(body);

  type Block = {
    num: number;
    textLines: string[];
    opts: Record<string, string>;
    ans: string;
    expLines: string[];
    year: string;
    topic: string;
    section: 'q' | 'opt' | 'exp';
    activeOpt: string;
  };

  const out: FastParsedQuestion[] = [];
  let activeTopic = '';
  let activeYear = '';
  let cur: Block | null = null;
  let lastSeenRawNum = 0;
  let sectionOffset = 0;

  const isAnswerOptionLetter = (k: string) =>
    k === 'A' || k === 'B' || k === 'C' || k === 'D';

  const flush = () => {
    if (!cur) return;
    let stem = cur.textLines.join(' ').replace(/\s+/g, ' ').trim();
    let a = (cur.opts.A || '').replace(/\s+/g, ' ').trim();
    let b = (cur.opts.B || '').replace(/\s+/g, ' ').trim();
    let c = (cur.opts.C || '').replace(/\s+/g, ' ').trim();
    let d = (cur.opts.D || '').replace(/\s+/g, ' ').trim();

    // Last-resort inline recovery if options A-D stayed jammed inside the stem
    if ((!a || !b || !c || !d) && stem.length > 15) {
      const inlineMatch = stem.match(
        /^(.*?)\s+\(?[Aa][.)]\s*(.+?)\s+\(?[Bb][.)]\s*(.+?)\s+\(?[Cc][.)]\s*(.+?)\s+\(?[Dd][.)]\s*(.+?)(?:\s+\(?[Ee][.)]\s*.+)?$/
      );
      if (inlineMatch) {
        stem = inlineMatch[1].trim();
        a = a || inlineMatch[2].trim();
        b = b || inlineMatch[3].trim();
        c = c || inlineMatch[4].trim();
        d = d || inlineMatch[5].trim();
      }
    }

    // Also recover if D absorbed a trailing "Answer: B" or "(E) ..."
    if (d) {
      const tailAns = d.match(/\s+(?:ans(?:wer)?|correct)\s*[:=-]\s*\(?([A-Da-d])\)?\.?\s*$/i);
      if (tailAns) {
        if (!cur.ans) cur.ans = tailAns[1].toUpperCase();
        d = d.slice(0, tailAns.index).trim();
      }
      d = d.replace(/\s+\(?[Ee][.)]\s+.*$/, '').trim();
    }

    if (stem.length > 3 && a && b && c && d) {
      const rawLookupNum = cur.num > sectionOffset ? cur.num - sectionOffset : cur.num;
      const keyedAns =
        cur.ans || keyMap.get(cur.num) || keyMap.get(rawLookupNum) || '';
      const finalAns = ['A', 'B', 'C', 'D'].includes(keyedAns) ? keyedAns : 'A';
      const exp = cur.expLines.join(' ').replace(/\s+/g, ' ').trim();
      out.push({
        questionNumber: out.length + 1,
        question: stem,
        option_a: a,
        option_b: b,
        option_c: c,
        option_d: d,
        correct_answer: finalAns,
        answerMissing: !keyedAns,
        explanation:
          exp || `Correct answer is ${finalAns}. Review or edit this explanation anytime.`,
        year: cur.year || activeYear,
        topic: cur.topic || activeTopic,
      });
    }
    cur = null;
  };

  for (const line of lines) {
    if (!line) continue;
    // Skip typical PDF headers/footers/watermarks
    if (
      /^(?:page\s+\d+(?:\s+of\s+\d+)?|\d+\s*\/\s*\d+|topicedge\s+utme.*|www\.[a-z0-9.-]+|https?:\/\/\S+|all\s+rights\s+reserved.*)$/i.test(
        line
      )
    ) {
      continue;
    }

    // Topic heading
    const topicMatch = line.match(/^(?:#+\s*)?topic\s*[:=-]\s*(.+)$/i);
    if (topicMatch) {
      flush();
      activeTopic = topicMatch[1].trim();
      continue;
    }

    // Year section banner (e.g. "2019 JAMB BIOLOGY PAST QUESTIONS" or "JAMB 2020 UTME")
    const yearBanner = line.match(
      /^(?:(?:jamb|utme|waec|neco)\s+)?((?:19[7-9]\d|20[0-3]\d))(?:\s+(?:jamb|utme|waec|neco|past|questions?|biology|chemistry|physics|english|mathematics|use\s+of\s+english|paper|section).*)$/i
    );
    if (yearBanner && line.length <= 90 && !/[?]/.test(line)) {
      if (!cur || (cur.opts.A && cur.opts.B && cur.opts.C && cur.opts.D)) {
        flush();
        activeYear = yearBanner[1];
        continue;
      }
    }

    // Explicit Answer line
    const ansMatch = line.match(
      /^(?:correct\s+answer|correct|answer|ans\.?|key)\s*[:=-]\s*\(?([A-Da-d])\)?\b/i
    );
    if (ansMatch && cur) {
      cur.ans = ansMatch[1].toUpperCase();
      cur.section = 'q';
      cur.activeOpt = '';
      // Preserve inline explanation on same line if present
      const tail = line
        .replace(
          /^(?:correct\s+answer|correct|answer|ans\.?|key)\s*[:=-]\s*\(?([A-Da-d])\)?\b[\s.,;:-]*/i,
          ''
        )
        .trim();
      const expInline = tail.match(/^(?:explanation|solution|reason|hint)\s*[:=-]\s*(.+)$/i);
      if (expInline) {
        cur.expLines.push(expInline[1].trim());
        cur.section = 'exp';
      }
      continue;
    }

    // Explicit Explanation line
    const expMatch = line.match(/^(?:explanation|solution|reason|note|hint)\s*[:=-]\s*(.*)$/i);
    if (expMatch && cur) {
      cur.section = 'exp';
      cur.activeOpt = '';
      if (expMatch[1].trim()) cur.expLines.push(expMatch[1].trim());
      continue;
    }

    // Option line: A. / A) / (A) / a. / a) / A.text / E. (ignored safely)
    const optMatch = line.match(/^\(?([A-Ea-e])[.)]\s*(.+)$/);
    if (optMatch && cur) {
      const k = optMatch[1].toUpperCase();
      const val = optMatch[2].trim();
      // Guard against false match like "A. cell..." inside a question stem only when it looks like a sentence starting mid-explanation without A first
      if (k === 'E') {
        // Ignore 5th option E cleanly so it doesn't append into option D
        cur.section = 'exp';
        cur.activeOpt = '';
        continue;
      }
      // Allow starting options with A, or B/C/D when previous option exists (or if A was parsed earlier)
      const validProgression =
        (k === 'A' && cur.section !== 'exp') ||
        (k === 'B' && Boolean(cur.opts.A)) ||
        (k === 'C' && (Boolean(cur.opts.B) || Boolean(cur.opts.A))) ||
        (k === 'D' && (Boolean(cur.opts.C) || Boolean(cur.opts.B)));

      if (isAnswerOptionLetter(k) && validProgression && val.length > 0) {
        // Check if this single line is actually an inline A-D group like "A. 1 B. 2 C. 3 D. 4"
        cur.opts[k] = val;
        cur.section = 'opt';
        cur.activeOpt = k;
        continue;
      }
    }

    // Question marker: "1. ...", "1) ...", "Q1. ...", "Question 1: ...", "361. ...", "1.Which..."
    const qMatch = line.match(
      /^(?:Q(?:uestion)?\.?\s*)?(\d{1,4})\s*(?:[.)]:?|:|-)\s*(.+)$/i
    );
    if (qMatch) {
      const rawNum = Number(qMatch[1]);
      const rest = qMatch[2].trim();
      const hasPunctSpace = /^(?:Q(?:uestion)?\.?\s*)?\d{1,4}\s*[.):-]\s+/i.test(line);
      const startsWithCapitalOrQuote = /^[A-Z"'(\[__]/.test(rest);
      const isYear = rawNum >= 1970 && rawNum <= 2035;

      // Avoid breaking decimals ("3.14 is ...") or tiny list numbers inside an incomplete stem/explanation
      if (
        !isYear &&
        rawNum >= 1 &&
        rawNum <= 2500 &&
        (hasPunctSpace || startsWithCapitalOrQuote) &&
        rest.length >= 2
      ) {
        const curHasAllOpts =
          cur && Boolean(cur.opts.A && cur.opts.B && cur.opts.C && cur.opts.D);
        // Inside an explanation or unfinished question stem, skip stray "1. ..." unless it looks like the next question
        if (cur && !curHasAllOpts && cur.section === 'q' && rawNum !== lastSeenRawNum + 1) {
          cur.textLines.push(line);
          continue;
        }
        if (cur && cur.section === 'exp' && rawNum < lastSeenRawNum && rawNum !== 1) {
          cur.expLines.push(line);
          continue;
        }

        // Detect numbering reset across multi-year compilations (e.g. 50 -> 1)
        if (rawNum === 1 && lastSeenRawNum >= 5) {
          sectionOffset += lastSeenRawNum;
        }
        lastSeenRawNum = rawNum;

        flush();
        const yrMatch = rest.match(
          /(?:\[|\(|\b(?:JAMB|UTME|WAEC|NECO)\s+)((?:19[7-9]\d|20[0-3]\d))/i
        );
        cur = {
          num: sectionOffset + rawNum,
          textLines: [rest],
          opts: {},
          ans: '',
          expLines: [],
          year: yrMatch ? yrMatch[1] : activeYear,
          topic: activeTopic,
          section: 'q',
          activeOpt: '',
        };
        continue;
      }
    }

    if (cur) {
      if (cur.section === 'exp') {
        cur.expLines.push(line);
      } else if (cur.section === 'opt' && cur.activeOpt) {
        cur.opts[cur.activeOpt] = `${cur.opts[cur.activeOpt] || ''} ${line}`.trim();
      } else {
        cur.textLines.push(line);
      }
    }
  }

  flush();

  return {
    questions: out,
    expectedTotal: Math.max(expectedFromText, maxQuestionNumber, out.length),
    maxQuestionNumber,
    answerKeyCount: keyMap.size,
  };
}

/**
 * Convenience wrapper returning just the parsed questions array.
 */
export function parsePlainQuestionsFast(rawText: string): FastParsedQuestion[] {
  return parsePlainQuestionsFastDetailed(rawText).questions;
}

/**
 * Splits a huge document into compact chunks (~4,800 chars, ~10-18 questions each)
 * aligned on question boundaries, with NO hard 140k-char or 8-chunk cap so 360-500+
 * question PDFs never truncate in AI extraction.
 */
export function splitTextIntoQuestionChunks(
  rawText: string,
  maxChunkChars = 4_800
): string[] {
  const cleaned = normalizePdfRawText(rawText).trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChunkChars) return [cleaned];

  const lines = cleaned.split('\n');
  const chunks: string[] = [];
  let buf = '';

  for (const line of lines) {
    const trimmed = line.trim();
    const startsQuestion =
      /^(?:Q(?:uestion)?\.?\s*)?\d{1,4}\s*[.):-]\s+\S/i.test(trimmed) &&
      !/^(?:19[7-9]\d|20[0-3]\d)\b/.test(trimmed);

    if (buf.length > 0 && buf.length + line.length + 1 > maxChunkChars && startsQuestion) {
      chunks.push(buf.trim());
      buf = line;
    } else if (buf.length > maxChunkChars * 1.3) {
      // Only break mid-block when genuinely oversized
      chunks.push(buf.trim());
      buf = line;
    } else {
      buf = buf ? `${buf}\n${line}` : line;
    }
  }

  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}
