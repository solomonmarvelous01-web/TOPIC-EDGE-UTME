import { StudyLesson } from '../types';

export interface SpeechSegment {
  id: string;
  label: string;
  text: string;
}

const GREEK_AND_SYMBOL_MAP: Record<string, string> = {
  '\\alpha': 'alpha',
  '\\beta': 'beta',
  '\\gamma': 'gamma',
  '\\delta': 'delta',
  '\\Delta': 'delta',
  '\\epsilon': 'epsilon',
  '\\theta': 'theta',
  '\\lambda': 'lambda',
  '\\mu': 'mu',
  '\\pi': 'pi',
  '\\rho': 'rho',
  '\\sigma': 'sigma',
  '\\Sigma': 'sum of',
  '\\phi': 'phi',
  '\\omega': 'omega',
  '\\Omega': 'ohms',
  '\\times': ' times ',
  '\\cdot': ' times ',
  '\\div': ' divided by ',
  '\\pm': ' plus or minus ',
  '\\mp': ' minus or plus ',
  '\\leq': ' is less than or equal to ',
  '\\le': ' is less than or equal to ',
  '\\geq': ' is greater than or equal to ',
  '\\ge': ' is greater than or equal to ',
  '\\neq': ' is not equal to ',
  '\\ne': ' is not equal to ',
  '\\approx': ' is approximately ',
  '\\propto': ' is proportional to ',
  '\\infty': ' infinity ',
  '\\rightarrow': ' gives ',
  '\\to': ' to ',
  '\\rightleftharpoons': ' reacts reversibly to give ',
  '\\leftarrow': ' from ',
  '\\Rightarrow': ' therefore ',
  '\\therefore': ' therefore ',
  '\\because': ' because ',
  '\\degree': ' degrees',
  '\\circ': ' degrees',
  '\\sin': ' sine ',
  '\\cos': ' cosine ',
  '\\tan': ' tangent ',
  '\\log': ' log ',
  '\\ln': ' natural log ',
  '\\int': ' integral of ',
  '\\cap': ' intersection ',
  '\\cup': ' union ',
  '\\in': ' in ',
  '\\notin': ' not in ',
  '\\subset': ' is a subset of ',
  '\\forall': ' for all ',
  '\\perp': ' is perpendicular to ',
  '\\parallel': ' is parallel to ',
  '\\angle': ' angle ',
  '\\triangle': ' triangle ',
};

function convertLatexBody(expr: string): string {
  let s = expr;

  // Handle nested simple \frac{a}{b} up to 3 passes
  for (let i = 0; i < 3; i++) {
    s = s.replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, ' $1 divided by $2 ');
  }

  // Handle \sqrt[n]{x} and \sqrt{x}
  s = s.replace(/\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g, ' $1 root of $2 ');
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, ' square root of $1 ');

  // Common units/degrees like 90^\circ, 25^{\circ}C, or ^\circ C (before superscripts!)
  s = s.replace(/\^(?:\{\\circ\}|\\circ)\s*C\b/g, ' degrees Celsius ');
  s = s.replace(/\^(?:\{\\circ\}|\\circ)/g, ' degrees ');
  s = s.replace(/°C/g, ' degrees Celsius ');

  // Remove \text{...}, \mathrm{...}, \mathbf{...} wrappers
  s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\{([^{}]+)\}/g, '$1');

  // Replace known LaTeX symbols longest-first BEFORE removing \left / \right formatting macros
  const keys = Object.keys(GREEK_AND_SYMBOL_MAP).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    s = s.split(key).join(` ${GREEK_AND_SYMBOL_MAP[key]} `);
  }

  // Remove standalone formatting macros (\left, \right, \quad, etc.)
  s = s.replace(/\\(?:left|right|quad|qquad)(?![a-zA-Z])/g, ' ');
  s = s.replace(/\\[,;!]/g, ' ');

  // Superscripts
  s = s.replace(/\^\{2\}|\^2\b/g, ' squared ');
  s = s.replace(/\^\{3\}|\^3\b/g, ' cubed ');
  s = s.replace(/\^\{-1\}|\^-1\b/g, ' to the minus 1 ');
  s = s.replace(/\^\{([^}]+)\}/g, ' to the power of $1 ');
  s = s.replace(/\^(-?[a-zA-Z0-9]+)/g, ' to the power of $1 ');

  // Subscripts (chem & math like H_2O, CO_2, v_0, x_1)
  s = s.replace(/_\{([^}]+)\}/g, ' $1');
  s = s.replace(/_([a-zA-Z0-9]+)/g, ' $1');

  // Operators & brackets
  s = s.replace(/=/g, ' equals ');
  s = s.replace(/\+/g, ' plus ');
  s = s.replace(/\{|\}/g, ' ');
  s = s.replace(/\\/g, ' ');
  s = s.replace(/\|/g, ' ');

  return s;
}

