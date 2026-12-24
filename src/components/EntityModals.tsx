import React, { useState } from 'react';
import { Lock, Plus, Trash2, X } from 'lucide-react';
import { createId } from '../engine/cardSync';
import { DEFAULT_DAY_NAMES, SUBJECT_COLOR_PALETTE } from '../engine/constants';
import { getTotalSlots, normalizeTimeOff, toSlotIndex } from '../engine/slotUtils';
import { useTimetableStore } from '../store/useTimetableStore';
import type { ElectiveBlock, FixedBlock, Lesson, LevelBlock } from '../types/timetable';
import { TimeOffMatrix } from './TimeOffMatrix';

export const EntityModals: React.FC = () => {
  const activeModal = useTimetableStore((s) => s.activeEntityModal);
  const setActiveModal = useTimetableStore((s) => s.setActiveEntityModal);
  const project = useTimetableStore((s) => s.project);

  const updateSchool = useTimetableStore((s) => s.updateSchool);
  const upsertSubject = useTimetableStore((s) => s.upsertSubject);
  const deleteSubject = useTimetableStore((s) => s.deleteSubject);
  const upsertClass = useTimetableStore((s) => s.upsertClass);
  const deleteClass = useTimetableStore((s) => s.deleteClass);
  const upsertClassroom = useTimetableStore((s) => s.upsertClassroom);
  const deleteClassroom = useTimetableStore((s) => s.deleteClassroom);
  const upsertTeacher = useTimetableStore((s) => s.upsertTeacher);
  const deleteTeacher = useTimetableStore((s) => s.deleteTeacher);
  const upsertLesson = useTimetableStore((s) => s.upsertLesson);
  const deleteLesson = useTimetableStore((s) => s.deleteLesson);
  const upsertFixedBlock = useTimetableStore((s) => s.upsertFixedBlock);
  const deleteFixedBlock = useTimetableStore((s) => s.deleteFixedBlock);
  const upsertElectiveBlock = useTimetableStore((s) => s.upsertElectiveBlock);
  const deleteElectiveBlock = useTimetableStore((s) => s.deleteElectiveBlock);
  const upsertLevelBlock = useTimetableStore((s) => s.upsertLevelBlock);
  const deleteLevelBlock = useTimetableStore((s) => s.deleteLevelBlock);
  const updateEntityTimeOff = useTimetableStore((s) => s.updateEntityTimeOff);
  const preScheduleTeacher = useTimetableStore((s) => s.preScheduleTeacher);

  const [selectedTimeOffId, setSelectedTimeOffId] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Quick-add form states
  const [subjName, setSubjName] = useState('');
  const [subjShort, setSubjShort] = useState('');
  const [subjColor, setSubjColor] = useState<string>(SUBJECT_COLOR_PALETTE[0]);
  const [subjMorning, setSubjMorning] = useState(false);
  const [colorPickerTargetId, setColorPickerTargetId] = useState<string | null>(null); // '__new__' or subject.id
  const [unifyTeacherId, setUnifyTeacherId] = useState('');
  const [unifyTeacherColor, setUnifyTeacherColor] = useState<string>(SUBJECT_COLOR_PALETTE[0]);

  const [clsName, setClsName] = useState('');
  const [clsShort, setClsShort] = useState('');

  const [roomName, setRoomName] = useState('');
  const [roomShort, setRoomShort] = useState('');
  const [roomSpecial, setRoomSpecial] = useState(false);

  const [teacherName, setTeacherName] = useState('');
  const [teacherShort, setTeacherShort] = useState('');
  const [assigningTeacherId, setAssigningTeacherId] = useState<string | null>(null);
  const [assignSubjectId, setAssignSubjectId] = useState('');
  const [assignClassIds, setAssignClassIds] = useState<string[]>([]);
  const [assignCourseLabel, setAssignCourseLabel] = useState('');

  const [lessonSubjId, setLessonSubjId] = useState('');
  const [lessonTeacherId, setLessonTeacherId] = useState('');
  const [lessonClassId, setLessonClassId] = useState('');
  const [lessonExtraClassIds, setLessonExtraClassIds] = useState<string[]>([]);
  const [lessonRoomId, setLessonRoomId] = useState('');
  const [lessonCount, setLessonCount] = useState(3);
  const [lessonLength, setLessonLength] = useState<1 | 2 | 3>(1);
  const [lessonElectiveId, setLessonElectiveId] = useState('');
  const [lessonLevelId, setLessonLevelId] = useState('');
  const [lessonCourseLabel, setLessonCourseLabel] = useState('');

  const [fbName, setFbName] = useState('');
  const [fbShort, setFbShort] = useState('');
  const [fbColor, setFbColor] = useState('#64748B');

  const [ebName, setEbName] = useState('');
  const [lbName, setLbName] = useState('');

  if (!activeModal) return null;

  const totalSlots = getTotalSlots(project.school);

  const closeModal = () => {
    setSelectedTimeOffId(null);
    setAssigningTeacherId(null);
    setColorPickerTargetId(null);
    setWarningMsg(null);
    setInfoMsg(null);
    setActiveModal(null);
  };

  const checkDuplicate = (
    items: { name: string; short: string }[],
    name: string,
    short: string
  ): string | null => {
    const n = name.trim().toLowerCase();
    const s = short.trim().toLowerCase();
    if (!n || !s) return 'Both Name and Short are required.';
    if (items.some((x) => x.name.trim().toLowerCase() === n)) {
      return `Duplicate name "${name}" already exists.`;
    }
    if (items.some((x) => x.short.trim().toLowerCase() === s)) {
      return `Duplicate short code "${short}" already exists.`;
    }
    return null;
  };

  return (
    <div className="modal-backdrop no-print" onClick={closeModal}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span style={{ textTransform: 'capitalize' }}>
            {activeModal === 'school'
              ? 'School & Bell Schedule Setup'
              : activeModal === 'rules'
                ? 'Semester Rules: Fixed Blocks (LTE / CA) & Elective Blocks'
                : `Manage ${activeModal}`}
          </span>
          <button className="btn" style={{ padding: '2px 6px' }} onClick={closeModal}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          {warningMsg && (
            <div
              style={{
                marginBottom: '10px',
                padding: '8px 10px',
                background: '#fef3c7',
                border: '1px solid #f59e0b',
                borderRadius: '5px',
                color: '#92400e',
                fontSize: '12px',
              }}
            >
              {warningMsg}
            </div>
          )}
          {infoMsg && (
            <div
              style={{
                marginBottom: '10px',
                padding: '8px 10px',
                background: '#dcfce7',
                border: '1px solid #16a34a',
                borderRadius: '5px',
                color: '#166534',
                fontSize: '12px',
              }}
            >
              {infoMsg}
            </div>
          )}

          {/* SCHOOL SETUP */}
          {activeModal === 'school' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                <label>
                  School Name:{' '}
                  <input
                    className="input"
                    value={project.school.name}
                    onChange={(e) =>
                      updateSchool({ ...project.school, name: e.target.value })
                    }
                  />
                </label>
                <label>
                  Days / Week:{' '}
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={7}
                    style={{ width: '60px' }}
                    value={project.school.daysPerWeek}
                    onChange={(e) => {
                      const d = Math.max(1, Math.min(7, Number(e.target.value) || 5));
                      updateSchool({
                        ...project.school,
                        daysPerWeek: d,
                        dayNames: DEFAULT_DAY_NAMES.slice(0, d),
                      });
                    }}
                  />
                </label>
                <label>
                  Periods / Day:{' '}
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={12}
                    style={{ width: '60px' }}
                    value={project.school.periodsPerDay}
                    onChange={(e) => {
                      const p = Math.max(1, Math.min(12, Number(e.target.value) || 7));
                      const nextPeriods = Array.from({ length: p }, (_, i) => {
                        return (
                          project.school.periods[i] ?? {
                            period: i,
                            label: `${i + 1}`,
                            startTime: `${String(9 + i).padStart(2, '0')}:00`,
                            endTime: `${String(9 + i).padStart(2, '0')}:45`,
                            isBreakAfter: false,
                          }
                        );
                      });
                      updateSchool({
                        ...project.school,
                        periodsPerDay: p,
                        periods: nextPeriods,
                      });
                    }}
                  />
                </label>
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Label</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Lunch / Break After (Blocks Double/Triple)</th>
                  </tr>
                </thead>
                <tbody>
                  {project.school.periods.slice(0, project.school.periodsPerDay).map((pCfg, idx) => (
                    <tr key={idx}>
                      <td>P{idx + 1}</td>
                      <td>
                        <input
                          className="input"
                          style={{ width: '60px' }}
                          value={pCfg.label}
                          onChange={(e) => {
                            const next = [...project.school.periods];
                            next[idx] = { ...pCfg, label: e.target.value };
                            updateSchool({ ...project.school, periods: next });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          value={pCfg.startTime}
                          onChange={(e) => {
                            const next = [...project.school.periods];
                            next[idx] = { ...pCfg, startTime: e.target.value };
                            updateSchool({ ...project.school, periods: next });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          value={pCfg.endTime}
                          onChange={(e) => {
                            const next = [...project.school.periods];
                            next[idx] = { ...pCfg, endTime: e.target.value };
                            updateSchool({ ...project.school, periods: next });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(pCfg.isBreakAfter)}
                          onChange={(e) => {
                            const next = [...project.school.periods];
                            next[idx] = { ...pCfg, isBreakAfter: e.target.checked };
                            updateSchool({ ...project.school, periods: next });
                          }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* SUBJECTS */}
          {activeModal === 'subjects' && (
            <div>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  className="input"
                  placeholder="Subject Name (e.g. Physics)"
                  value={subjName}
                  onChange={(e) => setSubjName(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Short (e.g. PHY)"
                  style={{ width: '95px' }}
                  value={subjShort}
                  onChange={(e) => setSubjShort(e.target.value)}
                />
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '4px 8px' }}
                  onClick={() =>
                    setColorPickerTargetId((prev) => (prev === '__new__' ? null : '__new__'))
                  }
                  title="Pick color from existing subjects, teachers, or palette"
                >
                  <span
                    style={{
                      display: 'inline-block',
                      width: '14px',
                      height: '14px',
                      borderRadius: '3px',
                      backgroundColor: subjColor,
                      border: '1px solid rgba(0,0,0,0.2)',
                    }}
                  />
                  Color
                </button>
                <label style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <input
                    type="checkbox"
                    checked={subjMorning}
                    onChange={(e) => setSubjMorning(e.target.checked)}
                  />
                  Prefer Morning
                </label>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const dup = checkDuplicate(project.subjects, subjName, subjShort);
                    if (dup) {
                      setWarningMsg(dup);
                      return;
                    }
                    setWarningMsg(null);
                    upsertSubject({
                      id: createId('subj'),
                      name: subjName.trim(),
                      short: subjShort.trim(),
                      color: subjColor,
                      maxPerDay: 1,
                      preferMorning: subjMorning,
                      timeOff: new Array(totalSlots).fill('O'),
                    });
                    setSubjName('');
                    setSubjShort('');
                  }}
                >
                  <Plus size={14} /> Add Subject
                </button>
              </div>

              {/* Unify all subjects of a teacher to one color */}
              {project.teachers.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    gap: '8px',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    marginBottom: '12px',
                    padding: '8px 10px',
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                >
                  <strong>Unify Color by Teacher:</strong>
                  <select
                    className="select"
                    value={unifyTeacherId || project.teachers[0]?.id || ''}
                    onChange={(e) => {
                      const tid = e.target.value;
                      setUnifyTeacherId(tid);
                      const teacher = project.teachers.find((t) => t.id === tid);
                      const firstSubjId =
                        teacher?.assignments?.[0]?.subjectId ?? teacher?.subjectIds[0];
                      const firstSubj = project.subjects.find((s) => s.id === firstSubjId);
                      if (firstSubj) setUnifyTeacherColor(firstSubj.color);
                    }}
                  >
                    {project.teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.short})
                      </option>
                    ))}
                  </select>
                  <input
                    type="color"
                    value={unifyTeacherColor}
                    onChange={(e) => setUnifyTeacherColor(e.target.value)}
                    title="Pick unified color for this teacher"
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      const tid = unifyTeacherId || project.teachers[0]?.id;
                      const teacher = project.teachers.find((t) => t.id === tid);
                      if (!teacher) return;
                      const relatedSubjIds = new Set<string>([
                        ...teacher.subjectIds,
                        ...(teacher.assignments ?? []).map((a) => a.subjectId),
                        ...project.lessons
                          .filter((l) => l.teacherIds.includes(teacher.id))
                          .map((l) => l.subjectId),
                      ]);
                      if (relatedSubjIds.size === 0) {
                        setWarningMsg(`${teacher.name} has no assigned subjects or lessons yet.`);
                        return;
                      }
                      setWarningMsg(null);
                      let updatedCount = 0;
                      for (const s of project.subjects) {
                        if (relatedSubjIds.has(s.id)) {
                          upsertSubject({ ...s, color: unifyTeacherColor });
                          updatedCount++;
                        }
                      }
                      setInfoMsg(
                        `Applied ${unifyTeacherColor} to ${updatedCount} subject(s) taught by ${teacher.name}.`
                      );
                    }}
                  >
                    Apply to Teacher&apos;s Subjects
                  </button>
                </div>
              )}

              {/* Subject / Teacher Color Swatch Picker Panel */}
              {colorPickerTargetId &&
                (() => {
                  const targetSubj =
                    colorPickerTargetId === '__new__'
                      ? null
                      : project.subjects.find((x) => x.id === colorPickerTargetId) ?? null;
                  if (colorPickerTargetId !== '__new__' && !targetSubj) return null;

                  const currentColor = targetSubj ? targetSubj.color : subjColor;
                  const applyPickedColor = (hex: string) => {
                    if (targetSubj) {
                      upsertSubject({ ...targetSubj, color: hex });
                    } else {
                      setSubjColor(hex);
                    }
                  };

                  return (
                    <div
                      style={{
                        marginBottom: '12px',
                        padding: '10px',
                        background: '#eff6ff',
                        border: '1px solid #93c5fd',
                        borderRadius: '6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '12.5px' }}>
                          Color Picker:{' '}
                          {targetSubj ? `${targetSubj.name} (${targetSubj.short})` : 'New Subject'}
                        </strong>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <label style={{ fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            Custom:
                            <input
                              type="color"
                              value={currentColor}
                              onChange={(e) => applyPickedColor(e.target.value)}
                            />
                          </label>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '2px 6px' }}
                            onClick={() => setColorPickerTargetId(null)}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Existing Subject Colors */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                        <span style={{ fontSize: '11px', fontWeight: 600, color: '#1e3a8a' }}>
                          Existing Subjects:
                        </span>
                        {project.subjects.map((subjItem) => (
                          <button
                            key={subjItem.id}
                            type="button"
                            onClick={() => applyPickedColor(subjItem.color)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '2px 7px',
                              borderRadius: '4px',
                              border:
                                currentColor.toLowerCase() === subjItem.color.toLowerCase()
                                  ? '2px solid #0f172a'
                                  : '1px solid #cbd5e1',
                              background: '#ffffff',
                              fontSize: '11px',
                              cursor: 'pointer',
                            }}
                            title={`Use ${subjItem.name} color (${subjItem.color})`}
                          >
                            <span
                              style={{
                                width: '11px',
                                height: '11px',
                                borderRadius: '2px',
                                backgroundColor: subjItem.color,
                                display: 'inline-block',
                              }}
                            />
                            {subjItem.short}
                          </button>
                        ))}
                      </div>

                      {/* Teacher Colors */}
                      {project.teachers.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                          <span style={{ fontSize: '11px', fontWeight: 600, color: '#1e3a8a' }}>
                            By Teacher:
                          </span>
                          {project.teachers.map((t) => {
                            const tSubjId =
                              t.assignments?.[0]?.subjectId ??
                              t.subjectIds[0] ??
                              project.lessons.find((l) => l.teacherIds.includes(t.id))?.subjectId;
                            const tSubj = project.subjects.find((s) => s.id === tSubjId);
                            if (!tSubj) return null;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => applyPickedColor(tSubj.color)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '2px 7px',
                                  borderRadius: '4px',
                                  border:
                                    currentColor.toLowerCase() === tSubj.color.toLowerCase()
                                      ? '2px solid #0f172a'
                                      : '1px solid #cbd5e1',
                                  background: '#ffffff',
                                  fontSize: '11px',
                                  cursor: 'pointer',
                                }}
                                title={`Copy ${t.name}'s ${tSubj.short} color (${tSubj.color})`}
                              >
                                <span
                                  style={{
                                    width: '11px',
                                    height: '11px',
                                    borderRadius: '2px',
                                    backgroundColor: tSubj.color,
                                    display: 'inline-block',
                                  }}
                                />
                                {t.short} ({tSubj.short})
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Standard Palette */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', alignItems: 'center' }}>
                        <span style={{ fontSize: '11px', fontWeight: 600, color: '#1e3a8a' }}>
                          Palette:
                        </span>
                        {SUBJECT_COLOR_PALETTE.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => applyPickedColor(hex)}
                            style={{
                              width: '20px',
                              height: '20px',
                              borderRadius: '4px',
                              backgroundColor: hex,
                              border:
                                currentColor.toLowerCase() === hex.toLowerCase()
                                  ? '2px solid #0f172a'
                                  : '1px solid rgba(0,0,0,0.2)',
                              cursor: 'pointer',
                            }}
                            title={hex}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })()}

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Color</th>
                    <th>Name</th>
                    <th>Short</th>
                    <th>Max/Day</th>
                    <th>Morning</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {project.subjects.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '3px 7px' }}
                          onClick={() =>
                            setColorPickerTargetId((prev) => (prev === s.id ? null : s.id))
                          }
                          title="Open Subject/Teacher Color Picker"
                        >
                          <span
                            style={{
                              display: 'inline-block',
                              width: '16px',
                              height: '14px',
                              borderRadius: '3px',
                              backgroundColor: s.color,
                              border: '1px solid rgba(0,0,0,0.2)',
                            }}
                          />
                        </button>
                      </td>
                      <td>
                        <input
                          className="input"
                          style={{ width: '100%', minWidth: '130px' }}
                          value={s.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            const dup = project.subjects.some(
                              (x) =>
                                x.id !== s.id &&
                                x.name.trim().toLowerCase() === val.trim().toLowerCase()
                            );
                            setWarningMsg(dup ? `Duplicate subject name "${val}"` : null);
                            upsertSubject({ ...s, name: val });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          style={{ width: '75px', fontWeight: 700 }}
                          value={s.short}
                          onChange={(e) => {
                            const val = e.target.value;
                            const dup = project.subjects.some(
                              (x) =>
                                x.id !== s.id &&
                                x.short.trim().toLowerCase() === val.trim().toLowerCase()
                            );
                            setWarningMsg(dup ? `Duplicate short code "${val}"` : null);
                            upsertSubject({ ...s, short: val });
                          }}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          min={0}
                          max={5}
                          style={{ width: '55px' }}
                          value={s.maxPerDay}
                          onChange={(e) =>
                            upsertSubject({ ...s, maxPerDay: Number(e.target.value) || 1 })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={s.preferMorning}
                          onChange={(e) =>
                            upsertSubject({ ...s, preferMorning: e.target.checked })
                          }
                        />
                      </td>
                      <td style={{ display: 'flex', gap: '6px' }}>
                        <button className="btn" onClick={() => setSelectedTimeOffId(s.id)}>
                          Time off
                        </button>
                        <button className="btn btn-danger" onClick={() => deleteSubject(s.id)}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {assigningTeacherId &&
                (() => {
                  const target = project.teachers.find((x) => x.id === assigningTeacherId);
                  if (!target) return null;
                  return (
                    <div
                      style={{
                        marginTop: '12px',
                        padding: '10px',
                        background: '#eff6ff',
                        border: '1px solid #93c5fd',
                        borderRadius: '6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '12.5px' }}>
                          Assign Subject / Grade / Level to {target.name}
                        </strong>
                        <button
                          className="btn"
                          style={{ padding: '2px 6px' }}
                          onClick={() => setAssigningTeacherId(null)}
                        >
                          <X size={13} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <select
                          className="select"
                          value={assignSubjectId || project.subjects[0]?.id || ''}
                          onChange={(e) => setAssignSubjectId(e.target.value)}
                        >
                          {project.subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input"
                          style={{ minWidth: '220px' }}
                          placeholder="Level / Course (e.g. English Level A, English I Regular)"
                          value={assignCourseLabel}
                          onChange={(e) => setAssignCourseLabel(e.target.value)}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', fontSize: '11.5px' }}>
                        <strong>Grades / Classes:</strong>
                        {project.classes.map((c) => (
                          <label key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <input
                              type="checkbox"
                              checked={assignClassIds.includes(c.id)}
                              onChange={(e) => {
                                setAssignClassIds((prev) =>
                                  e.target.checked
                                    ? [...prev, c.id]
                                    : prev.filter((id) => id !== c.id)
                                );
                              }}
                            />
                            {c.short}
                          </label>
                        ))}
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            const sId = assignSubjectId || project.subjects[0]?.id;
                            if (!sId || assignClassIds.length === 0) {
                              setWarningMsg('Select a subject and at least one grade/class.');
                              return;
                            }
                            setWarningMsg(null);
                            const nextAssign = [
                              ...(target.assignments ?? []),
                              {
                                id: createId('ta'),
                                subjectId: sId,
                                classIds: assignClassIds,
                                courseLabel: assignCourseLabel.trim() || undefined,
                              },
                            ];
                            const nextSubjIds = Array.from(
                              new Set([...target.subjectIds, sId])
                            );
                            upsertTeacher({
                              ...target,
                              assignments: nextAssign,
                              subjectIds: nextSubjIds,
                            });
                            setAssignCourseLabel('');
                            setAssignClassIds([]);
                          }}
                        >
                          <Plus size={13} /> Save Assignment
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {selectedTimeOffId &&
                (() => {
                  const target = project.subjects.find((x) => x.id === selectedTimeOffId);
                  if (!target) return null;
                  return (
                    <TimeOffMatrix
                      title={target.name}
                      school={project.school}
                      timeOff={target.timeOff}
                      onChange={(next) => updateEntityTimeOff('subject', target.id, next)}
                    />
                  );
                })()}
            </div>
          )}

          {/* CLASSES */}
          {activeModal === 'classes' && (
            <div>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'center' }}>
                <input
                  className="input"
                  placeholder="Class Name (e.g. Class 1-4)"
                  value={clsName}
                  onChange={(e) => setClsName(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Short (e.g. 1-4)"
                  style={{ width: '95px' }}
                  value={clsShort}
                  onChange={(e) => setClsShort(e.target.value)}
                />
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const dup = checkDuplicate(project.classes, clsName, clsShort);
                    if (dup) {
                      setWarningMsg(dup);
                      return;
                    }
                    setWarningMsg(null);
                    upsertClass({
                      id: createId('cls'),
                      name: clsName.trim(),
                      short: clsShort.trim(),
                      groups: [],
                      timeOff: new Array(totalSlots).fill('O'),
                    });
                    setClsName('');
                    setClsShort('');
                  }}
                >
                  <Plus size={14} /> Add Class
                </button>
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Short</th>
                    <th>Division Groups</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {project.classes.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td><strong>{c.short}</strong></td>
                      <td>
                        {c.groups.length === 0
                          ? 'Whole class'
                          : c.groups.map((g) => g.name).join(', ')}
                      </td>
                      <td style={{ display: 'flex', gap: '6px' }}>
                        <button className="btn" onClick={() => setSelectedTimeOffId(c.id)}>
                          Time off
                        </button>
                        <button className="btn btn-danger" onClick={() => deleteClass(c.id)}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {assigningTeacherId &&
                (() => {
                  const target = project.teachers.find((x) => x.id === assigningTeacherId);
                  if (!target) return null;
                  return (
                    <div
                      style={{
                        marginTop: '12px',
                        padding: '10px',
                        background: '#eff6ff',
                        border: '1px solid #93c5fd',
                        borderRadius: '6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '12.5px' }}>
                          Assign Subject / Grade / Level to {target.name}
                        </strong>
                        <button
                          className="btn"
                          style={{ padding: '2px 6px' }}
                          onClick={() => setAssigningTeacherId(null)}
                        >
                          <X size={13} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <select
                          className="select"
                          value={assignSubjectId || project.subjects[0]?.id || ''}
                          onChange={(e) => setAssignSubjectId(e.target.value)}
                        >
                          {project.subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input"
                          style={{ minWidth: '220px' }}
                          placeholder="Level / Course (e.g. English Level A, English I Regular)"
                          value={assignCourseLabel}
                          onChange={(e) => setAssignCourseLabel(e.target.value)}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', fontSize: '11.5px' }}>
                        <strong>Grades / Classes:</strong>
                        {project.classes.map((c) => (
                          <label key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <input
                              type="checkbox"
                              checked={assignClassIds.includes(c.id)}
                              onChange={(e) => {
                                setAssignClassIds((prev) =>
                                  e.target.checked
                                    ? [...prev, c.id]
                                    : prev.filter((id) => id !== c.id)
                                );
                              }}
                            />
                            {c.short}
                          </label>
                        ))}
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            const sId = assignSubjectId || project.subjects[0]?.id;
                            if (!sId || assignClassIds.length === 0) {
                              setWarningMsg('Select a subject and at least one grade/class.');
                              return;
                            }
                            setWarningMsg(null);
                            const nextAssign = [
                              ...(target.assignments ?? []),
                              {
                                id: createId('ta'),
                                subjectId: sId,
                                classIds: assignClassIds,
                                courseLabel: assignCourseLabel.trim() || undefined,
                              },
                            ];
                            const nextSubjIds = Array.from(
                              new Set([...target.subjectIds, sId])
                            );
                            upsertTeacher({
                              ...target,
                              assignments: nextAssign,
                              subjectIds: nextSubjIds,
                            });
                            setAssignCourseLabel('');
                            setAssignClassIds([]);
                          }}
                        >
                          <Plus size={13} /> Save Assignment
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {selectedTimeOffId &&
                (() => {
                  const target = project.classes.find((x) => x.id === selectedTimeOffId);
                  if (!target) return null;
                  return (
                    <TimeOffMatrix
                      title={target.name}
                      school={project.school}
                      timeOff={target.timeOff}
                      onChange={(next) => updateEntityTimeOff('class', target.id, next)}
                    />
                  );
                })()}
            </div>
          )}

          {/* CLASSROOMS */}
          {activeModal === 'classrooms' && (
            <div>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'center' }}>
                <input
                  className="input"
                  placeholder="Room Name (e.g. Music Room)"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Short (e.g. Mus)"
                  style={{ width: '95px' }}
                  value={roomShort}
                  onChange={(e) => setRoomShort(e.target.value)}
                />
                <label style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <input
                    type="checkbox"
                    checked={roomSpecial}
                    onChange={(e) => setRoomSpecial(e.target.checked)}
                  />
                  Special Room
                </label>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const dup = checkDuplicate(project.classrooms, roomName, roomShort);
                    if (dup) {
                      setWarningMsg(dup);
                      return;
                    }
                    setWarningMsg(null);
                    upsertClassroom({
                      id: createId('room'),
                      name: roomName.trim(),
                      short: roomShort.trim(),
                      isSpecial: roomSpecial,
                      capacity: 30,
                      timeOff: new Array(totalSlots).fill('O'),
                    });
                    setRoomName('');
                    setRoomShort('');
                  }}
                >
                  <Plus size={14} /> Add Room
                </button>
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Short</th>
                    <th>Special</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {project.classrooms.map((r) => (
                    <tr key={r.id}>
                      <td>{r.name}</td>
                      <td><strong>{r.short}</strong></td>
                      <td>{r.isSpecial ? 'Yes' : 'No'}</td>
                      <td style={{ display: 'flex', gap: '6px' }}>
                        <button className="btn" onClick={() => setSelectedTimeOffId(r.id)}>
                          Time off
                        </button>
                        <button className="btn btn-danger" onClick={() => deleteClassroom(r.id)}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {assigningTeacherId &&
                (() => {
                  const target = project.teachers.find((x) => x.id === assigningTeacherId);
                  if (!target) return null;
                  return (
                    <div
                      style={{
                        marginTop: '12px',
                        padding: '10px',
                        background: '#eff6ff',
                        border: '1px solid #93c5fd',
                        borderRadius: '6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '12.5px' }}>
                          Assign Subject / Grade / Level to {target.name}
                        </strong>
                        <button
                          className="btn"
                          style={{ padding: '2px 6px' }}
                          onClick={() => setAssigningTeacherId(null)}
                        >
                          <X size={13} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <select
                          className="select"
                          value={assignSubjectId || project.subjects[0]?.id || ''}
                          onChange={(e) => setAssignSubjectId(e.target.value)}
                        >
                          {project.subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input"
                          style={{ minWidth: '220px' }}
                          placeholder="Level / Course (e.g. English Level A, English I Regular)"
                          value={assignCourseLabel}
                          onChange={(e) => setAssignCourseLabel(e.target.value)}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', fontSize: '11.5px' }}>
                        <strong>Grades / Classes:</strong>
                        {project.classes.map((c) => (
                          <label key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <input
                              type="checkbox"
                              checked={assignClassIds.includes(c.id)}
                              onChange={(e) => {
                                setAssignClassIds((prev) =>
                                  e.target.checked
                                    ? [...prev, c.id]
                                    : prev.filter((id) => id !== c.id)
                                );
                              }}
                            />
                            {c.short}
                          </label>
                        ))}
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            const sId = assignSubjectId || project.subjects[0]?.id;
                            if (!sId || assignClassIds.length === 0) {
                              setWarningMsg('Select a subject and at least one grade/class.');
                              return;
                            }
                            setWarningMsg(null);
                            const nextAssign = [
                              ...(target.assignments ?? []),
                              {
                                id: createId('ta'),
                                subjectId: sId,
                                classIds: assignClassIds,
                                courseLabel: assignCourseLabel.trim() || undefined,
                              },
                            ];
                            const nextSubjIds = Array.from(
                              new Set([...target.subjectIds, sId])
                            );
                            upsertTeacher({
                              ...target,
                              assignments: nextAssign,
                              subjectIds: nextSubjIds,
                            });
                            setAssignCourseLabel('');
                            setAssignClassIds([]);
                          }}
                        >
                          <Plus size={13} /> Save Assignment
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {selectedTimeOffId &&
                (() => {
                  const target = project.classrooms.find((x) => x.id === selectedTimeOffId);
                  if (!target) return null;
                  return (
                    <TimeOffMatrix
                      title={target.name}
                      school={project.school}
                      timeOff={target.timeOff}
                      onChange={(next) => updateEntityTimeOff('classroom', target.id, next)}
                    />
                  );
                })()}
            </div>
          )}

          {/* TEACHERS */}
          {activeModal === 'teachers' && (
            <div>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'center' }}>
                <input
                  className="input"
                  placeholder="Teacher Name"
                  value={teacherName}
                  onChange={(e) => setTeacherName(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="Short"
                  style={{ width: '95px' }}
                  value={teacherShort}
                  onChange={(e) => setTeacherShort(e.target.value)}
                />
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const dup = checkDuplicate(project.teachers, teacherName, teacherShort);
                    if (dup) {
                      setWarningMsg(dup);
                      return;
                    }
                    setWarningMsg(null);
                    upsertTeacher({
                      id: createId('t'),
                      name: teacherName.trim(),
                      short: teacherShort.trim(),
                      subjectIds: [],
                      minPerDay: 1,
                      maxPerDay: 5,
                      maxGapsPerDay: 1,
                      maxConsecutiveDays: 5,
                      timeOff: new Array(totalSlots).fill('O'),
                    });
                    setTeacherName('');
                    setTeacherShort('');
                  }}
                >
                  <Plus size={14} /> Add Teacher
                </button>
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Short</th>
                    <th>Teaching Assignments (Subject · Grades · Level)</th>
                    <th>Available Days</th>
                    <th>Max/Day</th>
                    <th>Max Gaps</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {project.teachers.map((t) => {
                    const normTo = normalizeTimeOff(t.timeOff, totalSlots);
                    const assignments = t.assignments ?? [];
                    return (
                      <tr key={t.id}>
                        <td>{t.name}</td>
                        <td><strong>{t.short}</strong></td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              {assignments.map((a) => {
                                const subjShort =
                                  project.subjects.find((s) => s.id === a.subjectId)?.short ??
                                  a.subjectId;
                                const clsText = a.classIds
                                  .map(
                                    (cid) =>
                                      project.classes.find((c) => c.id === cid)?.short ?? cid
                                  )
                                  .join(',');
                                return (
                                  <span
                                    key={a.id}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      padding: '2px 6px',
                                      borderRadius: '4px',
                                      background: '#e0f2fe',
                                      color: '#0369a1',
                                      fontSize: '11px',
                                      fontWeight: 600,
                                    }}
                                  >
                                    {clsText || 'All'} · {subjShort}
                                    {a.courseLabel ? ` (${a.courseLabel})` : ''}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextAssign = assignments.filter((x) => x.id !== a.id);
                                        const nextSubjIds = Array.from(
                                          new Set(nextAssign.map((x) => x.subjectId))
                                        );
                                        upsertTeacher({
                                          ...t,
                                          assignments: nextAssign,
                                          subjectIds: nextSubjIds,
                                        });
                                      }}
                                      style={{
                                        border: 'none',
                                        background: 'transparent',
                                        color: '#0369a1',
                                        cursor: 'pointer',
                                        padding: 0,
                                        fontWeight: 700,
                                      }}
                                      title="Remove assignment"
                                    >
                                      ×
                                    </button>
                                  </span>
                                );
                              })}
                              <button
                                type="button"
                                className="btn"
                                style={{ padding: '1px 6px', fontSize: '11px' }}
                                onClick={() => {
                                  setAssigningTeacherId(t.id);
                                  setAssignSubjectId(project.subjects[0]?.id ?? '');
                                  setAssignClassIds([]);
                                  setAssignCourseLabel('');
                                }}
                              >
                                + Assign
                              </button>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {project.school.dayNames
                              .slice(0, project.school.daysPerWeek)
                              .map((dName, dIdx) => {
                                let hasAvail = false;
                                for (let p = 0; p < project.school.periodsPerDay; p++) {
                                  if (normTo[toSlotIndex(dIdx, p, project.school.periodsPerDay)] !== 'X') {
                                    hasAvail = true;
                                    break;
                                  }
                                }
                                return (
                                  <label
                                    key={dIdx}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '2px',
                                      fontSize: '11px',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={hasAvail}
                                      onChange={(e) => {
                                        const next = [...normTo];
                                        const val = e.target.checked ? 'O' : 'X';
                                        for (let p = 0; p < project.school.periodsPerDay; p++) {
                                          next[toSlotIndex(dIdx, p, project.school.periodsPerDay)] = val;
                                        }
                                        updateEntityTimeOff('teacher', t.id, next);
                                      }}
                                    />
                                    {dName}
                                  </label>
                                );
                              })}
                          </div>
                        </td>
                        <td>
                          <input
                            className="input"
                            type="number"
                            min={1}
                            max={12}
                            style={{ width: '52px' }}
                            value={t.maxPerDay}
                            onChange={(e) =>
                              upsertTeacher({ ...t, maxPerDay: Number(e.target.value) || 5 })
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            type="number"
                            min={0}
                            max={6}
                            style={{ width: '52px' }}
                            value={t.maxGapsPerDay}
                            onChange={(e) =>
                              upsertTeacher({ ...t, maxGapsPerDay: Number(e.target.value) || 0 })
                            }
                          />
                        </td>
                        <td style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          <button className="btn" onClick={() => setSelectedTimeOffId(t.id)}>
                            Time off
                          </button>
                          <button
                            className="btn btn-primary"
                            title="Pre-schedule this teacher's lessons first and lock them"
                            onClick={() => {
                              const res = preScheduleTeacher(t.id);
                              if (res.success) {
                                setWarningMsg(null);
                                setInfoMsg(
                                  `${t.name}: Pre-scheduled ${res.placedCount}/${res.totalTeacherCards} card(s) and locked. Click Generate to schedule remaining teachers.`
                                );
                              } else {
                                setInfoMsg(null);
                                setWarningMsg(
                                  `${t.name}: Placed ${res.placedCount}/${res.totalTeacherCards} card(s). ${res.diagnostics[0] ?? ''}`
                                );
                              }
                            }}
                          >
                            <Lock size={12} /> Pre-Schedule &amp; Lock
                          </button>
                          <button className="btn btn-danger" onClick={() => deleteTeacher(t.id)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {assigningTeacherId &&
                (() => {
                  const target = project.teachers.find((x) => x.id === assigningTeacherId);
                  if (!target) return null;
                  return (
                    <div
                      style={{
                        marginTop: '12px',
                        padding: '10px',
                        background: '#eff6ff',
                        border: '1px solid #93c5fd',
                        borderRadius: '6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '12.5px' }}>
                          Assign Subject / Grade / Level to {target.name}
                        </strong>
                        <button
                          className="btn"
                          style={{ padding: '2px 6px' }}
                          onClick={() => setAssigningTeacherId(null)}
                        >
                          <X size={13} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                        <select
                          className="select"
                          value={assignSubjectId || project.subjects[0]?.id || ''}
                          onChange={(e) => setAssignSubjectId(e.target.value)}
                        >
                          {project.subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input"
                          style={{ minWidth: '220px' }}
                          placeholder="Level / Course (e.g. English Level A, English I Regular)"
                          value={assignCourseLabel}
                          onChange={(e) => setAssignCourseLabel(e.target.value)}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', fontSize: '11.5px' }}>
                        <strong>Grades / Classes:</strong>
                        {project.classes.map((c) => (
                          <label key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <input
                              type="checkbox"
                              checked={assignClassIds.includes(c.id)}
                              onChange={(e) => {
                                setAssignClassIds((prev) =>
                                  e.target.checked
                                    ? [...prev, c.id]
                                    : prev.filter((id) => id !== c.id)
                                );
                              }}
                            />
                            {c.short}
                          </label>
                        ))}
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            const sId = assignSubjectId || project.subjects[0]?.id;
                            if (!sId || assignClassIds.length === 0) {
                              setWarningMsg('Select a subject and at least one grade/class.');
                              return;
                            }
                            setWarningMsg(null);
                            const nextAssign = [
                              ...(target.assignments ?? []),
                              {
                                id: createId('ta'),
                                subjectId: sId,
                                classIds: assignClassIds,
                                courseLabel: assignCourseLabel.trim() || undefined,
                              },
                            ];
                            const nextSubjIds = Array.from(
                              new Set([...target.subjectIds, sId])
                            );
                            upsertTeacher({
                              ...target,
                              assignments: nextAssign,
                              subjectIds: nextSubjIds,
                            });
                            setAssignCourseLabel('');
                            setAssignClassIds([]);
                          }}
                        >
                          <Plus size={13} /> Save Assignment
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {selectedTimeOffId &&
                (() => {
                  const target = project.teachers.find((x) => x.id === selectedTimeOffId);
                  if (!target) return null;
                  return (
                    <TimeOffMatrix
                      title={target.name}
                      school={project.school}
                      timeOff={target.timeOff}
                      onChange={(next) => updateEntityTimeOff('teacher', target.id, next)}
                    />
                  );
                })()}
            </div>
          )}

          {/* LESSONS */}
          {activeModal === 'lessons' && (
            <div>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  className="select"
                  value={lessonSubjId || project.subjects[0]?.id || ''}
                  onChange={(e) => setLessonSubjId(e.target.value)}
                >
                  {project.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  value={lessonTeacherId || project.teachers[0]?.id || ''}
                  onChange={(e) => setLessonTeacherId(e.target.value)}
                >
                  {project.teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  value={lessonClassId || project.classes[0]?.id || ''}
                  onChange={(e) => setLessonClassId(e.target.value)}
                >
                  {project.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  value={lessonRoomId}
                  onChange={(e) => setLessonRoomId(e.target.value)}
                >
                  <option value="">Any Room</option>
                  {project.classrooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <label style={{ fontSize: '12px' }}>
                  Count/wk:{' '}
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={15}
                    style={{ width: '50px' }}
                    value={lessonCount}
                    onChange={(e) => setLessonCount(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <select
                  className="select"
                  value={lessonLength}
                  onChange={(e) => setLessonLength(Number(e.target.value) as 1 | 2 | 3)}
                >
                  <option value={1}>Single (1P)</option>
                  <option value={2}>Double (2P)</option>
                  <option value={3}>Triple (3P)</option>
                </select>
                <select
                  className="select"
                  value={lessonElectiveId ? `elec:${lessonElectiveId}` : lessonLevelId ? `lvl:${lessonLevelId}` : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.startsWith('elec:')) {
                      setLessonElectiveId(val.slice(5));
                      setLessonLevelId('');
                    } else if (val.startsWith('lvl:')) {
                      setLessonLevelId(val.slice(4));
                      setLessonElectiveId('');
                    } else {
                      setLessonElectiveId('');
                      setLessonLevelId('');
                    }
                  }}
                  title="Assign to an Elective Block or Level Sync Block"
                >
                  <option value="">Regular Lesson</option>
                  {(project.electiveBlocks ?? []).map((eb) => (
                    <option key={eb.id} value={`elec:${eb.id}`}>
                      Elective: {eb.name}
                    </option>
                  ))}
                  {(project.levelBlocks ?? []).map((lb) => (
                    <option key={lb.id} value={`lvl:${lb.id}`}>
                      Level Sync: {lb.name}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  placeholder="Course / Level Label (e.g. Level A, Honors)"
                  style={{ width: '185px' }}
                  value={lessonCourseLabel}
                  onChange={(e) => setLessonCourseLabel(e.target.value)}
                />
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const sId = lessonSubjId || project.subjects[0]?.id;
                    const tId = lessonTeacherId || project.teachers[0]?.id;
                    const cId = lessonClassId || project.classes[0]?.id;
                    if (!sId || !tId || !cId) {
                      setWarningMsg('Please add at least 1 Subject, 1 Teacher, and 1 Class first.');
                      return;
                    }
                    setWarningMsg(null);
                    const allClassIds = Array.from(new Set([cId, ...lessonExtraClassIds]));
                    const newLesson: Lesson = {
                      id: createId('les'),
                      subjectId: sId,
                      teacherIds: [tId],
                      classTargets: allClassIds.map((cid) => ({ classId: cid })),
                      roomIds: lessonRoomId ? [lessonRoomId] : [],
                      countPerWeek: lessonCount,
                      length: lessonLength,
                      electiveBlockId: lessonElectiveId || undefined,
                      levelBlockId: lessonLevelId || undefined,
                      courseLabel: lessonCourseLabel.trim() || undefined,
                    };
                    upsertLesson(newLesson);
                    setLessonExtraClassIds([]);
                    setLessonCourseLabel('');
                  }}
                >
                  <Plus size={14} /> Add Lesson
                </button>
              </div>

              {/* Quick-fill from selected teacher's teaching assignments */}
              {(() => {
                const activeTeacherId = lessonTeacherId || project.teachers[0]?.id;
                const activeTeacher = project.teachers.find((t) => t.id === activeTeacherId);
                const assigns = activeTeacher?.assignments ?? [];
                if (assigns.length === 0) return null;
                return (
                  <div
                    style={{
                      marginBottom: '10px',
                      padding: '6px 10px',
                      background: '#f0f9ff',
                      border: '1px solid #bae6fd',
                      borderRadius: '5px',
                      display: 'flex',
                      gap: '6px',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      fontSize: '11.5px',
                    }}
                  >
                    <strong>{activeTeacher?.short} Assignments (Click to Fill):</strong>
                    {assigns.map((a) => {
                      const sShort =
                        project.subjects.find((s) => s.id === a.subjectId)?.short ?? a.subjectId;
                      const cText = a.classIds
                        .map((cid) => project.classes.find((c) => c.id === cid)?.short ?? cid)
                        .join(',');
                      return (
                        <button
                          key={a.id}
                          type="button"
                          className="btn"
                          style={{ padding: '2px 8px', fontSize: '11px' }}
                          onClick={() => {
                            setLessonSubjId(a.subjectId);
                            if (a.classIds.length > 0) {
                              setLessonClassId(a.classIds[0]);
                              setLessonExtraClassIds(a.classIds.slice(1));
                            }
                            setLessonCourseLabel(a.courseLabel ?? '');
                          }}
                        >
                          {cText} · {sShort}
                          {a.courseLabel ? ` (${a.courseLabel})` : ''}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Subject</th>
                    <th>Course / Level</th>
                    <th>Teacher</th>
                    <th>Room</th>
                    <th>Count / Wk</th>
                    <th>Length</th>
                    <th>Mode</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {project.lessons.map((l) => {
                    const subj = project.subjects.find((s) => s.id === l.subjectId);
                    const tNames = l.teacherIds
                      .map((id) => project.teachers.find((t) => t.id === id)?.name ?? id)
                      .join(', ');
                    const cNames = l.classTargets
                      .map((ct) => project.classes.find((c) => c.id === ct.classId)?.short ?? ct.classId)
                      .join(', ');
                    const rNames =
                      l.roomIds.length > 0
                        ? l.roomIds
                            .map((id) => project.classrooms.find((r) => r.id === id)?.short ?? id)
                            .join(', ')
                        : 'Any';
                    const eb = l.electiveBlockId
                      ? (project.electiveBlocks ?? []).find((x) => x.id === l.electiveBlockId)
                      : undefined;
                    const lb = l.levelBlockId
                      ? (project.levelBlocks ?? []).find((x) => x.id === l.levelBlockId)
                      : undefined;

                    return (
                      <tr key={l.id}>
                        <td><strong>{cNames}</strong></td>
                        <td>{subj?.name ?? l.subjectId}</td>
                        <td>
                          <span style={{ fontSize: '11.5px', color: '#0f172a', fontWeight: l.courseLabel ? 600 : 400 }}>
                            {l.courseLabel || '—'}
                          </span>
                        </td>
                        <td>{tNames}</td>
                        <td>{rNames}</td>
                        <td>
                          <input
                            className="input"
                            type="number"
                            min={1}
                            max={15}
                            style={{ width: '55px' }}
                            value={l.countPerWeek}
                            onChange={(e) =>
                              upsertLesson({
                                ...l,
                                countPerWeek: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                          />
                        </td>
                        <td>{l.length}P</td>
                        <td>
                          <span
                            style={{
                              fontSize: '11px',
                              color: eb ? '#2563eb' : lb ? '#7c3aed' : '#64748b',
                              fontWeight: eb || lb ? 600 : 400,
                            }}
                          >
                            {eb ? eb.name : lb ? `Sync: ${lb.name}` : 'Regular'}
                          </span>
                        </td>
                        <td>
                          <button className="btn btn-danger" onClick={() => deleteLesson(l.id)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* SEMESTER RULES: FIXED BLOCKS & ELECTIVE BLOCKS */}
          {activeModal === 'rules' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Section 1: Fixed Blocks (LTE, CA) */}
              <section style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '12px', background: '#f8fafc' }}>
                <h3 style={{ margin: '0 0 8px 0', fontSize: '13.5px' }}>
                  1. Fixed School / Grade Blocks (e.g. LTE, CA — Blocks Regular Lessons &amp; Displays on Grid/Print)
                </h3>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    className="input"
                    placeholder="Block Name (e.g. LTE)"
                    value={fbName}
                    onChange={(e) => setFbName(e.target.value)}
                  />
                  <input
                    className="input"
                    placeholder="Short (e.g. LTE)"
                    style={{ width: '85px' }}
                    value={fbShort}
                    onChange={(e) => setFbShort(e.target.value)}
                  />
                  <input
                    type="color"
                    value={fbColor}
                    onChange={(e) => setFbColor(e.target.value)}
                    title="Block Color"
                  />
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      if (!fbName.trim() || !fbShort.trim()) {
                        setWarningMsg('Fixed Block Name and Short are required.');
                        return;
                      }
                      setWarningMsg(null);
                      const nb: FixedBlock = {
                        id: createId('fb'),
                        name: fbName.trim(),
                        short: fbShort.trim(),
                        color: fbColor,
                        classIds: [],
                        slots: [],
                      };
                      upsertFixedBlock(nb);
                      setFbName('');
                      setFbShort('');
                    }}
                  >
                    <Plus size={14} /> Add Fixed Block
                  </button>
                </div>

                {(project.fixedBlocks ?? []).map((fb) => (
                  <div
                    key={fb.id}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '10px', marginBottom: '10px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ display: 'inline-block', width: '14px', height: '14px', borderRadius: '3px', backgroundColor: fb.color }} />
                        <strong>{fb.name}</strong> ({fb.short})
                        <select
                          className="select"
                          value={fb.roomId ?? ''}
                          onChange={(e) =>
                            upsertFixedBlock({ ...fb, roomId: e.target.value || undefined })
                          }
                        >
                          <option value="">Each Homeroom / Unspecified</option>
                          {project.classrooms.map((r) => (
                            <option key={r.id} value={r.id}>
                              Room: {r.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button className="btn btn-danger" onClick={() => deleteFixedBlock(fb.id)}>
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>

                    <div style={{ fontSize: '11.5px', marginBottom: '8px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                      <strong>Target Classes:</strong>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <input
                          type="checkbox"
                          checked={fb.classIds.length === 0}
                          onChange={(e) =>
                            upsertFixedBlock({
                              ...fb,
                              classIds: e.target.checked ? [] : project.classes.map((c) => c.id),
                            })
                          }
                        />
                        All Classes
                      </label>
                      {fb.classIds.length > 0 &&
                        project.classes.map((c) => (
                          <label key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <input
                              type="checkbox"
                              checked={fb.classIds.includes(c.id)}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...fb.classIds, c.id]
                                  : fb.classIds.filter((id) => id !== c.id);
                                upsertFixedBlock({ ...fb, classIds: next });
                              }}
                            />
                            {c.short}
                          </label>
                        ))}
                    </div>

                    <table className="data-table" style={{ textAlign: 'center' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '60px' }}>Period</th>
                          {project.school.dayNames.slice(0, project.school.daysPerWeek).map((d, dIdx) => (
                            <th key={dIdx} style={{ textAlign: 'center' }}>{d}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {project.school.periods.slice(0, project.school.periodsPerDay).map((pCfg, pIdx) => (
                          <tr key={pIdx}>
                            <th style={{ textAlign: 'center' }}>P{pCfg.label}</th>
                            {Array.from({ length: project.school.daysPerWeek }).map((_, dIdx) => {
                              const slot = toSlotIndex(dIdx, pIdx, project.school.periodsPerDay);
                              const active = fb.slots.includes(slot);
                              return (
                                <td
                                  key={dIdx}
                                  onClick={() => {
                                    const nextSlots = active
                                      ? fb.slots.filter((s) => s !== slot)
                                      : [...fb.slots, slot];
                                    upsertFixedBlock({ ...fb, slots: nextSlots });
                                  }}
                                  style={{
                                    cursor: 'pointer',
                                    textAlign: 'center',
                                    fontWeight: 700,
                                    backgroundColor: active ? fb.color : '#ffffff',
                                    color: active ? '#ffffff' : '#94a3b8',
                                  }}
                                >
                                  {active ? fb.short : '·'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </section>

              {/* Section 2: Elective Blocks (H9-H12) */}
              <section style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '12px', background: '#f8fafc' }}>
                <h3 style={{ margin: '0 0 8px 0', fontSize: '13.5px' }}>
                  2. Elective Blocks (e.g. H9–H12 Parallel Electives — Reserves Slots &amp; Allows Simultaneous Courses)
                </h3>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'center' }}>
                  <input
                    className="input"
                    placeholder="Elective Block Name (e.g. HS Electives)"
                    value={ebName}
                    onChange={(e) => setEbName(e.target.value)}
                  />
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      if (!ebName.trim()) {
                        setWarningMsg('Elective Block Name is required.');
                        return;
                      }
                      setWarningMsg(null);
                      const neb: ElectiveBlock = {
                        id: createId('eb'),
                        name: ebName.trim(),
                        classIds: [],
                        slots: [],
                      };
                      upsertElectiveBlock(neb);
                      setEbName('');
                    }}
                  >
                    <Plus size={14} /> Add Elective Block
                  </button>
                </div>

                {(project.electiveBlocks ?? []).map((eb) => (
                  <div
                    key={eb.id}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '10px', marginBottom: '10px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <strong>{eb.name}</strong>
                      <button className="btn btn-danger" onClick={() => deleteElectiveBlock(eb.id)}>
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>

                    <div style={{ fontSize: '11.5px', marginBottom: '8px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                      <strong>Participating Classes:</strong>
                      {project.classes.map((c) => (
                        <label key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <input
                            type="checkbox"
                            checked={eb.classIds.includes(c.id)}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...eb.classIds, c.id]
                                : eb.classIds.filter((id) => id !== c.id);
                              upsertElectiveBlock({ ...eb, classIds: next });
                            }}
                          />
                          {c.short}
                        </label>
                      ))}
                    </div>

                    <table className="data-table" style={{ textAlign: 'center' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '60px' }}>Period</th>
                          {project.school.dayNames.slice(0, project.school.daysPerWeek).map((d, dIdx) => (
                            <th key={dIdx} style={{ textAlign: 'center' }}>{d}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {project.school.periods.slice(0, project.school.periodsPerDay).map((pCfg, pIdx) => (
                          <tr key={pIdx}>
                            <th style={{ textAlign: 'center' }}>P{pCfg.label}</th>
                            {Array.from({ length: project.school.daysPerWeek }).map((_, dIdx) => {
                              const slot = toSlotIndex(dIdx, pIdx, project.school.periodsPerDay);
                              const active = eb.slots.includes(slot);
                              return (
                                <td
                                  key={dIdx}
                                  onClick={() => {
                                    const nextSlots = active
                                      ? eb.slots.filter((s) => s !== slot)
                                      : [...eb.slots, slot];
                                    upsertElectiveBlock({ ...eb, slots: nextSlots });
                                  }}
                                  style={{
                                    cursor: 'pointer',
                                    textAlign: 'center',
                                    fontWeight: 700,
                                    backgroundColor: active ? '#dbeafe' : '#ffffff',
                                    color: active ? '#1d4ed8' : '#94a3b8',
                                  }}
                                >
                                  {active ? 'ELEC' : '·'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </section>

              {/* Section 3: Level / Sync Blocks (Co-Scheduled Teachers & Disjoint Groups) */}
              <section style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '12px', background: '#f8fafc' }}>
                <h3 style={{ margin: '0 0 8px 0', fontSize: '13.5px' }}>
                  3. Level / Sync Blocks (Co-Scheduled Teachers at Same Day/Period &amp; Disjoint Groups)
                </h3>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', alignItems: 'center' }}>
                  <input
                    className="input"
                    placeholder="Level Block Name (e.g. MS English Level)"
                    value={lbName}
                    onChange={(e) => setLbName(e.target.value)}
                  />
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      if (!lbName.trim()) {
                        setWarningMsg('Level Block Name is required.');
                        return;
                      }
                      setWarningMsg(null);
                      const nlb: LevelBlock = {
                        id: createId('lb'),
                        name: lbName.trim(),
                        classIds: [],
                        teacherIds: [],
                        disjointBlockIds: [],
                      };
                      upsertLevelBlock(nlb);
                      setLbName('');
                    }}
                  >
                    <Plus size={14} /> Add Level Block
                  </button>
                </div>

                {(project.levelBlocks ?? []).map((lb) => (
                  <div
                    key={lb.id}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '10px', marginBottom: '10px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <strong>{lb.name}</strong>
                      <button className="btn btn-danger" onClick={() => deleteLevelBlock(lb.id)}>
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>

                    <div style={{ fontSize: '11.5px', marginBottom: '6px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                      <strong>Participating Classes:</strong>
                      {project.classes.map((c) => (
                        <label key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <input
                            type="checkbox"
                            checked={lb.classIds.includes(c.id)}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...lb.classIds, c.id]
                                : lb.classIds.filter((id) => id !== c.id);
                              upsertLevelBlock({ ...lb, classIds: next });
                            }}
                          />
                          {c.short}
                        </label>
                      ))}
                    </div>

                    <div style={{ fontSize: '11.5px', marginBottom: '6px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                      <strong>Co-Scheduled Teachers:</strong>
                      {project.teachers.map((t) => (
                        <label key={t.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <input
                            type="checkbox"
                            checked={lb.teacherIds.includes(t.id)}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...lb.teacherIds, t.id]
                                : lb.teacherIds.filter((id) => id !== t.id);
                              upsertLevelBlock({ ...lb, teacherIds: next });
                            }}
                          />
                          {t.short}
                        </label>
                      ))}
                    </div>

                    <div style={{ fontSize: '11.5px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                      <strong>Cannot Overlap With (Disjoint):</strong>
                      {(project.levelBlocks ?? [])
                        .filter((other) => other.id !== lb.id)
                        .map((other) => (
                          <label key={other.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <input
                              type="checkbox"
                              checked={lb.disjointBlockIds.includes(other.id)}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...lb.disjointBlockIds, other.id]
                                  : lb.disjointBlockIds.filter((id) => id !== other.id);
                                upsertLevelBlock({ ...lb, disjointBlockIds: next });
                              }}
                            />
                            {other.name}
                          </label>
                        ))}
                    </div>
                  </div>
                ))}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
