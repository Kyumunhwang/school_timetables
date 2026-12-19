import { describe, expect, it } from 'vitest';
import { removeEntityWithIntegrity, syncCardsWithLessons } from '../engine/cardSync';
import { toSlotIndex } from '../engine/slotUtils';
import { solveTimetable } from '../engine/solver';
import { evaluateCellForCard, validateTimetable } from '../engine/validator';
import { useTimetableStore } from '../store/useTimetableStore';
import { exportTimetableToCsv, parseProjectFromJson, serializeProjectToJson } from '../utils/exportUtils';
import { createMediumSchoolProject, createSmallDemoProject } from '../utils/samplePresets';

describe('QA.md Verification Suite', () => {
  it('1.1 Maintains referential integrity when deleting entities', () => {
    const proj = createSmallDemoProject();
    const afterSubjDel = removeEntityWithIntegrity(proj, 'subject', 's_math');
    expect(afterSubjDel.subjects.some((s) => s.id === 's_math')).toBe(false);
    expect(afterSubjDel.lessons.some((l) => l.subjectId === 's_math')).toBe(false);
    expect(
      afterSubjDel.cards.every((c) => afterSubjDel.lessons.some((l) => l.id === c.lessonId))
    ).toBe(true);

    const afterTeacherDel = removeEntityWithIntegrity(proj, 'teacher', 't_kim');
    expect(afterTeacherDel.teachers.some((t) => t.id === 't_kim')).toBe(false);
    expect(afterTeacherDel.lessons.some((l) => l.teacherIds.includes('t_kim'))).toBe(false);
  });

  it('1.3 Changing lesson countPerWeek from 3 to 4 adds 1 unplaced card', () => {
    const proj = createSmallDemoProject();
    const targetLesson = proj.lessons.find((l) => l.countPerWeek === 3)!;
    const beforeCount = proj.cards.length;
    const updatedLessons = proj.lessons.map((l) =>
      l.id === targetLesson.id ? { ...l, countPerWeek: 4 } : l
    );
    const nextCards = syncCardsWithLessons(updatedLessons, proj.cards);
    expect(nextCards.length).toBe(beforeCount + 1);
    const newCardsForLesson = nextCards.filter((c) => c.lessonId === targetLesson.id);
    expect(newCardsForLesson.length).toBe(4);
    expect(newCardsForLesson.some((c) => c.day === null && c.period === null)).toBe(true);
  });

  it('1.4 Double (2-period) lesson cannot be placed in the last period of the day or across break', () => {
    const proj = createSmallDemoProject();
    const doubleLesson = proj.lessons.find((l) => l.length === 2)!;
    const doubleCard = proj.cards.find((c) => c.lessonId === doubleLesson.id)!;

    // Last period of day (index 4 in 5-period day)
    const lastPeriodEval = evaluateCellForCard(proj, doubleCard, 0, 4);
    expect(lastPeriodEval.status).toBe('blocked');

    // Break after period index 2 in small demo -> starting at period 2 spans 2..3 across break
    const acrossBreakEval = evaluateCellForCard(proj, doubleCard, 0, 2);
    expect(acrossBreakEval.status).toBe('blocked');
  });

  it('2.1 & 2.2 Time-off X for teacher Wed P1-P2 and class Fri P5 are never violated', () => {
    const proj = createSmallDemoProject();
    const cls = proj.classes[0];
    // Class 1-1 Friday last period (day=4, period=4) = X
    cls.timeOff[toSlotIndex(4, 4, proj.school.periodsPerDay)] = 'X';

    const res = solveTimetable(proj, { mode: 'generate' });
    expect(res.success).toBe(true);

    const solvedProj = { ...proj, cards: res.cards };
    const validation = validateTimetable(solvedProj);
    expect(validation.hardCount).toBe(0);

    // Check t_kim Wed P1-P2 (day=2, p=0,1)
    for (const card of res.cards) {
      const lesson = proj.lessons.find((l) => l.id === card.lessonId)!;
      if (lesson.teacherIds.includes('t_kim') && card.day === 2) {
        expect(card.period).not.toBe(0);
        expect(card.period).not.toBe(1);
      }
      if (lesson.classTargets.some((ct) => ct.classId === cls.id) && card.day === 4) {
        expect(card.period).not.toBe(4);
      }
    }
  });

  it('3.1 Small-scale test: 3 classes, 5 teachers, 5x5 solves in < 1s with 0 hard conflicts', () => {
    const proj = createSmallDemoProject();
    const t0 = performance.now();
    const res = solveTimetable(proj, { mode: 'generate' });
    const elapsed = performance.now() - t0;

    expect(res.success).toBe(true);
    expect(res.progress.placedCount).toBe(proj.cards.length);
    expect(res.progress.hardConflicts).toBe(0);
    expect(elapsed).toBeLessThan(1000);
  });

  it('3.2 Medium-scale test: 12 classes, 20 teachers, 5x7 solves cleanly with 0 hard conflicts', () => {
    const proj = createMediumSchoolProject();
    const res = solveTimetable(proj, { mode: 'generate' });

    expect(res.success).toBe(true);
    expect(res.progress.placedCount).toBe(proj.cards.length);
    expect(res.progress.hardConflicts).toBe(0);
  });

  it('3.3 Impossible condition test: detects teacher overload without infinite loop', () => {
    const proj = createSmallDemoProject();
    // Make t_kim require 28 periods (e.g., 7 lessons * 4 = 28) when total slots = 25
    const extraLesson = {
      ...proj.lessons[0],
      id: 'l_overload',
      countPerWeek: 16,
    };
    proj.lessons.push(extraLesson);
    proj.cards = syncCardsWithLessons(proj.lessons, proj.cards);

    const res = solveTimetable(proj, { mode: 'generate' });
    expect(res.success).toBe(false);
    expect(res.diagnostics.some((d) => d.includes('Kim Chul-soo') && d.includes('required'))).toBe(
      true
    );
  });

  it('3.4 Lock preservation test: 5 locked cards remain in exact positions after re-solve', () => {
    const proj = createSmallDemoProject();
    const initial = solveTimetable(proj, { mode: 'test' });
    expect(initial.success).toBe(true);

    const lockedIds = new Set<string>();
    const lockedCards = initial.cards.map((c, idx) => {
      if (idx < 5) {
        lockedIds.add(c.id);
        return { ...c, isLocked: true };
      }
      return { ...c, day: null, period: null, isLocked: false };
    });

    const reSolved = solveTimetable({ ...proj, cards: lockedCards }, { mode: 'generate' });
    expect(reSolved.success).toBe(true);

    for (const orig of lockedCards) {
      if (!lockedIds.has(orig.id)) continue;
      const after = reSolved.cards.find((c) => c.id === orig.id)!;
      expect(after.day).toBe(orig.day);
      expect(after.period).toBe(orig.period);
      expect(after.roomId).toBe(orig.roomId);
      expect(after.isLocked).toBe(true);
    }
  });

  it('4.3 & 4.4 Swap and Undo/Redo 12x maintain exact state consistency', () => {
    const store = useTimetableStore.getState();
    const proj = createSmallDemoProject();
    const solved = solveTimetable(proj, { mode: 'test' });
    store.loadProject({ ...proj, cards: solved.cards });

    const placed = useTimetableStore
      .getState()
      .project.cards.filter((c) => c.day !== null && c.period !== null);
    const snapshot0 = useTimetableStore.getState().project.cards;

    for (let i = 0; i < 12; i++) {
      const a = placed[i % placed.length];
      const b = placed[(i + 1) % placed.length];
      useTimetableStore.getState().swapCards(a.id, b.id);
    }

    for (let i = 0; i < 12; i++) {
      useTimetableStore.getState().undo();
    }
    expect(useTimetableStore.getState().project.cards).toEqual(snapshot0);

    for (let i = 0; i < 12; i++) {
      useTimetableStore.getState().redo();
    }
    expect(useTimetableStore.getState().undoStack.length).toBe(12);
  });

  it('5.2 & 5.3 JSON round-trip and CSV UTF-8 BOM export', () => {
    const proj = createSmallDemoProject();
    proj.subjects[0].name = '국어'; // Korean text check for Excel BOM
    const solved = solveTimetable(proj, { mode: 'test' });
    const fullProj = { ...proj, cards: solved.cards };
    fullProj.cards[0].isLocked = true;

    const json = serializeProjectToJson(fullProj);
    const restored = parseProjectFromJson(json);
    expect(restored.subjects[0].color).toBe(fullProj.subjects[0].color);
    expect(restored.teachers[0].timeOff).toEqual(fullProj.teachers[0].timeOff);
    expect(restored.cards[0].isLocked).toBe(true);

    const csv = exportTimetableToCsv(fullProj);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('국어');
  });
});
