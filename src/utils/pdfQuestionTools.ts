import { jsPDF } from 'jspdf';
import { OptionKey, Question, StudyLesson, SubjectId, Topic } from '../types';

export interface ParsedTextRow {
  question_id: string;
  subject: string;
  topic: string;
  subtopic: string;
  question_text: string;
  option_A: string;
  option_B: string;
  option_C: string;
  option_D: string;
  correct_answer: string;
  explanation: string;
  examination_year: string;
  source_type: string;
  source_reference: string;
  difficulty: string;
  status: string;
}

/**
 * Parses plain numbered multiple-choice questions pasted from a PDF, Word doc,
 * WhatsApp message, or study sheet into structured rows ready for validateBulkRows().
 *
 * Supports optional "Topic: ..." headings so one file/paste can automatically
 * route questions into multiple selected topics.
 */
export function parsePastedQuestions(
  rawText: string,
  options: {
    subjectName: string;
    defaultTopicName?: string;
    sourceType?: string;
    idPrefix?: string;
  }
): ParsedTextRow[] {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Split inline options like "A. foo  B. bar  C. baz  D. qux" onto separate lines
    .replace(/[ \t]+(\(?[B-Db-d][.)]\s+)/g, '\n$1')
    .replace(/[ \t]+(Answer\s*[:=-]|Ans\.?\s*[:=-]|Correct(?:\s+Answer)?\s*[:=-])/gi, '\n$1')
    .replace(/[ \t]+(Explanation\s*[:=-]|Solution\s*[:=-])/gi, '\n$1');

  const lines = normalized.split('\n').map((l) => l.trim());
  const prefix = (options.idPrefix || options.subjectName.slice(0, 3) || 'q')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const stamp = Date.now().toString(36).slice(-4);

  let activeTopic = options.defaultTopicName || '';
  const results: ParsedTextRow[] = [];

  type DraftBlock = {
    topic: string;
    textLines: string[];
    opts: Partial<Record<OptionKey, string>>;
    answer: string;
    explanationLines: string[];
    year: string;
    sourceNumber: string;
    section: 'question' | 'option' | 'explanation';
    activeOpt: OptionKey | null;
  };

  let cur: DraftBlock | null = null;

  const flush = () => {
    if (!cur) return;
    const text = cur.textLines.join(' ').replace(/\s+/g, ' ').trim();
    const optA = (cur.opts.A || '').replace(/\s+/g, ' ').trim();
    const optB = (cur.opts.B || '').replace(/\s+/g, ' ').trim();
    const optC = (cur.opts.C || '').replace(/\s+/g, ' ').trim();
    const optD = (cur.opts.D || '').replace(/\s+/g, ' ').trim();
    if (!text || (!optA && !optB && !optC && !optD)) {
      cur = null;
      return;
    }
    const explanation =
      cur.explanationLines.join(' ').replace(/\s+/g, ' ').trim() ||
      'Review and add explanation before approving.';
    const idx = results.length + 1;
    const refParts: string[] = [];
    if (cur.year) refParts.push(cur.year);
    if (cur.sourceNumber) refParts.push(`No. ${cur.sourceNumber}`);
    results.push({
      question_id: `${prefix}-${stamp}-${String(idx).padStart(3, '0')}`,
      subject: options.subjectName,
      topic: cur.topic || options.defaultTopicName || '',
      subtopic: cur.topic || options.defaultTopicName || '',
      question_text: text,
      option_A: optA,
      option_B: optB,
      option_C: optC,
      option_D: optD,
      correct_answer: cur.answer.toUpperCase(),
      explanation,
      examination_year: cur.year,
      source_type: options.sourceType || 'past_verified',
      source_reference: refParts.length > 0 ? refParts.join(' · ') : '',
      difficulty: 'medium',
      status: 'draft',
    });
    cur = null;
  };

  const extractYear = (text: string): string => {
    const tagged = text.match(
      /(?:\[|\(|\b(?:JAMB|UTME|WAEC|NECO)\s+)((?:19[7-9]\d|20[0-3]\d))(?:\]|\)|\b)/i
    );
    if (tagged) return tagged[1];
    const bare = text.match(/^((?:19[7-9]\d|20[0-3]\d))\b/);
    return bare ? bare[1] : '';
  };

  const buildBlock = (initialText: string, sourceNumber = ''): DraftBlock => {
    const year = extractYear(initialText);
    return {
      topic: activeTopic,
      textLines: [initialText.trim()],
      opts: {},
      answer: '',
      explanationLines: [],
      year,
      sourceNumber,
      section: 'question',
      activeOpt: null,
    };
  };

  for (const line of lines) {
    if (!line) continue;
    // Skip page markers exported by PDFs
    if (/^(page\s+\d+(\s+of\s+\d+)?|topicedge\s+utme.*)$/i.test(line)) continue;

    // Topic section heading: "Topic: Cell Biology" or "## Topic: ..."
    const topicMatch = line.match(/^(?:#+\s*)?topic\s*[:=-]\s*(.+)$/i);
    if (topicMatch) {
      flush();
      activeTopic = topicMatch[1].trim();
      continue;
    }

    // Explicit Answer line
    const ansMatch = line.match(
      /^(?:correct\s+answer|correct|answer|ans\.?)\s*[:=-]\s*\(?([A-Da-d])\)?\b/i
    );
    if (ansMatch && cur) {
      cur.answer = ansMatch[1].toUpperCase();
      cur.section = 'question';
      cur.activeOpt = null;
      const tail = line
        .replace(
          /^(?:correct\s+answer|correct|answer|ans\.?)\s*[:=-]\s*\(?([A-Da-d])\)?\b[\s.,;:-]*/i,
          ''
        )
        .trim();
      if (tail) {
        const expInline = tail.match(/^(?:explanation|solution)\s*[:=-]\s*(.+)$/i);
        if (expInline) {
          cur.explanationLines.push(expInline[1].trim());
          cur.section = 'explanation';
        }
      }
      continue;
    }

    // Explicit Explanation / Solution line
    const expMatch = line.match(/^(?:explanation|solution|reason|note)\s*[:=-]\s*(.*)$/i);
    if (expMatch && cur) {
      cur.section = 'explanation';
      cur.activeOpt = null;
      if (expMatch[1].trim()) cur.explanationLines.push(expMatch[1].trim());
      continue;
    }

    // Explicit Year line
    const yearLineMatch = line.match(/^(?:exam(?:ination)?\s*year|year)\s*[:=-]\s*(\d{4})\b/i);
    if (yearLineMatch && cur) {
      cur.year = yearLineMatch[1];
      continue;
    }

    // Option line: A. / A) / (A)
    const optMatch = line.match(/^\(?([A-Da-d])[.)]\s+(.+)$/);
    if (optMatch && cur) {
      const key = optMatch[1].toUpperCase() as OptionKey;
      cur.opts[key] = optMatch[2].trim();
      cur.section = 'option';
      cur.activeOpt = key;
      continue;
    }

    // New numbered question: "1. ..." / "1) ..." / "Q1. ..." / "Q1: ..."
    const qMatch = line.match(/^(?:Q(?:uestion)?\s*)?(\d+)\s*[.):-]\s+(.+)$/i);
    if (qMatch) {
      flush();
      cur = buildBlock(qMatch[2], qMatch[1]);
      continue;
    }

    // Continuation lines
    if (cur) {
      if (cur.section === 'explanation') {
        cur.explanationLines.push(line);
      } else if (cur.section === 'option' && cur.activeOpt) {
        cur.opts[cur.activeOpt] = `${cur.opts[cur.activeOpt] || ''} ${line}`.trim();
      } else {
        cur.textLines.push(line);
      }
    }
  }

  flush();
  return results;
}

/**
 * Generates a clean, printable TopicEdge UTME PDF template pre-filled with
 * each selected topic so the admin can share, edit, print, or re-upload easily.
 */
export function downloadTemplatePdf(params: {
  subjectName: string;
  subjectId: SubjectId;
  topics: Array<Pick<Topic, 'id' | 'name' | 'order'>>;
}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const maxWidth = pageWidth - margin * 2;
  let y = 0;

  // Header band
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setTextColor(253, 224, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TOPICEDGE UTME · QUESTION SHEET PDF TEMPLATE', margin, 32);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(19);
  doc.text(`${params.subjectName} — Ready-to-Use PDF Format`, margin, 58);

  y = 112;
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const introLines = doc.splitTextToSize(
    'Keep each "Topic: ..." line above its questions, number each question (1., 2., 3.), list options A–D, then write Answer and Explanation. When you upload this PDF (or paste the text), TopicEdge sorts every question into the right topic automatically.',
    maxWidth
  );
  doc.text(introLines, margin, y);
  y += introLines.length * 14 + 16;

  const list = params.topics.length > 0 ? params.topics : [{ id: 'sample', name: 'General Topic', order: 1 }];

  list.forEach((tp, idx) => {
    if (y > pageHeight - 170) {
      doc.addPage();
      y = 48;
    }

    // Topic banner
    doc.setFillColor(238, 242, 247);
    doc.roundedRect(margin, y, maxWidth, 24, 4, 4, 'F');
    doc.setTextColor(11, 31, 58);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`Topic: ${tp.name}`, margin + 10, y + 16);
    y += 38;

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const lines = [
      `${idx + 1}. Write your question for ${tp.name} here.`,
      'A. First option',
      'B. Second option',
      'C. Third option',
      'D. Fourth option',
      'Answer: B',
      'Explanation: Write a short, clear step-by-step explanation here.',
    ];
    for (const line of lines) {
      const wrapped = doc.splitTextToSize(line, maxWidth - 10);
      if (y + wrapped.length * 14 > pageHeight - 48) {
        doc.addPage();
        y = 48;
      }
      doc.text(wrapped, margin + 6, y);
      y += wrapped.length * 14 + 2;
    }
    y += 14;
  });

  const slug =
    list.length === 1
      ? `${params.subjectId}_${list[0].name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      : `${params.subjectId}_${list.length}-topics`;
  addPageNumbers(doc, pageWidth, pageHeight, margin);
  doc.save(`TopicEdge_${slug}_Template.pdf`);
}

/**
 * Exports actual stored questions (draft/approved) into a clean, readable PDF booklet.
 */
export function downloadQuestionsPdf(params: {
  title: string;
  subtitle: string;
  questions: Question[];
  topics: Topic[];
  filenameSlug: string;
}) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const maxWidth = pageWidth - margin * 2;
  let y = 0;

  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setTextColor(253, 224, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('TOPICEDGE UTME · QUESTION BANK EXPORT', margin, 32);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(params.title.slice(0, 60), margin, 58);

  y = 108;
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(params.subtitle, margin, y);
  y += 22;

  const grouped = new Map<string, Question[]>();
  params.questions.forEach((q) => {
    const tName = params.topics.find((t) => t.id === q.topicId)?.name || q.topicId;
    const arr = grouped.get(tName) || [];
    arr.push(q);
    grouped.set(tName, arr);
  });

  let counter = 1;
  grouped.forEach((qs, topicName) => {
    if (y > pageHeight - 130) {
      doc.addPage();
      y = 48;
    }
    doc.setFillColor(238, 242, 247);
    doc.roundedRect(margin, y, maxWidth, 24, 4, 4, 'F');
    doc.setTextColor(11, 31, 58);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`Topic: ${topicName}`, margin + 10, y + 16);
    y += 38;

    qs.forEach((q) => {
      const qLines = [
        `${counter}. ${q.text}${q.examYear ? ` (${q.examYear})` : ''}`,
        `A. ${q.options.A}`,
        `B. ${q.options.B}`,
        `C. ${q.options.C}`,
        `D. ${q.options.D}`,
        `Answer: ${q.correctAnswer}`,
        `Explanation: ${q.explanation}`,
      ];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      const totalHeight = qLines.reduce(
        (acc, line) => acc + doc.splitTextToSize(line, maxWidth - 10).length * 13 + 2,
        0
      );
      if (y + Math.min(totalHeight, 120) > pageHeight - 48) {
        doc.addPage();
        y = 48;
      }
      qLines.forEach((line, lineIdx) => {
        if (lineIdx === 0 || lineIdx === 5) doc.setFont('helvetica', 'bold');
        else doc.setFont('helvetica', 'normal');
        const wrapped = doc.splitTextToSize(line, maxWidth - 10);
        if (y + wrapped.length * 13 > pageHeight - 42) {
          doc.addPage();
          y = 48;
        }
        doc.text(wrapped, margin + 6, y);
        y += wrapped.length * 13 + 2;
      });
      y += 10;
      counter += 1;
    });
  });

  addPageNumbers(doc, pageWidth, pageHeight, margin);
  doc.save(`TopicEdge_${params.filenameSlug}.pdf`);
}

function addPageNumbers(doc: jsPDF, pageWidth: number, pageHeight: number, margin: number) {
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${i} of ${pages}`, pageWidth - margin, pageHeight - 22, { align: 'right' });
  }
}

