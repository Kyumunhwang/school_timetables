import React from 'react';
import { toSlotIndex } from '../engine/slotUtils';
import type { Card, Lesson, TimetableProject } from '../types/timetable';
import { getContrastTextColor } from '../utils/colorUtils';

export type PrintTarget = 'current' | 'classes' | 'teachers' | 'classrooms';

interface PrintSheetViewProps {
  project: TimetableProject;
  target: Exclude<PrintTarget, 'current'>;
}

export const PrintSheetView: React.FC<PrintSheetViewProps> = ({ project, target }) => {
  const { school, classes, teachers, classrooms, subjects, lessons, cards } = project;
  const lessonById = new Map<string, Lesson>(lessons.map((l) => [l.id, l]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const teacherById = new Map(teachers.map((t) => [t.id, t]));
  const classById = new Map(classes.map((c) => [c.id, c]));
  const roomById = new Map(classrooms.map((r) => [r.id, r]));

  const items =
    target === 'classes'
      ? classes.map((c) => ({ id: c.id, title: c.name, subtitle: `Homeroom: ${c.homeroomTeacherId ? teacherById.get(c.homeroomTeacherId)?.name ?? '-' : '-'}` }))
      : target === 'teachers'
        ? teachers.map((t) => ({ id: t.id, title: t.name, subtitle: `Short: ${t.short}` }))
        : classrooms.map((r) => ({ id: r.id, title: r.name, subtitle: r.isSpecial ? 'Special Room' : `Capacity: ${r.capacity}` }));

  const targetLabel =
    target === 'classes' ? 'Class Timetable' : target === 'teachers' ? 'Teacher Timetable' : 'Classroom Timetable';

  return (
    <div className="print-only-sheets">
      {items.map((item) => (
        <section key={item.id} className="print-page">
          <div className="print-page-header">
            <div>
              <div style={{ fontSize: '11px', color: '#475569', fontWeight: 600 }}>
                {school.name} — {targetLabel}
              </div>
              <h2 style={{ margin: '2px 0 0 0', fontSize: '18px', fontWeight: 700 }}>{item.title}</h2>
            </div>
            <div style={{ textAlign: 'right', fontSize: '11px', color: '#475569' }}>
              <div>{item.subtitle}</div>
              <div>Printed: {new Date().toLocaleDateString()}</div>
            </div>
          </div>

          <table className="print-table">
            <thead>
              <tr>
                <th style={{ width: '90px' }}>Period</th>
                {school.dayNames.slice(0, school.daysPerWeek).map((dName, dIdx) => (
                  <th key={dIdx}>{dName}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {school.periods.slice(0, school.periodsPerDay).map((pCfg, pIdx) => (
                <tr key={pIdx} className={pCfg.isBreakAfter ? 'print-break-row' : undefined}>
                  <td className="print-period-cell">
                    <strong>P{pCfg.label}</strong>
                    <div style={{ fontSize: '9px', color: '#64748b' }}>
                      {pCfg.startTime}-{pCfg.endTime}
                    </div>
                  </td>

                  {Array.from({ length: school.daysPerWeek }).map((_, dIdx) => {
                    const matching: Card[] = cards.filter((c) => {
                      if (c.day !== dIdx || c.period === null) return false;
                      const lesson = lessonById.get(c.lessonId);
                      if (!lesson) return false;
                      if (pIdx < c.period || pIdx >= c.period + lesson.length) return false;
                      if (target === 'classes') {
                        return lesson.classTargets.some((ct) => ct.classId === item.id);
                      }
                      if (target === 'teachers') {
                        return lesson.teacherIds.includes(item.id);
                      }
                      return c.roomId === item.id;
                    });

                    const slot = toSlotIndex(dIdx, pIdx, school.periodsPerDay);
                    const fixedInCell = (project.fixedBlocks ?? []).filter((fb) => {
                      if (!fb.slots.includes(slot)) return false;
                      if (target === 'classes') {
                        return fb.classIds.length === 0 || fb.classIds.includes(item.id);
                      }
                      if (target === 'classrooms') {
                        return fb.roomId === item.id;
                      }
                      return false;
                    });

                    return (
                      <td key={dIdx} className="print-slot-cell">
                        {fixedInCell.map((fb) => (
                          <div
                            key={fb.id}
                            className="print-lesson-box"
                            style={{
                              backgroundColor: fb.color,
                              color: getContrastTextColor(fb.color),
                              borderStyle: 'dashed',
                            }}
                          >
                            <div style={{ fontWeight: 700, fontSize: '12px' }}>{fb.short}</div>
                            <div style={{ fontSize: '10px', opacity: 0.92 }}>
                              {fb.name}
                            </div>
                          </div>
                        ))}
                        {matching.map((card) => {
                          const lesson = lessonById.get(card.lessonId)!;
                          const subj = subjectById.get(lesson.subjectId);
                          const bgColor = subj?.color ?? '#3B82F6';
                          const textColor = getContrastTextColor(bgColor);

                          const tNames = lesson.teacherIds
                            .map((tid) => teacherById.get(tid)?.short ?? '')
                            .filter(Boolean)
                            .join(',');
                          const cNames = lesson.classTargets
                            .map((ct) => classById.get(ct.classId)?.short ?? '')
                            .filter(Boolean)
                            .join('/');
                          const rName = card.roomId ? roomById.get(card.roomId)?.short ?? '' : '';

                          const detailLine =
                            target === 'classes'
                              ? [tNames, rName].filter(Boolean).join(' · ')
                              : target === 'teachers'
                                ? [cNames, rName].filter(Boolean).join(' · ')
                                : [cNames, tNames].filter(Boolean).join(' · ');

                          return (
                            <div
                              key={card.id}
                              className="print-lesson-box"
                              style={{
                                backgroundColor: bgColor,
                                color: textColor,
                              }}
                            >
                              <div style={{ fontWeight: 700, fontSize: '12px' }}>
                                {lesson.courseLabel
                                  ? lesson.courseLabel
                                  : subj?.name ?? subj?.short ?? 'Lesson'}
                              </div>
                              <div style={{ fontSize: '10px', opacity: 0.92 }}>
                                {detailLine}
                              </div>
                            </div>
                          );
                        })}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
};
