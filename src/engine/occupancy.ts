import type {
  Card,
  Classroom,
  Lesson,
  LevelBlock,
  SchoolClass,
  SchoolConfig,
  Subject,
  Teacher,
  TimeOffState,
  TimetableProject,
} from '../types/timetable';
import { canFitConsecutiveInDay, getTotalSlots, normalizeTimeOff, toSlotIndex } from './slotUtils';

export interface CompiledClassTarget {
  classIdx: number;
  groupIdx: number; // -1 means whole class
}

export interface CompiledCard {
  cardIdx: number;
  id: string;
  lessonId: string;
  subjectIdx: number;
  teacherIndices: number[];
  classTargets: CompiledClassTarget[];
  allowedRoomIndices: number[];
  length: 1 | 2 | 3;
  instanceIndex: number;
  electiveBlockIdx: number; // -1 for regular lesson, >= 0 for elective block lesson
  levelBlockIdx: number; // -1 for regular lesson, >= 0 for level sync block lesson
  isLocked: boolean;
  fixedDay: number | null;
  fixedPeriod: number | null;
  fixedRoomIdx: number; // -1 if unassigned
  /** Precomputed bit/boolean array of valid start slots (ignoring dynamic occupancy) */
  staticValidStarts: Uint8Array;
  /** Precomputed soft '?' count per start slot */
  staticSoftStarts: Uint8Array;
  staticValidCount: number;
}

export interface CompiledContext {
  school: SchoolConfig;
  totalSlots: number;
  daysPerWeek: number;
  periodsPerDay: number;
  subjects: Subject[];
  classes: SchoolClass[];
  classrooms: Classroom[];
  teachers: Teacher[];
  lessons: Lesson[];
  cards: CompiledCard[];
  subjectIndexById: Map<string, number>;
  classIndexById: Map<string, number>;
  roomIndexById: Map<string, number>;
  teacherIndexById: Map<string, number>;
  /** Number of group slots per class (for division group conflict tracking) */
  classGroupCount: number[];
  /** Base offset into groupBusy for each classIdx */
  classGroupOffset: number[];
  totalClassGroupSlots: number;
  /** Flattened time-off matrices (0 = O, 1 = ?, 2 = X) */
  teacherTimeOff: Uint8Array;
  classTimeOff: Uint8Array;
  roomTimeOff: Uint8Array;
  subjectTimeOff: Uint8Array;
  levelBlocks: LevelBlock[];
  levelDisjointPairs: number[][];
}

function encodeTimeOff(arr: TimeOffState[], totalSlots: number): Uint8Array {
  const norm = normalizeTimeOff(arr, totalSlots);
  const out = new Uint8Array(totalSlots);
  for (let i = 0; i < totalSlots; i++) {
    out[i] = norm[i] === 'X' ? 2 : norm[i] === '?' ? 1 : 0;
  }
  return out;
}

/**
 * Compiles a TimetableProject into dense integer-indexed tables for O(1) solver & validator lookups.
 */
