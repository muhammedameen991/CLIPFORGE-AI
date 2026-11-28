import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createHistory,
  pushHistory,
  undoHistory,
  redoHistory,
  canUndo,
  canRedo,
} from './history-stack';

test('undo and redo track state transitions cleanly', () => {
  let stack = createHistory({ start: 0, end: 30 });
  assert.equal(canUndo(stack), false);
  assert.equal(canRedo(stack), false);

  stack = pushHistory(stack, { start: 2, end: 30 });
  stack = pushHistory(stack, { start: 2, end: 25 });
  assert.equal(canUndo(stack), true);
  assert.deepEqual(stack.present, { start: 2, end: 25 });

  stack = undoHistory(stack);
  assert.deepEqual(stack.present, { start: 2, end: 30 });
  assert.equal(canRedo(stack), true);

  stack = undoHistory(stack);
  assert.deepEqual(stack.present, { start: 0, end: 30 });
  assert.equal(canUndo(stack), false);

  stack = redoHistory(stack);
  assert.deepEqual(stack.present, { start: 2, end: 30 });

  // Pushing new state clears redo branch
  stack = pushHistory(stack, { start: 5, end: 20 });
  assert.equal(canRedo(stack), false);
  assert.deepEqual(stack.present, { start: 5, end: 20 });
});
