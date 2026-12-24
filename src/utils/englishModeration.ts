/**
 * Pure English moderation checker for TopicEdge UTME Study Chat.
 * Rejects Nigerian Pidgin English, SMS shorthand/single-letter abbreviations
 * (such as "u", "ur", "r", "y", "pls", "b4", "wat"), and abusive insults.
 * Preserves valid English words ("I", "a"), MCQ option references ("option B"),
 * and math/science symbols ("x = 5", "pH", "H2O").
 */

export interface EnglishModerationResult {
  allowed: boolean;
  reason?: string;
  flaggedTokens: string[];
  suggestion?: string;
}

const SHORTHAND_MAP: Record<string, string> = {
  u: 'you',
  ur: 'your',
  urs: 'yours',
  r: 'are',
  y: 'why',
  d: 'the',
  b: 'be',
  c: 'see',
  k: 'okay',
  kk: 'okay',
  n: 'and',
  m: 'am',
  im: "I'm",
  ive: "I've",
  id: 'I would',
  pls: 'please',
  plz: 'please',
  plss: 'please',
  plez: 'please',
  thx: 'thank you',
  tnx: 'thank you',
  tks: 'thanks',
  tnk: 'thank',
  ty: 'thank you',
  np: 'no problem',
  yw: "you're welcome",
  b4: 'before',
  bcos: 'because',
  bcuz: 'because',
  bcz: 'because',
  cuz: 'because',
  cos: 'because',
  cz: 'because',
  '2day': 'today',
  '2moro': 'tomorrow',
  '2morrow': 'tomorrow',
  tmrw: 'tomorrow',
  tmr: 'tomorrow',
  '2nite': 'tonight',
  gr8: 'great',
  l8: 'late',
  l8r: 'later',
  m8: 'mate',
  w8: 'wait',
  sry: 'sorry',
  srry: 'sorry',
  msg: 'message',
  txt: 'text',
  idk: 'I do not know',
  idc: 'I do not care',
  btw: 'by the way',
  omg: 'oh my goodness',
  lol: '(remove slang)',
  lmao: '(remove slang)',
  rofl: '(remove slang)',
  smh: '(remove slang)',
  tbh: 'to be honest',
  ngl: 'honestly',
  brb: 'be right back',
  gtg: 'got to go',
  ttyl: 'talk to you later',
  wyd: 'what are you doing',
  wbu: 'what about you',
  hbu: 'how about you',
  gm: 'good morning',
  gn: 'good night',
  ga: 'good afternoon',
  ge: 'good evening',
  gud: 'good',
  gd: 'good',
  wat: 'what',
  wht: 'what',
  wen: 'when',
  whr: 'where',
  whn: 'when',
  hw: 'how',
  abt: 'about',
  dis: 'this',
  dat: 'that',
  dem: 'them',
  den: 'then',
  der: 'there',
  dnt: "don't",
  dn: 'done',
  hav: 'have',
  hv: 'have',
  frm: 'from',
  wid: 'with',
  wt: 'with',
  wth: 'with',
  ppl: 'people',
  pple: 'people',
  bc: 'because',
  bk: 'book',
  nd: 'and',
  ok: 'okay',
  okayy: 'okay',
  ya: 'yes',
  yea: 'yes',
  yeah: 'yes',
  yup: 'yes',
  nope: 'no',
  nah: 'no',
  gonna: 'going to',
  wanna: 'want to',
  gotta: 'have to',
  kinda: 'kind of',
  sorta: 'sort of',
  dunno: 'do not know',
  aint: 'is not',
  yall: 'all of you',
  bro: 'brother',
  bros: 'friends',
  sis: 'sister',
  fam: 'friends',
  guyz: 'everyone',
  bby: 'friend',
  cnt: 'cannot',
  shd: 'should',
  wld: 'would',
  cld: 'could',
  cldnt: 'could not',
  shldnt: 'should not',
  wldnt: 'would not',
  yr: 'your',
  yrs: 'yours',
  msgd: 'messaged',
  pic: 'picture',
  pics: 'pictures',
  info: 'information',
  qst: 'question',
  qstn: 'question',
  ans: 'answer',
  prob: 'problem',
  probs: 'problems',
  diff: 'different',
  evry: 'every',
  evryone: 'everyone',
  sm1: 'someone',
  ne1: 'anyone',
  '4u': 'for you',
  '4me': 'for me',
};

