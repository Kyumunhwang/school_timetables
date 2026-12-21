import type { Card, SolverProgress, SolverResult, TimetableProject } from '../types/timetable';
import { PENALTY_WEIGHTS, SOLVER_DEFAULTS } from './constants';
import { compileContext, type CompiledCard, type CompiledContext, OccupancyMatrix } from './occupancy';
import { fromSlotIndex, toSlotIndex } from './slotUtils';
import { checkFeasibility, validateTimetable } from './validator';

export interface SolverOptions {
  mode: 'test' | 'generate';
  onProgress?: (progress: SolverProgress) => void;
  shouldCancel?: () => boolean;
}

interface Placement {
  slot: number; // -1 if unplaced
  roomIdx: number; // -1 if unassigned
}

/**
 * Deterministic-friendly PRNG (Mulberry32) so solver runs are fast and reproducible if seeded.
 */
function createRng(seed = Date.now()): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes soft penalty for a candidate placement of `card` at `startSlot` given current placements.
 */
function scorePlacementSoft(
  ctx: CompiledContext,
  card: CompiledCard,
  startSlot: number,
  roomIdx: number,
  placements: Placement[]
): number {
  let penalty = card.staticSoftStarts[startSlot] * PENALTY_WEIGHTS.TIME_OFF_SOFT;
  if (roomIdx !== -1) {
    for (let off = 0; off < card.length; off++) {
      if (ctx.roomTimeOff[roomIdx * ctx.totalSlots + startSlot + off] === 1) {
        penalty += PENALTY_WEIGHTS.TIME_OFF_SOFT;
      }
    }
  }

  const { day, period } = fromSlotIndex(startSlot, ctx.periodsPerDay);
  const subj = ctx.subjects[card.subjectIdx];

  if (subj?.preferMorning && period >= Math.ceil(ctx.periodsPerDay / 2)) {
    penalty += PENALTY_WEIGHTS.MORNING_PREFERENCE_MISSED;
  }

  // Same subject on same day check
  if (subj && subj.maxPerDay > 0) {
    let sameDayCount = 1;
    for (let i = 0; i < ctx.cards.length; i++) {
      if (i === card.cardIdx) continue;
      const other = ctx.cards[i];
      if (other.subjectIdx !== card.subjectIdx) continue;
      const p = placements[i];
      if (p.slot === -1) continue;
      const otherDay = Math.floor(p.slot / ctx.periodsPerDay);
      if (otherDay !== day) continue;

      const sharesClass = card.classTargets.some((ctA) =>
        other.classTargets.some(
          (ctB) =>
            ctA.classIdx === ctB.classIdx &&
            (ctA.groupIdx === -1 || ctB.groupIdx === -1 || ctA.groupIdx === ctB.groupIdx)
        )
      );
      if (sharesClass) sameDayCount++;
    }
    if (sameDayCount > subj.maxPerDay) {
      penalty += (sameDayCount - subj.maxPerDay) * PENALTY_WEIGHTS.SUBJECT_SAME_DAY_EXTRA;
    }
  }

  return penalty;
}

/**
 * Computes total soft penalty across all placed cards in `placements`.
 */
