import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChapterSegments, toSpokenText } from './speechText';
import { StudyLesson } from '../types';

test('toSpokenText converts common physics and chemistry LaTeX cleanly', () => {
  const out = toSpokenText('Speed is $v = \\frac{d}{t}$ and kinetic energy is $KE = \\frac{1}{2}mv^2$.');
  assert.match(out, /v equals d divided by t/i);
  assert.match(out, /m v squared|mv squared/i);
  assert.ok(!out.includes('$'));
  assert.ok(!out.includes('\\frac'));
});

test('toSpokenText converts chemistry equations and Greek symbols', () => {
  const out = toSpokenText('$2H_2 + O_2 \\rightarrow 2H_2O$, resistance is $5\\Omega$ at $25^{\\circ}C$.');
  assert.match(out, /2H 2 plus O 2 gives 2H 2O/i);
  assert.match(out, /5 ohms/i);
  assert.match(out, /25 degrees Celsius/i);
});

test('toSpokenText converts Unicode math operators and cleans punctuation', () => {
  const out = toSpokenText('Area = l × w — measured in m², at 90°.');
  assert.match(out, /times/i);
  assert.match(out, /m squared/i);
  assert.match(out, /90 degrees\./i);
});

test('buildChapterSegments builds ordered segments for every section of a chapter', () => {
  const sample: StudyLesson = {
    topicId: 'phy-motion',
    subjectId: 'physics',
    topicName: 'Motion',
    chapterTitle: 'Motion & Speed',
    subtitle: 'Understanding how objects move',
    estimatedReadMinutes: 5,
    introduction: 'Motion is a change in position with time.',
    sections: [
      {
        heading: 'Speed and Velocity',
        content: 'Use $v = \\frac{s}{t}$ to calculate average speed.',
        keyPoints: ['SI unit is m/s'],
      },
    ],
    keyDefinitions: [{ term: 'Velocity', meaning: 'Displacement per unit time.' }],
    realWorldExamples: ['A bus travelling from Lagos to Ibadan.'],
    memoryTips: ['Keep distance and time in SI units before dividing.'],
    chapterSummary: 'Motion connects distance, time, velocity, and acceleration.',
    generatedAt: 1,
  };

  const segments = buildChapterSegments(sample);
  assert.equal(segments.length, 6);
  assert.equal(segments[0].id, 'intro');
  assert.equal(segments[1].id, 'section-0');
  assert.equal(segments[2].id, 'definitions');
  assert.equal(segments[3].id, 'examples');
  assert.equal(segments[4].id, 'tips');
  assert.equal(segments[5].id, 'summary');
  assert.match(segments[1].text, /s divided by t/i);
});