const PIDGIN_WORDS: Record<string, string> = {
  abi: 'right / or',
  abeg: 'please',
  abegg: 'please',
  abegii: 'please',
  wetin: 'what',
  howfa: 'how are you',
  wahala: 'trouble',
  dey: 'is / are',
  nawa: 'surprising',
  comot: 'leave',
  commot: 'leave',
  sabi: 'know',
  pikin: 'child',
  kpai: 'die / stop',
  japa: 'leave / relocate',
  omo: 'friend / goodness',
  egbon: 'older friend',
  aburo: 'younger friend',
  oga: 'sir / leader',
  oyinbo: 'foreigner',
  kolo: 'act strangely',
  yeye: 'silly',
  mumu: 'foolish',
  shege: 'difficulty',
  gbege: 'trouble',
  gist: 'discussion',
  gbese: 'debt / trouble',
  waka: 'walk',
  chop: 'eat',
  yarn: 'talk',
  shakara: 'showing off',
  kasala: 'trouble',
  una: 'you all',
  sef: 'even',
  sha: 'anyway',
  shaa: 'anyway',
  shey: 'is it',
  shebi: 'isn’t it',
  biko: 'please',
  joor: 'please',
  ojare: 'please',
  chai: 'oh dear',
  oshey: 'well done',
  gbam: 'exactly',
  oya: 'come on / let us',
  kuku: 'simply',
  padi: 'friend',
  ode: 'foolish',
  olodo: 'slow learner',
  werey: 'insult removed',
  mugu: 'insult removed',
  mgbeke: 'insult removed',
  toto: 'inappropriate word',
  yansh: 'inappropriate word',
  nyash: 'inappropriate word',
};

const PIDGIN_PHRASES: Array<{ regex: RegExp; label: string; suggestion: string }> = [
  { regex: /\bhow\s+far\b/i, label: 'how far', suggestion: 'How are you doing?' },
  { regex: /\bno\s+wahala\b/i, label: 'no wahala', suggestion: 'no problem' },
  { regex: /\bna\s+wa\b/i, label: 'na wa', suggestion: 'that is surprising' },
  { regex: /\bno\s+be\b/i, label: 'no be', suggestion: 'it is not' },
  { regex: /\bna\s+(so|me|you|we|true|him|her|them|god|small)\b/i, label: 'na ...', suggestion: 'It is ...' },
  { regex: /\bmake\s+(we|i|you|them|una)\b/i, label: 'make we/you', suggestion: 'let us / please' },
  { regex: /\bi\s+go\b/i, label: 'i go', suggestion: 'I will' },
  { regex: /\bwe\s+go\b/i, label: 'we go', suggestion: 'we will' },
  { regex: /\byou\s+go\b/i, label: 'you go', suggestion: 'you will' },
  { regex: /\bdem\s+go\b/i, label: 'dem go', suggestion: 'they will' },
  { regex: /\be\s+(go|don|be\s+like|sweet)\b/i, label: 'e go / e don / e be like', suggestion: 'it will / it has / it seems like' },
  { regex: /\bdon\s+(happen|finish|go|come|try|taya|tire|cast|enter|do)\b/i, label: 'don ...', suggestion: 'has already ...' },
  { regex: /\bno\s+(vex|worry|dull|get|fit|sabi|gree|send|know)\b/i, label: 'no vex / no fit / no get', suggestion: 'please do not worry / cannot / do not have' },
  { regex: /\b(sharp\s+sharp|small\s+small|well\s+well|pata\s+pata)\b/i, label: 'repeated Pidgin phrase', suggestion: 'quickly / gradually / very well / completely' },
  { regex: /\bcarry\s+go\b/i, label: 'carry go', suggestion: 'go ahead' },
  { regex: /\bget\s+sense\b/i, label: 'get sense', suggestion: 'be sensible' },
  { regex: /\bmy\s+(guy|padi|boss|chief)\b/i, label: 'my guy/padi', suggestion: 'my friend' },
  { regex: /\bi\s+wan\b/i, label: 'i wan', suggestion: 'I want to' },
  { regex: /\bi\s+no\s+(fit|get|know|wan|send|like|agree|hear|see|understand)\b/i, label: 'i no ...', suggestion: 'I do not / I cannot ...' },
  { regex: /\bfor\s+this\s+side\b/i, label: 'for this side', suggestion: 'here' },
];

