export type TimeOffState = 'O' | '?' | 'X';

export interface PeriodConfig {
  period: number; // 0-based index
  label: string;
  startTime: string;
  endTime: string;
  /** If true, a break/lunch occurs AFTER this period; multi-period lessons cannot span across it. */
  isBreakAfter?: boolean;
}

export interface SchoolConfig {
  name: string;
  daysPerWeek: number;
  dayNames: string[];
  periodsPerDay: number;
  periods: PeriodConfig[];
}

export interface Subject {
  id: string;
  name: string;
  short: string;
  color: string;
  defaultRoomId?: string;
  maxPerDay: number;
  preferMorning: boolean;
  timeOff: TimeOffState[];
}

export interface DivisionGroup {
  id: string;
  divisionName: string; // e.g., "Group A/B" or "Gender"
  name: string; // e.g., "A", "B"
}

export interface SchoolClass {
  id: string;
  name: string;
  short: string;
  homeroomTeacherId?: string;
  groups: DivisionGroup[];
  timeOff: TimeOffState[];
}

export interface Classroom {
  id: string;
  name: string;
  short: string;
  isSpecial: boolean;
  capacity: number;
  timeOff: TimeOffState[];
}

export interface TeacherAssignment {
  id: string;
  subjectId: string;
  classIds: string[];
  /** Specific level or course title (e.g., "English Level A", "English I Regular", "English II Honors") */
  courseLabel?: string;
}

export interface Teacher {
  id: string;
  name: string;
  short: string;
  subjectIds: string[];
  assignments?: TeacherAssignment[];
  minPerDay: number;
  maxPerDay: number;
  maxGapsPerDay: number;
  maxConsecutiveDays: number;
  timeOff: TimeOffState[];
}

export interface ClassTarget {
  classId: string;
  groupId?: string; // undefined = whole class
}

export interface Lesson {
  id: string;
  subjectId: string;
  teacherIds: string[];
  classTargets: ClassTarget[];
  /** Allowed classroom IDs. Empty = any available classroom (or homeroom). */
  roomIds: string[];
  countPerWeek: number;
  length: 1 | 2 | 3;
  /** Optional ElectiveBlock ID: allows parallel co-scheduling across target classes within block slots. */
  electiveBlockId?: string;
  /** Optional LevelBlock ID: forces all lessons in the same block & instanceIndex to run at the exact same day/period. */
  levelBlockId?: string;
  /** Optional level/course label displayed on cards & printouts (e.g., "Level A", "Honors"). */
  courseLabel?: string;
}

export interface LevelBlock {
  id: string;
  name: string;
  /** Classes participating in this level-grouped subject (e.g. M6, M7, M8). */
  classIds: string[];
  /** Teachers who must all be scheduled at the exact same time for this level block. */
  teacherIds: string[];
  /** Other LevelBlock IDs that MUST NOT be scheduled at the same time (e.g. MS English vs HS English). */
  disjointBlockIds: string[];
}

export interface FixedBlock {
  id: string;
  name: string;
  short: string;
  color: string;
  /** Empty array means applies to ALL classes. */
  classIds: string[];
  roomId?: string;
  /** 1D slot indices (day * periodsPerDay + period) */
  slots: number[];
}

export interface ElectiveBlock {
  id: string;
  name: string;
  /** Classes participating in this elective block (e.g. H9, H10, H11, H12). */
  classIds: string[];
  /** 1D slot indices allowed for elective lessons of this block. */
  slots: number[];
}

export interface Card {
  id: string;
  lessonId: string;
  instanceIndex: number;
  /** null means unplaced (in tray) */
  day: number | null;
  period: number | null;
  roomId: string | null;
  isLocked: boolean;
}

export interface TimetableProject {
  version: '1.0';
  updatedAt: string;
  school: SchoolConfig;
  subjects: Subject[];
  classes: SchoolClass[];
  classrooms: Classroom[];
  teachers: Teacher[];
  lessons: Lesson[];
  cards: Card[];
  fixedBlocks?: FixedBlock[];
  electiveBlocks?: ElectiveBlock[];
  levelBlocks?: LevelBlock[];
}

export type ConflictSeverity = 'hard' | 'soft';

export interface ConflictItem {
  id: string;
  severity: ConflictSeverity;
  type:
    | 'teacher_clash'
    | 'class_clash'
    | 'room_clash'
    | 'time_off_hard'
    | 'consecutive_break'
    | 'time_off_soft'
    | 'subject_daily_limit'
    | 'teacher_gap'
    | 'teacher_daily_limit'
    | 'morning_preference'
    | 'fixed_block_clash'
    | 'elective_block_rule'
    | 'level_disjoint_clash'
    | 'level_sync_mismatch';
  message: string;
  day?: number;
  period?: number;
  cardIds: string[];
}

export type CellAvailability = 'available' | 'warning' | 'blocked';

export interface CellEvaluation {
  status: CellAvailability;
  reasons: string[];
  penaltyDelta: number;
}

export interface SolverProgress {
  phase: 'preflight' | 'constructive' | 'repair' | 'annealing' | 'done' | 'failed';
  placedCount: number;
  totalCount: number;
  hardConflicts: number;
  softPenalty: number;
  elapsedMs: number;
  iteration: number;
  message: string;
}

export interface SolverResult {
  success: boolean;
  cards: Card[];
  progress: SolverProgress;
  diagnostics: string[];
}

export interface DoublePeriodSuggestion {
  id: string;
  lessonId: string;
  classId: string;
  subjectId: string;
  className: string;
  subjectName: string;
  currentCount: number;
  proposedDoubleCount: number;
  proposedSingleCount: number;
  reason: string;
}

export type ViewMode = 'classes' | 'teachers' | 'classrooms' | 'individual';
export type EntityTab = 'subjects' | 'classes' | 'classrooms' | 'teachers' | 'lessons' | 'rules';
