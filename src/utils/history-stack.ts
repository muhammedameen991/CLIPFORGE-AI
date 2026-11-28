export interface HistoryStack<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createHistory<T>(initial: T): HistoryStack<T> {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushHistory<T>(stack: HistoryStack<T>, next: T, maxDepth = 40): HistoryStack<T> {
  if (Object.is(stack.present, next)) {
    return stack;
  }
  const past = [...stack.past, stack.present];
  if (past.length > maxDepth) {
    past.shift();
  }
  return {
    past,
    present: next,
    future: [],
  };
}

export function undoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  const nextPast = stack.past.slice(0, -1);
  return {
    past: nextPast,
    present: previous,
    future: [stack.present, ...stack.future],
  };
}

export function redoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  const nextFuture = stack.future.slice(1);
  return {
    past: [...stack.past, stack.present],
    present: next,
    future: nextFuture,
  };
}

export function canUndo<T>(stack: HistoryStack<T>): boolean {
  return stack.past.length > 0;
}

export function canRedo<T>(stack: HistoryStack<T>): boolean {
  return stack.future.length > 0;
}
