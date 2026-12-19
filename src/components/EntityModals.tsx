import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { createId } from '../engine/cardSync';
import { DEFAULT_DAY_NAMES, SUBJECT_COLOR_PALETTE } from '../engine/constants';
import { getTotalSlots } from '../engine/slotUtils';
import { useTimetableStore } from '../store/useTimetableStore';
import type { Lesson } from '../types/timetable';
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
  const updateEntityTimeOff = useTimetableStore((s) => s.updateEntityTimeOff);

  const [selectedTimeOffId, setSelectedTimeOffId] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);

  // Quick-add form states
  const [subjName, setSubjName] = useState('');
  const [subjShort, setSubjShort] = useState('');
  const [subjColor, setSubjColor] = useState<string>(SUBJECT_COLOR_PALETTE[0]);
  const [subjMorning, setSubjMorning] = useState(false);

  const [clsName, setClsName] = useState('');
  const [clsShort, setClsShort] = useState('');

  const [roomName, setRoomName] = useState('');
  const [roomShort, setRoomShort] = useState('');
  const [roomSpecial, setRoomSpecial] = useState(false);

  const [teacherName, setTeacherName] = useState('');
  const [teacherShort, setTeacherShort] = useState('');

  const [lessonSubjId, setLessonSubjId] = useState('');
  const [lessonTeacherId, setLessonTeacherId] = useState('');
  const [lessonClassId, setLessonClassId] = useState('');
  const [lessonRoomId, setLessonRoomId] = useState('');
  const [lessonCount, setLessonCount] = useState(3);
  const [lessonLength, setLessonLength] = useState<1 | 2 | 3>(1);

  if (!activeModal) return null;

  const totalSlots = getTotalSlots(project.school);

  const closeModal = () => {
    setSelectedTimeOffId(null);
    setWarningMsg(null);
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
            {activeModal === 'school' ? 'School & Bell Schedule Setup' : `Manage ${activeModal}`}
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
                <input
                  type="color"
                  value={subjColor}
                  onChange={(e) => setSubjColor(e.target.value)}
                  title="Subject Color"
                />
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
                        <input
                          type="color"
                          value={s.color}
                          onChange={(e) => upsertSubject({ ...s, color: e.target.value })}
                        />
                      </td>
                      <td>{s.name}</td>
                      <td><strong>{s.short}</strong></td>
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
                    <th>Max/Day</th>
                    <th>Max Gaps/Day</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {project.teachers.map((t) => (
                    <tr key={t.id}>
                      <td>{t.name}</td>
                      <td><strong>{t.short}</strong></td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          min={1}
                          max={12}
                          style={{ width: '55px' }}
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
                          style={{ width: '55px' }}
                          value={t.maxGapsPerDay}
                          onChange={(e) =>
                            upsertTeacher({ ...t, maxGapsPerDay: Number(e.target.value) || 0 })
                          }
                        />
                      </td>
                      <td style={{ display: 'flex', gap: '6px' }}>
                        <button className="btn" onClick={() => setSelectedTimeOffId(t.id)}>
                          Time off
                        </button>
                        <button className="btn btn-danger" onClick={() => deleteTeacher(t.id)}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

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
                    const newLesson: Lesson = {
                      id: createId('les'),
                      subjectId: sId,
                      teacherIds: [tId],
                      classTargets: [{ classId: cId }],
                      roomIds: lessonRoomId ? [lessonRoomId] : [],
                      countPerWeek: lessonCount,
                      length: lessonLength,
                    };
                    upsertLesson(newLesson);
                  }}
                >
                  <Plus size={14} /> Add Lesson
                </button>
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Subject</th>
                    <th>Teacher</th>
                    <th>Room</th>
                    <th>Count / Wk</th>
                    <th>Length</th>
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

                    return (
                      <tr key={l.id}>
                        <td><strong>{cNames}</strong></td>
                        <td>{subj?.name ?? l.subjectId}</td>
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
        </div>
      </div>
    </div>
  );
};
