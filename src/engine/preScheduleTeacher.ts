import { solveTimetable } from './solver';
import type { Card, Lesson, TimetableProject } from '../types/timetable';

export interface PreScheduleResult {
  success: boolean;
  cards: Card[];
  placedCount: number;
  totalTeacherCards: number;
  diagnostics: string[];
}

/**
 * Schedules ONLY the specified teacher's unlocked cards first (respecting all FixedBlocks,
 * ElectiveBlocks, Time-off, and already-locked cards of any teacher), then locks them.
 * Other teachers' unlocked cards are left untouched.
 */
export function preScheduleTeacher(
  project: TimetableProject,
  teacherId: string
): PreScheduleResult {
  const lessonById = new Map<string, Lesson>(project.lessons.map((l) => [l.id, l]));

  const isTargetTeacherCard = (card: Card): boolean => {
    const lesson = lessonById.get(card.lessonId);
    return Boolean(lesson && lesson.teacherIds.includes(teacherId));
  };

  const targetCards = project.cards.filter(isTargetTeacherCard);
  if (targetCards.length === 0) {
    return {
      success: false,
      cards: project.cards,
      placedCount: 0,
      totalTeacherCards: 0,
      diagnostics: ['No lessons assigned to this teacher yet.'],
    };
  }

  // Build a sub-project containing:
  // 1) Already-locked cards from OTHER teachers (kept locked as obstacles)
  // 2) All cards belonging to the target teacher (unlocked ones cleared so solver places them cleanly)
  const lockedOtherCards = project.cards.filter(
    (c) => !isTargetTeacherCard(c) && c.isLocked && c.day !== null && c.period !== null
  );
  const resetTargetCards = targetCards.map((c) =>
    c.isLocked ? c : { ...c, day: null, period: null }
  );

  const subProject: TimetableProject = {
    ...project,
    cards: [...lockedOtherCards, ...resetTargetCards],
  };

  const solveRes = solveTimetable(subProject, { mode: 'generate' });

  const solvedTargetMap = new Map<string, Card>();
  for (const c of solveRes.cards) {
    if (isTargetTeacherCard(c)) {
      const placed = c.day !== null && c.period !== null;
      solvedTargetMap.set(c.id, placed ? { ...c, isLocked: true } : c);
    }
  }

  const mergedCards = project.cards.map((orig) => solvedTargetMap.get(orig.id) ?? orig);
  const placedCount = Array.from(solvedTargetMap.values()).filter(
    (c) => c.day !== null && c.period !== null
  ).length;

  return {
    success: placedCount === targetCards.length && solveRes.progress.hardConflicts === 0,
    cards: mergedCards,
    placedCount,
    totalTeacherCards: targetCards.length,
    diagnostics: solveRes.diagnostics,
  };
}
