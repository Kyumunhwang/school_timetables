import { describe, expect, it } from 'vitest';
import { removeEntityWithIntegrity, syncCardsWithLessons } from '../engine/cardSync';
import {
  analyzeDoublePeriodSuggestions,
  applyDoublePeriodSuggestions,
} from '../engine/doublePeriodAdvisor';
import { preScheduleTeacher } from '../engine/preScheduleTeacher';
import { toSlotIndex } from '../engine/slotUtils';
import { solveTimetable } from '../engine/solver';
import { evaluateCellForCard, validateTimetable } from '../engine/validator';
import { useTimetableStore } from '../store/useTimetableStore';
import { exportTimetableToCsv, importProjectFromCsv, parseProjectFromJson, serializeProjectToJson } from '../utils/exportUtils';
import { createDefaultSchoolProject, createMediumSchoolProject, createSmallDemoProject } from '../utils/samplePresets';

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

  it('6.1 FixedBlocks (LTE Mon P7 & CA Thu P5-7) block lessons and are respected by solver', () => {
    const proj = createDefaultSchoolProject();
    proj.lessons = [
      {
        id: 'l_m6_kor',
        subjectId: 's_kor',
        teacherIds: ['t_lee'],
        classTargets: [{ classId: 'c_m6' }],
        roomIds: ['r_202'],
        countPerWeek: 5,
        length: 1,
      },
    ];
    proj.cards = syncCardsWithLessons(proj.lessons, []);

    // Mon P7 (day=0, period=6) & Thu P5 (day=3, period=4) must be blocked
    expect(evaluateCellForCard(proj, proj.cards[0], 0, 6).status).toBe('blocked');
    expect(evaluateCellForCard(proj, proj.cards[0], 3, 4).status).toBe('blocked');

    const res = solveTimetable(proj, { mode: 'generate' });
    expect(res.success).toBe(true);
    for (const c of res.cards) {
      expect(c.day === 0 && c.period === 6).toBe(false);
      expect(c.day === 3 && (c.period === 4 || c.period === 5 || c.period === 6)).toBe(false);
    }
  });

  it('6.2 ElectiveBlock (HS Electives H9-H12) allows parallel electives and blocks regular lessons', () => {
    const proj = createDefaultSchoolProject();
    // Restrict HS Electives to ONLY 1 slot (Tue P2 => day=1, period=1, slot=8) to force parallel co-scheduling
    proj.electiveBlocks = [
      {
        id: 'eb_hs',
        name: 'HS Electives (H9-H12)',
        classIds: ['c_h9', 'c_h10', 'c_h11', 'c_h12'],
        slots: [1 * 7 + 1],
      },
    ];

    proj.lessons = [
      {
        id: 'l_elec_art',
        subjectId: 's_art',
        teacherIds: ['t_choi'],
        classTargets: [{ classId: 'c_h9' }],
        roomIds: ['r_205'],
        countPerWeek: 1,
        length: 1,
        electiveBlockId: 'eb_hs',
      },
      {
        id: 'l_elec_chn',
        subjectId: 's_chn',
        teacherIds: ['t_park'],
        classTargets: [{ classId: 'c_h9' }],
        roomIds: ['r_206'],
        countPerWeek: 1,
        length: 1,
        electiveBlockId: 'eb_hs',
      },
      {
        id: 'l_reg_math',
        subjectId: 's_math',
        teacherIds: ['t_kim'],
        classTargets: [{ classId: 'c_h9' }],
        roomIds: ['r_207'],
        countPerWeek: 1,
        length: 1,
      },
    ];
    proj.cards = syncCardsWithLessons(proj.lessons, []);

    const regCard = proj.cards.find((c) => c.lessonId === 'l_reg_math')!;
    // Regular H9 lesson cannot go into Tue P2 (reserved for HS Electives)
    expect(evaluateCellForCard(proj, regCard, 1, 1).status).toBe('blocked');

    const res = solveTimetable(proj, { mode: 'generate' });
    expect(res.success).toBe(true);
    expect(res.progress.hardConflicts).toBe(0);

    const elecCards = res.cards.filter((c) => c.lessonId !== 'l_reg_math');
    expect(elecCards.every((c) => c.day === 1 && c.period === 1)).toBe(true);
  });

  it('6.3 DoublePeriodAdvisor detects 5 periods across 4 available days and converts 5x1P -> 1x2P + 3x1P', () => {
    const proj = createDefaultSchoolProject();
    // Make teacher Kim unavailable on Friday (day=4) -> only 4 available days for 5 Math periods
    const kim = proj.teachers.find((t) => t.id === 't_kim')!;
    for (let p = 0; p < proj.school.periodsPerDay; p++) {
      kim.timeOff[toSlotIndex(4, p, proj.school.periodsPerDay)] = 'X';
    }

    proj.lessons = [
      {
        id: 'l_m6_mat5',
        subjectId: 's_math',
        teacherIds: ['t_kim'],
        classTargets: [{ classId: 'c_m6' }],
        roomIds: ['r_202'],
        countPerWeek: 5,
        length: 1,
      },
    ];
    proj.cards = syncCardsWithLessons(proj.lessons, []);

    const suggestions = analyzeDoublePeriodSuggestions(proj);
    expect(suggestions.length).toBe(1);
    expect(suggestions[0].proposedDoubleCount).toBe(1);
    expect(suggestions[0].proposedSingleCount).toBe(3);

    const updated = applyDoublePeriodSuggestions(proj, suggestions);
    expect(updated.lessons.some((l) => l.length === 2 && l.countPerWeek === 1)).toBe(true);
    expect(updated.lessons.some((l) => l.length === 1 && l.countPerWeek === 3)).toBe(true);

    const res = solveTimetable(updated, { mode: 'generate' });
    expect(res.success).toBe(true);
    expect(res.progress.hardConflicts).toBe(0);
  });

  it('6.4 PreScheduleTeacher places only target teacher on allowed days, locks cards, and preserves them on full Generate', () => {
    const proj = createDefaultSchoolProject();
    // Teacher Kim available ONLY on Tue (day=1) and Wed (day=2)
    const kim = proj.teachers.find((t) => t.id === 't_kim')!;
    for (let d = 0; d < proj.school.daysPerWeek; d++) {
      for (let p = 0; p < proj.school.periodsPerDay; p++) {
        kim.timeOff[toSlotIndex(d, p, proj.school.periodsPerDay)] =
          d === 1 || d === 2 ? 'O' : 'X';
      }
    }

    proj.lessons = [
      {
        id: 'l_m6_mat_kim',
        subjectId: 's_math',
        teacherIds: ['t_kim'],
        classTargets: [{ classId: 'c_m6' }],
        roomIds: ['r_202'],
        countPerWeek: 2,
        length: 1,
      },
      {
        id: 'l_m6_kor_lee',
        subjectId: 's_kor',
        teacherIds: ['t_lee'],
        classTargets: [{ classId: 'c_m6' }],
        roomIds: ['r_202'],
        countPerWeek: 3,
        length: 1,
      },
    ];
    proj.cards = syncCardsWithLessons(proj.lessons, []);

    // Step 1: Pre-schedule Kim only
    const preRes = preScheduleTeacher(proj, 't_kim');
    expect(preRes.success).toBe(true);
    expect(preRes.placedCount).toBe(2);

    const kimCards = preRes.cards.filter((c) => c.lessonId === 'l_m6_mat_kim');
    const leeCards = preRes.cards.filter((c) => c.lessonId === 'l_m6_kor_lee');
    expect(kimCards.every((c) => c.isLocked && (c.day === 1 || c.day === 2))).toBe(true);
    expect(leeCards.every((c) => c.day === null && !c.isLocked)).toBe(true);

    // Step 2: Run full Generate and verify Kim's locked cards stay in exact positions
    const fullRes = solveTimetable({ ...proj, cards: preRes.cards }, { mode: 'generate' });
    expect(fullRes.success).toBe(true);
    expect(fullRes.progress.hardConflicts).toBe(0);

    for (const before of kimCards) {
      const after = fullRes.cards.find((c) => c.id === before.id)!;
      expect(after.day).toBe(before.day);
      expect(after.period).toBe(before.period);
      expect(after.isLocked).toBe(true);
    }
  });

  it('6.5 LevelBlocks synchronize 3 MS English teachers, 2 HS English teachers, and keep MS vs HS disjoint', () => {
    const proj = createDefaultSchoolProject();
    // 3 MS English lessons (M6, M7, M8) with 3 different teachers + 2 HS English lessons (H9, H10) with 2 teachers
    proj.levelBlocks = [
      {
        id: 'lb_ms_eng',
        name: 'MS English Level (M6-M8)',
        classIds: ['c_m6', 'c_m7', 'c_m8'],
        teacherIds: ['t_kim', 't_lee', 't_park'],
        disjointBlockIds: ['lb_hs_eng'],
      },
      {
        id: 'lb_hs_eng',
        name: 'HS English Level (H9-H10)',
        classIds: ['c_h9', 'c_h10'],
        teacherIds: ['t_choi', 't_jung'],
        disjointBlockIds: ['lb_ms_eng'],
      },
    ];

    proj.lessons = [
      // MS English (3 teachers, 4 periods/week)
      {
        id: 'l_ms_eng_1',
        subjectId: 's_eng',
        teacherIds: ['t_kim'],
        classTargets: [{ classId: 'c_m6' }],
        roomIds: ['r_202'],
        countPerWeek: 4,
        length: 1,
        levelBlockId: 'lb_ms_eng',
      },
      {
        id: 'l_ms_eng_2',
        subjectId: 's_eng',
        teacherIds: ['t_lee'],
        classTargets: [{ classId: 'c_m7' }],
        roomIds: ['r_203'],
        countPerWeek: 4,
        length: 1,
        levelBlockId: 'lb_ms_eng',
      },
      {
        id: 'l_ms_eng_3',
        subjectId: 's_eng',
        teacherIds: ['t_park'],
        classTargets: [{ classId: 'c_m8' }],
        roomIds: ['r_204'],
        countPerWeek: 4,
        length: 1,
        levelBlockId: 'lb_ms_eng',
      },
      // HS English (2 teachers, 4 periods/week)
      {
        id: 'l_hs_eng_1',
        subjectId: 's_eng',
        teacherIds: ['t_choi'],
        classTargets: [{ classId: 'c_h9' }],
        roomIds: ['r_205'],
        countPerWeek: 4,
        length: 1,
        levelBlockId: 'lb_hs_eng',
      },
      {
        id: 'l_hs_eng_2',
        subjectId: 's_eng',
        teacherIds: ['t_jung'],
        classTargets: [{ classId: 'c_h10' }],
        roomIds: ['r_206'],
        countPerWeek: 4,
        length: 1,
        levelBlockId: 'lb_hs_eng',
      },
    ];
    proj.cards = syncCardsWithLessons(proj.lessons, []);

    const res = solveTimetable(proj, { mode: 'generate' });
    expect(res.success).toBe(true);
    expect(res.progress.hardConflicts).toBe(0);

    const msSlots = new Set<string>();
    const hsSlots = new Set<string>();

    // Verify MS 3 teachers share exact same (day, period) per instanceIndex
    for (let idx = 0; idx < 4; idx++) {
      const msGroup = res.cards.filter(
        (c) =>
          ['l_ms_eng_1', 'l_ms_eng_2', 'l_ms_eng_3'].includes(c.lessonId) &&
          c.instanceIndex === idx
      );
      expect(msGroup.length).toBe(3);
      const slotKey = `${msGroup[0].day}:${msGroup[0].period}`;
      expect(msGroup.every((c) => `${c.day}:${c.period}` === slotKey)).toBe(true);
      msSlots.add(slotKey);

      const hsGroup = res.cards.filter(
        (c) => ['l_hs_eng_1', 'l_hs_eng_2'].includes(c.lessonId) && c.instanceIndex === idx
      );
      expect(hsGroup.length).toBe(2);
      const hsKey = `${hsGroup[0].day}:${hsGroup[0].period}`;
      expect(hsGroup.every((c) => `${c.day}:${c.period}` === hsKey)).toBe(true);
      hsSlots.add(hsKey);
    }

    // Verify MS English and HS English never overlap
    for (const s of msSlots) {
      expect(hsSlots.has(s)).toBe(false);
    }
  });

  it('6.6 CSV Export -> Import round-trip restores placed cards, courseLabel, locks, and double periods', () => {
    const proj = createSmallDemoProject();
    proj.subjects[0].name = '국어';
    proj.lessons[0].courseLabel = 'Level A';
    const solved = solveTimetable(proj, { mode: 'test' });
    expect(solved.success).toBe(true);

    const fullProj = { ...proj, cards: solved.cards };
    fullProj.cards[0].isLocked = true;

    const csv = exportTimetableToCsv(fullProj);
    const emptyBase = { ...createSmallDemoProject(), lessons: [], cards: [] };
    emptyBase.subjects[0].name = '국어';

    const restored = importProjectFromCsv(csv, emptyBase);
    expect(restored.cards.length).toBe(fullProj.cards.length);
    expect(restored.cards.every((c) => c.day !== null && c.period !== null)).toBe(true);
    expect(restored.lessons.some((l) => l.courseLabel === 'Level A')).toBe(true);
    expect(restored.lessons.some((l) => l.length === 2)).toBe(true);
    expect(restored.cards.some((c) => c.isLocked)).toBe(true);
  });
});