const PROFANITY_WORDS = new Set([
  'fuck',
  'fucking',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'stupid',
  'idiot',
  'foolish',
  'shut', // handled with "shut up" phrase below
]);

const ABUSIVE_PHRASES: Array<{ regex: RegExp; label: string }> = [
  { regex: /\bshut\s+up\b/i, label: 'shut up' },
  { regex: /\byou\s+are\s+(mad|crazy|stupid|dumb|foolish|useless|an\s+idiot)\b/i, label: 'personal insult' },
  { regex: /\bgo\s+to\s+hell\b/i, label: 'go to hell' },
  { regex: /\b(fool|idiot|stupid|nonsense|rubbish|bastard|fuck|fucking|shit|bitch|asshole)\b/i, label: 'disrespectful language' },
];

// Single letters that can legitimately appear in academic/MCQ contexts
// e.g. "option B", "answer is C", "x = 5", "pH", "vitamin D", "group A"
function isAllowedAcademicSingleLetter(
  tokens: string[],
  idx: number,
  rawToken: string
): boolean {
  const lower = rawToken.toLowerCase();
  const prev = (tokens[idx - 1] || '').toLowerCase();
  const next = (tokens[idx + 1] || '').toLowerCase();

  // "option B", "choice C", "answer is D", "group A", "vitamin D", "part B", "section C", "type O"
  const academicPrev = new Set([
    'option',
    'choice',
    'answer',
    'is',
    'was',
    'vitamin',
    'group',
    'type',
    'part',
    'section',
    'question',
    'number',
    'formula',
    'class',
    'band',
    'layer',
    'point',
    'line',
    'angle',
    'triangle',
    'set',
    'value',
    'letter',
    'column',
    'row',
    'ray',
    'mode',
    'grade',
    'ring',
    'series',
    'block',
    'orbital',
  ]);
  if (academicPrev.has(prev) && ['a', 'b', 'c', 'd', 'e', 'k', 'n', 'm', 'r', 'x', 'y', 'z'].includes(lower)) {
    return true;
  }

  // Math/science equation context: "y = 2x", "x + y", "b^2", "r = 5", "m = 2"
  if (['=', '+', '-', '*', '/', '^', '×', '÷'].includes(next) || ['=', '+', '-', '*', '/', '^', '×', '÷'].includes(prev)) {
    return true;
  }

  // Physics units: "5 N", "10 m", "20 J", "4 V", "3 A"
  if (/^\d+(\.\d+)?$/.test(prev) && ['n', 'm', 's', 'v', 'a', 'j', 'w', 'g', 'l', 'c', 'k'].includes(lower)) {
    return true;
  }

  // "a. ", "b. ", "c. ", "d. " MCQ list prefixes are okay ONLY if followed by '.' or ')'
  return false;
}

