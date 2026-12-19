import type { Card, Lesson, TimetableProject } from '../types/timetable';

/**
 * Generates a unique ID with a prefix.
 */
export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Synchronizes the flat Card list with Lesson definitions.
 * - Preserves existing placed & locked cards when countPerWeek increases or stays same.
 * - Adds new unplaced cards if countPerWeek increases (e.g. 3 -> 4).
 * - Removes excess cards (unplaced first, then unlocked placed, then locked) if countPerWeek decreases.
 * - Removes cards whose lessonId no longer exists.
 */
export function syncCardsWithLessons(lessons: Lesson[], existingCards: Card[]): Card[] {
  const lessonMap = new Map<string, Lesson>();
  for (const lesson of lessons) {
    lessonMap.set(lesson.id, lesson);
  }

  const cardsByLesson = new Map<string, Card[]>();
  for (const card of existingCards) {
    if (!lessonMap.has(card.lessonId)) continue;
    const list = cardsByLesson.get(card.lessonId) ?? [];
    list.push(card);
    cardsByLesson.set(card.lessonId, list);
  }

  const nextCards: Card[] = [];

  for (const lesson of lessons) {
    const current = [...(cardsByLesson.get(lesson.id) ?? [])];
    current.sort((a, b) => a.instanceIndex - b.instanceIndex);

    if (current.length > lesson.countPerWeek) {
      // Prioritize keeping locked cards, then placed cards, then lower instanceIndex
      const prioritized = [...current].sort((a, b) => {
        if (a.isLocked !== b.isLocked) return a.isLocked ? -1 : 1;
        const aPlaced = a.day !== null && a.period !== null;
        const bPlaced = b.day !== null && b.period !== null;
        if (aPlaced !== bPlaced) return aPlaced ? -1 : 1;
        return a.instanceIndex - b.instanceIndex;
      });
      const kept = prioritized.slice(0, lesson.countPerWeek);
      kept.forEach((c, idx) => {
        nextCards.push({ ...c, instanceIndex: idx });
      });
    } else {
      current.forEach((c, idx) => {
        nextCards.push({ ...c, instanceIndex: idx });
      });
      for (let i = current.length; i < lesson.countPerWeek; i++) {
        nextCards.push({
          id: createId('card'),
          lessonId: lesson.id,
          instanceIndex: i,
          day: null,
          period: null,
          roomId: lesson.roomIds.length === 1 ? lesson.roomIds[0] : null,
          isLocked: false,
        });
      }
    }
  }

  return nextCards;
}

/**
 * Maintains referential integrity across Lessons and Cards when an entity is deleted.
 */
export function removeEntityWithIntegrity(
  project: TimetableProject,
  entityType: 'subject' | 'class' | 'classroom' | 'teacher',
  entityId: string
): TimetableProject {
  let subjects = project.subjects;
  let classes = project.classes;
  let classrooms = project.classrooms;
  let teachers = project.teachers;
  let lessons = project.lessons;
  let cards = project.cards;

  if (entityType === 'subject') {
    subjects = subjects.filter((s) => s.id !== entityId);
    lessons = lessons.filter((l) => l.subjectId !== entityId);
    teachers = teachers.map((t) => ({
      ...t,
      subjectIds: t.subjectIds.filter((sid) => sid !== entityId),
    }));
  } else if (entityType === 'class') {
    classes = classes.filter((c) => c.id !== entityId);
    lessons = lessons
      .map((l) => ({
        ...l,
        classTargets: l.classTargets.filter((ct) => ct.classId !== entityId),
      }))
      .filter((l) => l.classTargets.length > 0);
  } else if (entityType === 'classroom') {
    classrooms = classrooms.filter((r) => r.id !== entityId);
    subjects = subjects.map((s) =>
      s.defaultRoomId === entityId ? { ...s, defaultRoomId: undefined } : s
    );
    lessons = lessons.map((l) => ({
      ...l,
      roomIds: l.roomIds.filter((rid) => rid !== entityId),
    }));
    cards = cards.map((c) => (c.roomId === entityId ? { ...c, roomId: null } : c));
  } else if (entityType === 'teacher') {
    teachers = teachers.filter((t) => t.id !== entityId);
    classes = classes.map((c) =>
      c.homeroomTeacherId === entityId ? { ...c, homeroomTeacherId: undefined } : c
    );
    lessons = lessons
      .map((l) => ({
        ...l,
        teacherIds: l.teacherIds.filter((tid) => tid !== entityId),
      }))
      .filter((l) => l.teacherIds.length > 0);
  }

  const syncedCards = syncCardsWithLessons(lessons, cards);
  return {
    ...project,
    subjects,
    classes,
    classrooms,
    teachers,
    lessons,
    cards: syncedCards,
    updatedAt: new Date().toISOString(),
  };
}
