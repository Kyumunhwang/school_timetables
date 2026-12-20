import React, { useMemo } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { analyzeDoublePeriodSuggestions } from '../engine/doublePeriodAdvisor';
import { useTimetableStore } from '../store/useTimetableStore';
import type { DoublePeriodSuggestion } from '../types/timetable';

interface SolverModalProps {
  onCancel: () => void;
  onClose: () => void;
  onApplySuggestionsAndRegenerate: (suggestions: DoublePeriodSuggestion[]) => void;
}

export const SolverModal: React.FC<SolverModalProps> = ({
  onCancel,
  onClose,
  onApplySuggestionsAndRegenerate,
}) => {
  const project = useTimetableStore((s) => s.project);
  const isSolving = useTimetableStore((s) => s.isSolving);
  const progress = useTimetableStore((s) => s.solverProgress);
  const diagnostics = useTimetableStore((s) => s.solverDiagnostics);

  const suggestions = useMemo(
    () => (!isSolving && progress ? analyzeDoublePeriodSuggestions(project) : []),
    [isSolving, progress, project]
  );

  if (!isSolving && !progress) return null;

  const pct =
    progress && progress.totalCount > 0
      ? Math.round((progress.placedCount / progress.totalCount) * 100)
      : 0;

  return (
    <div className="modal-backdrop no-print">
      <div className="modal-card" style={{ maxWidth: '480px' }}>
        <div className="modal-header">
          <span>Automatic Timetable Generation</span>
        </div>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
            {isSolving ? (
              <>
                <Loader2 size={18} className="animate-spin" color="#2563eb" />
                <span>Generating in background Web Worker...</span>
              </>
            ) : progress?.phase === 'done' ? (
              <>
                <CheckCircle2 size={18} color="#16a34a" />
                <span>Generation Complete</span>
              </>
            ) : (
              <>
                <AlertCircle size={18} color="#dc2626" />
                <span>Generation Stopped / Infeasible</span>
              </>
            )}
          </div>

          {progress && (
            <>
              <div style={{ background: '#e2e8f0', borderRadius: '6px', height: '10px', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: progress.phase === 'failed' ? '#ef4444' : '#2563eb',
                    transition: 'width 0.15s',
                  }}
                />
              </div>

              <div style={{ fontSize: '12px', color: '#334155', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                <div>Phase: <strong>{progress.phase.toUpperCase()}</strong></div>
                <div>Elapsed: <strong>{progress.elapsedMs} ms</strong></div>
                <div>Placed: <strong>{progress.placedCount} / {progress.totalCount}</strong></div>
                <div>Soft Penalty: <strong>{progress.softPenalty}</strong></div>
              </div>

              <div style={{ fontSize: '12px', padding: '8px', background: '#f8fafc', borderRadius: '5px', border: '1px solid #cbd5e1' }}>
                {progress.message}
              </div>
            </>
          )}

          {diagnostics.length > 0 && (
            <div style={{ fontSize: '12px', color: '#991b1b', background: '#fee2e2', padding: '8px', borderRadius: '5px' }}>
              {diagnostics.map((d, i) => (
                <div key={i}>• {d}</div>
              ))}
            </div>
          )}

          {suggestions.length > 0 && (
            <div
              style={{
                fontSize: '12px',
                background: '#eff6ff',
                border: '1px solid #93c5fd',
                borderRadius: '6px',
                padding: '10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#1e40af' }}>
                <Sparkles size={15} />
                <span>Double-Period Suggestions ({suggestions.length})</span>
              </div>
              <div style={{ color: '#1e3a8a', fontSize: '11.5px' }}>
                Some lessons cannot fit 1 period/day across available days. Convert excess periods to Double (2P):
              </div>
              <ul style={{ margin: '0 0 4px 16px', padding: 0, color: '#1e3a8a', fontSize: '11.5px' }}>
                {suggestions.map((s) => (
                  <li key={s.id}>
                    <strong>{s.className} {s.subjectName}</strong> ({s.currentCount}×1P →{' '}
                    {s.proposedDoubleCount}×2P
                    {s.proposedSingleCount > 0 ? ` + ${s.proposedSingleCount}×1P` : ''}) — {s.reason}
                  </li>
                ))}
              </ul>
              <button
                className="btn btn-primary"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => onApplySuggestionsAndRegenerate(suggestions)}
              >
                <Sparkles size={14} /> Apply Suggestions &amp; Re-Generate
              </button>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            {isSolving ? (
              <button className="btn btn-danger" onClick={onCancel}>
                Stop Solver
              </button>
            ) : (
              <button className="btn btn-primary" onClick={onClose}>
                Close
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
