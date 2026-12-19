import React from 'react';
import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';
import { useTimetableStore } from '../store/useTimetableStore';

interface ConflictPanelProps {
  onClose: () => void;
}

export const ConflictPanel: React.FC<ConflictPanelProps> = ({ onClose }) => {
  const validation = useTimetableStore((s) => s.validation);
  const solverDiagnostics = useTimetableStore((s) => s.solverDiagnostics);

  return (
    <aside
      className="no-print"
      style={{
        width: '320px',
        borderLeft: '1px solid #cbd5e1',
        background: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '10px 12px',
          borderBottom: '1px solid #cbd5e1',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontWeight: 700,
        }}
      >
        <span>Verification &amp; Conflicts</span>
        <button className="btn" style={{ padding: '2px 6px' }} onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      <div style={{ padding: '10px 12px', overflowY: 'auto', flex: 1 }}>
        <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
          <div
            style={{
              flex: 1,
              padding: '6px 8px',
              borderRadius: '6px',
              background: validation.hardCount > 0 ? '#fee2e2' : '#dcfce7',
              color: validation.hardCount > 0 ? '#991b1b' : '#166534',
              fontWeight: 600,
              fontSize: '12px',
            }}
          >
            Hard: {validation.hardCount}
          </div>
          <div
            style={{
              flex: 1,
              padding: '6px 8px',
              borderRadius: '6px',
              background: validation.softCount > 0 ? '#fef9c3' : '#f1f5f9',
              color: validation.softCount > 0 ? '#854d0e' : '#475569',
              fontWeight: 600,
              fontSize: '12px',
            }}
          >
            Soft: {validation.softCount} ({validation.softPenalty}pt)
          </div>
        </div>

        {solverDiagnostics.length > 0 && (
          <div
            style={{
              marginBottom: '10px',
              padding: '8px',
              borderRadius: '6px',
              background: '#fee2e2',
              border: '1px solid #fca5a5',
              fontSize: '12px',
              color: '#991b1b',
            }}
          >
            <strong>Solver Diagnostics:</strong>
            <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
              {solverDiagnostics.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </div>
        )}

        {validation.conflicts.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#16a34a', fontSize: '12px', padding: '12px 0' }}>
            <CheckCircle2 size={16} /> No conflicts or warnings detected.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {validation.conflicts.map((c) => (
              <div
                key={c.id}
                style={{
                  padding: '6px 8px',
                  borderRadius: '5px',
                  background: '#ffffff',
                  border: `1px solid ${c.severity === 'hard' ? '#fca5a5' : '#fde047'}`,
                  fontSize: '11.5px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '6px',
                }}
              >
                {c.severity === 'hard' ? (
                  <XCircle size={14} color="#dc2626" style={{ flexShrink: 0, marginTop: '1px' }} />
                ) : (
                  <AlertTriangle size={14} color="#ca8a04" style={{ flexShrink: 0, marginTop: '1px' }} />
                )}
                <span>{c.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
