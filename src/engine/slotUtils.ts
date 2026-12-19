import type { PeriodConfig, SchoolConfig, TimeOffState } from '../types/timetable';

/**
 * Converts (day, period) into a 1D slot index for O(1) array/bitmask lookup.
 */
export function toSlotIndex(day: number, period: number, periodsPerDay: number): number {
  return day * periodsPerDay + period;
}

/**
 * Converts a 1D slot index back into (day, period).
 */
export function fromSlotIndex(
  slotIndex: number,
  periodsPerDay: number
): { day: number; period: number } {
  const day = Math.floor(slotIndex / periodsPerDay);
  const period = slotIndex % periodsPerDay;
  return { day, period };
}

/**
 * Total number of weekly slots.
 */
export function getTotalSlots(school: SchoolConfig): number {
  return school.daysPerWeek * school.periodsPerDay;
}

/**
 * Checks if a multi-period card of `length` starting at `period` stays within the same day
 * and does not cross any break/lunch boundary (`isBreakAfter`).
 */
export function canFitConsecutiveInDay(
  startPeriod: number,
  length: number,
  periodsPerDay: number,
  periods: PeriodConfig[]
): boolean {
  if (startPeriod < 0 || startPeriod + length > periodsPerDay) {
    return false;
  }
  for (let offset = 0; offset < length - 1; offset++) {
    const pConfig = periods[startPeriod + offset];
    if (pConfig?.isBreakAfter) {
      return false;
    }
  }
  return true;
}

/**
 * Ensures a TimeOffState array matches `totalSlots`, padding with 'O' or slicing as needed.
 */
export function normalizeTimeOff(
  timeOff: TimeOffState[] | undefined,
  totalSlots: number
): TimeOffState[] {
  const result: TimeOffState[] = new Array(totalSlots).fill('O');
  if (!timeOff) return result;
  const len = Math.min(timeOff.length, totalSlots);
  for (let i = 0; i < len; i++) {
    const val = timeOff[i];
    if (val === 'O' || val === '?' || val === 'X') {
      result[i] = val;
    }
  }
  return result;
}

/**
 * Formats a slot as human-readable text (e.g., "Tue P3").
 */
export function formatSlotLabel(
  day: number,
  period: number,
  school: SchoolConfig
): string {
  const dayLabel = school.dayNames[day] ?? `D${day + 1}`;
  const periodLabel = school.periods[period]?.label ?? `P${period + 1}`;
  return `${dayLabel} ${periodLabel}`;
}