/**
 * Exports a single AI textbook study chapter into a clean, readable PDF booklet.
 */
export function downloadStudyLessonPdf(params: {
  lesson: StudyLesson;
  subjectName: string;
  chapterNumber: number;
}) {
  const { lesson, subjectName, chapterNumber } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  const writeParagraph = (text: string, fontSize = 10, bold = false, color: [number, number, number] = [30, 41, 59]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const clean = text.replace(/\$([^$]+)\$/g, '$1');
    const lines = doc.splitTextToSize(clean, maxWidth);
    const lh = fontSize * 1.45;
    lines.forEach((line: string) => {
      ensureSpace(lh);
      doc.text(line, margin, y);
      y += lh;
    });
    y += 6;
  };

  // Cover band
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 96, 'F');
  doc.setTextColor(253, 224, 71);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(
    `TOPICEDGE UTME · ${subjectName.toUpperCase()} LEARNING BOOK · CHAPTER ${String(chapterNumber).padStart(2, '0')}`,
    margin,
    34
  );
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  const titleLines = doc.splitTextToSize(lesson.chapterTitle, maxWidth);
  doc.text(titleLines.slice(0, 2), margin, 60);

  y = 124;
  if (lesson.subtitle) {
    writeParagraph(lesson.subtitle, 10.5, false, [71, 85, 105]);
    y += 4;
  }

  writeParagraph('Introduction', 12, true, [11, 31, 58]);
  writeParagraph(lesson.introduction, 10, false, [30, 41, 59]);
  y += 6;

  lesson.sections.forEach((sec, idx) => {
    ensureSpace(48);
    writeParagraph(`${idx + 1}. ${sec.heading}`, 11.5, true, [11, 31, 58]);
    sec.content.split(/\n+/).filter(Boolean).forEach((para) => {
      writeParagraph(para, 10, false, [30, 41, 59]);
    });
    sec.keyPoints.forEach((pt) => {
      writeParagraph(`• ${pt}`, 9.5, false, [51, 65, 85]);
    });
    y += 6;
  });

  if (lesson.keyDefinitions.length > 0) {
    ensureSpace(48);
    writeParagraph('Key Terms & Definitions', 11.5, true, [11, 31, 58]);
    lesson.keyDefinitions.forEach((def) => {
      writeParagraph(`${def.term}: ${def.meaning}`, 9.5, false, [30, 41, 59]);
    });
    y += 6;
  }

  if (lesson.realWorldExamples.length > 0) {
    ensureSpace(48);
    writeParagraph('Everyday Examples', 11.5, true, [11, 31, 58]);
    lesson.realWorldExamples.forEach((ex) => {
      writeParagraph(`• ${ex}`, 9.5, false, [30, 41, 59]);
    });
    y += 6;
  }

  if (lesson.memoryTips.length > 0) {
    ensureSpace(48);
    writeParagraph('Study & Memory Tips', 11.5, true, [11, 31, 58]);
    lesson.memoryTips.forEach((tip) => {
      writeParagraph(`• ${tip}`, 9.5, false, [30, 41, 59]);
    });
    y += 6;
  }

  if (lesson.chapterSummary) {
    ensureSpace(48);
    writeParagraph('Chapter Summary', 11.5, true, [11, 31, 58]);
    writeParagraph(lesson.chapterSummary, 10, false, [30, 41, 59]);
  }

  addPageNumbers(doc, pageWidth, pageHeight, margin);
  const slug = lesson.topicName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  doc.save(`TopicEdge_${lesson.subjectId}_Ch${String(chapterNumber).padStart(2, '0')}_${slug}.pdf`);
}
