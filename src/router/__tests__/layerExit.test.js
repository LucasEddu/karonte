import { describe, it, expect, vi } from 'vitest';
import { createLayerExit } from '../layerExit.js';

describe('layer exit', () => {
  it('goes back only once per layer, even if closed twice before popstate', () => {
    const history = { state: { layer: true }, back: vi.fn() };
    const exit = createLayerExit(history);
    exit.leave();
    exit.leave();
    expect(history.back).toHaveBeenCalledTimes(1);
    exit.settle();
    exit.leave();
    expect(history.back).toHaveBeenCalledTimes(2);
    exit.settle();
    history.state = {};
    exit.leave();
    expect(history.back).toHaveBeenCalledTimes(2);
  });
});
