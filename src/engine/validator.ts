import type {
  Card,
  CellEvaluation,
  ConflictItem,
  Lesson,
  TimetableProject,
} from '../types/timetable';
import { PENALTY_WEIGHTS } from './constants';
import { canFitConsecutiveInDay, formatSlotLabel, getTotalSlots, normalizeTimeOff, toSlotIndex } from './slotUtils';

export interface ValidationSummary {
  conflicts: ConflictItem[];
  hardCount: number;
  softCount: number;
  softPenalty: number;
}

function classTargetsConflict(
  a: { classId: string; groupId?: string },
  b: { classId: string; groupId?: string }
): boolean {
  if (a.classId !== b.classId) return false;
  if (!a.groupId || !b.groupId) return true;
  return a.groupId === b.groupId;
}

function describeCard(card: Card, project: TimetableProject): string {
  const lesson = project.lessons.find((l) => l.id === card.lessonId);
  if (!lesson) return card.id;
  const subj = project.subjects.find((s) => s.id === lesson.subjectId);
  const classNames = lesson.classTargets
    .map((ct) => {
      const cls = project.classes.find((c) => c.id === ct.classId);
      if (!cls) return '';
      if (!ct.groupId) return cls.short;
      const grp = cls.groups.find((g) => g.id === ct.groupId);
      return grp ? `${cls.short}(${grp.name})` : cls.short;
    })
    .filter(Boolean)
    .join('/');
  return `${classNames} ${subj?.short ?? 'Lesson'}`.trim();
}

/**
 * Pre-flight feasibility check before running the automatic solver.
 * Catches impossible resource/time-off demands immediately so the solver never hangs.
 */
export function checkFeasibility(project: TimetableProject): string[] {
  const errors: string[] = [];
  const { school, teachers, classes, classrooms, subjects, lessons, cards } = project;
  const totalSlots = getTotalSlots(school);

  const lessonById = new Map<string, Lesson>(lessons.map((l) => [l.id, l]));

  // 1. Teacher capacity vs available non-X slots
  for (const teacher of teachers) {
    const timeOff = normalizeTimeOff(teacher.timeOff, totalSlots);
    const availableSlots = timeOff.filter((s) => s !== 'X').length;
    let requiredPeriods = 0;
    for (const card of cards) {
      const lesson = lessonById.get(card.lessonId);
      if (lesson && lesson.teacherIds.includes(teacher.id)) {
        requiredPeriods += lesson.length;
      }
    }
    if (requiredPeriods > availableSlots) {
      errors.push(
        `${teacher.name}: required ${requiredPeriods} periods > available ${availableSlots} slots`
      );
    }
  }

  // 2. Class capacity vs available non-X slots (whole-class periods, excluding FixedBlocks)
  const fixedBlocks = project.fixedBlocks ?? [];
  for (const cls of classes) {
    const timeOff = normalizeTimeOff(cls.timeOff, totalSlots);
    const fixedBlockedSlots = new Set<number>();
    for (const fb of fixedBlocks) {
      if (fb.classIds.length === 0 || fb.classIds.includes(cls.id)) {
        for (const s of fb.slots) fixedBlockedSlots.add(s);
      }
    }
    const availableSlots = timeOff.filter(
      (s, idx) => s !== 'X' && !fixedBlockedSlots.has(idx)
    ).length;
    let wholeRequired = 0;
    const groupRequired = new Map<string, number>();

    for (const card of cards) {
      const lesson = lessonById.get(card.lessonId);
      if (!lesson || lesson.electiveBlockId) continue; // elective lessons share parallel slots
      for (const ct of lesson.classTargets) {
        if (ct.classId !== cls.id) continue;
        if (!ct.groupId) {
          wholeRequired += lesson.length;
        } else {
          groupRequired.set(ct.groupId, (groupRequired.get(ct.groupId) ?? 0) + lesson.length);
        }
      }
    }
    const maxGroup = groupRequired.size > 0 ? Math.max(...groupRequired.values()) : 0;
    const effectiveRequired = wholeRequired + maxGroup;
    if (effectiveRequired > availableSlots) {
      errors.push(
        `Class ${cls.name}: required ${effectiveRequired} periods > available ${availableSlots} slots`
      );
    }
  }

  // 3. Dedicated single-room capacity
  for (const room of classrooms) {
    const timeOff = normalizeTimeOff(room.timeOff, totalSlots);
    const availableSlots = timeOff.filter((s) => s !== 'X').length;
    let required = 0;
    for (const card of cards) {
      const lesson = lessonById.get(card.lessonId);
      if (lesson && lesson.roomIds.length === 1 && lesson.roomIds[0] === room.id) {
        required += lesson.length;
      }
    }
    if (required > availableSlots) {
      errors.push(
        `Room ${room.name}: required ${required} periods > available ${availableSlots} slots`
      );
    }
  }

  // 4. Individual card valid-start check (e.g. double/triple with no consecutive slots)
  for (const card of cards) {
    const lesson = lessonById.get(card.lessonId);
    if (!lesson) continue;
    const subj = subjects.find((s) => s.id === lesson.subjectId);
    if (!subj) continue;

    let validStarts = 0;
    for (let d = 0; d < school.daysPerWeek; d++) {
      for (let p = 0; p < school.periodsPerDay; p++) {
        if (!canFitConsecutiveInDay(p, lesson.length, school.periodsPerDay, school.periods)) {
          continue;
        }
        let ok = true;
        for (let off = 0; off < lesson.length; off++) {
          const slot = toSlotIndex(d, p + off, school.periodsPerDay);
          if (normalizeTimeOff(subj.timeOff, totalSlots)[slot] === 'X') {
            ok = false;
            break;
          }
          for (const tid of lesson.teacherIds) {
            const t = teachers.find((x) => x.id === tid);
            if (t && normalizeTimeOff(t.timeOff, totalSlots)[slot] === 'X') {
              ok = false;
              break;
            }
          }
          if (!ok) break;
          for (const ct of lesson.classTargets) {
            const c = classes.find((x) => x.id === ct.classId);
            if (c && normalizeTimeOff(c.timeOff, totalSlots)[slot] === 'X') {
              ok = false;
              break;
            }
          }
          if (!ok) break;
        }
        if (ok) validStarts++;
      }
    }
    if (validStarts === 0) {
      errors.push(
        `Lesson "${describeCard(card, project)}" (length ${lesson.length}) has 0 valid time slots.`
      );
    }
  }

  return errors;
}