export function compileContext(project: TimetableProject): CompiledContext {
  const { school, subjects, classes, classrooms, teachers, lessons, cards } = project;
  const totalSlots = getTotalSlots(school);

  const subjectIndexById = new Map<string, number>();
  subjects.forEach((s, i) => subjectIndexById.set(s.id, i));

  const classIndexById = new Map<string, number>();
  classes.forEach((c, i) => classIndexById.set(c.id, i));

  const roomIndexById = new Map<string, number>();
  classrooms.forEach((r, i) => roomIndexById.set(r.id, i));

  const teacherIndexById = new Map<string, number>();
  teachers.forEach((t, i) => teacherIndexById.set(t.id, i));

  const lessonById = new Map<string, Lesson>();
  lessons.forEach((l) => lessonById.set(l.id, l));

  const teacherTimeOff = new Uint8Array(teachers.length * totalSlots);
  teachers.forEach((t, idx) => {
    teacherTimeOff.set(encodeTimeOff(t.timeOff, totalSlots), idx * totalSlots);
  });

  const classTimeOff = new Uint8Array(classes.length * totalSlots);
  const classGroupCount: number[] = [];
  const classGroupOffset: number[] = [];
  let groupCursor = 0;
  const groupIndexByClassAndId = new Map<string, number>();

  classes.forEach((c, idx) => {
    classTimeOff.set(encodeTimeOff(c.timeOff, totalSlots), idx * totalSlots);
    classGroupOffset.push(groupCursor);
    const gCount = c.groups.length;
    classGroupCount.push(gCount);
    c.groups.forEach((g, gIdx) => {
      groupIndexByClassAndId.set(`${c.id}::${g.id}`, gIdx);
    });
    groupCursor += gCount;
  });

  const roomTimeOff = new Uint8Array(classrooms.length * totalSlots);
  classrooms.forEach((r, idx) => {
    roomTimeOff.set(encodeTimeOff(r.timeOff, totalSlots), idx * totalSlots);
  });

  const subjectTimeOff = new Uint8Array(subjects.length * totalSlots);
  subjects.forEach((s, idx) => {
    subjectTimeOff.set(encodeTimeOff(s.timeOff, totalSlots), idx * totalSlots);
  });

  // Compile FixedBlocks into classTimeOff (2 = X) and roomTimeOff (2 = X)
  const fixedBlocks = project.fixedBlocks ?? [];
  for (const fb of fixedBlocks) {
    const targetClassIndices =
      fb.classIds.length === 0
        ? classes.map((_, idx) => idx)
        : fb.classIds
            .map((cid) => classIndexById.get(cid))
            .filter((i): i is number => i !== undefined);

    for (const s of fb.slots) {
      if (s < 0 || s >= totalSlots) continue;
      for (const cIdx of targetClassIndices) {
        classTimeOff[cIdx * totalSlots + s] = 2;
      }
      if (fb.roomId) {
        const rIdx = roomIndexById.get(fb.roomId);
        if (rIdx !== undefined) {
          roomTimeOff[rIdx * totalSlots + s] = 2;
        }
      }
    }
  }

  // Compile ElectiveBlocks
  const electiveBlocks = project.electiveBlocks ?? [];
  const electiveIndexById = new Map<string, number>();
  const electiveSlotSetByIdx: Set<number>[] = [];
  const classElectiveReservedSlots: Set<number>[] = classes.map(() => new Set<number>());

  electiveBlocks.forEach((eb, idx) => {
    electiveIndexById.set(eb.id, idx);
    const sSet = new Set(eb.slots);
    electiveSlotSetByIdx.push(sSet);
    for (const cid of eb.classIds) {
      const cIdx = classIndexById.get(cid);
      if (cIdx !== undefined) {
        for (const s of eb.slots) {
          classElectiveReservedSlots[cIdx].add(s);
        }
      }
    }
  });

  // Compile LevelBlocks & disjoint pairs
  const levelBlocks = project.levelBlocks ?? [];
  const levelIndexById = new Map<string, number>();
  levelBlocks.forEach((lb, idx) => levelIndexById.set(lb.id, idx));
  const levelDisjointPairs: number[][] = levelBlocks.map((lb) =>
    lb.disjointBlockIds
      .map((did) => levelIndexById.get(did))
      .filter((i): i is number => i !== undefined)
  );
  // Ensure symmetry in disjoint pairs
  levelDisjointPairs.forEach((list, a) => {
    for (const b of list) {
      if (!levelDisjointPairs[b].includes(a)) {
        levelDisjointPairs[b].push(a);
      }
    }
  });

  const compiledCards: CompiledCard[] = [];

  cards.forEach((card: Card) => {
    const lesson = lessonById.get(card.lessonId);
    if (!lesson) return;
    const subjectIdx = subjectIndexById.get(lesson.subjectId) ?? -1;
    if (subjectIdx === -1) return;

    const teacherIndices = lesson.teacherIds
      .map((tid) => teacherIndexById.get(tid))
      .filter((i): i is number => i !== undefined);

    const classTargets: CompiledClassTarget[] = [];
    for (const ct of lesson.classTargets) {
      const cIdx = classIndexById.get(ct.classId);
      if (cIdx === undefined) continue;
      const gIdx = ct.groupId
        ? groupIndexByClassAndId.get(`${ct.classId}::${ct.groupId}`) ?? -1
        : -1;
      classTargets.push({ classIdx: cIdx, groupIdx: gIdx });
    }

    const allowedRoomIndices =
      lesson.roomIds.length > 0
        ? lesson.roomIds
            .map((rid) => roomIndexById.get(rid))
            .filter((i): i is number => i !== undefined)
        : classrooms.map((_, idx) => idx);

    const electiveBlockIdx = lesson.electiveBlockId
      ? electiveIndexById.get(lesson.electiveBlockId) ?? -1
      : -1;
    const levelBlockIdx = lesson.levelBlockId
      ? levelIndexById.get(lesson.levelBlockId) ?? -1
      : -1;

    const staticValidStarts = new Uint8Array(totalSlots);
    const staticSoftStarts = new Uint8Array(totalSlots);
    let staticValidCount = 0;

    for (let day = 0; day < school.daysPerWeek; day++) {
      for (let period = 0; period < school.periodsPerDay; period++) {
        const startSlot = toSlotIndex(day, period, school.periodsPerDay);
        if (!canFitConsecutiveInDay(period, lesson.length, school.periodsPerDay, school.periods)) {
          continue;
        }

        let blocked = false;
        let softCount = 0;

        for (let offset = 0; offset < lesson.length; offset++) {
          const s = startSlot + offset;

          // ElectiveBlock constraint:
          // - Elective lessons may ONLY be placed in their ElectiveBlock's slots.
          // - Regular lessons for classes in an ElectiveBlock CANNOT be placed in ElectiveBlock slots.
          if (electiveBlockIdx >= 0) {
            if (!electiveSlotSetByIdx[electiveBlockIdx].has(s)) {
              blocked = true;
              break;
            }
          } else {
            for (const ct of classTargets) {
              if (classElectiveReservedSlots[ct.classIdx]?.has(s)) {
                blocked = true;
                break;
              }
            }
            if (blocked) break;
          }

          const subjState = subjectTimeOff[subjectIdx * totalSlots + s];
          if (subjState === 2) {
            blocked = true;
            break;
          }
          if (subjState === 1) softCount++;

          for (const tIdx of teacherIndices) {
            const st = teacherTimeOff[tIdx * totalSlots + s];
            if (st === 2) {
              blocked = true;
              break;
            }
            if (st === 1) softCount++;
          }
          if (blocked) break;

          for (const ct of classTargets) {
            const st = classTimeOff[ct.classIdx * totalSlots + s];
            if (st === 2) {
              blocked = true;
              break;
            }
            if (st === 1) softCount++;
          }
          if (blocked) break;
        }

        if (!blocked) {
          staticValidStarts[startSlot] = 1;
          staticSoftStarts[startSlot] = softCount;
          staticValidCount++;
        }
      }
    }

    compiledCards.push({
      cardIdx: compiledCards.length,
      id: card.id,
      lessonId: card.lessonId,
      subjectIdx,
      teacherIndices,
      classTargets,
      allowedRoomIndices,
      length: lesson.length,
      instanceIndex: card.instanceIndex,
      electiveBlockIdx,
      levelBlockIdx,
      isLocked: card.isLocked,
      fixedDay: card.day,
      fixedPeriod: card.period,
      fixedRoomIdx: card.roomId ? roomIndexById.get(card.roomId) ?? -1 : -1,
      staticValidStarts,
      staticSoftStarts,
      staticValidCount,
    });
  });

  return {
    school,
    totalSlots,
    daysPerWeek: school.daysPerWeek,
    periodsPerDay: school.periodsPerDay,
    subjects,
    classes,
    classrooms,
    teachers,
    lessons,
    cards: compiledCards,
    subjectIndexById,
    classIndexById,
    roomIndexById,
    teacherIndexById,
    classGroupCount,
    classGroupOffset,
    totalClassGroupSlots: groupCursor,
    teacherTimeOff,
    classTimeOff,
    roomTimeOff,
    subjectTimeOff,
    levelBlocks,
    levelDisjointPairs,
  };
}

