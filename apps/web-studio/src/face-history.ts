import type { FaceProfile } from '../../../packages/domain/src/face-profile';

/**
 * Undo/redo of the face shape, separate from the paint history. A cursor preview opens an
 * edit once; commit() records it when it differs (release, keyboard, blur, save).
 */
export class FaceProfileHistory {
  private undoStack: FaceProfile[] = [];
  private redoStack: FaceProfile[] = [];
  private editStart: FaceProfile | null = null;
  get canUndo() {
    return this.undoStack.length > 0 || this.editStart !== null;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }
  get editing() {
    return this.editStart !== null;
  }
  preview(previous: FaceProfile) {
    this.editStart ??= previous;
  }
  record(previous: FaceProfile) {
    this.undoStack.push(previous);
    this.undoStack = this.undoStack.slice(-100);
    this.redoStack = [];
  }
  commit(current: FaceProfile) {
    if (this.editStart && JSON.stringify(this.editStart) !== JSON.stringify(current)) this.record(this.editStart);
    this.editStart = null;
  }
  /** The profile to show instead of `current`, or undefined when there is nothing to undo. */
  undo(current: FaceProfile) {
    const previous = this.undoStack.pop();
    if (previous) this.redoStack.push(structuredClone(current));
    return previous;
  }
  redo(current: FaceProfile) {
    const next = this.redoStack.pop();
    if (next) this.undoStack.push(structuredClone(current));
    return next;
  }
  reset() {
    this.undoStack = [];
    this.redoStack = [];
    this.editStart = null;
  }
}
