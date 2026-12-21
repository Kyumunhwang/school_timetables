import { createId, syncCardsWithLessons } from '../engine/cardSync';
import { SUBJECT_COLOR_PALETTE } from '../engine/constants';
import { canFitConsecutiveInDay, getTotalSlots } from '../engine/slotUtils';
import type {
  Card,
  Classroom,
  Lesson,
  SchoolClass,
  Subject,
  Teacher,
  TimetableProject,
} from '../types/timetable';

/**
 * Serializes a TimetableProject to a versioned JSON string.
 */
export function serializeProjectToJson(project: TimetableProject): string {
  const payload: TimetableProject = {
    ...project,
    version: '1.0',
    updatedAt: new Date().toISOString(),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parses and validates a JSON string into a TimetableProject.
 */
export function parseProjectFromJson(jsonText: string): TimetableProject {
  const parsed = JSON.parse(jsonText) as Partial<TimetableProject>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON structure.');
  }
  if (!parsed.school || !Array.isArray(parsed.subjects) || !Array.isArray(parsed.classes)) {
    throw new Error('Missing required timetable project fields (school, subjects, classes).');
  }
  const lessons = Array.isArray(parsed.lessons) ? parsed.lessons : [];
  const cards = Array.isArray(parsed.cards) ? parsed.cards : [];
  return {
    version: '1.0',
    updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    school: parsed.school,
    subjects: parsed.subjects,
    classes: parsed.classes,
    classrooms: Array.isArray(parsed.classrooms) ? parsed.classrooms : [],
    teachers: Array.isArray(parsed.teachers) ? parsed.teachers : [],
    lessons,
    cards: syncCardsWithLessons(lessons, cards),
    fixedBlocks: Array.isArray(parsed.fixedBlocks) ? parsed.fixedBlocks : [],
    electiveBlocks: Array.isArray(parsed.electiveBlocks) ? parsed.electiveBlocks : [],
    levelBlocks: Array.isArray(parsed.levelBlocks) ? parsed.levelBlocks : [],
  };
}

function escapeCsvCell(value: string): string {
  const needsQuote = /[",\r\n]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuote ? `"${escaped}"` : escaped;
}

/**
 * Exports the class-by-class timetable to CSV with UTF-8 BOM (\uFEFF) so Korean characters
 * render cleanly in Microsoft Excel.
 */
export function exportTimetableToCsv(project: TimetableProject): string {
  const { school, classes, subjects, teachers, classrooms, lessons, cards } = project;
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const roomById = new Map(classrooms.map((r) => [r.id, r]));

  const headers = ['Class', 'Day', 'Period', 'Time', 'Subject', 'Teachers', 'Classroom', 'Locked'];
  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const cls of classes) {
    for (let day = 0; day < school.daysPerWeek; day++) {
      for (let period = 0; period < school.periodsPerDay; period++) {
        const matchingCards = cards.filter((c) => {
          if (c.day !== day || c.period === null) return false;
          const lesson = lessonById.get(c.lessonId);
          if (!lesson) return false;
          if (period < c.period || period >= c.period + lesson.length) return false;
          return lesson.classTargets.some((ct) => ct.classId === cls.id);
        });

        for (const card of matchingCards) {
          const lesson = lessonById.get(card.lessonId)!;
          const subjBase = subjectById.get(lesson.subjectId)?.name ?? '';
          const subj = lesson.courseLabel ? `${subjBase} (${lesson.courseLabel})` : subjBase;
          const tNames = lesson.teacherIds
            .map((tid) => teacherById.get(tid)?.name ?? tid)
            .join(' / ');
          const roomName = card.roomId ? roomById.get(card.roomId)?.name ?? '' : '';
          const pCfg = school.periods[period];
          const timeStr = pCfg ? `${pCfg.startTime}-${pCfg.endTime}` : '';

          rows.push(
            [
              cls.name,
              school.dayNames[day] ?? `D${day + 1}`,
              pCfg?.label ?? `P${period + 1}`,
              timeStr,
              subj,
              tNames,
              roomName,
              card.isLocked ? 'YES' : 'NO',
            ]
              .map(escapeCsvCell)
              .join(',')
          );
        }
      }
    }
  }

  return '\uFEFF' + rows.join('\r\n');
}

function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r') {
        if (clean[i + 1] === '\n') i++;
        row.push(cell);
        if (row.some((c) => c.trim() !== '')) rows.push(row);
        row = [];
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        if (row.some((c) => c.trim() !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

/**
 * Imports a previously exported CSV file back into a TimetableProject,
 * reusing existing School/Subjects/Classes/Classrooms/Teachers from `baseProject`
 * where names match and creating any missing entities automatically.
 */
export function importProjectFromCsv(
  csvText: string,
  baseProject: TimetableProject
): TimetableProject {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV file must contain a header row and at least one lesson row.');
  }

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const colIdx = (name: string) => header.indexOf(name.toLowerCase());
  const iClass = colIdx('class');
  const iDay = colIdx('day');
  const iPeriod = colIdx('period');
  const iSubject = colIdx('subject');
  const iTeachers = colIdx('teachers');
  const iRoom = colIdx('classroom');
  const iLocked = colIdx('locked');

  if (iClass === -1 || iDay === -1 || iPeriod === -1 || iSubject === -1) {
    throw new Error('CSV header must include Class, Day, Period, and Subject columns.');
  }

  const { school } = baseProject;
  const totalSlots = getTotalSlots(school);

  const classes: SchoolClass[] = [...baseProject.classes];
  const subjects: Subject[] = [...baseProject.subjects];
  const classrooms: Classroom[] = [...baseProject.classrooms];
  const teachers: Teacher[] = [...baseProject.teachers];

  const findOrCreateClass = (rawName: string): SchoolClass => {
    const name = rawName.trim();
    const found = classes.find(
      (c) => c.name.toLowerCase() === name.toLowerCase() || c.short.toLowerCase() === name.toLowerCase()
    );
    if (found) return found;
    const created: SchoolClass = {
      id: createId('cls'),
      name,
      short: name.slice(0, 8),
      groups: [],
      timeOff: new Array(totalSlots).fill('O'),
    };
    classes.push(created);
    return created;
  };

  const findOrCreateSubject = (rawSubject: string): { subject: Subject; courseLabel?: string } => {
    const trimmed = rawSubject.trim();
    const exact = subjects.find(
      (s) => s.name.toLowerCase() === trimmed.toLowerCase() || s.short.toLowerCase() === trimmed.toLowerCase()
    );
    if (exact) return { subject: exact };

    // Parse "BaseSubject (CourseLabel)"
    const match = trimmed.match(/^(.+?)\s*\(([^)]+)\)$/);
    const baseName = match ? match[1].trim() : trimmed;
    const courseLabel = match ? match[2].trim() : undefined;

    const baseMatch = subjects.find(
      (s) => s.name.toLowerCase() === baseName.toLowerCase() || s.short.toLowerCase() === baseName.toLowerCase()
    );
    if (baseMatch) return { subject: baseMatch, courseLabel };

    const created: Subject = {
      id: createId('subj'),
      name: baseName,
      short: baseName.slice(0, 4).toUpperCase(),
      color: SUBJECT_COLOR_PALETTE[subjects.length % SUBJECT_COLOR_PALETTE.length],
      maxPerDay: 1,
      preferMorning: false,
      timeOff: new Array(totalSlots).fill('O'),
    };
    subjects.push(created);
    return { subject: created, courseLabel };
  };

  const findOrCreateTeacher = (rawName: string): Teacher => {
    const name = rawName.trim();
    const found = teachers.find(
      (t) => t.name.toLowerCase() === name.toLowerCase() || t.short.toLowerCase() === name.toLowerCase()
    );
    if (found) return found;
    const created: Teacher = {
      id: createId('t'),
      name,
      short: name.slice(0, 6),
      subjectIds: [],
      minPerDay: 1,
      maxPerDay: 5,
      maxGapsPerDay: 1,
      maxConsecutiveDays: 5,
      timeOff: new Array(totalSlots).fill('O'),
    };
    teachers.push(created);
    return created;
  };

  const findOrCreateRoom = (rawName: string): Classroom => {
    const name = rawName.trim();
    const found = classrooms.find(
      (r) => r.name.toLowerCase() === name.toLowerCase() || r.short.toLowerCase() === name.toLowerCase()
    );
    if (found) return found;
    const created: Classroom = {
      id: createId('room'),
      name,
      short: name.replace(/^Room\s+/i, '').slice(0, 8),
      isSpecial: false,
      capacity: 30,
      timeOff: new Array(totalSlots).fill('O'),
    };
    classrooms.push(created);
    return created;
  };

  const resolveDay = (rawDay: string): number => {
    const d = rawDay.trim();
    const idx = school.dayNames.findIndex((dn) => dn.toLowerCase() === d.toLowerCase());
    if (idx !== -1) return idx;
    const numMatch = d.match(/^D?(\d+)$/i);
    if (numMatch) {
      const n = Number(numMatch[1]) - 1;
      if (n >= 0 && n < school.daysPerWeek) return n;
    }
    return -1;
  };

  const resolvePeriod = (rawPeriod: string): number => {
    const p = rawPeriod.trim();
    const idx = school.periods.findIndex((pc) => pc.label.toLowerCase() === p.toLowerCase());
    if (idx !== -1) return idx;
    const numMatch = p.match(/^P?(\d+)$/i);
    if (numMatch) {
      const n = Number(numMatch[1]) - 1;
      if (n >= 0 && n < school.periodsPerDay) return n;
    }
    return -1;
  };

  interface ParsedSlotEntry {
    classId: string;
    day: number;
    period: number;
    subjectId: string;
    courseLabel?: string;
    teacherIds: string[];
    roomId: string | null;
    isLocked: boolean;
  }

  const entries: ParsedSlotEntry[] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const rawClass = row[iClass]?.trim() ?? '';
    const rawDay = row[iDay]?.trim() ?? '';
    const rawPeriod = row[iPeriod]?.trim() ?? '';
    const rawSubject = row[iSubject]?.trim() ?? '';
    if (!rawClass || !rawDay || !rawPeriod || !rawSubject) continue;

    const day = resolveDay(rawDay);
    const period = resolvePeriod(rawPeriod);
    if (day === -1 || period === -1) continue;

    const cls = findOrCreateClass(rawClass);
    const { subject, courseLabel } = findOrCreateSubject(rawSubject);

    const rawTeachers = iTeachers !== -1 ? row[iTeachers] ?? '' : '';
    const teacherIds = rawTeachers
      .split('/')
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => findOrCreateTeacher(t).id);

    const rawRoom = iRoom !== -1 ? (row[iRoom] ?? '').trim() : '';
    const roomId = rawRoom ? findOrCreateRoom(rawRoom).id : null;
    const rawLocked = iLocked !== -1 ? (row[iLocked] ?? '').trim().toUpperCase() : '';
    const isLocked = rawLocked === 'YES' || rawLocked === 'TRUE' || rawLocked === '1';

    entries.push({
      classId: cls.id,
      day,
      period,
      subjectId: subject.id,
      courseLabel,
      teacherIds,
      roomId,
      isLocked,
    });
  }

  if (entries.length === 0) {
    throw new Error('No valid timetable rows could be parsed from the CSV file.');
  }

  // Sort entries and merge consecutive periods of the exact same lesson into Double/Triple blocks
  entries.sort((a, b) =>
    a.classId !== b.classId
      ? a.classId.localeCompare(b.classId)
      : a.day !== b.day
        ? a.day - b.day
        : a.period - b.period
  );

  interface MergedCardSpec extends ParsedSlotEntry {
    length: 1 | 2 | 3;
  }

  const mergedSpecs: MergedCardSpec[] = [];
  for (const entry of entries) {
    const prev = mergedSpecs[mergedSpecs.length - 1];
    const sameLessonProps =
      prev &&
      prev.classId === entry.classId &&
      prev.day === entry.day &&
      prev.subjectId === entry.subjectId &&
      (prev.courseLabel ?? '') === (entry.courseLabel ?? '') &&
      prev.teacherIds.join(',') === entry.teacherIds.join(',') &&
      prev.roomId === entry.roomId &&
      prev.isLocked === entry.isLocked &&
      entry.period === prev.period + prev.length &&
      prev.length < 3 &&
      canFitConsecutiveInDay(
        prev.period,
        (prev.length + 1) as 2 | 3,
        school.periodsPerDay,
        school.periods
      );

    if (sameLessonProps) {
      prev.length = (prev.length + 1) as 2 | 3;
    } else {
      mergedSpecs.push({ ...entry, length: 1 });
    }
  }

  // Group MergedCardSpecs into Lessons + Cards
  const lessonMap = new Map<string, { lesson: Lesson; specs: MergedCardSpec[] }>();

  for (const spec of mergedSpecs) {
    const key = [
      spec.classId,
      spec.subjectId,
      spec.courseLabel ?? '',
      spec.teacherIds.join(','),
      spec.roomId ?? '',
      spec.length,
    ].join('::');

    const group = lessonMap.get(key);
    if (group) {
      group.lesson.countPerWeek++;
      group.specs.push(spec);
    } else {
      lessonMap.set(key, {
        lesson: {
          id: createId('les'),
          subjectId: spec.subjectId,
          teacherIds: spec.teacherIds,
          classTargets: [{ classId: spec.classId }],
          roomIds: spec.roomId ? [spec.roomId] : [],
          countPerWeek: 1,
          length: spec.length,
          courseLabel: spec.courseLabel,
        },
        specs: [spec],
      });
    }
  }

  const lessons: Lesson[] = [];
  const cards: Card[] = [];

  for (const { lesson, specs } of lessonMap.values()) {
    lessons.push(lesson);
    specs.forEach((spec, idx) => {
      cards.push({
        id: createId('card'),
        lessonId: lesson.id,
        instanceIndex: idx,
        day: spec.day,
        period: spec.period,
        roomId: spec.roomId,
        isLocked: spec.isLocked,
      });
    });
  }

  return {
    ...baseProject,
    version: '1.0',
    updatedAt: new Date().toISOString(),
    subjects,
    classes,
    classrooms,
    teachers,
    lessons,
    cards,
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
