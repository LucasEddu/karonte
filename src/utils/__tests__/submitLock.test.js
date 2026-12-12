import { describe, it, expect, vi } from 'vitest';
import { createSubmitLock } from '../submitLock.js';
import { historyEntry } from '../../router/routes.js';

describe('submit lock', () => {
  it('runs one save at a time per key and releases it, even on failure', async () => {
    const lock = createSubmitLock();
    let finish;
    const save = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    const first = lock('tx', save);
    await lock('tx', save);
    expect(save).toHaveBeenCalledTimes(1);
    finish();
    await first;
    await expect(lock('tx', () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await lock('tx', async () => save.mockClear());
    expect(save).not.toHaveBeenCalled();
  });
});

describe('history entry', () => {
  it('counts a navigation made from a layer as a new screen, so Voltar uses history', () => {
    expect(historyEntry({ onLayer: true, replace: false, depth: 0 })).toEqual({ method: 'replaceState', depth: 1 });
    expect(historyEntry({ onLayer: false, replace: false, depth: 1 })).toEqual({ method: 'pushState', depth: 2 });
    expect(historyEntry({ onLayer: false, replace: true, depth: 1 })).toEqual({ method: 'replaceState', depth: 1 });
  });
});
