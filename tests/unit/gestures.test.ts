// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest';
import { installGestureGuards } from '../../src/ui/gestures';

describe('installGestureGuards', () => {
  let remove: (() => void) | null = null;
  afterEach(() => {
    remove?.();
    remove = null;
    document.body.replaceChildren();
  });
  const fire = (target: EventTarget, type: string) => {
    const e = new Event(type, { cancelable: true, bubbles: true });
    target.dispatchEvent(e);
    return e.defaultPrevented;
  };

  it('prevents pinch gestures, double-tap zoom and touchmove (listeners are non-passive)', () => {
    remove = installGestureGuards(document);
    const pad = document.createElement('div');
    document.body.append(pad);
    expect(fire(document, 'gesturestart')).toBe(true);
    expect(fire(document, 'gesturechange')).toBe(true);
    expect(fire(pad, 'touchmove')).toBe(true);
    expect(fire(pad, 'dblclick')).toBe(true);
  });

  it('leaves touchmove on a textarea alone so text can still be selected', () => {
    remove = installGestureGuards(document);
    const ta = document.createElement('textarea');
    document.body.append(ta);
    expect(fire(ta, 'touchmove')).toBe(false);
  });

  it('the returned function removes the guards', () => {
    installGestureGuards(document)();
    expect(fire(document, 'gesturestart')).toBe(false);
    expect(fire(document.body, 'touchmove')).toBe(false);
  });
});
