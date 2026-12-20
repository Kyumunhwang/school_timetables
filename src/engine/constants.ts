/**
 * Engine constants and penalty weights.
 * All magic numbers for solver heuristics, simulated annealing, and soft constraints are centralized here.
 */
export const PENALTY_WEIGHTS = {
  TIME_OFF_SOFT: 50,
  SUBJECT_SAME_DAY_EXTRA: 100,
  TEACHER_GAP: 20,
  TEACHER_DAILY_LIMIT_EXCEEDED: 30,
  MORNING_PREFERENCE_MISSED: 10,
} as const;

export const SOLVER_DEFAULTS = {
  MAX_BACKTRACK_STEPS: 60000,
  MAX_REPAIR_PASSES: 200,
  SA_INITIAL_TEMP: 120.0,
  SA_COOLING_RATE: 0.996,
  SA_MIN_TEMP: 0.5,
  SA_MAX_ITERATIONS_TEST: 1500,
  SA_MAX_ITERATIONS_GENERATE: 8000,
  PROGRESS_REPORT_INTERVAL_MS: 120,
} as const;

export const UNDO_STACK_LIMIT = 60;

export const STORAGE_KEY = 'autotimetable_studio_project_v4';

export const DEFAULT_DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const SUBJECT_COLOR_PALETTE = [
  '#3B82F6', // Blue
  '#EF4444', // Red
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#8B5CF6', // Violet
  '#EC4899', // Pink
  '#06B6D4', // Cyan
  '#84CC16', // Lime
  '#F97316', // Orange
  '#6366F1', // Indigo
  '#14B8A6', // Teal
  '#A855F7', // Purple
] as const;