/**
 * Evaluates whether `card` can be placed at `(targetDay, targetPeriod)` (for 16ms UI cell highlighting).
 * Optionally ignores `ignoreCardIds` (useful for evaluating swaps).
 */
export function evaluateCellForCard(
  project: TimetableProject,
  card: Card,
  targetDay: number,
  targetPeriod: number,
  ignoreCardIds: Set<string> = new Set([card.id])
): CellEvaluation {
  const { school, lessons, subjects, teachers, classes, classrooms, cards } = project;
  const lesson = lessons.find((l) => l.id === card.lessonId);
  if (!lesson) {
    return { status: 'blocked', reasons: ['Lesson definition missing'], penaltyDelta: 0 };
  }

  const totalSlots = getTotalSlots(school);
  const reasons: string[] = [];
  let hasHard = false;
  let hasSoft = false;
  let penaltyDelta = 0;

  // 1. Consecutive boundary check
  if (!canFitConsecutiveInDay(targetPeriod, lesson.length, school.periodsPerDay, school.periods)) {
    hasHard = true;
    reasons.push(
      `Length-${lesson.length} lesson cannot fit starting at ${formatSlotLabel(targetDay, targetPeriod, school)} (day/break boundary)`
    );
    return { status: 'blocked', reasons, penaltyDelta: 0 };
  }

  const subj = subjects.find((s) => s.id === lesson.subjectId);
  const lessonTeachers = lesson.teacherIds
    .map((id) => teachers.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));
  const lessonClasses = lesson.classTargets
    .map((ct) => ({
      target: ct,
      cls: classes.find((c) => c.id === ct.classId),
    }))
    .filter((x): x is { target: typeof x.target; cls: NonNullable<typeof x.cls> } => Boolean(x.cls));

  const lessonById = new Map<string, Lesson>(lessons.map((l) => [l.id, l]));

  const fixedBlocks = project.fixedBlocks ?? [];
  const electiveBlocks = project.electiveBlocks ?? [];
  const electiveBlock = lesson.electiveBlockId
    ? electiveBlocks.find((eb) => eb.id === lesson.electiveBlockId)
    : undefined;

  // 2. Check each occupied period offset
  for (let off = 0; off < lesson.length; off++) {
    const p = targetPeriod + off;
    const slot = toSlotIndex(targetDay, p, school.periodsPerDay);
    const slotLabel = formatSlotLabel(targetDay, p, school);

    // FixedBlock check
    for (const fb of fixedBlocks) {
      if (!fb.slots.includes(slot)) continue;
      const appliesToClass =
        fb.classIds.length === 0 ||
        lesson.classTargets.some((ct) => fb.classIds.includes(ct.classId));
      if (appliesToClass) {
        hasHard = true;
        reasons.push(`${slotLabel}: Blocked by Fixed Block (${fb.short})`);
      }
    }

    // ElectiveBlock check
    if (electiveBlock) {
      if (!electiveBlock.slots.includes(slot)) {
        hasHard = true;
        reasons.push(`${slotLabel}: Outside "${electiveBlock.name}" allowed slots`);
      }
    } else {
      for (const eb of electiveBlocks) {
        if (!eb.slots.includes(slot)) continue;
        if (lesson.classTargets.some((ct) => eb.classIds.includes(ct.classId))) {
          hasHard = true;
          reasons.push(`${slotLabel}: Reserved for "${eb.name}"`);
        }
      }
    }

    // Subject Time-off
    if (subj) {
      const st = normalizeTimeOff(subj.timeOff, totalSlots)[slot];
      if (st === 'X') {
        hasHard = true;
        reasons.push(`${slotLabel}: Subject "${subj.name}" Time-off (X)`);
      } else if (st === '?') {
        hasSoft = true;
        penaltyDelta += PENALTY_WEIGHTS.TIME_OFF_SOFT;
        reasons.push(`${slotLabel}: Subject "${subj.name}" non-preferred (?)`);
      }
    }

    // Teacher Time-off
    for (const t of lessonTeachers) {
      const st = normalizeTimeOff(t.timeOff, totalSlots)[slot];
      if (st === 'X') {
        hasHard = true;
        reasons.push(`${slotLabel}: ${t.name} Time-off (X)`);
      } else if (st === '?') {
        hasSoft = true;
        penaltyDelta += PENALTY_WEIGHTS.TIME_OFF_SOFT;
        reasons.push(`${slotLabel}: ${t.name} non-preferred (?)`);
      }
    }

    // Class Time-off
    for (const { cls } of lessonClasses) {
      const st = normalizeTimeOff(cls.timeOff, totalSlots)[slot];
      if (st === 'X') {
        hasHard = true;
        reasons.push(`${slotLabel}: Class ${cls.name} Time-off (X)`);
      } else if (st === '?') {
        hasSoft = true;
        penaltyDelta += PENALTY_WEIGHTS.TIME_OFF_SOFT;
        reasons.push(`${slotLabel}: Class ${cls.name} non-preferred (?)`);
      }
    }

    // Clashes against other placed cards occupying (targetDay, p)
    const occupiedRooms = new Set<string>();
    for (const other of cards) {
      if (ignoreCardIds.has(other.id)) continue;
      if (other.day !== targetDay || other.period === null) continue;
      const otherLesson = lessonById.get(other.lessonId);
      if (!otherLesson) continue;
      if (p < other.period || p >= other.period + otherLesson.length) continue;

      if (other.roomId) occupiedRooms.add(other.roomId);

      // Teacher clash
      for (const t of lessonTeachers) {
        if (otherLesson.teacherIds.includes(t.id)) {
          hasHard = true;
          reasons.push(
            `${slotLabel}: ${t.name} teacher clash (${describeCard(other, project)})`
          );
        }
      }

      // Class/group clash (skip if both lessons belong to the same ElectiveBlock or LevelBlock)
      const sameElectiveBlock =
        Boolean(lesson.electiveBlockId) &&
        lesson.electiveBlockId === otherLesson.electiveBlockId;
      const sameLevelBlock =
        Boolean(lesson.levelBlockId) &&
        lesson.levelBlockId === otherLesson.levelBlockId;

      if (!sameElectiveBlock && !sameLevelBlock) {
        for (const ctA of lesson.classTargets) {
          for (const ctB of otherLesson.classTargets) {
            if (classTargetsConflict(ctA, ctB)) {
              const clsName = classes.find((c) => c.id === ctA.classId)?.short ?? ctA.classId;
              hasHard = true;
              reasons.push(
                `${slotLabel}: Class ${clsName} clash (${describeCard(other, project)})`
              );
            }
          }
        }
      }

      // LevelBlock disjointness check
      if (lesson.levelBlockId && otherLesson.levelBlockId && lesson.levelBlockId !== otherLesson.levelBlockId) {
        const lb = (project.levelBlocks ?? []).find((x) => x.id === lesson.levelBlockId);
        const otherLb = (project.levelBlocks ?? []).find((x) => x.id === otherLesson.levelBlockId);
        if (
          lb?.disjointBlockIds.includes(otherLesson.levelBlockId) ||
          otherLb?.disjointBlockIds.includes(lesson.levelBlockId)
        ) {
          hasHard = true;
          reasons.push(
            `${slotLabel}: Level block "${lb?.name ?? lesson.levelBlockId}" cannot overlap with "${otherLb?.name ?? otherLesson.levelBlockId}"`
          );
        }
      }
    }

    // Room availability check
    if (classrooms.length > 0) {
      const candidateRoomIds =
        lesson.roomIds.length > 0 ? lesson.roomIds : classrooms.map((r) => r.id);
      const anyRoomFree = candidateRoomIds.some((rid) => {
        if (occupiedRooms.has(rid)) return false;
        const r = classrooms.find((x) => x.id === rid);
        if (!r) return false;
        return normalizeTimeOff(r.timeOff, totalSlots)[slot] !== 'X';
      });
      if (!anyRoomFree) {
        hasHard = true;
        reasons.push(`${slotLabel}: No allowed classroom available`);
      }
    }
  }

  // 3. Soft check: Same subject already placed on targetDay for the same class
  if (subj && subj.maxPerDay > 0) {
    for (const ctA of lesson.classTargets) {
      let sameDayCount = 1; // including this card
      for (const other of cards) {
        if (ignoreCardIds.has(other.id)) continue;
        if (other.day !== targetDay || other.period === null) continue;
        const otherLesson = lessonById.get(other.lessonId);
        if (!otherLesson || otherLesson.subjectId !== lesson.subjectId) continue;
        if (otherLesson.classTargets.some((ctB) => classTargetsConflict(ctA, ctB))) {
          sameDayCount++;
        }
      }
      if (sameDayCount > subj.maxPerDay) {
        hasSoft = true;
        penaltyDelta += PENALTY_WEIGHTS.SUBJECT_SAME_DAY_EXTRA;
        reasons.push(
          `${school.dayNames[targetDay] ?? `D${targetDay + 1}`}: "${subj.short}" exceeds daily limit (${sameDayCount} > ${subj.maxPerDay})`
        );
      }
    }
  }

  // 4. Morning preference soft check
  if (subj?.preferMorning && targetPeriod >= Math.ceil(school.periodsPerDay / 2)) {
    hasSoft = true;
    penaltyDelta += PENALTY_WEIGHTS.MORNING_PREFERENCE_MISSED;
    reasons.push(`"${subj.short}" prefers morning periods`);
  }

  const status = hasHard ? 'blocked' : hasSoft ? 'warning' : 'available';
  return { status, reasons: Array.from(new Set(reasons)), penaltyDelta };
}

