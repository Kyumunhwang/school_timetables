import React, { useMemo } from 'react';
import { useTimetableStore } from '../store/useTimetableStore';
import { LessonCardView } from './LessonCardView';

export const UnplacedTray: React.FC = () => {
  const project = useTimetableStore((s) => s.project);
  const selectedCardId = useTimetableStore((s) => s.selectedCardId);
  const setSelectedCardId = useTimetableStore((s) => s.setSelectedCardId);
  const setDraggingCardId = useTimetableStore((s) => s.setDraggingCardId);
  const toggleCardLock = useTimetableStore((s) => s.toggleCardLock);
  const unplaceCard = useTimetableStore((s) => s.unplaceCard);

  const lessonById = useMemo(
    () => new Map(project.lessons.map((l) => [l.id, l])),
    [project.lessons]
  );

  const unplacedCards = useMemo(
    () => project.cards.filter((c) => c.day === null || c.period === null),
    [project.cards]
  );

  const handleDragStart = (e: React.DragEvent, cardId: string) => {
    e.dataTransfer.setData('text/plain', cardId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingCardId(cardId);
    setSelectedCardId(cardId);
  };

  return (
    <section
      className="no-print"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const cid = e.dataTransfer.getData('text/plain');
        if (cid) {
          unplaceCard(cid);
          setDraggingCardId(null);
        }
      }}
      style={{
        height: '132px',
        borderTop: '2px solid #cbd5e1',
        background: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        padding: '6px 12px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
        <span style={{ fontWeight: 700, fontSize: '12px', color: '#334155' }}>
          Unplaced Cards Tray ({unplacedCards.length})
        </span>
        <span style={{ fontSize: '11px', color: '#64748b' }}>
          Click a card to highlight valid slots (Green / Yellow / Red) or drag onto the grid. Press Delete to return a selected card here.
        </span>
      </div>

      <div
        style={{
          flex: 1,
          overflowX: 'auto',
          overflowY: 'auto',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '6px',
          alignContent: 'flex-start',
        }}
      >
        {unplacedCards.length === 0 ? (
          <div style={{ color: '#16a34a', fontWeight: 500, fontSize: '12px', padding: '12px 0' }}>
            All lesson cards are placed on the timetable.
          </div>
        ) : (
          unplacedCards.map((card) => {
            const lesson = lessonById.get(card.lessonId);
            if (!lesson) return null;
            return (
              <div key={card.id} style={{ width: `${58 * lesson.length}px`, height: '48px', flexShrink: 0 }}>
                <LessonCardView
                  card={card}
                  lesson={lesson}
                  project={project}
                  isSelected={selectedCardId === card.id}
                  onSelect={setSelectedCardId}
                  onDragStart={handleDragStart}
                  onDragEnd={() => setDraggingCardId(null)}
                  onToggleLock={toggleCardLock}
                  compact
                />
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
