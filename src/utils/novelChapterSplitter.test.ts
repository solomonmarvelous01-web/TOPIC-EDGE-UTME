import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countWords,
  sliceTextByExactMarkers,
  splitNovelIntoChaptersVerbatim,
} from './novelChapterSplitter';

const filler = (label: string) =>
  `${label} begins early in the morning at the school compound. Students gathered quietly beside the red brick hall as the principal walked past with a thick ledger under his arm. Every voice faded into attentive silence while birds hopped across the clean concrete courtyard and sunlight warmed the glass windows.`;

test('splits standard Chapter 1, Chapter 2, Chapter 3 headings verbatim and skips TOC entries', () => {
  const raw = [
    'THE SAMPLE NOVEL',
    'CONTENTS',
    'Chapter 1: Dawn ....... 3',
    'Chapter 2: The Meeting ....... 15',
    'Chapter 3: Departure ....... 29',
    '',
    'CHAPTER 1: Dawn',
    filler('Morning scene'),
    '',
    'Chapter 2 - The Meeting',
    filler('Staff room discussion'),
    '',
    'Chapter Three',
    'Departure',
    filler('Final farewell'),
  ].join('\n');

  const chapters = splitNovelIntoChaptersVerbatim(raw);
  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].chapterNumber, 1);
  assert.equal(chapters[0].title, 'Dawn');
  assert.ok(chapters[0].content.includes('Morning scene begins early'));
  assert.equal(chapters[1].chapterNumber, 2);
  assert.equal(chapters[1].title, 'The Meeting');
  assert.ok(chapters[1].content.includes('Staff room discussion begins early'));
  assert.equal(chapters[2].chapterNumber, 3);
  assert.equal(chapters[2].title, 'Departure');
  // Verifies zero dropped body words: subtitle line stays verbatim inside chapter body
  assert.ok(chapters[2].content.includes('Final farewell begins early'));
});

test('handles Roman numeral headings and preserves exact word counts', () => {
  const raw = [
    'Chapter I: Arrival',
    filler('First part'),
    'Chapter II: The Letter',
    filler('Second part'),
    'Chapter III: Resolution',
    filler('Third part'),
  ].join('\n');

  const chapters = splitNovelIntoChaptersVerbatim(raw);
  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].wordCount, countWords(filler('First part')));
  assert.equal(chapters[1].wordCount, countWords(filler('Second part')));
  assert.equal(chapters[2].wordCount, countWords(filler('Third part')));
});

test('sliceTextByExactMarkers cuts original text verbatim without altering any words', () => {
  const raw = [
    'PART A: BEGINNING',
    filler('Opening'),
    'PART B: TURNING POINT',
    filler('Middle'),
    'PART C: THE END',
    filler('Closing'),
  ].join('\n');

  const chapters = sliceTextByExactMarkers(raw, [
    { chapterNumber: 1, title: 'Beginning', exactHeadingLine: 'PART A: BEGINNING' },
    { chapterNumber: 2, title: 'Turning Point', exactHeadingLine: 'PART B: TURNING POINT' },
    { chapterNumber: 3, title: 'The End', exactHeadingLine: 'PART C: THE END' },
  ]);

  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].content, filler('Opening'));
  assert.equal(chapters[1].content, filler('Middle'));
  assert.equal(chapters[2].content, filler('Closing'));
});

test('handles Prologue and Epilogue sequentially', () => {
  const raw = [
    'Prologue',
    filler('Intro prologue'),
    'Chapter 1: Start',
    filler('Main chapter one'),
    'Epilogue',
    filler('Closing epilogue'),
  ].join('\n');

  const chapters = splitNovelIntoChaptersVerbatim(raw);
  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].chapterNumber, 1);
  assert.equal(chapters[1].chapterNumber, 2);
  assert.equal(chapters[2].chapterNumber, 3);
  assert.ok(chapters[0].content.includes('Intro prologue'));
  assert.ok(chapters[2].content.includes('Closing epilogue'));
});
