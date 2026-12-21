import { create } from 'zustand';
import { removeEntityWithIntegrity, syncCardsWithLessons } from '../engine/cardSync';
import { applyDoublePeriodSuggestions } from '../engine/doublePeriodAdvisor';
import { preScheduleTeacher, type PreScheduleResult } from '../engine/preScheduleTeacher';
import { STORAGE_KEY, UNDO_STACK_LIMIT } from '../engine/constants';
import { normalizeTimeOff } from '../engine/slotUtils';
import { validateTimetable, type ValidationSummary } from '../engine/validator';
import type {
  Card,
  Classroom,
  DoublePeriodSuggestion,
  ElectiveBlock,
  EntityTab,
  FixedBlock,
  Lesson,
  LevelBlock,
  SchoolClass,
  SchoolConfig,
  SolverProgress,
  Subject,
  Teacher,
  TimeOffState,
  TimetableProject,
  ViewMode,
} from '../types/timetable';
import { createDefaultSchoolProject } from '../utils/samplePresets';

interface TimetableStore {
  project: TimetableProject;
  undoStack: TimetableProject[];
  redoStack: TimetableProject[];
  validation: ValidationSummary;

  // UI Selection & Drag state
  viewMode: ViewMode;
  selectedIndividualId: string | null;
  selectedCardId: string | null;
  draggingCardId: string | null;
  activeEntityModal: EntityTab | 'school' | null;
  lastSavedAt: string | null;

  // Solver Worker state
  isSolving: boolean;
  solverProgress: SolverProgress | null;
  solverDiagnostics: string[];

  // Actions
  setViewMode: (mode: ViewMode) => void;
  setSelectedIndividualId: (id: string | null) => void;
  setSelectedCardId: (id: string | null) => void;
  setDraggingCardId: (id: string | null) => void;
  setActiveEntityModal: (modal: EntityTab | 'school' | null) => void;

  // Undo/Redo
  undo: () => void;
  redo: () => void;

  // Project lifecycle
  loadProject: (project: TimetableProject) => void;
  resetProject: (project: TimetableProject) => void;

  // School & Entity CRUD
  updateSchool: (school: SchoolConfig) => void;
  upsertSubject: (subject: Subject) => void;
  deleteSubject: (id: string) => void;
  upsertClass: (cls: SchoolClass) => void;
  deleteClass: (id: string) => void;
  upsertClassroom: (room: Classroom) => void;
  deleteClassroom: (id: string) => void;
  upsertTeacher: (teacher: Teacher) => void;
  deleteTeacher: (id: string) => void;
  upsertLesson: (lesson: Lesson) => void;
  deleteLesson: (id: string) => void;
  upsertFixedBlock: (block: FixedBlock) => void;
  deleteFixedBlock: (id: string) => void;
  upsertElectiveBlock: (block: ElectiveBlock) => void;
  deleteElectiveBlock: (id: string) => void;
  upsertLevelBlock: (block: LevelBlock) => void;
  deleteLevelBlock: (id: string) => void;
  updateEntityTimeOff: (
    entityType: 'subject' | 'class' | 'classroom' | 'teacher',
    id: string,
    timeOff: TimeOffState[]
  ) => void;

  // Card manipulation
  placeCard: (cardId: string, day: number, period: number, roomId?: string | null) => void;
  swapCards: (cardAId: string, cardBId: string) => void;
  unplaceCard: (cardId: string) => void;
  toggleCardLock: (cardId: string) => void;
  clearUnlockedCards: (includeLocked?: boolean) => void;
  unlockAllCards: () => void;
  applySolvedCards: (cards: Card[]) => void;
  applyDoublePeriodSuggestions: (suggestions: DoublePeriodSuggestion[]) => TimetableProject;
  preScheduleTeacher: (teacherId: string) => PreScheduleResult;

  // Solver state
  setSolverRunning: (running: boolean, progress?: SolverProgress | null, diagnostics?: string[]) => void;
}

