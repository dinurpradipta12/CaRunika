import type { Project } from '@/types/project';

export interface HistorySnapshot {
  project: Project;
  activeSlideIndex: number;
  selectedElementIds: string[];
}

export interface HistoryStack {
  past: HistorySnapshot[];
  future: HistorySnapshot[];
}

const MAX_HISTORY = 80;

export function createEmptyHistory(): HistoryStack {
  return { past: [], future: [] };
}

export function pushHistorySnapshot(
  stack: HistoryStack,
  snapshot: HistorySnapshot
): HistoryStack {
  const cloned: HistorySnapshot = {
    project: structuredClone(snapshot.project),
    activeSlideIndex: snapshot.activeSlideIndex,
    selectedElementIds: [...snapshot.selectedElementIds],
  };
  return {
    past: [...stack.past.slice(-(MAX_HISTORY - 1)), cloned],
    future: [],
  };
}

export function stepUndo(
  stack: HistoryStack,
  current: HistorySnapshot
): { stack: HistoryStack; restored: HistorySnapshot | null } {
  if (stack.past.length === 0) {
    return { stack, restored: null };
  }
  const previous = stack.past[stack.past.length - 1];
  const nextPast = stack.past.slice(0, -1);
  const currentClone: HistorySnapshot = {
    project: structuredClone(current.project),
    activeSlideIndex: current.activeSlideIndex,
    selectedElementIds: [...current.selectedElementIds],
  };
  return {
    stack: {
      past: nextPast,
      future: [currentClone, ...stack.future.slice(0, MAX_HISTORY - 1)],
    },
    restored: structuredClone(previous),
  };
}

export function stepRedo(
  stack: HistoryStack,
  current: HistorySnapshot
): { stack: HistoryStack; restored: HistorySnapshot | null } {
  if (stack.future.length === 0) {
    return { stack, restored: null };
  }
  const next = stack.future[0];
  const nextFuture = stack.future.slice(1);
  const currentClone: HistorySnapshot = {
    project: structuredClone(current.project),
    activeSlideIndex: current.activeSlideIndex,
    selectedElementIds: [...current.selectedElementIds],
  };
  return {
    stack: {
      past: [...stack.past.slice(-(MAX_HISTORY - 1)), currentClone],
      future: nextFuture,
    },
    restored: structuredClone(next),
  };
}
