import React from 'react';
import { normalizeTimeOff, toSlotIndex } from '../engine/slotUtils';
import type { SchoolConfig, TimeOffState } from '../types/timetable';

interface TimeOffMatrixProps {
  title: string;
  school: SchoolConfig;
  timeOff: TimeOffState[];
  onChange: (next: TimeOffState[]) => void;
}

const NEXT_STATE: Record<TimeOffState, TimeOffState> = {
  O: '?',
  '?': 'X',
  X: 'O',
};

const STATE_STYLE: Record<TimeOffState, { bg: string; color: string; label: string }> = {
  O: { bg: '#dcfce7', color: '#166534', label: 'O' },
  '?': { bg: '#fef9c3', color: '#854d0e', label: '?' },
  X: { bg: '#fee2e2', color: '#991b1b', label: 'X' },
};

export const TimeOffMatrix: React.FC<TimeOffMatrixProps> = ({
  title,
  school,
  timeOff,
  onChange,
}) => {
  const totalSlots = school.daysPerWeek * school.periodsPerDay;
  const current = normalizeTimeOff(timeOff, totalSlots);

  const toggleCell = (day: number, period: number) => {
    const idx = toSlotIndex(day, period, school.periodsPerDay);
    const next = [...current];
    next[idx] = NEXT_STATE[next[idx]];
    onChange(next);
  };

  const toggleDay = (day: number) => {
    const first = current[toSlotIndex(day, 0, school.periodsPerDay)];
    const target = NEXT_STATE[first];
    const next = [...current];
    for (let p = 0; p < school.periodsPerDay; p++) {
      next[toSlotIndex(day, p, school.periodsPerDay)] = target;
    }
    onChange(next);
  };

  const togglePeriod = (period: number) => {
    const first = current[toSlotIndex(0, period, school.periodsPerDay)];
    const target = NEXT_STATE[first];
    const next = [...current];
    for (let d = 0; d < school.daysPerWeek; d++) {
      next[toSlotIndex(d, period, school.periodsPerDay)] = target;
    }
    onChange(next);
  };

  const setAll = (state: TimeOffState) => {
    onChange(new Array(totalSlots).fill(state));
  };

  return (
    <div style={{ marginTop: '12px', padding: '10px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
        <strong style={{ fontSize: '12.5px' }}>Time-Off Matrix: {title}</strong>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button type="button" className="btn" style={{ padding: '2px 8px', fontSize: '11px' }} onClick={() => setAll('O')}>
            All O
          </button>
          <button type="button" className="btn btn-danger" style={{ padding: '2px 8px', fontSize: '11px' }} onClick={() => setAll('X')}>
            All X
          </button>
          <span style={{ fontSize: '11px', color: '#64748b' }}>
            Click cell or header: O → ? → X
          </span>
        </div>
      </div>

      <table className="data-table" style={{ textAlign: 'center' }}>
        <thead>
          <tr>
            <th style={{ width: '70px' }}>Period</th>
            {school.dayNames.slice(0, school.daysPerWeek).map((dName, dIdx) => (
              <th
                key={dIdx}
                onClick={() => toggleDay(dIdx)}
                style={{ cursor: 'pointer', textAlign: 'center', userSelect: 'none' }}
                title={`Click to toggle all of ${dName}`}
              >
                {dName}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {school.periods.slice(0, school.periodsPerDay).map((pCfg, pIdx) => (
            <tr key={pIdx}>
              <th
                onClick={() => togglePeriod(pIdx)}
                style={{ cursor: 'pointer', textAlign: 'center', userSelect: 'none' }}
                title={`Click to toggle Period ${pCfg.label} across all days`}
              >
                P{pCfg.label}
              </th>
              {Array.from({ length: school.daysPerWeek }).map((_, dIdx) => {
                const st = current[toSlotIndex(dIdx, pIdx, school.periodsPerDay)];
                const style = STATE_STYLE[st];
                return (
                  <td
                    key={dIdx}
                    onClick={() => toggleCell(dIdx, pIdx)}
                    style={{
                      backgroundColor: style.bg,
                      color: style.color,
                      fontWeight: 700,
                      cursor: 'pointer',
                      textAlign: 'center',
                      userSelect: 'none',
                    }}
                  >
                    {style.label}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