/**
 * Converts textbook prose containing inline/display LaTeX ($...$ / $$...$$)
 * and scientific symbols into clear, natural spoken English for Web Speech API.
 */
export function toSpokenText(raw: string): string {
  if (!raw) return '';

  let text = raw;

  // Convert display math $$...$$ then inline math $...$
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr: string) => ` ${convertLatexBody(expr)} `);
  text = text.replace(/\$([^$\n]+)\$/g, (_, expr: string) => ` ${convertLatexBody(expr)} `);

  // Handle common Unicode scientific symbols outside math delimiters
  text = text
    .replace(/×/g, ' times ')
    .replace(/÷/g, ' divided by ')
    .replace(/±/g, ' plus or minus ')
    .replace(/≤/g, ' less than or equal to ')
    .replace(/≥/g, ' greater than or equal to ')
    .replace(/≠/g, ' not equal to ')
    .replace(/≈/g, ' approximately ')
    .replace(/→/g, ' gives ')
    .replace(/⇌/g, ' reacts reversibly to give ')
    .replace(/∝/g, ' is proportional to ')
    .replace(/°C/g, ' degrees Celsius')
    .replace(/°/g, ' degrees')
    .replace(/Ω/g, ' ohms')
    .replace(/μ/g, ' micro ')
    .replace(/π/g, ' pi ')
    .replace(/Δ/g, ' delta ')
    .replace(/²/g, ' squared ')
    .replace(/³/g, ' cubed ')
    .replace(/—|–/g, ', ')
    .replace(/•/g, '. ')
    .replace(/[*_`#]+/g, '');

  // Clean up redundant whitespace and spacing before punctuation
  text = text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();

  return text;
}

/**
 * Builds an ordered list of playable audio segments for a full textbook chapter
 * so students can listen hands-free from start to finish or replay one section.
 */
export function buildChapterSegments(lesson: StudyLesson): SpeechSegment[] {
  const segments: SpeechSegment[] = [];

  segments.push({
    id: 'intro',
    label: 'Introduction',
    text: toSpokenText(
      `${lesson.chapterTitle}. ${lesson.subtitle}. Introduction. ${lesson.introduction}`
    ),
  });

  lesson.sections.forEach((sec, idx) => {
    const keyPointsText =
      sec.keyPoints.length > 0 ? ` Key points. ${sec.keyPoints.join('. ')}.` : '';
    segments.push({
      id: `section-${idx}`,
      label: sec.heading,
      text: toSpokenText(`${sec.heading}. ${sec.content}.${keyPointsText}`),
    });
  });

  if (lesson.keyDefinitions.length > 0) {
    const defsText = lesson.keyDefinitions
      .map((d) => `${d.term}: ${d.meaning}.`)
      .join(' ');
    segments.push({
      id: 'definitions',
      label: 'Key Terms & Definitions',
      text: toSpokenText(`Key Terms and Definitions. ${defsText}`),
    });
  }

  if (lesson.realWorldExamples.length > 0) {
    segments.push({
      id: 'examples',
      label: 'Everyday Examples',
      text: toSpokenText(`Everyday Examples. ${lesson.realWorldExamples.join('. ')}.`),
    });
  }

  if (lesson.memoryTips.length > 0) {
    segments.push({
      id: 'tips',
      label: 'Study & Memory Tips',
      text: toSpokenText(`Study and Memory Tips. ${lesson.memoryTips.join('. ')}.`),
    });
  }

  if (lesson.chapterSummary) {
    segments.push({
      id: 'summary',
      label: 'Chapter Summary',
      text: toSpokenText(`Chapter Summary. ${lesson.chapterSummary}`),
    });
  }

  return segments.filter((seg) => seg.text.length > 0);
}