/**
 * O(1) Uint8Array occupancy matrix for fast solver & conflict checking.
 */
export class OccupancyMatrix {
  readonly teacherBusy: Uint8Array;
  readonly wholeClassBusy: Uint8Array;
  readonly anyGroupBusy: Uint8Array;
  readonly groupBusy: Uint8Array;
  readonly roomBusy: Uint8Array;
  readonly levelBlockBusy: Uint8Array;
  readonly classLevelBusy: Uint8Array;
  private readonly totalSlots: number;
  private readonly ctx: CompiledContext;

  constructor(ctx: CompiledContext) {
    this.ctx = ctx;
    this.totalSlots = ctx.totalSlots;
    this.teacherBusy = new Uint8Array(ctx.teachers.length * ctx.totalSlots);
    this.wholeClassBusy = new Uint8Array(ctx.classes.length * ctx.totalSlots);
    this.anyGroupBusy = new Uint8Array(ctx.classes.length * ctx.totalSlots);
    this.groupBusy = new Uint8Array(Math.max(1, ctx.totalClassGroupSlots) * ctx.totalSlots);
    this.roomBusy = new Uint8Array(ctx.classrooms.length * ctx.totalSlots);
    this.levelBlockBusy = new Uint8Array(Math.max(1, ctx.levelBlocks.length) * ctx.totalSlots);
    this.classLevelBusy = new Uint8Array(ctx.classes.length * ctx.totalSlots);
  }

  clone(): OccupancyMatrix {
    const copy = new OccupancyMatrix(this.ctx);
    copy.teacherBusy.set(this.teacherBusy);
    copy.wholeClassBusy.set(this.wholeClassBusy);
    copy.anyGroupBusy.set(this.anyGroupBusy);
    copy.groupBusy.set(this.groupBusy);
    copy.roomBusy.set(this.roomBusy);
    copy.levelBlockBusy.set(this.levelBlockBusy);
    copy.classLevelBusy.set(this.classLevelBusy);
    return copy;
  }

