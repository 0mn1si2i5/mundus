import { describe, expect, it } from 'vitest';
import { Group, Vector3 } from 'three';
import { createGraticuleLines, geoToVector3 } from './geo';
import { graticuleBatches, positionRing, UNIT_RING } from './surfaceLines';

describe('batched globe lines', () => {
  it.each([1.006, 1.018])(
    'preserves every adjacent segment and width at radius %s',
    (radius) => {
      const batches = graticuleBatches(radius);
      expect(batches.map((batch) => batch.width)).toEqual([0.55, 0.85]);
      const lines = createGraticuleLines(radius);
      for (const { width, points } of batches) {
        const matching = lines.filter(
          (line) => (line.coordinate === 0) === (width === 0.85),
        );
        const pairs = matching.flatMap(({ points }) =>
          points.slice(1).map((end, i) => [points[i], end]),
        );
        expect(points).toEqual(pairs.flat());
      }
    },
  );

  it.each([0, 0.00001, Math.PI / 2, 2.8, Math.PI - 0.001])(
    'keeps every ring point on the mask at angle %s',
    (angle) => {
      const group = new Group();
      const radius = 1.018;
      for (const centre of [
        new Vector3(0, 0, 1),
        new Vector3(0, 0, -1),
        geoToVector3({ latitude: -89, longitude: 180 }),
      ]) {
        positionRing(group, centre, angle, radius);
        expect(group.visible).toBe(angle > 0);
        group.updateMatrix();
        for (const vertex of UNIT_RING) {
          const world = vertex.clone().applyMatrix4(group.matrix);
          expect(world.length()).toBeCloseTo(radius, 10);
          expect(world.dot(centre)).toBeCloseTo(radius * Math.cos(angle), 10);
        }
      }
    },
  );
});