function computeTotalSoftPenalty(ctx: CompiledContext, placements: Placement[]): number {
  let penalty = 0;
  const morningLimit = Math.ceil(ctx.periodsPerDay / 2);

  // Per-teacher daily period bitmask/list for gap & maxPerDay
  const teacherDayPeriods = new Int32Array(ctx.teachers.length * ctx.daysPerWeek);
  const teacherDayCounts = new Uint8Array(ctx.teachers.length * ctx.daysPerWeek);

  // Per-class-subject daily count
  const classSubjDayCounts = new Uint8Array(
    ctx.classes.length * ctx.subjects.length * ctx.daysPerWeek
  );

  for (let i = 0; i < ctx.cards.length; i++) {
    const card = ctx.cards[i];
    const p = placements[i];
    if (p.slot === -1) continue;

    penalty += card.staticSoftStarts[p.slot] * PENALTY_WEIGHTS.TIME_OFF_SOFT;
    if (p.roomIdx !== -1) {
      for (let off = 0; off < card.length; off++) {
        if (ctx.roomTimeOff[p.roomIdx * ctx.totalSlots + p.slot + off] === 1) {
          penalty += PENALTY_WEIGHTS.TIME_OFF_SOFT;
        }
      }
    }

    const { day, period } = fromSlotIndex(p.slot, ctx.periodsPerDay);
    const subj = ctx.subjects[card.subjectIdx];
    if (subj?.preferMorning && period >= morningLimit) {
      penalty += PENALTY_WEIGHTS.MORNING_PREFERENCE_MISSED;
    }

    for (let ti = 0; ti < card.teacherIndices.length; ti++) {
      const tIdx = card.teacherIndices[ti];
      const tdKey = tIdx * ctx.daysPerWeek + day;
      for (let off = 0; off < card.length; off++) {
        const bit = 1 << (period + off);
        if ((teacherDayPeriods[tdKey] & bit) === 0) {
          teacherDayPeriods[tdKey] |= bit;
          teacherDayCounts[tdKey]++;
        }
      }
    }

    for (let ci = 0; ci < card.classTargets.length; ci++) {
      const cIdx = card.classTargets[ci].classIdx;
      const key = (cIdx * ctx.subjects.length + card.subjectIdx) * ctx.daysPerWeek + day;
      classSubjDayCounts[key]++;
    }
  }

  // Evaluate teacher gaps & maxPerDay
  for (let tIdx = 0; tIdx < ctx.teachers.length; tIdx++) {
    const teacher = ctx.teachers[tIdx];
    for (let day = 0; day < ctx.daysPerWeek; day++) {
      const tdKey = tIdx * ctx.daysPerWeek + day;
      const count = teacherDayCounts[tdKey];
      if (count === 0) continue;

      const mask = teacherDayPeriods[tdKey];
      let first = -1;
      let last = -1;
      for (let p = 0; p < ctx.periodsPerDay; p++) {
        if ((mask & (1 << p)) !== 0) {
          if (first === -1) first = p;
          last = p;
        }
      }
      const span = last - first + 1;
      const gaps = span - count;
      if (gaps > teacher.maxGapsPerDay) {
        penalty += (gaps - teacher.maxGapsPerDay) * PENALTY_WEIGHTS.TEACHER_GAP;
      }
      if (count > teacher.maxPerDay) {
        penalty += PENALTY_WEIGHTS.TEACHER_DAILY_LIMIT_EXCEEDED;
      }
    }
  }

  // Evaluate subject daily limits
  for (let cIdx = 0; cIdx < ctx.classes.length; cIdx++) {
    for (let sIdx = 0; sIdx < ctx.subjects.length; sIdx++) {
      const maxPerDay = ctx.subjects[sIdx].maxPerDay;
      if (maxPerDay <= 0) continue;
      for (let day = 0; day < ctx.daysPerWeek; day++) {
        const key = (cIdx * ctx.subjects.length + sIdx) * ctx.daysPerWeek + day;
        const cnt = classSubjDayCounts[key];
        if (cnt > maxPerDay) {
          penalty += (cnt - maxPerDay) * PENALTY_WEIGHTS.SUBJECT_SAME_DAY_EXTRA;
        }
      }
    }
  }

  return penalty;
}

/**
 * Counts currently available slots for an unplaced card (for MRV + Forward Checking).
 */
function countValidOptions(
  ctx: CompiledContext,
  card: CompiledCard,
  matrix: OccupancyMatrix
): number {
  let count = 0;
  for (let s = 0; s < ctx.totalSlots; s++) {
    if (card.staticValidStarts[s] === 0) continue;
    if (ctx.classrooms.length === 0) {
      if (matrix.canPlace(card, s, -1)) count++;
    } else if (matrix.findAvailableRoom(card, s) !== -1) {
      count++;
    }
  }
  return count;
}

/**
 * Builds final Card[] array from solved placements, preserving locked cards and metadata.
 */
