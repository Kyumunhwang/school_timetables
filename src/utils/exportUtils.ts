import { syncCardsWithLessons } from '../engine/cardSync';
import type { TimetableProject } from '../types/timetable';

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
