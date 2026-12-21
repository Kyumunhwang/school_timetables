import React from 'react';
import { Lock, Unlock } from 'lucide-react';
import type { Card, Lesson, TimetableProject } from '../types/timetable';
import { getContrastTextColor } from '../utils/colorUtils';

interface LessonCardViewProps {
  card: Card;
  lesson: Lesson;
  project: TimetableProject;
  isSelected: boolean;
  onSelect: (cardId: string) => void;
  onDragStart: (e: React.DragEvent, cardId: string) => void;
  onDragEnd: () => void;
  onToggleLock: (cardId: string) => void;
  onDropOnCard?: (targetCardId: string) => void;
  compact?: boolean;
}

export const LessonCardView: React.FC<LessonCardViewProps> = React.memo(
  ({
    card,
    lesson,
    project,
    isSelected,
    onSelect,
    onDragStart,
    onDragEnd,
    onToggleLock,
    onDropOnCard,
    compact = false,
  }) => {
    const subj = project.subjects.find((s) => s.id === lesson.subjectId);
    const bgColor = subj?.color ?? '#3B82F6';
    const textColor = getContrastTextColor(bgColor);

    const teacherShort = lesson.teacherIds
      .map((tid) => project.teachers.find((t) => t.id === tid)?.short ?? '')
      .filter(Boolean)
      .join(',');

    const classShort = lesson.classTargets
      .map((ct) => {
        const cls = project.classes.find((c) => c.id === ct.classId);
        if (!cls) return '';
        if (!ct.groupId) return cls.short;
        const grp = cls.groups.find((g) => g.id === ct.groupId);
        return grp ? `${cls.short}(${grp.name})` : cls.short;
      })
      .filter(Boolean)
      .join('/');

    const roomShort = card.roomId
      ? project.classrooms.find((r) => r.id === card.roomId)?.short ?? ''
      : '';

    return (
      <div
        draggable={!card.isLocked}
        onDragStart={(e) => {
          if (card.isLocked) {
            e.preventDefault();
            return;
          }
          onDragStart(e, card.id);
        }}
        onDragEnd={onDragEnd}
        onDragOver={(e) => {
          if (onDropOnCard) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          if (onDropOnCard) {
            e.preventDefault();
            e.stopPropagation();
            onDropOnCard(card.id);
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(card.id);
        }}
        title={`${subj?.name ?? 'Subject'} | ${classShort} | ${teacherShort}${roomShort ? ` | ${roomShort}` : ''}${lesson.length > 1 ? ` (${lesson.length}P)` : ''}`}
        style={{
          backgroundColor: bgColor,
          color: textColor,
          border: isSelected ? '2px solid #0f172a' : '1px solid rgba(15, 23, 42, 0.22)',
          borderRadius: '4px',
          padding: compact ? '2px 4px' : '3px 5px',
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          cursor: card.isLocked ? 'default' : 'grab',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: isSelected ? '0 0 0 2px rgba(37, 99, 235, 0.45)' : '0 1px 2px rgba(0,0,0,0.08)',
          userSelect: 'none',
        }}
      >
        {/* Top row: length badge + lock toggle */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '9px', lineHeight: 1 }}>
          <span style={{ opacity: 0.85, fontWeight: 600 }}>
            {lesson.length > 1 ? `${lesson.length}P` : classShort}
          </span>
          <button
            type="button"
            className="no-print"
            onClick={(e) => {
              e.stopPropagation();
              onToggleLock(card.id);
            }}
            title={card.isLocked ? 'Unlock card' : 'Lock card'}
            style={{
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              color: textColor,
              opacity: card.isLocked ? 1 : 0.45,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {card.isLocked ? <Lock size={10} /> : <Unlock size={10} />}
          </button>
        </div>

        {/* Center: Subject Short (+ optional Course/Level Label) */}
        <div
          style={{
            fontWeight: 700,
            fontSize: compact ? '11px' : '12px',
            textAlign: 'center',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            lineHeight: 1.15,
          }}
        >
          {subj?.short ?? 'SUBJ'}
          {lesson.courseLabel && (
            <span style={{ fontSize: '9px', fontWeight: 500, display: 'block', opacity: 0.92 }}>
              {lesson.courseLabel}
            </span>
          )}
        </div>

        {/* Bottom row: Teacher & Room */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '9.5px',
            opacity: 0.9,
            lineHeight: 1,
            gap: '2px',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {teacherShort}
          </span>
          {roomShort && (
            <span style={{ fontWeight: 600, flexShrink: 0 }}>{roomShort}</span>
          )}
        </div>
      </div>
    );
  }
);
