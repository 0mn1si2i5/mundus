import { it, expect } from 'vitest';
import { createViewportDiagnostics } from './viewportDiagnostics';
import type { CityReachFrame } from '../isolation/cityReachTypes';

it('records draw samples in place and clears drag and surface evidence', () => {
  const viewport = document.createElement('div');
  const d = createViewportDiagnostics();
  d.attach(viewport, true);
  d.vectorSurface('geometry-1');
  d.vectorPalette(7);
  d.vectorDrag(true, 'alpha', 'order');
  d.vectorDraws(4, 6);
  d.vectorDraws(5, 7);
  expect(viewport.dataset).toMatchObject({
    vectorGeometryId: 'geometry-1',
    vectorRenderRevision: '2',
    vectorRendererCalls: '7',
    vectorRenderDraws: '5',
    vectorDragRenderOrder: 'order',
    vectorPaletteVersion: '7',
  });
  d.vectorDrag(false, 'opaque', 'order');
  expect(viewport.dataset.vectorDragRenderOrder).toBeUndefined();
  d.vectorSurface(null);
  expect(viewport.dataset.vectorGeometryId).toBeUndefined();
  expect(viewport.dataset.vectorRenderDraws).toBeUndefined();
  d.attach(null, false);
  d.vectorDraws(1, 1);
  expect(viewport.dataset.vectorRenderRevision).toBe('2');
});

it('ignores stale label and field callbacks on selection, script or mode changes', () => {
  const viewport = document.createElement('div');
  const d = createViewportDiagnostics();
  d.attach(viewport, false);
  const layout = {
    entryCount: 20,
    visibleCount: 5,
    selectedVisible: true,
    collisionCount: 0,
    selectedHiddenReason: null,
    minimumCornerRadius: 1,
    visibleRectangles: '[]',
  };
  d.trackWordmarks('local', 'a');
  d.wordmarks('local', 'a', layout);
  expect(viewport.dataset.surnameMapLabelVisible).toBe('true');
  d.trackWordmarks('latin', 'b');
  d.wordmarks('local', 'a', layout);
  d.wordmarks('latin', 'a', layout);
  expect(viewport.dataset.surnameMapLabelVisible).toBe('false');
  expect(viewport.dataset.surnameMapLabelEntryCount).toBeUndefined();
  d.trackWordmarks(null, null);
  d.wordmarks('latin', 'b', layout);
  expect(viewport.dataset.surnameMapLabelVisible).toBeUndefined();
  const frame = { level: 4, quality: 'low' } as CityReachFrame;
  d.trackField(frame);
  d.fieldRendered(frame);
  expect(viewport.dataset.isolationFieldRenderedLevel).toBe('4');
  d.trackField({ ...frame });
  d.fieldRendered(frame);
  expect(viewport.dataset.isolationFieldRenderedLevel).toBeUndefined();
  d.trackField(null);
  d.fieldRendered(frame);
  expect(viewport.dataset.isolationFieldQuality).toBeUndefined();
});
