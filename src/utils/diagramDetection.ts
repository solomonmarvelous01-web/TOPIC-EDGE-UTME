import { Question } from '../types';

export type UploadDateBucket = 'today' | 'yesterday' | 'week' | 'earlier';

export interface UploadDateInfo {
  label: string;
  shortLabel: string;
  bucket: UploadDateBucket;
  timeText: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfLocalDay(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function formatUploadDateInfo(createdAt: number | undefined, nowMs = Date.now()): UploadDateInfo {
  const ts = typeof createdAt === 'number' && Number.isFinite(createdAt) && createdAt > 0
    ? createdAt
    : nowMs;
  const dateObj = new Date(ts);
  const timeText = dateObj.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const dayDiff = Math.floor((startOfLocalDay(nowMs) - startOfLocalDay(ts)) / DAY_MS);

  if (dayDiff <= 0) {
    return {
      label: `Uploaded Today · ${timeText}`,
      shortLabel: 'Today',
      bucket: 'today',
      timeText,
    };
  }
  if (dayDiff === 1) {
    return {
      label: `Uploaded Yesterday · ${timeText}`,
      shortLabel: 'Yesterday',
      bucket: 'yesterday',
      timeText,
    };
  }
  if (dayDiff < 7) {
    return {
      label: `Uploaded ${dayDiff} days ago`,
      shortLabel: `${dayDiff}d ago`,
      bucket: 'week',
      timeText,
    };
  }
  const formatted = dateObj.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return {
    label: `Uploaded ${formatted}`,
    shortLabel: formatted,
    bucket: 'earlier',
    timeText,
  };
}

const DIAGRAM_STRONG_PATTERNS: RegExp[] = [
  /\bin the diagram\b/i,
  /\bdiagram (above|below|shown|given|drawn|represents|illustrates|depicts)\b/i,
  /\bfrom the diagram\b/i,
  /\busing the diagram\b/i,
  /\bstudy the (diagram|figure|fig\.?|graph|chart|histogram|table|circuit|apparatus|setup|set-up|illustration|sketch|map|specimen)\b/i,
  /\brefer to the (diagram|figure|fig\.?|graph|chart|histogram|table|circuit|apparatus|setup|set-up|illustration|sketch|map)\b/i,
  /\b(the )?figure (above|below|shown|given|drawn|represents|illustrates)\b/i,
  /\bfig\.?\s*\d+\b/i,
  /\bin fig\.?\b/i,
  /\b(the )?(graph|chart|histogram|pie chart|bar chart|v-t graph|velocity-time graph|distance-time graph|curve) (above|below|shown|given|represents)\b/i,
  /\bfrom the (graph|chart|histogram|table|circuit|map|sketch|illustration)\b/i,
  /\bin the (circuit|table|map|sketch|illustration|venn diagram|number line|setup|set-up|apparatus)\b/i,
  /\b(circuit|table|map|sketch|illustration|apparatus|setup|set-up|triangle|circle|polygon|quadrilateral|rectangle|trapezium|cylinder|cone|cube|beam|pulley|lever) (above|below|shown|given|drawn)\b/i,
  /\b(part|arrow|region|section|point|angle|side|structure|layer|zone|organ|vessel|component) (labelled|labeled)\b/i,
  /\b(labelled|labeled) ([ivx]+|[a-z]|p|q|r|s|t|x|y|z|\d+)\b/i,
  /\bparts? (labelled|labeled)\b/i,
  /\bspecimen\s+[a-d]\b/i,
  /\bvenn diagram\b/i,
  /\bshown (above|below|in the)\b/i,
  /\billustrated (above|below|in the)\b/i,
  /\buse the (diagram|figure|fig\.?|graph|chart|table|circuit|map)\b/i,
  /\bthe (above|below) (diagram|figure|graph|chart|table|circuit|sketch|illustration)\b/i,
  /\bwhich of the following (diagrams|graphs|charts|circuits|figures)\b/i,
];

const FALSE_POSITIVE_PHRASES: RegExp[] = [
  /\bsignificant figures?\b/i,
  /\bfigure of speech\b/i,
  /\bfigure out\b/i,
  /\bfigures? of speech\b/i,
];

export function detectDiagramHeuristic(
  question: Pick<Question, 'text' | 'options' | 'explanation' | 'imageUrl'>
): { needed: boolean; reason: string } {
  if (question.imageUrl && question.imageUrl.trim().length > 0) {
    return { needed: false, reason: '' };
  }

  const combinedRaw = [
    question.text || '',
    question.options?.A || '',
    question.options?.B || '',
    question.options?.C || '',
    question.options?.D || '',
  ].join(' ');

  let sanitized = combinedRaw;
  for (const fp of FALSE_POSITIVE_PHRASES) {
    sanitized = sanitized.replace(fp, '');
  }

  for (const pattern of DIAGRAM_STRONG_PATTERNS) {
    const match = sanitized.match(pattern);
    if (match && match[0]) {
      return {
        needed: true,
        reason: `Question mentions "${match[0].trim()}" — diagram appears missing.`,
      };
    }
  }

  return { needed: false, reason: '' };
}

export function isDiagramMissing(question: Question): boolean {
  if (question.imageUrl && question.imageUrl.trim().length > 0) return false;
  if (question.diagramRequired === true) return true;
  if (question.diagramRequired === false) return false;
  return detectDiagramHeuristic(question).needed;
}

export function getDiagramMissingReason(question: Question): string {
  if (question.diagramNote && question.diagramNote.trim().length > 0) {
    return question.diagramNote.trim();
  }
  const hit = detectDiagramHeuristic(question);
  if (hit.needed && hit.reason) return hit.reason;
  if (question.diagramRequired === true) {
    return 'Marked as requiring a diagram — upload an image to display it to students.';
  }
  return '';
}
