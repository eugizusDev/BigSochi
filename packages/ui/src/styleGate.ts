// Sources and layers can only be added while a style is parsed. That is false
// twice: before the first `style.load`, and again while a basemap switch rebuilds the
// style from scratch. Work asked for in between waits here instead of throwing.
export type StyleGate = {
  readonly isOpen: () => boolean;
  readonly open: () => void;
  readonly close: () => void;
  /** Closes for good: whatever still waits belongs to a map that is gone. */
  readonly reset: () => void;
  /** Runs now or once the gate opens; returns a canceller for the wait. */
  readonly run: (task: () => void) => () => void;
};

export function createStyleGate(): StyleGate {
  let ready = false;
  const waiting = new Set<() => void>();
  return {
    isOpen: () => ready,
    open() {
      ready = true;
      const tasks = [...waiting];
      waiting.clear();
      for (const task of tasks) task();
    },
    close() {
      ready = false;
    },
    reset() {
      ready = false;
      waiting.clear();
    },
    run(task) {
      if (ready) {
        task();
        return () => {};
      }
      waiting.add(task);
      return () => void waiting.delete(task);
    },
  };
}
