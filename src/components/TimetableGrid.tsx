import React, { useMemo, useState } from 'react';
import { toSlotIndex } from '../engine/slotUtils';
import { evaluateCellForCard } from '../engine/validator';
import { useTimetableStore } from '../store/useTimetableStore';
import type { Card, CellEvaluation, FixedBlock, Lesson } from '../types/timetable';
import { getContrastTextColor } from '../utils/colorUtils';
import { LessonCardView } from './LessonCardView';

interface GridCellProps {
  day: number;
  period: number;
  evaluation: CellEvaluation | null;
  cardsInCell: Card[];
  fixedBlocksInCell?: FixedBlock[];
  lessonById: Map<string, Lesson>;
  selectedCardId: string | null;
  isBreakRight: boolean;
  onSelectCard: (id: string) => void;
  onDragStartCard: (e: React.DragEvent, id: string) => void;
  onDragEndCard: () => void;
  onToggleLock: (id: string) => void;
  onDropCell: (day: number, period: number) => void;
  onDropOnCard: (targetCardId: string) => void;
  onHoverCell: (info: { day: number; period: number; evaluation: CellEvaluation } | null) => void;
}

const GridCell: React.FC<GridCellProps> = React.memo(
  ({
    day,
    period,
    evaluation,
    cardsInCell,
    fixedBlocksInCell = [],
    lessonById,
    selectedCardId,
    isBreakRight,
    onSelectCard,
    onDragStartCard,
    onDragEndCard,
    onToggleLock,
    onDropCell,
    onDropOnCard,
    onHoverCell,
  }) => {
    const project = useTimetableStore((s) => s.project);

    let bg = '#ffffff';
    if (evaluation) {
      if (evaluation.status === 'available') bg = 'var(--cell-avail)';
      else if (evaluation.status === 'warning') bg = 'var(--cell-warn)';
      else bg = 'var(--cell-block)';
    }

    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (evaluation) {
            onHoverCell({ day, period, evaluation });
          }
        }}
        onDragLeave={() => onHoverCell(null)}
        onDrop={(e) => {
          e.preventDefault();
          onHoverCell(null);
          onDropCell(day, period);
        }}
        onClick={() => {
          if (selectedCardId && cardsInCell.length === 0) {
            onDropCell(day, period);
          }
        }}
        title={evaluation && evaluation.reasons.length > 0 ? evaluation.reasons.join('\n') : undefined}
        style={{
          backgroundColor: bg,
          borderRight: isBreakRight ? '3px solid #94a3b8' : '1px solid #cbd5e1',
          borderBottom: '1px solid #cbd5e1',
          minHeight: '46px',
          padding: '2px',
          display: 'flex',
          gap: '2px',
          position: 'relative',
          transition: 'background-color 0.08s',
        }}
      >
        {fixedBlocksInCell.map((fb) => (
          <div
            key={fb.id}
            title={`${fb.name} (Fixed Block)`}
            style={{
              flex: 1,
              backgroundColor: fb.color,
              color: getContrastTextColor(fb.color),
              borderRadius: '4px',
              padding: '2px 4px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px',
              fontWeight: 700,
              border: '1px dashed rgba(15,23,42,0.35)',
              opacity: 0.92,
              userSelect: 'none',
            }}
          >
            <span>{fb.short}</span>
            <span style={{ fontSize: '8.5px', fontWeight: 500, opacity: 0.85 }}>FIXED</span>
          </div>
        ))}
        {cardsInCell.map((c) => {
          const lesson = lessonById.get(c.lessonId);
          if (!lesson) return null;
          // In overview grid, only render the card at its start period
          if (c.period !== period) return null;
          return (
            <div
              key={c.id}
              style={{
                flex: 1,
                minWidth: 0,
                zIndex: 2,
                width: lesson.length > 1 ? `calc(${lesson.length * 100}% + ${(lesson.length - 1) * 4}px)` : '100%',
              }}
            >
              <LessonCardView
                card={c}
                lesson={lesson}
                project={project}
                isSelected={selectedCardId === c.id}
                onSelect={onSelectCard}
                onDragStart={onDragStartCard}
                onDragEnd={onDragEndCard}
                onToggleLock={onToggleLock}
                onDropOnCard={onDropOnCard}
                compact
              />
            </div>
          );
        })}
      </div>
    );
  }
);

