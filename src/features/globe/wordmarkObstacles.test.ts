import { afterEach, expect, it, vi } from 'vitest';
import { observeWordmarkObstacles } from './wordmarkObstacles';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('ignores hover text, tracks moved or replaced panels and stops on exit', async () => {
  let frame: FrameRequestCallback | undefined;
  let resize: (() => void) | undefined;
  const queue = vi.fn((callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  const cancel = vi.fn();
  vi.stubGlobal('requestAnimationFrame', queue);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );

  const canvas = document.createElement('canvas');
  const reads = vi
    .spyOn(canvas, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(10, 20, 400, 200));
  const panel = document.createElement('header');
  panel.dataset.surnameLabelObstacle = '';
  const panelRect = vi
    .spyOn(panel, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(20, 30, 100, 40));
  document.body.append(canvas, panel);
  const changed = vi.fn();
  const stop = observeWordmarkObstacles(canvas, changed);
  expect(changed).toHaveBeenCalledWith([
    { left: 10, right: 110, top: 10, bottom: 50 },
  ]);
  const hover = document.createElement('p');
  document.body.append(hover);
  hover.textContent = '日本';
  hover.remove();
  await Promise.resolve();
  expect(queue).not.toHaveBeenCalled();
  expect(reads).toHaveBeenCalledOnce();

  resize!();
  window.dispatchEvent(new Event('resize'));
  expect(queue).toHaveBeenCalledOnce();
  frame!(0);
  expect(changed).toHaveBeenCalledOnce();

  panelRect.mockReturnValue(new DOMRect(20, 40, 100, 40));
  panel.className = 'compact';
  await Promise.resolve();
  expect(queue).toHaveBeenCalledTimes(2);
  frame!(10);
  expect(changed).toHaveBeenLastCalledWith([
    { left: 10, right: 110, top: 20, bottom: 60 },
  ]);

  panel.remove();
  await Promise.resolve();
  expect(queue).toHaveBeenCalledTimes(3);
  frame!(20);
  expect(changed).toHaveBeenLastCalledWith([]);

  const parent = document.createElement('section');
  parent.append(panel);
  document.body.append(parent);
  await Promise.resolve();
  expect(queue).toHaveBeenCalledTimes(4);
  stop();
  expect(cancel).toHaveBeenCalledWith(1);
  window.dispatchEvent(new Event('resize'));
  panel.remove();
  await Promise.resolve();
  expect(queue).toHaveBeenCalledTimes(4);
});