  canPlace(card: CompiledCard, startSlot: number, roomIdx: number): boolean {
    if (card.staticValidStarts[startSlot] === 0) return false;

    for (let offset = 0; offset < card.length; offset++) {
      const slot = startSlot + offset;

      for (let i = 0; i < card.teacherIndices.length; i++) {
        if (this.teacherBusy[card.teacherIndices[i] * this.totalSlots + slot] > 0) {
          return false;
        }
      }

      if (card.levelBlockIdx >= 0) {
        const disjointList = this.ctx.levelDisjointPairs[card.levelBlockIdx];
        for (let i = 0; i < disjointList.length; i++) {
          if (this.levelBlockBusy[disjointList[i] * this.totalSlots + slot] > 0) {
            return false;
          }
        }
        // LevelBlock card cannot overlap a regular lesson on its classes
        for (let i = 0; i < card.classTargets.length; i++) {
          const ct = card.classTargets[i];
          if (this.wholeClassBusy[ct.classIdx * this.totalSlots + slot] > 0) {
            return false;
          }
        }
      } else if (card.electiveBlockIdx === -1) {
        for (let i = 0; i < card.classTargets.length; i++) {
          const ct = card.classTargets[i];
          if (this.classLevelBusy[ct.classIdx * this.totalSlots + slot] > 0) {
            return false;
          }
          if (ct.groupIdx === -1) {
            if (
              this.wholeClassBusy[ct.classIdx * this.totalSlots + slot] > 0 ||
              this.anyGroupBusy[ct.classIdx * this.totalSlots + slot] > 0
            ) {
              return false;
            }
          } else {
            if (this.wholeClassBusy[ct.classIdx * this.totalSlots + slot] > 0) {
              return false;
            }
            const gGlobalIdx = this.ctx.classGroupOffset[ct.classIdx] + ct.groupIdx;
            if (this.groupBusy[gGlobalIdx * this.totalSlots + slot] > 0) {
              return false;
            }
          }
        }
      }

      if (roomIdx !== -1) {
        if (this.ctx.roomTimeOff[roomIdx * this.totalSlots + slot] === 2) {
          return false;
        }
        if (this.roomBusy[roomIdx * this.totalSlots + slot] > 0) {
          return false;
        }
      }
    }
    return true;
  }

  findAvailableRoom(card: CompiledCard, startSlot: number, preferredRoomIdx = -1): number {
    if (this.ctx.classrooms.length === 0) return -1;
    if (
      preferredRoomIdx !== -1 &&
      card.allowedRoomIndices.includes(preferredRoomIdx) &&
      this.canPlace(card, startSlot, preferredRoomIdx)
    ) {
      return preferredRoomIdx;
    }
    for (let i = 0; i < card.allowedRoomIndices.length; i++) {
      const rIdx = card.allowedRoomIndices[i];
      if (this.canPlace(card, startSlot, rIdx)) {
        return rIdx;
      }
    }
    return -1;
  }

  place(card: CompiledCard, startSlot: number, roomIdx: number): void {
    this.mutate(card, startSlot, roomIdx, 1);
  }

  unplace(card: CompiledCard, startSlot: number, roomIdx: number): void {
    this.mutate(card, startSlot, roomIdx, -1);
  }

  private mutate(card: CompiledCard, startSlot: number, roomIdx: number, delta: 1 | -1): void {
    for (let offset = 0; offset < card.length; offset++) {
      const slot = startSlot + offset;

      for (let i = 0; i < card.teacherIndices.length; i++) {
        this.teacherBusy[card.teacherIndices[i] * this.totalSlots + slot] += delta;
      }

      if (card.levelBlockIdx >= 0) {
        this.levelBlockBusy[card.levelBlockIdx * this.totalSlots + slot] += delta;
        for (let i = 0; i < card.classTargets.length; i++) {
          this.classLevelBusy[card.classTargets[i].classIdx * this.totalSlots + slot] += delta;
        }
      } else if (card.electiveBlockIdx === -1) {
        for (let i = 0; i < card.classTargets.length; i++) {
          const ct = card.classTargets[i];
          if (ct.groupIdx === -1) {
            this.wholeClassBusy[ct.classIdx * this.totalSlots + slot] += delta;
          } else {
            this.anyGroupBusy[ct.classIdx * this.totalSlots + slot] += delta;
            const gGlobalIdx = this.ctx.classGroupOffset[ct.classIdx] + ct.groupIdx;
            this.groupBusy[gGlobalIdx * this.totalSlots + slot] += delta;
          }
        }
      }

      if (roomIdx !== -1) {
        this.roomBusy[roomIdx * this.totalSlots + slot] += delta;
      }
    }
  }
}
