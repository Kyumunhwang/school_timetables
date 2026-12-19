import { syncCardsWithLessons } from '../engine/cardSync';
import { DEFAULT_DAY_NAMES, SUBJECT_COLOR_PALETTE } from '../engine/constants';
import type {
  Classroom,
  Lesson,
  PeriodConfig,
  SchoolClass,
  SchoolConfig,
  Subject,
  Teacher,
  TimeOffState,
  TimetableProject,
} from '../types/timetable';

function buildPeriods(count: number, lunchAfterIndex = 3): PeriodConfig[] {
  const periods: PeriodConfig[] = [];
  let hour = 9;
  let min = 0;
  for (let i = 0; i < count; i++) {
    const startH = String(hour).padStart(2, '0');
    const startM = String(min).padStart(2, '0');
    const endTotal = hour * 60 + min + 45;
    const endH = String(Math.floor(endTotal / 60)).padStart(2, '0');
    const endM = String(endTotal % 60).padStart(2, '0');

    periods.push({
      period: i,
      label: `${i + 1}`,
      startTime: `${startH}:${startM}`,
      endTime: `${endH}:${endM}`,
      isBreakAfter: i === lunchAfterIndex,
    });

    const nextTotal = endTotal + (i === lunchAfterIndex ? 50 : 10);
    hour = Math.floor(nextTotal / 60);
    min = nextTotal % 60;
  }
  return periods;
}

function emptyTimeOff(days: number, periods: number): TimeOffState[] {
  return new Array(days * periods).fill('O');
}

export function createEmptyProject(): TimetableProject {
  const daysPerWeek = 5;
  const periodsPerDay = 7;
  const school: SchoolConfig = {
    name: 'New School Timetable',
    daysPerWeek,
    dayNames: DEFAULT_DAY_NAMES.slice(0, daysPerWeek),
    periodsPerDay,
    periods: buildPeriods(periodsPerDay, 3),
  };
  return {
    version: '1.0',
    updatedAt: new Date().toISOString(),
    school,
    subjects: [],
    classes: [],
    classrooms: [],
    teachers: [],
    lessons: [],
    cards: [],
  };
}

/**
 * Small demo dataset: 3 classes, 5 teachers, 5 days x 5 periods.
 */