export function checkPureEnglishText(rawInput: string): EnglishModerationResult {
  const text = String(rawInput || '').trim();
  if (!text) {
    return {
      allowed: false,
      reason: 'Please enter a message in clear English.',
      flaggedTokens: [],
    };
  }

  // Strip simple inline LaTeX equations ($...$) so math formulas aren't falsely flagged
  const cleanedForProse = text.replace(/\$[^$]{1,120}\$/g, ' ');

  // 1. Check abusive / disrespectful phrases first
  for (const rule of ABUSIVE_PHRASES) {
    if (rule.regex.test(cleanedForProse)) {
      return {
        allowed: false,
        reason: `Denied: Please keep the study group respectful. Abusive or disrespectful language ("${rule.label}") is not allowed.`,
        flaggedTokens: [rule.label],
        suggestion: 'Please rewrite your message respectfully in clear English.',
      };
    }
  }

  // 2. Check Nigerian Pidgin English phrases
  for (const phrase of PIDGIN_PHRASES) {
    if (phrase.regex.test(cleanedForProse)) {
      return {
        allowed: false,
        reason: `Denied: Only pure English is allowed in Study Chat. Pidgin phrase detected: "${phrase.label}".`,
        flaggedTokens: [phrase.label],
        suggestion: `Try using standard English instead, e.g. "${phrase.suggestion}".`,
      };
    }
  }

  // 3. Tokenize words (keep simple punctuation tokens around for math context detection)
  const rawTokens = cleanedForProse.match(/[A-Za-z0-9']+|[=+\-*/^×÷]/g) || [];
  const flaggedShorthand: Array<{ token: string; fix: string }> = [];
  const flaggedPidgin: Array<{ token: string; fix: string }> = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (/^[=+\-*/^×÷]$/.test(tok)) continue;
    const lower = tok.toLowerCase();

    if (lower === 'i' || lower === 'a') continue;

    // Skip single-letter profanity list placeholder
    if (lower !== 'shut' && PROFANITY_WORDS.has(lower)) {
      return {
        allowed: false,
        reason: `Denied: Inappropriate language ("${tok}") is not allowed in Study Chat.`,
        flaggedTokens: [tok],
        suggestion: 'Please rewrite your message respectfully in clear English.',
      };
    }

    // Check Pidgin words
    if (Object.prototype.hasOwnProperty.call(PIDGIN_WORDS, lower)) {
      flaggedPidgin.push({ token: tok, fix: PIDGIN_WORDS[lower] });
      continue;
    }

    // Check shorthand / SMS words (with academic context carve-out for single letters)
    if (Object.prototype.hasOwnProperty.call(SHORTHAND_MAP, lower)) {
      if (lower.length === 1 && isAllowedAcademicSingleLetter(rawTokens, i, tok)) {
        continue;
      }
      flaggedShorthand.push({ token: tok, fix: SHORTHAND_MAP[lower] });
    }
  }

  if (flaggedPidgin.length > 0) {
    const unique = Array.from(new Map(flaggedPidgin.map((x) => [x.token.toLowerCase(), x])).values());
    const shown = unique.slice(0, 3).map((x) => `"${x.token}" (use "${x.fix}")`).join(', ');
    return {
      allowed: false,
      reason: `Denied: Only pure English is allowed in Study Chat. Please remove Pidgin English: ${shown}.`,
      flaggedTokens: unique.map((x) => x.token),
      suggestion: 'Write your message in full, standard English.',
    };
  }

  if (flaggedShorthand.length > 0) {
    const unique = Array.from(new Map(flaggedShorthand.map((x) => [x.token.toLowerCase(), x])).values());
    const shown = unique.slice(0, 4).map((x) => `"${x.token}" → "${x.fix}"`).join(', ');
    return {
      allowed: false,
      reason: `Denied: Short words and SMS abbreviations are not allowed. Please write full English words: ${shown}.`,
      flaggedTokens: unique.map((x) => x.token),
      suggestion: 'Replace all short forms with full English spelling and try sending again.',
    };
  }

  return { allowed: true, flaggedTokens: [] };
}