function applyPlacementsToCards(
  project: TimetableProject,
  ctx: CompiledContext,
  placements: Placement[]
): Card[] {
  const placementByCardId = new Map<string, Placement>();
  ctx.cards.forEach((c, idx) => {
    placementByCardId.set(c.id, placements[idx]);
  });

  return project.cards.map((orig) => {
    if (orig.isLocked) return orig;
    const p = placementByCardId.get(orig.id);
    if (!p || p.slot === -1) {
      return { ...orig, day: null, period: null };
    }
    const { day, period } = fromSlotIndex(p.slot, ctx.periodsPerDay);
    const roomId = p.roomIdx !== -1 ? ctx.classrooms[p.roomIdx]?.id ?? orig.roomId : orig.roomId;
    return {
      ...orig,
      day,
      period,
      roomId: roomId ?? null,
    };
  });
}

/**
 * 2-Stage Hybrid Solver:
 * Stage 1: Constructive MRV + Forward Checking + Backtracking + Ejection Chain Repair.
 * Stage 2: Simulated Annealing Local Search for Soft Constraint optimization.
 */
export function solveTimetable(project: TimetableProject, options: SolverOptions): SolverResult {
  const startTime = performance.now();
  const rng = createRng(Date.now());
  const emitProgress = (progress: SolverProgress) => {
    options.onProgress?.(progress);
  };

  // Phase 0: Pre-flight feasibility check
  emitProgress({
    phase: 'preflight',
    placedCount: 0,
    totalCount: project.cards.length,
    hardConflicts: 0,
    softPenalty: 0,
    elapsedMs: 0,
    iteration: 0,
    message: 'Checking resource capacity and time-off feasibility...',
  });

  const feasibilityErrors = checkFeasibility(project);
  if (feasibilityErrors.length > 0) {
    const failedProgress: SolverProgress = {
      phase: 'failed',
      placedCount: project.cards.filter((c) => c.day !== null && c.period !== null).length,
      totalCount: project.cards.length,
      hardConflicts: feasibilityErrors.length,
      softPenalty: 0,
      elapsedMs: Math.round(performance.now() - startTime),
      iteration: 0,
      message: feasibilityErrors[0],
    };
    emitProgress(failedProgress);
    return {
      success: false,
      cards: project.cards,
      progress: failedProgress,
      diagnostics: feasibilityErrors,
    };
  }

  const ctx = compileContext(project);
  const matrix = new OccupancyMatrix(ctx);
  const placements: Placement[] = ctx.cards.map(() => ({ slot: -1, roomIdx: -1 }));

  // Place all locked cards first
  const unlockedIndices: number[] = [];
  let lockedCount = 0;

  for (let i = 0; i < ctx.cards.length; i++) {
    const c = ctx.cards[i];
    if (c.isLocked && c.fixedDay !== null && c.fixedPeriod !== null) {
      const slot = toSlotIndex(c.fixedDay, c.fixedPeriod, ctx.periodsPerDay);
      let roomIdx = c.fixedRoomIdx;
      if (roomIdx === -1 && ctx.classrooms.length > 0) {
        roomIdx = matrix.findAvailableRoom(c, slot);
      }
      matrix.place(c, slot, roomIdx);
      placements[i] = { slot, roomIdx };
      lockedCount++;
    } else {
      unlockedIndices.push(i);
    }
  }

  // Static priority ordering for MRV tie-breaking:
  // 3-length > 2-length > fewer allowed rooms > more teachers > fewer staticValidCount
  unlockedIndices.sort((aIdx, bIdx) => {
    const a = ctx.cards[aIdx];
    const b = ctx.cards[bIdx];
    if (a.length !== b.length) return b.length - a.length;
    if (a.allowedRoomIndices.length !== b.allowedRoomIndices.length) {
      return a.allowedRoomIndices.length - b.allowedRoomIndices.length;
    }
    if (a.teacherIndices.length !== b.teacherIndices.length) {
      return b.teacherIndices.length - a.teacherIndices.length;
    }
    return a.staticValidCount - b.staticValidCount;
  });

  // Stage 1A: Schedule LevelBlock synchronized groups first
  // Cards sharing (levelBlockIdx, instanceIndex) must land on the exact same (day, period).
  const syncGroupMap = new Map<string, number[]>();
  const nonSyncUnlockedIndices: number[] = [];
  for (const idx of unlockedIndices) {
    const c = ctx.cards[idx];
    if (c.levelBlockIdx >= 0) {
      const key = `${c.levelBlockIdx}::${c.instanceIndex}`;
      const list = syncGroupMap.get(key) ?? [];
      list.push(idx);
      syncGroupMap.set(key, list);
    } else {
      nonSyncUnlockedIndices.push(idx);
    }
  }

  let placedCount = lockedCount;
  const syncGroups = Array.from(syncGroupMap.values());

  const placeSyncGroup = (groupIdx: number): boolean => {
    if (options.shouldCancel?.()) return false;
    if (groupIdx >= syncGroups.length) return true;

    const cardIndices = syncGroups[groupIdx];
    const candidateSlots: { slot: number; roomIndices: number[]; score: number }[] = [];

    for (let s = 0; s < ctx.totalSlots; s++) {
      let allStaticOk = true;
      for (const cIdx of cardIndices) {
        if (ctx.cards[cIdx].staticValidStarts[s] === 0) {
          allStaticOk = false;
          break;
        }
      }
      if (!allStaticOk) continue;

      // Try placing all cards in the group sequentially at slot `s` (handles room uniqueness too)
      const chosenRooms: number[] = [];
      let allPlaced = true;
      let totalSoft = 0;
      for (let k = 0; k < cardIndices.length; k++) {
        const card = ctx.cards[cardIndices[k]];
        let rIdx = -1;
        if (ctx.classrooms.length > 0) {
          rIdx = matrix.findAvailableRoom(card, s, card.fixedRoomIdx);
          if (rIdx === -1) {
            allPlaced = false;
            break;
          }
        } else if (!matrix.canPlace(card, s, -1)) {
          allPlaced = false;
          break;
        }
        matrix.place(card, s, rIdx);
        chosenRooms.push(rIdx);
        totalSoft += scorePlacementSoft(ctx, card, s, rIdx, placements);
      }

      // Rollback temporary test placements
      for (let k = chosenRooms.length - 1; k >= 0; k--) {
        matrix.unplace(ctx.cards[cardIndices[k]], s, chosenRooms[k]);
      }

      if (allPlaced) {
        candidateSlots.push({ slot: s, roomIndices: chosenRooms, score: totalSoft + rng() * 2 });
      }
    }

    candidateSlots.sort((a, b) => a.score - b.score);

    for (const cand of candidateSlots) {
      for (let k = 0; k < cardIndices.length; k++) {
        const cIdx = cardIndices[k];
        matrix.place(ctx.cards[cIdx], cand.slot, cand.roomIndices[k]);
        placements[cIdx] = { slot: cand.slot, roomIdx: cand.roomIndices[k] };
        placedCount++;
      }

      if (placeSyncGroup(groupIdx + 1)) {
        return true;
      }

      for (let k = cardIndices.length - 1; k >= 0; k--) {
        const cIdx = cardIndices[k];
        matrix.unplace(ctx.cards[cIdx], cand.slot, cand.roomIndices[k]);
        placements[cIdx] = { slot: -1, roomIdx: -1 };
        placedCount--;
      }
    }

    return false;
  };

  if (syncGroups.length > 0) {
    placeSyncGroup(0);
  }

  // Stage 1B: Constructive Heuristic with MRV + Forward Checking + Bounded Backtracking
  let backtrackSteps = 0;
  let lastReportTime = performance.now();
  const remaining = new Set<number>(nonSyncUnlockedIndices);

  const pickNextMrvCard = (): number | null => {
    let bestIdx: number | null = null;
    let bestDomain = Infinity;
    for (const idx of remaining) {
      const card = ctx.cards[idx];
      const dom = countValidOptions(ctx, card, matrix);
      if (dom < bestDomain) {
        bestDomain = dom;
        bestIdx = idx;
        if (dom <= 1) break;
      } else if (dom === bestDomain && bestIdx !== null) {
        const bestCard = ctx.cards[bestIdx];
        if (card.length > bestCard.length) {
          bestIdx = idx;
        }
      }
    }
    return bestIdx;
  };

  const getRankedCandidates = (card: CompiledCard): { slot: number; roomIdx: number; score: number }[] => {
    const candidates: { slot: number; roomIdx: number; score: number }[] = [];
    for (let s = 0; s < ctx.totalSlots; s++) {
      if (card.staticValidStarts[s] === 0) continue;
      let rIdx = -1;
      if (ctx.classrooms.length > 0) {
        rIdx = matrix.findAvailableRoom(card, s, card.fixedRoomIdx);
        if (rIdx === -1) continue;
      } else if (!matrix.canPlace(card, s, -1)) {
        continue;
      }
      const softScore = scorePlacementSoft(ctx, card, s, rIdx, placements);
      candidates.push({ slot: s, roomIdx: rIdx, score: softScore + rng() * 2 });
    }
    candidates.sort((a, b) => a.score - b.score);
    return candidates;
  };

  const backtrackSearch = (): boolean => {
    if (options.shouldCancel?.()) return false;
    if (remaining.size === 0) return true;
    if (backtrackSteps >= SOLVER_DEFAULTS.MAX_BACKTRACK_STEPS) return false;

    const now = performance.now();
    if (now - lastReportTime >= SOLVER_DEFAULTS.PROGRESS_REPORT_INTERVAL_MS) {
      lastReportTime = now;
      emitProgress({
        phase: 'constructive',
        placedCount,
        totalCount: ctx.cards.length,
        hardConflicts: 0,
        softPenalty: 0,
        elapsedMs: Math.round(now - startTime),
        iteration: backtrackSteps,
        message: `Constructive placement: ${placedCount}/${ctx.cards.length} cards`,
      });
    }

    const nextIdx = pickNextMrvCard();
    if (nextIdx === null) return true;

    const card = ctx.cards[nextIdx];
    const candidates = getRankedCandidates(card);
    if (candidates.length === 0) return false;

    remaining.delete(nextIdx);
    const maxBranch = Math.min(candidates.length, 12);

    for (let i = 0; i < maxBranch; i++) {
      const cand = candidates[i];
      backtrackSteps++;
      matrix.place(card, cand.slot, cand.roomIdx);
      placements[nextIdx] = { slot: cand.slot, roomIdx: cand.roomIdx };
      placedCount++;

      // Forward check on a few most-constrained neighbors
      let forwardOk = true;
      let checked = 0;
      for (const remIdx of remaining) {
        if (checked >= 8) break;
        const remCard = ctx.cards[remIdx];
        const sharesResource =
          remCard.teacherIndices.some((t) => card.teacherIndices.includes(t)) ||
          remCard.classTargets.some((ctA) =>
            card.classTargets.some((ctB) => ctA.classIdx === ctB.classIdx)
          );
        if (!sharesResource) continue;
        checked++;
        if (countValidOptions(ctx, remCard, matrix) === 0) {
          forwardOk = false;
          break;
        }
      }

      if (forwardOk && backtrackSearch()) {
        return true;
      }

      matrix.unplace(card, cand.slot, cand.roomIdx);
      placements[nextIdx] = { slot: -1, roomIdx: -1 };
      placedCount--;

      if (backtrackSteps >= SOLVER_DEFAULTS.MAX_BACKTRACK_STEPS) break;
    }

    remaining.add(nextIdx);
    return false;
  };

  const fullySolved = backtrackSearch();

  // Greedy fallback + Ejection Chain Repair if backtracking hit step limit
  if (!fullySolved && !options.shouldCancel?.()) {
    // First, greedily place any remaining cards that DO have valid slots
    for (const idx of Array.from(remaining)) {
      const card = ctx.cards[idx];
      const cands = getRankedCandidates(card);
      if (cands.length > 0) {
        matrix.place(card, cands[0].slot, cands[0].roomIdx);
        placements[idx] = { slot: cands[0].slot, roomIdx: cands[0].roomIdx };
        remaining.delete(idx);
        placedCount++;
      }
    }

    // Repair passes: eject 1-2 unlocked blocking cards and relocate them
    for (let pass = 0; pass < SOLVER_DEFAULTS.MAX_REPAIR_PASSES && remaining.size > 0; pass++) {
      if (options.shouldCancel?.()) break;
      const unplacedIdx = Array.from(remaining)[pass % remaining.size];
      const card = ctx.cards[unplacedIdx];

      const candidateSlots: number[] = [];
      for (let s = 0; s < ctx.totalSlots; s++) {
        if (card.staticValidStarts[s] === 1) candidateSlots.push(s);
      }
      if (candidateSlots.length === 0) continue;

      const targetSlot = candidateSlots[Math.floor(rng() * candidateSlots.length)];

      // Find unlocked placed cards that conflict with (card, targetSlot)
      const blockers: number[] = [];
      let blockedByLocked = false;

      for (let i = 0; i < ctx.cards.length; i++) {
        const p = placements[i];
        if (p.slot === -1) continue;
        const other = ctx.cards[i];
        const overlapsTime =
          p.slot < targetSlot + card.length && targetSlot < p.slot + other.length;
        if (!overlapsTime) continue;

        const sharesTeacher = other.teacherIndices.some((t) => card.teacherIndices.includes(t));
        const sharesClass = other.classTargets.some((ctA) =>
          card.classTargets.some(
            (ctB) =>
              ctA.classIdx === ctB.classIdx &&
              (ctA.groupIdx === -1 || ctB.groupIdx === -1 || ctA.groupIdx === ctB.groupIdx)
          )
        );
        if (sharesTeacher || sharesClass) {
          if (other.isLocked) {
            blockedByLocked = true;
            break;
          }
          blockers.push(i);
        }
      }

      if (blockedByLocked || blockers.length > 2) continue;

      // Eject blockers
      const savedBlockers = blockers.map((bIdx) => ({
        idx: bIdx,
        slot: placements[bIdx].slot,
        roomIdx: placements[bIdx].roomIdx,
      }));
      for (const sb of savedBlockers) {
        matrix.unplace(ctx.cards[sb.idx], sb.slot, sb.roomIdx);
        placements[sb.idx] = { slot: -1, roomIdx: -1 };
      }

      const rIdx =
        ctx.classrooms.length > 0 ? matrix.findAvailableRoom(card, targetSlot, card.fixedRoomIdx) : -1;
      const canPlaceTarget =
        ctx.classrooms.length === 0 ? matrix.canPlace(card, targetSlot, -1) : rIdx !== -1;

      if (canPlaceTarget) {
        matrix.place(card, targetSlot, rIdx);
        placements[unplacedIdx] = { slot: targetSlot, roomIdx: rIdx };

        // Try to re-place all ejected blockers
        let allRelocated = true;
        const newlyPlaced: { idx: number; slot: number; roomIdx: number }[] = [];
        for (const sb of savedBlockers) {
          const bCard = ctx.cards[sb.idx];
          const bCands = getRankedCandidates(bCard);
          if (bCands.length === 0) {
            allRelocated = false;
            break;
          }
          matrix.place(bCard, bCands[0].slot, bCands[0].roomIdx);
          placements[sb.idx] = { slot: bCands[0].slot, roomIdx: bCands[0].roomIdx };
          newlyPlaced.push({ idx: sb.idx, slot: bCands[0].slot, roomIdx: bCands[0].roomIdx });
        }

        if (allRelocated) {
          remaining.delete(unplacedIdx);
          placedCount++;
          continue;
        }

        // Rollback
        for (const np of newlyPlaced) {
          matrix.unplace(ctx.cards[np.idx], np.slot, np.roomIdx);
          placements[np.idx] = { slot: -1, roomIdx: -1 };
        }
        matrix.unplace(card, targetSlot, rIdx);
        placements[unplacedIdx] = { slot: -1, roomIdx: -1 };
      }

      // Restore blockers
      for (const sb of savedBlockers) {
        matrix.place(ctx.cards[sb.idx], sb.slot, sb.roomIdx);
        placements[sb.idx] = { slot: sb.slot, roomIdx: sb.roomIdx };
      }
    }
  }

  // Stage 2: Simulated Annealing for Soft Constraint Optimization
  // Keep LevelBlock synchronized cards fixed in their synchronized slots during single-card SA
  const movableIndices = nonSyncUnlockedIndices.filter((idx) => placements[idx].slot !== -1);
  let currentPenalty = computeTotalSoftPenalty(ctx, placements);
  let bestPenalty = currentPenalty;
  let bestPlacements = placements.map((p) => ({ ...p }));

  const maxIterations =
    options.mode === 'test'
      ? SOLVER_DEFAULTS.SA_MAX_ITERATIONS_TEST
      : SOLVER_DEFAULTS.SA_MAX_ITERATIONS_GENERATE;

  let temp: number = SOLVER_DEFAULTS.SA_INITIAL_TEMP;

  if (movableIndices.length > 1 && !options.shouldCancel?.()) {
    for (let iter = 0; iter < maxIterations && temp > SOLVER_DEFAULTS.SA_MIN_TEMP; iter++) {
      if (options.shouldCancel?.()) break;

      const now = performance.now();
      if (now - lastReportTime >= SOLVER_DEFAULTS.PROGRESS_REPORT_INTERVAL_MS) {
        lastReportTime = now;
        emitProgress({
          phase: 'annealing',
          placedCount,
          totalCount: ctx.cards.length,
          hardConflicts: 0,
          softPenalty: bestPenalty,
          elapsedMs: Math.round(now - startTime),
          iteration: iter,
          message: `Optimizing soft constraints (penalty: ${bestPenalty})`,
        });
      }

      const doSwap = rng() < 0.5 && movableIndices.length >= 2;
      if (!doSwap) {
        // Move operator
        const idx = movableIndices[Math.floor(rng() * movableIndices.length)];
        const card = ctx.cards[idx];
        const oldP = placements[idx];
        const newSlot = Math.floor(rng() * ctx.totalSlots);
        if (newSlot === oldP.slot || card.staticValidStarts[newSlot] === 0) {
          temp *= SOLVER_DEFAULTS.SA_COOLING_RATE;
          continue;
        }

        matrix.unplace(card, oldP.slot, oldP.roomIdx);
        const newRoom =
          ctx.classrooms.length > 0 ? matrix.findAvailableRoom(card, newSlot, oldP.roomIdx) : -1;
        const ok =
          ctx.classrooms.length === 0 ? matrix.canPlace(card, newSlot, -1) : newRoom !== -1;

        if (!ok) {
          matrix.place(card, oldP.slot, oldP.roomIdx);
          temp *= SOLVER_DEFAULTS.SA_COOLING_RATE;
          continue;
        }

        matrix.place(card, newSlot, newRoom);
        placements[idx] = { slot: newSlot, roomIdx: newRoom };

        const nextPenalty = computeTotalSoftPenalty(ctx, placements);
        const delta = nextPenalty - currentPenalty;
        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          currentPenalty = nextPenalty;
          if (currentPenalty < bestPenalty) {
            bestPenalty = currentPenalty;
            bestPlacements = placements.map((p) => ({ ...p }));
          }
        } else {
          matrix.unplace(card, newSlot, newRoom);
          matrix.place(card, oldP.slot, oldP.roomIdx);
          placements[idx] = oldP;
        }
      } else {
        // Swap operator
        const aIdx = movableIndices[Math.floor(rng() * movableIndices.length)];
        const bIdx = movableIndices[Math.floor(rng() * movableIndices.length)];
        if (aIdx === bIdx) {
          temp *= SOLVER_DEFAULTS.SA_COOLING_RATE;
          continue;
        }
        const cardA = ctx.cards[aIdx];
        const cardB = ctx.cards[bIdx];
        const pA = placements[aIdx];
        const pB = placements[bIdx];

        if (cardA.staticValidStarts[pB.slot] === 0 || cardB.staticValidStarts[pA.slot] === 0) {
          temp *= SOLVER_DEFAULTS.SA_COOLING_RATE;
          continue;
        }

        matrix.unplace(cardA, pA.slot, pA.roomIdx);
        matrix.unplace(cardB, pB.slot, pB.roomIdx);

        const rA =
          ctx.classrooms.length > 0 ? matrix.findAvailableRoom(cardA, pB.slot, pA.roomIdx) : -1;
        const okA =
          ctx.classrooms.length === 0 ? matrix.canPlace(cardA, pB.slot, -1) : rA !== -1;

        if (!okA) {
          matrix.place(cardA, pA.slot, pA.roomIdx);
          matrix.place(cardB, pB.slot, pB.roomIdx);
          temp *= SOLVER_DEFAULTS.SA_COOLING_RATE;
          continue;
        }

        matrix.place(cardA, pB.slot, rA);
        const rB =
          ctx.classrooms.length > 0 ? matrix.findAvailableRoom(cardB, pA.slot, pB.roomIdx) : -1;
        const okB =
          ctx.classrooms.length === 0 ? matrix.canPlace(cardB, pA.slot, -1) : rB !== -1;

        if (!okB) {
          matrix.unplace(cardA, pB.slot, rA);
          matrix.place(cardA, pA.slot, pA.roomIdx);
          matrix.place(cardB, pB.slot, pB.roomIdx);
          temp *= SOLVER_DEFAULTS.SA_COOLING_RATE;
          continue;
        }

        matrix.place(cardB, pA.slot, rB);
        placements[aIdx] = { slot: pB.slot, roomIdx: rA };
        placements[bIdx] = { slot: pA.slot, roomIdx: rB };

        const nextPenalty = computeTotalSoftPenalty(ctx, placements);
        const delta = nextPenalty - currentPenalty;
        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          currentPenalty = nextPenalty;
          if (currentPenalty < bestPenalty) {
            bestPenalty = currentPenalty;
            bestPlacements = placements.map((p) => ({ ...p }));
          }
        } else {
          matrix.unplace(cardB, pA.slot, rB);
          matrix.unplace(cardA, pB.slot, rA);
          matrix.place(cardA, pA.slot, pA.roomIdx);
          matrix.place(cardB, pB.slot, pB.roomIdx);
          placements[aIdx] = pA;
          placements[bIdx] = pB;
        }
      }

      temp *= SOLVER_DEFAULTS.SA_COOLING_RATE;
    }
  }

  const finalCards = applyPlacementsToCards(project, ctx, bestPlacements);
  const finalProject: TimetableProject = { ...project, cards: finalCards };
  const validation = validateTimetable(finalProject);
  const finalPlacedCount = finalCards.filter((c) => c.day !== null && c.period !== null).length;
  const elapsedMs = Math.round(performance.now() - startTime);

  const diagnostics: string[] = [];
  if (finalPlacedCount < finalCards.length) {
    diagnostics.push(
      `${finalCards.length - finalPlacedCount} card(s) could not be placed without violating hard constraints.`
    );
  }
  if (validation.hardCount > 0) {
    diagnostics.push(`${validation.hardCount} hard conflict(s) detected.`);
  }

  const doneProgress: SolverProgress = {
    phase: validation.hardCount === 0 && finalPlacedCount === finalCards.length ? 'done' : 'failed',
    placedCount: finalPlacedCount,
    totalCount: finalCards.length,
    hardConflicts: validation.hardCount,
    softPenalty: validation.softPenalty,
    elapsedMs,
    iteration: maxIterations,
    message:
      finalPlacedCount === finalCards.length && validation.hardCount === 0
        ? `Generated ${finalPlacedCount}/${finalCards.length} cards in ${elapsedMs}ms (Soft penalty: ${validation.softPenalty})`
        : `Placed ${finalPlacedCount}/${finalCards.length} cards (${validation.hardCount} hard conflicts) in ${elapsedMs}ms`,
  };

  emitProgress(doneProgress);

  return {
    success: finalPlacedCount === finalCards.length && validation.hardCount === 0,
    cards: finalCards,
    progress: doneProgress,
    diagnostics,
  };
}
