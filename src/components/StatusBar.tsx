import React from 'react';
import { useTimetableStore } from '../store/useTimetableStore';

export const StatusBar: React.FC = () => {
  const project = useTimetableStore((s) => s.project);
  const validation = useTimetableStore((s) => s.validation);
  const lastSavedAt = useTimetableStore((s) => s.lastSavedAt);

  const totalCards = project.cards.length;
  const placedCards = project.cards.filter((c) => c.day !== null && c.period !== null).length;
  const unplacedCards = totalCards - placedCards;
  const lockedCards = project.cards.filter((c) => c.isLocked).length;

  return (
    <footer className="status-bar no-print">
      <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
        <span>
          <strong>{project.school.name}</strong>
        </span>
        <span>
          Cards: <strong>{placedCards}</strong> / {totalCards} placed ({unplacedCards} unplaced)
        </span>
        <span>Locked: {lockedCards}</span>
        <span style={{ color: validation.hardCount > 0 ? '#dc2626' : '#16a34a', fontWeight: 600 }}>
          Hard Conflicts: {validation.hardCount}
        </span>
        <span style={{ color: validation.softCount > 0 ? '#ca8a04' : '#475569' }}>
          Soft Warnings: {validation.softCount} (Penalty: {validation.softPenalty})
        </span>
      </div>
      <div>
        {lastSavedAt ? `Auto-saved at ${lastSavedAt}` : 'Auto-save ready'}
      </div>
    </footer>
  );
};