function loadInitialProject(): TimetableProject {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as TimetableProject;
        if (parsed && parsed.school && Array.isArray(parsed.lessons)) {
          return {
            ...parsed,
            cards: syncCardsWithLessons(parsed.lessons, parsed.cards ?? []),
          };
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return createDefaultSchoolProject();
}

function persistProject(project: TimetableProject): string {
  const now = new Date().toLocaleTimeString();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    }
  } catch {
    // ignore quota errors
  }
  return now;
}

const initialProject = loadInitialProject();

export const useTimetableStore = create<TimetableStore>((set, get) => {
  const commitProject = (nextProject: TimetableProject, pushHistory = true) => {
    const stamped: TimetableProject = {
      ...nextProject,
      updatedAt: new Date().toISOString(),
    };
    const validation = validateTimetable(stamped);
    const savedAt = persistProject(stamped);

    set((state) => ({
      project: stamped,
      validation,
      lastSavedAt: savedAt,
      undoStack: pushHistory
        ? [...state.undoStack.slice(-(UNDO_STACK_LIMIT - 1)), state.project]
        : state.undoStack,
      redoStack: pushHistory ? [] : state.redoStack,
    }));
  };

  return {
    project: initialProject,
    undoStack: [],
    redoStack: [],
    validation: validateTimetable(initialProject),

    viewMode: 'classes',
    selectedIndividualId: initialProject.classes[0]?.id ?? null,
    selectedCardId: null,
    draggingCardId: null,
    activeEntityModal: null,
    lastSavedAt: null,

    isSolving: false,
    solverProgress: null,
    solverDiagnostics: [],

    setViewMode: (viewMode) => set({ viewMode }),
    setSelectedIndividualId: (selectedIndividualId) => set({ selectedIndividualId }),
    setSelectedCardId: (selectedCardId) => set({ selectedCardId }),
    setDraggingCardId: (draggingCardId) => set({ draggingCardId }),
    setActiveEntityModal: (activeEntityModal) => set({ activeEntityModal }),

    undo: () => {
      const { undoStack, project, redoStack } = get();
      if (undoStack.length === 0) return;
      const prev = undoStack[undoStack.length - 1];
      const nextUndo = undoStack.slice(0, -1);
      const nextRedo = [...redoStack, project];
      const validation = validateTimetable(prev);
      const savedAt = persistProject(prev);
      set({
        project: prev,
        undoStack: nextUndo,
        redoStack: nextRedo,
        validation,
        lastSavedAt: savedAt,
        selectedCardId: null,
      });
    },

    redo: () => {
      const { redoStack, project, undoStack } = get();
      if (redoStack.length === 0) return;
      const next = redoStack[redoStack.length - 1];
      const nextRedo = redoStack.slice(0, -1);
      const nextUndo = [...undoStack, project];
      const validation = validateTimetable(next);
      const savedAt = persistProject(next);
      set({
        project: next,
        undoStack: nextUndo,
        redoStack: nextRedo,
        validation,
        lastSavedAt: savedAt,
        selectedCardId: null,
      });
    },

    loadProject: (project) => {
      const synced = {
        ...project,
        cards: syncCardsWithLessons(project.lessons, project.cards),
      };
      const validation = validateTimetable(synced);
      const savedAt = persistProject(synced);
      set({
        project: synced,
        undoStack: [],
        redoStack: [],
        validation,
        lastSavedAt: savedAt,
        selectedCardId: null,
        selectedIndividualId: synced.classes[0]?.id ?? null,
        solverDiagnostics: [],
      });
    },

    resetProject: (project) => {
      commitProject(project, true);
      set({ selectedCardId: null, solverDiagnostics: [] });
    },

    updateSchool: (school) => {
      const { project } = get();
      const totalSlots = school.daysPerWeek * school.periodsPerDay;
      commitProject({
        ...project,
        school,
        subjects: project.subjects.map((s) => ({
          ...s,
          timeOff: normalizeTimeOff(s.timeOff, totalSlots),
        })),
        classes: project.classes.map((c) => ({
          ...c,
          timeOff: normalizeTimeOff(c.timeOff, totalSlots),
        })),
        classrooms: project.classrooms.map((r) => ({
          ...r,
          timeOff: normalizeTimeOff(r.timeOff, totalSlots),
        })),
        teachers: project.teachers.map((t) => ({
          ...t,
          timeOff: normalizeTimeOff(t.timeOff, totalSlots),
        })),
      });
    },

    upsertSubject: (subject) => {
      const { project } = get();
      const exists = project.subjects.some((s) => s.id === subject.id);
      const subjects = exists
        ? project.subjects.map((s) => (s.id === subject.id ? subject : s))
        : [...project.subjects, subject];
      commitProject({ ...project, subjects });
    },

    deleteSubject: (id) => {
      commitProject(removeEntityWithIntegrity(get().project, 'subject', id));
    },

    upsertClass: (cls) => {
      const { project } = get();
      const exists = project.classes.some((c) => c.id === cls.id);
      const classes = exists
        ? project.classes.map((c) => (c.id === cls.id ? cls : c))
        : [...project.classes, cls];
      commitProject({ ...project, classes });
    },

    deleteClass: (id) => {
      commitProject(removeEntityWithIntegrity(get().project, 'class', id));
    },

    upsertClassroom: (room) => {
      const { project } = get();
      const exists = project.classrooms.some((r) => r.id === room.id);
      const classrooms = exists
        ? project.classrooms.map((r) => (r.id === room.id ? room : r))
        : [...project.classrooms, room];
      commitProject({ ...project, classrooms });
    },

    deleteClassroom: (id) => {
      commitProject(removeEntityWithIntegrity(get().project, 'classroom', id));
    },

    upsertTeacher: (teacher) => {
      const { project } = get();
      const exists = project.teachers.some((t) => t.id === teacher.id);
      const teachers = exists
        ? project.teachers.map((t) => (t.id === teacher.id ? teacher : t))
        : [...project.teachers, teacher];
      commitProject({ ...project, teachers });
    },

    deleteTeacher: (id) => {
      commitProject(removeEntityWithIntegrity(get().project, 'teacher', id));
    },

    upsertLesson: (lesson) => {
      const { project } = get();
      const exists = project.lessons.some((l) => l.id === lesson.id);
      const lessons = exists
        ? project.lessons.map((l) => (l.id === lesson.id ? lesson : l))
        : [...project.lessons, lesson];
      const cards = syncCardsWithLessons(lessons, project.cards);
      commitProject({ ...project, lessons, cards });
    },

    deleteLesson: (id) => {
      const { project } = get();
      const lessons = project.lessons.filter((l) => l.id !== id);
      const cards = syncCardsWithLessons(lessons, project.cards);
      commitProject({ ...project, lessons, cards });
    },

    upsertFixedBlock: (block) => {
      const { project } = get();
      const current = project.fixedBlocks ?? [];
      const exists = current.some((b) => b.id === block.id);
      const fixedBlocks = exists
        ? current.map((b) => (b.id === block.id ? block : b))
        : [...current, block];
      commitProject({ ...project, fixedBlocks });
    },

    deleteFixedBlock: (id) => {
      const { project } = get();
      const fixedBlocks = (project.fixedBlocks ?? []).filter((b) => b.id !== id);
      commitProject({ ...project, fixedBlocks });
    },

    upsertElectiveBlock: (block) => {
      const { project } = get();
      const current = project.electiveBlocks ?? [];
      const exists = current.some((b) => b.id === block.id);
      const electiveBlocks = exists
        ? current.map((b) => (b.id === block.id ? block : b))
        : [...current, block];
      commitProject({ ...project, electiveBlocks });
    },

    deleteElectiveBlock: (id) => {
      const { project } = get();
      const electiveBlocks = (project.electiveBlocks ?? []).filter((b) => b.id !== id);
      const lessons = project.lessons.map((l) =>
        l.electiveBlockId === id ? { ...l, electiveBlockId: undefined } : l
      );
      commitProject({ ...project, electiveBlocks, lessons });
    },

    upsertLevelBlock: (block) => {
      const { project } = get();
      const current = project.levelBlocks ?? [];
      const exists = current.some((b) => b.id === block.id);
      const levelBlocks = exists
        ? current.map((b) => (b.id === block.id ? block : b))
        : [...current, block];
      commitProject({ ...project, levelBlocks });
    },

    deleteLevelBlock: (id) => {
      const { project } = get();
      const levelBlocks = (project.levelBlocks ?? [])
        .filter((b) => b.id !== id)
        .map((b) => ({
          ...b,
          disjointBlockIds: b.disjointBlockIds.filter((did) => did !== id),
        }));
      const lessons = project.lessons.map((l) =>
        l.levelBlockId === id ? { ...l, levelBlockId: undefined } : l
      );
      commitProject({ ...project, levelBlocks, lessons });
    },

    updateEntityTimeOff: (entityType, id, timeOff) => {
      const { project } = get();
      if (entityType === 'subject') {
        commitProject({
          ...project,
          subjects: project.subjects.map((s) => (s.id === id ? { ...s, timeOff } : s)),
        });
      } else if (entityType === 'class') {
        commitProject({
          ...project,
          classes: project.classes.map((c) => (c.id === id ? { ...c, timeOff } : c)),
        });
      } else if (entityType === 'classroom') {
        commitProject({
          ...project,
          classrooms: project.classrooms.map((r) => (r.id === id ? { ...r, timeOff } : r)),
        });
      } else if (entityType === 'teacher') {
        commitProject({
          ...project,
          teachers: project.teachers.map((t) => (t.id === id ? { ...t, timeOff } : t)),
        });
      }
    },

    placeCard: (cardId, day, period, roomId) => {
      const { project } = get();
      const cards = project.cards.map((c) => {
        if (c.id !== cardId) return c;
        return {
          ...c,
          day,
          period,
          roomId: roomId !== undefined ? roomId : c.roomId,
        };
      });
      commitProject({ ...project, cards });
    },

    swapCards: (cardAId, cardBId) => {
      const { project } = get();
      const cardA = project.cards.find((c) => c.id === cardAId);
      const cardB = project.cards.find((c) => c.id === cardBId);
      if (!cardA || !cardB || cardA.isLocked || cardB.isLocked) return;

      const cards = project.cards.map((c) => {
        if (c.id === cardAId) {
          return { ...c, day: cardB.day, period: cardB.period };
        }
        if (c.id === cardBId) {
          return { ...c, day: cardA.day, period: cardA.period };
        }
        return c;
      });
      commitProject({ ...project, cards });
    },

    unplaceCard: (cardId) => {
      const { project } = get();
      const target = project.cards.find((c) => c.id === cardId);
      if (!target || target.isLocked) return;
      const cards = project.cards.map((c) =>
        c.id === cardId ? { ...c, day: null, period: null } : c
      );
      commitProject({ ...project, cards });
    },

    toggleCardLock: (cardId) => {
      const { project } = get();
      const cards = project.cards.map((c) =>
        c.id === cardId ? { ...c, isLocked: !c.isLocked } : c
      );
      commitProject({ ...project, cards });
    },

    clearUnlockedCards: (includeLocked = false) => {
      const { project } = get();
      const cards = project.cards.map((c) => {
        if (!includeLocked && c.isLocked) return c;
        return { ...c, day: null, period: null, isLocked: includeLocked ? false : c.isLocked };
      });
      commitProject({ ...project, cards });
    },

    unlockAllCards: () => {
      const { project } = get();
      const cards = project.cards.map((c) => ({ ...c, isLocked: false }));
      commitProject({ ...project, cards });
    },

    applySolvedCards: (cards) => {
      const { project } = get();
      commitProject({ ...project, cards });
    },

    applyDoublePeriodSuggestions: (suggestions) => {
      const updated = applyDoublePeriodSuggestions(get().project, suggestions);
      commitProject(updated, true);
      return updated;
    },

    preScheduleTeacher: (teacherId) => {
      const current = get().project;
      const res = preScheduleTeacher(current, teacherId);
      if (res.placedCount > 0) {
        commitProject({ ...current, cards: res.cards }, true);
      }
      return res;
    },

    setSolverRunning: (isSolving, solverProgress, solverDiagnostics) =>
      set((state) => ({
        isSolving,
        solverProgress: solverProgress !== undefined ? solverProgress : state.solverProgress,
        solverDiagnostics:
          solverDiagnostics !== undefined ? solverDiagnostics : state.solverDiagnostics,
      })),
  };
});
