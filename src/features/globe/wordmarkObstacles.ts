import type { SurnameLabelObstacle } from './surnameLabelLayout';

const selector = '[data-surname-label-obstacle]';

/** Measure after shell layout changes, never from the globe's frame loop. */
export function observeWordmarkObstacles(
  canvas: HTMLCanvasElement,
  onChange: (rectangles: SurnameLabelObstacle[]) => void,
) {
  let scheduled: number | undefined;
  let panels: HTMLElement[] = [];
  let discover = true;
  let previous: SurnameLabelObstacle[] | undefined;
  const schedule = () => {
    scheduled ??= requestAnimationFrame(measure);
  };
  const resize = new ResizeObserver(schedule);
  function measure() {
    scheduled = undefined;
    if (discover) {
      panels = Array.from(document.querySelectorAll<HTMLElement>(selector));
      resize.disconnect();
      resize.observe(canvas);
      for (const panel of panels) resize.observe(panel);
      discover = false;
    }
    const origin = canvas.getBoundingClientRect();
    const rectangles = panels.map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left - origin.left,
        right: rect.right - origin.left,
        top: rect.top - origin.top,
        bottom: rect.bottom - origin.top,
      };
    });
    const next = rectangles.filter(
      (rect) => rect.right > rect.left && rect.bottom > rect.top,
    );
    if (
      previous?.length === next.length &&
      previous.every((rect, i) => {
        const other = next[i]!;
        return (
          rect.left === other.left &&
          rect.right === other.right &&
          rect.top === other.top &&
          rect.bottom === other.bottom
        );
      })
    )
      return;
    previous = next;
    onChange(next);
  }
  // Hover labels, diagnostics and changing panel text do not add obstacles.
  // ResizeObserver already reports any resulting change to a panel's size.
  function includesPanel(nodes: NodeList) {
    for (const node of nodes) {
      if (
        node instanceof Element &&
        (node.matches(selector) || node.querySelector(selector))
      )
        return true;
    }
    return false;
  }
  const mutation = new MutationObserver((records) => {
    for (const record of records) {
      if (
        record.attributeName === 'data-surname-label-obstacle' ||
        (record.type === 'childList' &&
          (includesPanel(record.addedNodes) ||
            includesPanel(record.removedNodes)))
      ) {
        discover = true;
        schedule();
        return;
      }
      if (
        record.type === 'attributes' &&
        (record.target.contains(canvas) ||
          panels.some((panel) => record.target.contains(panel)))
      )
        schedule();
    }
  });
  mutation.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      'data-surname-label-obstacle',
      'hidden',
      'class',
      'style',
    ],
  });
  window.addEventListener('resize', schedule);
  document.addEventListener('scroll', schedule, true);
  document.addEventListener('transitionend', schedule, true);
  measure();
  return () => {
    if (scheduled !== undefined) cancelAnimationFrame(scheduled);
    mutation.disconnect();
    resize.disconnect();
    window.removeEventListener('resize', schedule);
    document.removeEventListener('scroll', schedule, true);
    document.removeEventListener('transitionend', schedule, true);
  };
}