export function createSmallDemoProject(): TimetableProject {
  const daysPerWeek = 5;
  const periodsPerDay = 5;
  const totalSlots = daysPerWeek * periodsPerDay;

  const school: SchoolConfig = {
    name: 'Harmony Middle School (Demo)',
    daysPerWeek,
    dayNames: DEFAULT_DAY_NAMES.slice(0, daysPerWeek),
    periodsPerDay,
    periods: buildPeriods(periodsPerDay, 2),
  };

  const classrooms: Classroom[] = [
    { id: 'r_101', name: 'Room 101', short: '101', isSpecial: false, capacity: 30, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 'r_102', name: 'Room 102', short: '102', isSpecial: false, capacity: 30, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 'r_103', name: 'Room 103', short: '103', isSpecial: false, capacity: 30, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 'r_sci', name: 'Science Lab', short: 'Lab', isSpecial: true, capacity: 30, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 'r_gym', name: 'Gymnasium', short: 'Gym', isSpecial: true, capacity: 60, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
  ];

  const subjects: Subject[] = [
    { id: 's_kor', name: 'Korean', short: 'KOR', color: SUBJECT_COLOR_PALETTE[0], maxPerDay: 1, preferMorning: true, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 's_math', name: 'Mathematics', short: 'MAT', color: SUBJECT_COLOR_PALETTE[1], maxPerDay: 1, preferMorning: true, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 's_eng', name: 'English', short: 'ENG', color: SUBJECT_COLOR_PALETTE[2], maxPerDay: 1, preferMorning: true, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 's_sci', name: 'Science', short: 'SCI', color: SUBJECT_COLOR_PALETTE[4], defaultRoomId: 'r_sci', maxPerDay: 1, preferMorning: false, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 's_pe', name: 'Physical Ed', short: 'PE', color: SUBJECT_COLOR_PALETTE[3], defaultRoomId: 'r_gym', maxPerDay: 1, preferMorning: false, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
  ];

  const t1TimeOff = emptyTimeOff(daysPerWeek, periodsPerDay);
  // Teacher 1 unavailable Wednesday P1-P2 (day=2, p=0,1)
  t1TimeOff[2 * periodsPerDay + 0] = 'X';
  t1TimeOff[2 * periodsPerDay + 1] = 'X';

  const t2TimeOff = emptyTimeOff(daysPerWeek, periodsPerDay);
  t2TimeOff[0 * periodsPerDay + 4] = '?'; // Mon P5 non-preferred

  const teachers: Teacher[] = [
    { id: 't_kim', name: 'Kim Chul-soo', short: 'Kim', subjectIds: ['s_math'], minPerDay: 1, maxPerDay: 4, maxGapsPerDay: 1, maxConsecutiveDays: 5, timeOff: t1TimeOff },
    { id: 't_lee', name: 'Lee Young-hee', short: 'Lee', subjectIds: ['s_kor'], minPerDay: 1, maxPerDay: 4, maxGapsPerDay: 1, maxConsecutiveDays: 5, timeOff: t2TimeOff },
    { id: 't_park', name: 'Park Min-jun', short: 'Park', subjectIds: ['s_eng'], minPerDay: 1, maxPerDay: 4, maxGapsPerDay: 1, maxConsecutiveDays: 5, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 't_choi', name: 'Choi Ji-eun', short: 'Choi', subjectIds: ['s_sci'], minPerDay: 1, maxPerDay: 4, maxGapsPerDay: 1, maxConsecutiveDays: 5, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 't_jung', name: 'Jung Woo-sung', short: 'Jung', subjectIds: ['s_pe'], minPerDay: 1, maxPerDay: 4, maxGapsPerDay: 1, maxConsecutiveDays: 5, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
  ];

  const classes: SchoolClass[] = [
    { id: 'c_11', name: 'Class 1-1', short: '1-1', homeroomTeacherId: 't_kim', groups: [], timeOff: new Array(totalSlots).fill('O') },
    { id: 'c_12', name: 'Class 1-2', short: '1-2', homeroomTeacherId: 't_lee', groups: [], timeOff: new Array(totalSlots).fill('O') },
    { id: 'c_13', name: 'Class 1-3', short: '1-3', homeroomTeacherId: 't_park', groups: [], timeOff: new Array(totalSlots).fill('O') },
  ];

  const lessons: Lesson[] = [
    // 1-1
    { id: 'l_11_mat', subjectId: 's_math', teacherIds: ['t_kim'], classTargets: [{ classId: 'c_11' }], roomIds: ['r_101'], countPerWeek: 4, length: 1 },
    { id: 'l_11_kor', subjectId: 's_kor', teacherIds: ['t_lee'], classTargets: [{ classId: 'c_11' }], roomIds: ['r_101'], countPerWeek: 4, length: 1 },
    { id: 'l_11_eng', subjectId: 's_eng', teacherIds: ['t_park'], classTargets: [{ classId: 'c_11' }], roomIds: ['r_101'], countPerWeek: 4, length: 1 },
    { id: 'l_11_sci_d', subjectId: 's_sci', teacherIds: ['t_choi'], classTargets: [{ classId: 'c_11' }], roomIds: ['r_sci'], countPerWeek: 1, length: 2 },
    { id: 'l_11_sci_s', subjectId: 's_sci', teacherIds: ['t_choi'], classTargets: [{ classId: 'c_11' }], roomIds: ['r_sci'], countPerWeek: 2, length: 1 },
    { id: 'l_11_pe', subjectId: 's_pe', teacherIds: ['t_jung'], classTargets: [{ classId: 'c_11' }], roomIds: ['r_gym'], countPerWeek: 3, length: 1 },
    // 1-2
    { id: 'l_12_mat', subjectId: 's_math', teacherIds: ['t_kim'], classTargets: [{ classId: 'c_12' }], roomIds: ['r_102'], countPerWeek: 4, length: 1 },
    { id: 'l_12_kor', subjectId: 's_kor', teacherIds: ['t_lee'], classTargets: [{ classId: 'c_12' }], roomIds: ['r_102'], countPerWeek: 4, length: 1 },
    { id: 'l_12_eng', subjectId: 's_eng', teacherIds: ['t_park'], classTargets: [{ classId: 'c_12' }], roomIds: ['r_102'], countPerWeek: 4, length: 1 },
    { id: 'l_12_sci_d', subjectId: 's_sci', teacherIds: ['t_choi'], classTargets: [{ classId: 'c_12' }], roomIds: ['r_sci'], countPerWeek: 1, length: 2 },
    { id: 'l_12_sci_s', subjectId: 's_sci', teacherIds: ['t_choi'], classTargets: [{ classId: 'c_12' }], roomIds: ['r_sci'], countPerWeek: 2, length: 1 },
    { id: 'l_12_pe', subjectId: 's_pe', teacherIds: ['t_jung'], classTargets: [{ classId: 'c_12' }], roomIds: ['r_gym'], countPerWeek: 3, length: 1 },
    // 1-3
    { id: 'l_13_mat', subjectId: 's_math', teacherIds: ['t_kim'], classTargets: [{ classId: 'c_13' }], roomIds: ['r_103'], countPerWeek: 4, length: 1 },
    { id: 'l_13_kor', subjectId: 's_kor', teacherIds: ['t_lee'], classTargets: [{ classId: 'c_13' }], roomIds: ['r_103'], countPerWeek: 4, length: 1 },
    { id: 'l_13_eng', subjectId: 's_eng', teacherIds: ['t_park'], classTargets: [{ classId: 'c_13' }], roomIds: ['r_103'], countPerWeek: 4, length: 1 },
    { id: 'l_13_sci_d', subjectId: 's_sci', teacherIds: ['t_choi'], classTargets: [{ classId: 'c_13' }], roomIds: ['r_sci'], countPerWeek: 1, length: 2 },
    { id: 'l_13_sci_s', subjectId: 's_sci', teacherIds: ['t_choi'], classTargets: [{ classId: 'c_13' }], roomIds: ['r_sci'], countPerWeek: 2, length: 1 },
    { id: 'l_13_pe', subjectId: 's_pe', teacherIds: ['t_jung'], classTargets: [{ classId: 'c_13' }], roomIds: ['r_gym'], countPerWeek: 3, length: 1 },
  ];

  return {
    version: '1.0',
    updatedAt: new Date().toISOString(),
    school,
    subjects,
    classes,
    classrooms,
    teachers,
    lessons,
    cards: syncCardsWithLessons(lessons, []),
  };
}

/**
 * Medium school dataset: 12 classes, 20 teachers, 5 days x 7 periods (QA.md benchmark).
 */
export function createMediumSchoolProject(): TimetableProject {
  const daysPerWeek = 5;
  const periodsPerDay = 7;

  const school: SchoolConfig = {
    name: 'Central High School (12 Classes)',
    daysPerWeek,
    dayNames: DEFAULT_DAY_NAMES.slice(0, daysPerWeek),
    periodsPerDay,
    periods: buildPeriods(periodsPerDay, 3),
  };

  const subjectDefs = [
    { id: 's_kor', name: 'Korean', short: 'KOR', color: SUBJECT_COLOR_PALETTE[0], preferMorning: true },
    { id: 's_mat', name: 'Mathematics', short: 'MAT', color: SUBJECT_COLOR_PALETTE[1], preferMorning: true },
    { id: 's_eng', name: 'English', short: 'ENG', color: SUBJECT_COLOR_PALETTE[2], preferMorning: true },
    { id: 's_sci', name: 'Science', short: 'SCI', color: SUBJECT_COLOR_PALETTE[4], preferMorning: false },
    { id: 's_soc', name: 'Social Studies', short: 'SOC', color: SUBJECT_COLOR_PALETTE[6], preferMorning: false },
    { id: 's_his', name: 'History', short: 'HIS', color: SUBJECT_COLOR_PALETTE[8], preferMorning: false },
    { id: 's_pe', name: 'Physical Ed', short: 'PE', color: SUBJECT_COLOR_PALETTE[3], preferMorning: false },
    { id: 's_art', name: 'Art & Music', short: 'ART', color: SUBJECT_COLOR_PALETTE[5], preferMorning: false },
    { id: 's_inf', name: 'Informatics', short: 'INF', color: SUBJECT_COLOR_PALETTE[9], preferMorning: false },
  ];

  const subjects: Subject[] = subjectDefs.map((d) => ({
    ...d,
    maxPerDay: 1,
    timeOff: emptyTimeOff(daysPerWeek, periodsPerDay),
  }));

  const classes: SchoolClass[] = [];
  const classrooms: Classroom[] = [];
  for (let g = 1; g <= 3; g++) {
    for (let c = 1; c <= 4; c++) {
      const id = `c_${g}${c}`;
      classes.push({
        id,
        name: `Class ${g}-${c}`,
        short: `${g}-${c}`,
        groups: [],
        timeOff: emptyTimeOff(daysPerWeek, periodsPerDay),
      });
      classrooms.push({
        id: `r_${g}${c}`,
        name: `Room ${g}0${c}`,
        short: `${g}0${c}`,
        isSpecial: false,
        capacity: 32,
        timeOff: emptyTimeOff(daysPerWeek, periodsPerDay),
      });
    }
  }
  classrooms.push(
    { id: 'r_sci', name: 'Science Lab', short: 'Lab', isSpecial: true, capacity: 32, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 'r_gym', name: 'Gymnasium', short: 'Gym', isSpecial: true, capacity: 80, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) },
    { id: 'r_inf', name: 'Computer Lab', short: 'PC', isSpecial: true, capacity: 32, timeOff: emptyTimeOff(daysPerWeek, periodsPerDay) }
  );

  // 20 Teachers distributed across subjects
  const teachers: Teacher[] = [];
  for (let i = 0; i < 20; i++) {
    const subj = subjects[i % subjects.length];
    teachers.push({
      id: `t_${i + 1}`,
      name: `Teacher ${String.fromCharCode(65 + i)}`,
      short: `T${i + 1}`,
      subjectIds: [subj.id],
      minPerDay: 2,
      maxPerDay: 5,
      maxGapsPerDay: 1,
      maxConsecutiveDays: 5,
      timeOff: emptyTimeOff(daysPerWeek, periodsPerDay),
    });
  }

  // Weekly curriculum per class: 32 periods total (fits easily in 35 slots)
  const curriculum: { subjectId: string; count: number; length: 1 | 2; room?: string }[] = [
    { subjectId: 's_kor', count: 5, length: 1 },
    { subjectId: 's_mat', count: 5, length: 1 },
    { subjectId: 's_eng', count: 5, length: 1 },
    { subjectId: 's_sci', count: 4, length: 1 },
    { subjectId: 's_soc', count: 4, length: 1 },
    { subjectId: 's_his', count: 3, length: 1 },
    { subjectId: 's_pe', count: 2, length: 1, room: 'r_gym' },
    { subjectId: 's_art', count: 2, length: 1 },
    { subjectId: 's_inf', count: 1, length: 2, room: 'r_inf' },
  ];

  const teacherPoolBySubj = new Map<string, string[]>();
  for (const t of teachers) {
    const sid = t.subjectIds[0];
    const list = teacherPoolBySubj.get(sid) ?? [];
    list.push(t.id);
    teacherPoolBySubj.set(sid, list);
  }

  const lessons: Lesson[] = [];
  classes.forEach((cls, cIdx) => {
    curriculum.forEach((item) => {
      const pool = teacherPoolBySubj.get(item.subjectId) ?? ['t_1'];
      const tId = pool[cIdx % pool.length];
      const homeRoomId = `r_${cls.id.slice(2)}`;
      lessons.push({
        id: `l_${cls.id}_${item.subjectId}`,
        subjectId: item.subjectId,
        teacherIds: [tId],
        classTargets: [{ classId: cls.id }],
        roomIds: [item.room ?? homeRoomId],
        countPerWeek: item.count,
        length: item.length,
      });
    });
  });

  return {
    version: '1.0',
    updatedAt: new Date().toISOString(),
    school,
    subjects,
    classes,
    classrooms,
    teachers,
    lessons,
    cards: syncCardsWithLessons(lessons, []),
  };
}
