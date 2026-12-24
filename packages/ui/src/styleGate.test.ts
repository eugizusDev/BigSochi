import { describe, expect, it, vi } from 'vitest';
import { createStyleGate } from './styleGate';

describe('createStyleGate', () => {
  it('holds work until the style is parsed, then runs it once and in order', () => {
    const gate = createStyleGate();
    const calls: string[] = [];
    gate.run(() => calls.push('a'));
    gate.run(() => calls.push('b'));
    expect(calls).toEqual([]);
    gate.open();
    gate.open();
    expect(calls).toEqual(['a', 'b']);
  });

  it('holds work again while a basemap switch rebuilds the style', () => {
    const gate = createStyleGate();
    const task = vi.fn();
    gate.open();
    gate.close();
    gate.run(task);
    expect(task).not.toHaveBeenCalled();
    gate.open();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('drops the work of a removed map', () => {
    const gate = createStyleGate();
    const task = vi.fn();
    gate.run(task);
    gate.reset();
    gate.open();
    expect(task).not.toHaveBeenCalled();
  });

  it('forgets work cancelled while waiting', () => {
    const gate = createStyleGate();
    const task = vi.fn();
    gate.run(task)();
    gate.open();
    expect(task).not.toHaveBeenCalled();
  });
});