/**
 * Full timetable validation returning all Hard and Soft conflicts and total penalty score.
 */
export function validateTimetable(project: TimetableProject): ValidationSummary {
  const { school, lessons, subjects, teachers, classes, classrooms, cards } = project;
  const totalSlots = getTotalSlots(school);
  const lessonById = new Map<string, Lesson>(lessons.map((l) => [l.id, l]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const classById = new Map(classes.map((c) => [c.id, c]));
  const roomById = new Map(classrooms.map((r) => [r.id, r]));

  const conflicts: ConflictItem[] = [];
  let hardCount = 0;
  let softCount = 0;
  let softPenalty = 0;

  const placedCards = cards.filter((c) => c.day !== null && c.period !== null);

  // Per-slot occupancy maps for clash detection
  const slotCards = new Map<number, Card[]>();

  for (const card of placedCards) {
    const lesson = lessonById.get(card.lessonId);
    if (!lesson) continue;
    const day = card.day!;
    const period = card.period!;

    if (!canFitConsecutiveInDay(period, lesson.length, school.periodsPerDay, school.periods)) {
      hardCount++;
      conflicts.push({
        id: `brk_${card.id}`,
        severity: 'hard',
        type: 'consecutive_break',
        message: `${formatSlotLabel(day, period, school)}: ${describeCard(card, project)} crosses day/break boundary`,
        day,
        period,
        cardIds: [card.id],
      });
      continue;
    }

    const subj = subjectById.get(lesson.subjectId);

    for (let off = 0; off < lesson.length; off++) {
      const p = period + off;
      const slot = toSlotIndex(day, p, school.periodsPerDay);
      const list = slotCards.get(slot) ?? [];
      list.push(card);
      slotCards.set(slot, list);

      const label = formatSlotLabel(day, p, school);

      // FixedBlock violation check
      for (const fb of project.fixedBlocks ?? []) {
        if (!fb.slots.includes(slot)) continue;
        const applies =
          fb.classIds.length === 0 ||
          lesson.classTargets.some((ct) => fb.classIds.includes(ct.classId));
        if (applies) {
          hardCount++;
          conflicts.push({
            id: `fb_${card.id}_${fb.id}_${slot}`,
            severity: 'hard',
            type: 'fixed_block_clash',
            message: `${label}: ${describeCard(card, project)} conflicts with Fixed Block "${fb.short}"`,
            day,
            period: p,
            cardIds: [card.id],
          });
        }
      }

      // ElectiveBlock violation check
      if (lesson.electiveBlockId) {
        const eb = (project.electiveBlocks ?? []).find((x) => x.id === lesson.electiveBlockId);
        if (eb && !eb.slots.includes(slot)) {
          hardCount++;
          conflicts.push({
            id: `eb_out_${card.id}_${slot}`,
            severity: 'hard',
            type: 'elective_block_rule',
            message: `${label}: ${describeCard(card, project)} is outside "${eb.name}" slots`,
            day,
            period: p,
            cardIds: [card.id],
          });
        }
      } else {
        for (const eb of project.electiveBlocks ?? []) {
          if (!eb.slots.includes(slot)) continue;
          if (lesson.classTargets.some((ct) => eb.classIds.includes(ct.classId))) {
            hardCount++;
            conflicts.push({
              id: `eb_res_${card.id}_${eb.id}_${slot}`,
              severity: 'hard',
              type: 'elective_block_rule',
              message: `${label}: ${describeCard(card, project)} placed in "${eb.name}" reserved slot`,
              day,
              period: p,
              cardIds: [card.id],
            });
          }
        }
      }

      // Subject time-off
      if (subj) {
        const st = normalizeTimeOff(subj.timeOff, totalSlots)[slot];
        if (st === 'X') {
          hardCount++;
          conflicts.push({
            id: `tox_s_${card.id}_${slot}`,
            severity: 'hard',
            type: 'time_off_hard',
            message: `${label}: Subject "${subj.name}" Time-off (X) violated by ${describeCard(card, project)}`,
            day,
            period: p,
            cardIds: [card.id],
          });
        } else if (st === '?') {
          softCount++;
          softPenalty += PENALTY_WEIGHTS.TIME_OFF_SOFT;
          conflicts.push({
            id: `toq_s_${card.id}_${slot}`,
            severity: 'soft',
            type: 'time_off_soft',
            message: `${label}: Subject "${subj.name}" non-preferred (?)`,
            day,
            period: p,
            cardIds: [card.id],
          });
        }
      }

      // Teacher time-off
      for (const tid of lesson.teacherIds) {
        const t = teacherById.get(tid);
        if (!t) continue;
        const st = normalizeTimeOff(t.timeOff, totalSlots)[slot];
        if (st === 'X') {
          hardCount++;
          conflicts.push({
            id: `tox_t_${card.id}_${tid}_${slot}`,
            severity: 'hard',
            type: 'time_off_hard',
            message: `${label}: ${t.name} Time-off (X) violated (${describeCard(card, project)})`,
            day,
            period: p,
            cardIds: [card.id],
          });
        } else if (st === '?') {
          softCount++;
          softPenalty += PENALTY_WEIGHTS.TIME_OFF_SOFT;
          conflicts.push({
            id: `toq_t_${card.id}_${tid}_${slot}`,
            severity: 'soft',
            type: 'time_off_soft',
            message: `${label}: ${t.name} non-preferred (?) (${describeCard(card, project)})`,
            day,
            period: p,
            cardIds: [card.id],
          });
        }
      }

      // Class time-off
      for (const ct of lesson.classTargets) {
        const c = classById.get(ct.classId);
        if (!c) continue;
        const st = normalizeTimeOff(c.timeOff, totalSlots)[slot];
        if (st === 'X') {
          hardCount++;
          conflicts.push({
            id: `tox_c_${card.id}_${ct.classId}_${slot}`,
            severity: 'hard',
            type: 'time_off_hard',
            message: `${label}: Class ${c.name} Time-off (X) violated (${describeCard(card, project)})`,
            day,
            period: p,
            cardIds: [card.id],
          });
        } else if (st === '?') {
          softCount++;
          softPenalty += PENALTY_WEIGHTS.TIME_OFF_SOFT;
          conflicts.push({
            id: `toq_c_${card.id}_${ct.classId}_${slot}`,
            severity: 'soft',
            type: 'time_off_soft',
            message: `${label}: Class ${c.name} non-preferred (?)`,
            day,
            period: p,
            cardIds: [card.id],
          });
        }
      }

      // Room time-off
      if (card.roomId) {
        const r = roomById.get(card.roomId);
        if (r) {
          const st = normalizeTimeOff(r.timeOff, totalSlots)[slot];
          if (st === 'X') {
            hardCount++;
            conflicts.push({
              id: `tox_r_${card.id}_${r.id}_${slot}`,
              severity: 'hard',
              type: 'time_off_hard',
              message: `${label}: Room ${r.name} Time-off (X) violated`,
              day,
              period: p,
              cardIds: [card.id],
            });
          } else if (st === '?') {
            softCount++;
            softPenalty += PENALTY_WEIGHTS.TIME_OFF_SOFT;
          }
        }
      }
    }

    // Morning preference
    if (subj?.preferMorning && period >= Math.ceil(school.periodsPerDay / 2)) {
      softCount++;
      softPenalty += PENALTY_WEIGHTS.MORNING_PREFERENCE_MISSED;
      conflicts.push({
        id: `morn_${card.id}`,
        severity: 'soft',
        type: 'morning_preference',
        message: `${formatSlotLabel(day, period, school)}: "${subj.short}" prefers morning`,
        day,
        period,
        cardIds: [card.id],
      });
    }
  }

  // Pairwise clashes per slot
  for (const [slot, list] of slotCards.entries()) {
    if (list.length < 2) continue;
    const day = Math.floor(slot / school.periodsPerDay);
    const period = slot % school.periodsPerDay;
    const label = formatSlotLabel(day, period, school);

    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const cA = list[i];
        const cB = list[j];
        const lA = lessonById.get(cA.lessonId);
        const lB = lessonById.get(cB.lessonId);
        if (!lA || !lB) continue;

        for (const tid of lA.teacherIds) {
          if (lB.teacherIds.includes(tid)) {
            const tName = teacherById.get(tid)?.name ?? tid;
            hardCount++;
            conflicts.push({
              id: `tc_${slot}_${cA.id}_${cB.id}_${tid}`,
              severity: 'hard',
              type: 'teacher_clash',
              message: `${label}: ${tName} teacher clash (${describeCard(cA, project)} vs ${describeCard(cB, project)})`,
              day,
              period,
              cardIds: [cA.id, cB.id],
            });
          }
        }

        const sameElectiveBlock =
          Boolean(lA.electiveBlockId) && lA.electiveBlockId === lB.electiveBlockId;
        const sameLevelBlock =
          Boolean(lA.levelBlockId) && lA.levelBlockId === lB.levelBlockId;

        if (!sameElectiveBlock && !sameLevelBlock) {
          for (const ctA of lA.classTargets) {
            for (const ctB of lB.classTargets) {
              if (classTargetsConflict(ctA, ctB)) {
                const cName = classById.get(ctA.classId)?.short ?? ctA.classId;
                hardCount++;
                conflicts.push({
                  id: `cc_${slot}_${cA.id}_${cB.id}_${ctA.classId}`,
                  severity: 'hard',
                  type: 'class_clash',
                  message: `${label}: Class ${cName} clash (${describeCard(cA, project)} vs ${describeCard(cB, project)})`,
                  day,
                  period,
                  cardIds: [cA.id, cB.id],
                });
              }
            }
          }
        }

        if (lA.levelBlockId && lB.levelBlockId && lA.levelBlockId !== lB.levelBlockId) {
          const lbA = (project.levelBlocks ?? []).find((x) => x.id === lA.levelBlockId);
          const lbB = (project.levelBlocks ?? []).find((x) => x.id === lB.levelBlockId);
          if (
            lbA?.disjointBlockIds.includes(lB.levelBlockId) ||
            lbB?.disjointBlockIds.includes(lA.levelBlockId)
          ) {
            hardCount++;
            conflicts.push({
              id: `lbd_${slot}_${cA.id}_${cB.id}`,
              severity: 'hard',
              type: 'level_disjoint_clash',
              message: `${label}: "${lbA?.name ?? lA.levelBlockId}" cannot overlap with "${lbB?.name ?? lB.levelBlockId}"`,
              day,
              period,
              cardIds: [cA.id, cB.id],
            });
          }
        }

        if (cA.roomId && cB.roomId && cA.roomId === cB.roomId) {
          const rName = roomById.get(cA.roomId)?.name ?? cA.roomId;
          hardCount++;
          conflicts.push({
            id: `rc_${slot}_${cA.id}_${cB.id}`,
            severity: 'hard',
            type: 'room_clash',
            message: `${label}: Room ${rName} clash (${describeCard(cA, project)} vs ${describeCard(cB, project)})`,
            day,
            period,
            cardIds: [cA.id, cB.id],
          });
        }
      }
    }
  }

  // Teacher gaps & daily min/max
  for (const teacher of teachers) {
    for (let day = 0; day < school.daysPerWeek; day++) {
      const periodsOccupied: number[] = [];
      for (const card of placedCards) {
        if (card.day !== day || card.period === null) continue;
        const lesson = lessonById.get(card.lessonId);
        if (!lesson || !lesson.teacherIds.includes(teacher.id)) continue;
        for (let off = 0; off < lesson.length; off++) {
          periodsOccupied.push(card.period + off);
        }
      }
      if (periodsOccupied.length === 0) continue;
      periodsOccupied.sort((a, b) => a - b);
      const uniquePeriods = Array.from(new Set(periodsOccupied));
      const span = uniquePeriods[uniquePeriods.length - 1] - uniquePeriods[0] + 1;
      const gaps = span - uniquePeriods.length;

      if (gaps > teacher.maxGapsPerDay) {
        const extraGaps = gaps - teacher.maxGapsPerDay;
        softCount++;
        softPenalty += extraGaps * PENALTY_WEIGHTS.TEACHER_GAP;
        conflicts.push({
          id: `tgap_${teacher.id}_${day}`,
          severity: 'soft',
          type: 'teacher_gap',
          message: `${school.dayNames[day] ?? `D${day + 1}`}: ${teacher.name} has ${gaps} gap(s) (max ${teacher.maxGapsPerDay})`,
          day,
          cardIds: [],
        });
      }

      if (uniquePeriods.length > teacher.maxPerDay) {
        softCount++;
        softPenalty += PENALTY_WEIGHTS.TEACHER_DAILY_LIMIT_EXCEEDED;
        conflicts.push({
          id: `tmax_${teacher.id}_${day}`,
          severity: 'soft',
          type: 'teacher_daily_limit',
          message: `${school.dayNames[day] ?? `D${day + 1}`}: ${teacher.name} has ${uniquePeriods.length} periods (max ${teacher.maxPerDay})`,
          day,
          cardIds: [],
        });
      }
    }
  }

  // Subject same-day limit per class
  for (const cls of classes) {
    for (let day = 0; day < school.daysPerWeek; day++) {
      const subjectCount = new Map<string, Card[]>();
      for (const card of placedCards) {
        if (card.day !== day) continue;
        const lesson = lessonById.get(card.lessonId);
        if (!lesson) continue;
        if (!lesson.classTargets.some((ct) => ct.classId === cls.id)) continue;
        const arr = subjectCount.get(lesson.subjectId) ?? [];
        arr.push(card);
        subjectCount.set(lesson.subjectId, arr);
      }
      for (const [sid, list] of subjectCount.entries()) {
        const subj = subjectById.get(sid);
        if (!subj || list.length <= subj.maxPerDay) continue;
        softCount++;
        softPenalty += (list.length - subj.maxPerDay) * PENALTY_WEIGHTS.SUBJECT_SAME_DAY_EXTRA;
        conflicts.push({
          id: `sday_${cls.id}_${sid}_${day}`,
          severity: 'soft',
          type: 'subject_daily_limit',
          message: `${school.dayNames[day] ?? `D${day + 1}`}: ${cls.short} has "${subj.short}" ${list.length} times (max ${subj.maxPerDay})`,
          day,
          cardIds: list.map((c) => c.id),
        });
      }
    }
  }

  return { conflicts, hardCount, softCount, softPenalty };
}
