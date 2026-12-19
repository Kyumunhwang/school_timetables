import { solveTimetable } from '../engine/solver';
import type { SolverProgress, SolverResult, TimetableProject } from '../types/timetable';

export interface WorkerStartMessage {
  type: 'START';
  project: TimetableProject;
  mode: 'test' | 'generate';
}

export interface WorkerCancelMessage {
  type: 'CANCEL';
}

export type WorkerInboundMessage = WorkerStartMessage | WorkerCancelMessage;

export type WorkerOutboundMessage =
  | { type: 'PROGRESS'; progress: SolverProgress }
  | { type: 'RESULT'; result: SolverResult };

let cancelled = false;

self.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  if (msg.type === 'CANCEL') {
    cancelled = true;
    return;
  }
  if (msg.type === 'START') {
    cancelled = false;
    const result = solveTimetable(msg.project, {
      mode: msg.mode,
      shouldCancel: () => cancelled,
      onProgress: (progress) => {
        self.postMessage({ type: 'PROGRESS', progress } satisfies WorkerOutboundMessage);
      },
    });
    self.postMessage({ type: 'RESULT', result } satisfies WorkerOutboundMessage);
  }
};
