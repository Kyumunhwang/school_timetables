import { createId, syncCardsWithLessons } from './cardSync';
import { compileContext } from './occupancy';
import { canFitConsecutiveInDay, toSlotIndex } from './slotUtils';
import type { DoublePeriodSuggestion, Lesson, TimetableProject } from '../types/timetable';

/**
 * Analyzes lessons to detect where a single-period (length=1) lesson cannot be spread
 * within daily subject limits (e.g., maxPerDay=1) and proposes converting excess periods
 * into Double (2P) lessons.
 */
export function analyzeDoublePeriodSuggestions(
  project: TimetableProject
): DoublePeriodSuggestion[] {
  const { school, subjects, classes, lessons, cards } = project;
  const ctx = compileContext(project);
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const classById = new Map(classes.map((c) => [c.id, c]));
  const lessonById = new Map(lessons.map((l) => [l.id, l]));

  // Map lessonId -> count of days where staticValidStarts has >=1 valid slot
  const availableDaysByLesson = new Map<string, Set<number>>();
  const hasDoubleSlotByLesson = new Map<string, boolean>();

  for (const cCard of ctx.cards) {
    const daySet = availableDaysByLesson.get(cCard.lessonId) ?? new Set<number>();
    for (let d = 0; d < school.daysPerWeek; d++) {
      for (let p = 0; p < school.periodsPerDay; p++) {
        const s = toSlotIndex(d, p, school.periodsPerDay);
        if (cCard.staticValidStarts[s] === 1) {
          daySet.add(d);
        }
      }
    }
    availableDaysByLesson.set(cCard.lessonId, daySet);
  }

  // Also check if a length=2 slot is structurally possible for each candidate lesson
  for (const lesson of lessons) {
    if (lesson.length !== 1 || lesson.countPerWeek < 2 || lesson.electiveBlockId) continue;
    let canDouble = false;
    const subj = subjectById.get(lesson.subjectId);
    for (let d = 0; d < school.daysPerWeek && !canDouble; d++) {
      for (let p = 0; p < school.periodsPerDay && !canDouble; p++) {
        if (!canFitConsecutiveInDay(p, 2, school.periodsPerDay, school.periods)) continue;
        // Check static time-off for both p and p+1
        let ok = true;
        for (let off = 0; off < 2; off++) {
          const slot = toSlotIndex(d, p + off, school.periodsPerDay);
          if (subj && ctx.subjectTimeOff[ctx.subjectIndexById.get(subj.id)! * ctx.totalSlots + slot] === 2) {
            ok = false;
            break;
          }
          for (const tid of lesson.teacherIds) {
            const tIdx = ctx.teacherIndexById.get(tid);
            if (tIdx !== undefined && ctx.teacherTimeOff[tIdx * ctx.totalSlots + slot] === 2) {
              ok = false;
              break;
            }
          }
          if (!ok) break;
          for (const ct of lesson.classTargets) {
            const cIdx = ctx.classIndexById.get(ct.classId);
            if (cIdx !== undefined && ctx.classTimeOff[cIdx * ctx.totalSlots + slot] === 2) {
              ok = false;
              break;
            }
          }
          if (!ok) break;
        }
        if (ok) canDouble = true;
      }
    }
    hasDoubleSlotByLesson.set(lesson.id, canDouble);
  }

  // Detect post-solve same-day duplicates for (classId, subjectId)
  const duplicateDayByLesson = new Map<string, string>();
  const classSubjDayCards = new Map<string, { day: number; lessonIds: string[] }>();

  for (const card of cards) {
    if (card.day === null || card.period === null) continue;
    const lesson = lessonById.get(card.lessonId);
    if (!lesson || lesson.length !== 1 || lesson.electiveBlockId) continue;
    for (const ct of lesson.classTargets) {
      const key = `${ct.classId}::${lesson.subjectId}::${card.day}`;
      const entry = classSubjDayCards.get(key) ?? { day: card.day, lessonIds: [] };
      entry.lessonIds.push(lesson.id);
      classSubjDayCards.set(key, entry);
    }
  }

  for (const [, entry] of classSubjDayCards.entries()) {
    if (entry.lessonIds.length >= 2) {
      const dName = school.dayNames[entry.day] ?? `D${entry.day + 1}`;
      for (const lid of entry.lessonIds) {
        if (!duplicateDayByLesson.has(lid)) {
          duplicateDayByLesson.set(lid, dName);
        }
      }
    }
  }

  const suggestions: DoublePeriodSuggestion[] = [];

  for (const lesson of lessons) {
    if (lesson.length !== 1 || lesson.countPerWeek < 2 || lesson.electiveBlockId) continue;
    if (!hasDoubleSlotByLesson.get(lesson.id)) continue;

    const subj = subjectById.get(lesson.subjectId);
    if (!subj || subj.maxPerDay <= 0) continue;

    const availDays = availableDaysByLesson.get(lesson.id)?.size ?? school.daysPerWeek;
    const maxSpreadCapacity = availDays * subj.maxPerDay;
    const dupDay = duplicateDayByLesson.get(lesson.id);

    let reason: string | null = null;
    let neededDoubles = 0;

    if (lesson.countPerWeek > maxSpreadCapacity) {
      neededDoubles = Math.min(
        lesson.countPerWeek - maxSpreadCapacity,
        Math.floor(lesson.countPerWeek / 2)
      );
      reason = `Only ${availDays} available day(s) for ${lesson.countPerWeek} periods/week (max ${subj.maxPerDay}/day)`;
    } else if (dupDay) {
      neededDoubles = 1;
      reason = `Same-day duplicate occurred on ${dupDay} under current teacher/room constraints`;
    }

    if (!reason || neededDoubles <= 0) continue;

    const proposedDoubleCount = neededDoubles;
    const proposedSingleCount = lesson.countPerWeek - proposedDoubleCount * 2;

    const primaryClassId = lesson.classTargets[0]?.classId ?? '';
    const className = lesson.classTargets
      .map((ct) => classById.get(ct.classId)?.short ?? ct.classId)
      .join('/');

    suggestions.push({
      id: `sug_${lesson.id}`,
      lessonId: lesson.id,
      classId: primaryClassId,
      subjectId: subj.id,
      className,
      subjectName: subj.name,
      currentCount: lesson.countPerWeek,
      proposedDoubleCount,
      proposedSingleCount,
      reason,
    });
  }

  return suggestions;
}

/**
 * Applies selected DoublePeriodSuggestions to project.lessons and synchronizes cards.
 */
export function applyDoublePeriodSuggestions(
  project: TimetableProject,
  suggestions: DoublePeriodSuggestion[]
): TimetableProject {
  const sugByLessonId = new Map(suggestions.map((s) => [s.lessonId, s]));
  const nextLessons: Lesson[] = [];

  for (const lesson of project.lessons) {
    const sug = sugByLessonId.get(lesson.id);
    if (!sug) {
      nextLessons.push(lesson);
      continue;
    }

    if (sug.proposedSingleCount > 0) {
      nextLessons.push({
        ...lesson,
        countPerWeek: sug.proposedSingleCount,
      });
      nextLessons.push({
        ...lesson,
        id: createId('les'),
        countPerWeek: sug.proposedDoubleCount,
        length: 2,
      });
    } else {
      nextLessons.push({
        ...lesson,
        countPerWeek: sug.proposedDoubleCount,
        length: 2,
      });
    }
  }

  return {
    ...project,
    lessons: nextLessons,
    cards: syncCardsWithLessons(nextLessons, project.cards),
    updatedAt: new Date().toISOString(),
  };
}