export const TimetableGrid: React.FC = () => {
  const project = useTimetableStore((s) => s.project);
  const viewMode = useTimetableStore((s) => s.viewMode);
  const selectedIndividualId = useTimetableStore((s) => s.selectedIndividualId);
  const setSelectedIndividualId = useTimetableStore((s) => s.setSelectedIndividualId);
  const selectedCardId = useTimetableStore((s) => s.selectedCardId);
  const setSelectedCardId = useTimetableStore((s) => s.setSelectedCardId);
  const draggingCardId = useTimetableStore((s) => s.draggingCardId);
  const setDraggingCardId = useTimetableStore((s) => s.setDraggingCardId);
  const placeCard = useTimetableStore((s) => s.placeCard);
  const swapCards = useTimetableStore((s) => s.swapCards);
  const toggleCardLock = useTimetableStore((s) => s.toggleCardLock);

  const [hoverInfo, setHoverInfo] = useState<{
    day: number;
    period: number;
    evaluation: CellEvaluation;
  } | null>(null);
  const [dropAlert, setDropAlert] = useState<string | null>(null);

  const { school, classes, teachers, classrooms, lessons, cards } = project;
  const lessonById = useMemo(() => new Map(lessons.map((l) => [l.id, l])), [lessons]);

  const activeCardId = draggingCardId ?? selectedCardId;
  const activeCard = useMemo(
    () => (activeCardId ? cards.find((c) => c.id === activeCardId) ?? null : null),
    [activeCardId, cards]
  );

  // Precompute cell evaluations for all (day, period) when a card is active (<16ms)
  const cellEvaluations = useMemo(() => {
    const map = new Map<string, CellEvaluation>();
    if (!activeCard) return map;
    for (let d = 0; d < school.daysPerWeek; d++) {
      for (let p = 0; p < school.periodsPerDay; p++) {
        map.set(`${d}:${p}`, evaluateCellForCard(project, activeCard, d, p));
      }
    }
    return map;
  }, [activeCard, project, school.daysPerWeek, school.periodsPerDay]);

  const handleDragStart = (e: React.DragEvent, cardId: string) => {
    e.dataTransfer.setData('text/plain', cardId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggingCardId(cardId);
    setSelectedCardId(cardId);
  };

  const handleDragEnd = () => {
    setDraggingCardId(null);
    setHoverInfo(null);
  };

  const handleDropCell = (day: number, period: number) => {
    const cardId = draggingCardId ?? selectedCardId;
    if (!cardId) return;
    const card = cards.find((c) => c.id === cardId);
    if (!card || card.isLocked) return;

    const evalRes = evaluateCellForCard(project, card, day, period);
    if (evalRes.status === 'blocked') {
      setDropAlert(`Placed with conflict: ${evalRes.reasons[0] ?? 'Hard constraint violated'}`);
    } else {
      setDropAlert(null);
    }
    placeCard(card.id, day, period);
    setDraggingCardId(null);
  };

  const handleDropOnCard = (targetCardId: string) => {
    const sourceCardId = draggingCardId ?? selectedCardId;
    if (!sourceCardId || sourceCardId === targetCardId) return;
    const sourceCard = cards.find((c) => c.id === sourceCardId);
    const targetCard = cards.find((c) => c.id === targetCardId);
    if (!sourceCard || !targetCard || sourceCard.isLocked || targetCard.isLocked) return;
    if (sourceCard.day === null || sourceCard.period === null) {
      // Unplaced card dropped onto a placed card: place at target's slot
      if (targetCard.day !== null && targetCard.period !== null) {
        handleDropCell(targetCard.day, targetCard.period);
      }
      return;
    }
    if (targetCard.day === null || targetCard.period === null) return;

    const ignoreBoth = new Set([sourceCard.id, targetCard.id]);
    const evalA = evaluateCellForCard(project, sourceCard, targetCard.day, targetCard.period, ignoreBoth);
    const evalB = evaluateCellForCard(project, targetCard, sourceCard.day, sourceCard.period, ignoreBoth);
    if (evalA.status === 'blocked' || evalB.status === 'blocked') {
      setDropAlert(
        `Swap blocked: ${evalA.reasons[0] ?? evalB.reasons[0] ?? 'Conflict detected'}`
      );
      return;
    }
    setDropAlert(null);
    swapCards(sourceCard.id, targetCard.id);
    setDraggingCardId(null);
  };

  // Individual Weekly View
  if (viewMode === 'individual') {
    const targetClass = classes.find((c) => c.id === selectedIndividualId) ?? classes[0];
    const targetTeacher = teachers.find((t) => t.id === selectedIndividualId);

    return (
      <div className="grid-scroll-container">
        <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
          <span style={{ fontWeight: 600 }}>Select Class or Teacher:</span>
          <select
            className="select"
            value={selectedIndividualId ?? targetClass?.id ?? ''}
            onChange={(e) => setSelectedIndividualId(e.target.value)}
          >
            <optgroup label="Classes">
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Teachers">
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </optgroup>
          </select>
          {dropAlert && (
            <span style={{ color: '#b91c1c', fontWeight: 500, fontSize: '12px' }}>{dropAlert}</span>
          )}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `90px repeat(${school.daysPerWeek}, minmax(130px, 1fr))`,
            borderTop: '1px solid #94a3b8',
            borderLeft: '1px solid #94a3b8',
          }}
        >
          <div style={{ background: '#f1f5f9', padding: '6px', fontWeight: 700, borderRight: '1px solid #94a3b8', borderBottom: '1px solid #94a3b8' }}>
            Period
          </div>
          {school.dayNames.slice(0, school.daysPerWeek).map((dName, dIdx) => (
            <div
              key={dIdx}
              style={{
                background: '#f1f5f9',
                padding: '6px',
                fontWeight: 700,
                textAlign: 'center',
                borderRight: '1px solid #94a3b8',
                borderBottom: '1px solid #94a3b8',
              }}
            >
              {dName}
            </div>
          ))}

          {school.periods.slice(0, school.periodsPerDay).map((pCfg, pIdx) => (
            <React.Fragment key={pIdx}>
              <div
                style={{
                  background: '#f8fafc',
                  padding: '6px',
                  borderRight: '1px solid #94a3b8',
                  borderBottom: pCfg.isBreakAfter ? '3px solid #94a3b8' : '1px solid #cbd5e1',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                }}
              >
                <strong>P{pCfg.label}</strong>
                <span style={{ fontSize: '10px', color: '#64748b' }}>
                  {pCfg.startTime}-{pCfg.endTime}
                </span>
              </div>

              {Array.from({ length: school.daysPerWeek }).map((_, dIdx) => {
                const matching = cards.filter((c) => {
                  if (c.day !== dIdx || c.period === null) return false;
                  const lesson = lessonById.get(c.lessonId);
                  if (!lesson) return false;
                  if (pIdx < c.period || pIdx >= c.period + lesson.length) return false;
                  if (targetTeacher) return lesson.teacherIds.includes(targetTeacher.id);
                  if (targetClass) return lesson.classTargets.some((ct) => ct.classId === targetClass.id);
                  return false;
                });

                const slot = toSlotIndex(dIdx, pIdx, school.periodsPerDay);
                const fixedInCell = targetClass
                  ? (project.fixedBlocks ?? []).filter(
                      (fb) =>
                        fb.slots.includes(slot) &&
                        (fb.classIds.length === 0 || fb.classIds.includes(targetClass.id))
                    )
                  : [];

                const evalRes = cellEvaluations.get(`${dIdx}:${pIdx}`) ?? null;
                return (
                  <GridCell
                    key={`${dIdx}:${pIdx}`}
                    day={dIdx}
                    period={pIdx}
                    evaluation={evalRes}
                    cardsInCell={matching}
                    fixedBlocksInCell={fixedInCell}
                    lessonById={lessonById}
                    selectedCardId={selectedCardId}
                    isBreakRight={false}
                    onSelectCard={setSelectedCardId}
                    onDragStartCard={handleDragStart}
                    onDragEndCard={handleDragEnd}
                    onToggleLock={toggleCardLock}
                    onDropCell={handleDropCell}
                    onDropOnCard={handleDropOnCard}
                    onHoverCell={setHoverInfo}
                  />
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }

  // Overview Matrix: Classes / Teachers / Classrooms
  const rows =
    viewMode === 'classes'
      ? classes.map((c) => ({ id: c.id, label: c.short, title: c.name }))
      : viewMode === 'teachers'
        ? teachers.map((t) => ({ id: t.id, label: t.name, title: t.name }))
        : classrooms.map((r) => ({ id: r.id, label: r.short, title: r.name }));

  const totalPeriodCols = school.daysPerWeek * school.periodsPerDay;

  return (
    <div className="grid-scroll-container" onClick={() => setSelectedCardId(null)}>
      {(hoverInfo || dropAlert) && (
        <div
          className="no-print"
          style={{
            marginBottom: '6px',
            padding: '4px 10px',
            borderRadius: '4px',
            fontSize: '12px',
            backgroundColor: dropAlert
              ? '#fee2e2'
              : hoverInfo?.evaluation.status === 'blocked'
                ? '#fee2e2'
                : hoverInfo?.evaluation.status === 'warning'
                  ? '#fef9c3'
                  : '#dcfce7',
            border: '1px solid #cbd5e1',
          }}
        >
          {dropAlert ??
            (hoverInfo && hoverInfo.evaluation.reasons.length > 0
              ? hoverInfo.evaluation.reasons.join(' | ')
              : 'Available slot — drop to place card')}
        </div>
      )}

      {rows.length === 0 ? (
        <div style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
          No items to display. Add {viewMode} from the top ribbon or load a Demo preset.
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `110px repeat(${totalPeriodCols}, minmax(48px, 1fr))`,
            borderTop: '1px solid #94a3b8',
            borderLeft: '1px solid #94a3b8',
            minWidth: `${110 + totalPeriodCols * 50}px`,
          }}
        >
          {/* Day Headers */}
          <div
            style={{
              gridRow: 'span 2',
              background: '#e2e8f0',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRight: '2px solid #94a3b8',
              borderBottom: '1px solid #94a3b8',
              position: 'sticky',
              left: 0,
              zIndex: 10,
            }}
          >
            {viewMode === 'classes' ? 'Class' : viewMode === 'teachers' ? 'Teacher' : 'Room'}
          </div>

          {school.dayNames.slice(0, school.daysPerWeek).map((dayName, dIdx) => (
            <div
              key={dIdx}
              style={{
                gridColumn: `span ${school.periodsPerDay}`,
                background: '#f1f5f9',
                fontWeight: 700,
                textAlign: 'center',
                padding: '4px',
                borderRight: '2px solid #94a3b8',
                borderBottom: '1px solid #cbd5e1',
              }}
            >
              {dayName}
            </div>
          ))}

          {/* Period Sub-headers */}
          {Array.from({ length: school.daysPerWeek }).map((_, dIdx) =>
            school.periods.slice(0, school.periodsPerDay).map((pCfg, pIdx) => (
              <div
                key={`ph_${dIdx}_${pIdx}`}
                style={{
                  background: '#f8fafc',
                  textAlign: 'center',
                  fontSize: '11px',
                  fontWeight: 600,
                  padding: '2px',
                  borderRight:
                    pIdx === school.periodsPerDay - 1
                      ? '2px solid #94a3b8'
                      : pCfg.isBreakAfter
                        ? '3px solid #94a3b8'
                        : '1px solid #cbd5e1',
                  borderBottom: '1px solid #94a3b8',
                }}
                title={`${pCfg.startTime} - ${pCfg.endTime}`}
              >
                {pCfg.label}
              </div>
            ))
          )}

          {/* Data Rows */}
          {rows.map((row) => (
            <React.Fragment key={row.id}>
              <div
                title={row.title}
                style={{
                  background: '#f8fafc',
                  fontWeight: 600,
                  padding: '4px 8px',
                  display: 'flex',
                  alignItems: 'center',
                  borderRight: '2px solid #94a3b8',
                  borderBottom: '1px solid #cbd5e1',
                  position: 'sticky',
                  left: 0,
                  zIndex: 8,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {row.label}
              </div>

              {Array.from({ length: school.daysPerWeek }).map((_, dIdx) =>
                school.periods.slice(0, school.periodsPerDay).map((pCfg, pIdx) => {
                  const matching = cards.filter((c) => {
                    if (c.day !== dIdx || c.period === null) return false;
                    const lesson = lessonById.get(c.lessonId);
                    if (!lesson) return false;
                    if (pIdx < c.period || pIdx >= c.period + lesson.length) return false;
                    if (viewMode === 'classes') {
                      return lesson.classTargets.some((ct) => ct.classId === row.id);
                    }
                    if (viewMode === 'teachers') {
                      return lesson.teacherIds.includes(row.id);
                    }
                    return c.roomId === row.id;
                  });

                  const slot = toSlotIndex(dIdx, pIdx, school.periodsPerDay);
                  const fixedInCell = (project.fixedBlocks ?? []).filter((fb) => {
                    if (!fb.slots.includes(slot)) return false;
                    if (viewMode === 'classes') {
                      return fb.classIds.length === 0 || fb.classIds.includes(row.id);
                    }
                    if (viewMode === 'classrooms') {
                      return fb.roomId === row.id;
                    }
                    return false;
                  });

                  const evalRes = cellEvaluations.get(`${dIdx}:${pIdx}`) ?? null;
                  const isEndOrBreak =
                    pIdx === school.periodsPerDay - 1 || Boolean(pCfg.isBreakAfter);

                  return (
                    <GridCell
                      key={`${row.id}_${dIdx}_${pIdx}`}
                      day={dIdx}
                      period={pIdx}
                      evaluation={evalRes}
                      cardsInCell={matching}
                      fixedBlocksInCell={fixedInCell}
                      lessonById={lessonById}
                      selectedCardId={selectedCardId}
                      isBreakRight={isEndOrBreak}
                      onSelectCard={setSelectedCardId}
                      onDragStartCard={handleDragStart}
                      onDragEndCard={handleDragEnd}
                      onToggleLock={toggleCardLock}
                      onDropCell={handleDropCell}
                      onDropOnCard={handleDropOnCard}
                      onHoverCell={setHoverInfo}
                    />
                  );
                })
              )}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};
