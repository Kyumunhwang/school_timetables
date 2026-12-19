import type {
  Card,
  Classroom,
  Lesson,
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
  }

  clone(): OccupancyMatrix {
    const copy = new OccupancyMatrix(this.ctx);
    copy.teacherBusy.set(this.teacherBusy);
    copy.wholeClassBusy.set(this.wholeClassBusy);
    copy.anyGroupBusy.set(this.anyGroupBusy);
    copy.groupBusy.set(this.groupBusy);
    copy.roomBusy.set(this.roomBusy);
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

      for (let i = 0; i < card.classTargets.length; i++) {
        const ct = card.classTargets[i];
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

      if (roomIdx !== -1) {
        this.roomBusy[roomIdx * this.totalSlots + slot] += delta;
      }
    }
  }
}
