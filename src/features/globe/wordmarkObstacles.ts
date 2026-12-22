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
    onChange(
      rectangles.filter(
        (rect) => rect.right > rect.left && rect.bottom > rect.top,
      ),
    );
  }
  const mutation = new MutationObserver((records) => {
    for (const record of records) {
      if (
        record.type === 'childList' ||
        record.attributeName === 'data-surname-label-obstacle'
      ) {
        discover = true;
        schedule();
        return;
      }
      if (
        record.target.contains(canvas) ||
        panels.some((panel) => record.target.contains(panel))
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
