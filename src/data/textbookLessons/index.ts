import { StudyLesson } from '../../types';
import { BIOLOGY_LESSONS } from './biology';
import { CHEMISTRY_LESSONS } from './chemistry';
import { PHYSICS_LESSONS } from './physics';
import { ENGLISH_LESSONS } from './english';
import { MATHEMATICS_LESSONS } from './mathematics';

export {
  BIOLOGY_LESSONS,
  CHEMISTRY_LESSONS,
  PHYSICS_LESSONS,
  ENGLISH_LESSONS,
  MATHEMATICS_LESSONS,
};

export const ALL_BUILTIN_LESSONS: StudyLesson[] = [
  ...BIOLOGY_LESSONS,
  ...CHEMISTRY_LESSONS,
  ...PHYSICS_LESSONS,
  ...ENGLISH_LESSONS,
  ...MATHEMATICS_LESSONS,
];

export const BUILTIN_LESSONS_MAP: Record<string, StudyLesson> = ALL_BUILTIN_LESSONS.reduce(
  (acc, lesson) => {
    acc[lesson.topicId] = lesson;
    return acc;
  },
  {} as Record<string, StudyLesson>
);

export function getBuiltinLesson(topicId: string): StudyLesson | null {
  return BUILTIN_LESSONS_MAP[topicId] ?? null;
}
