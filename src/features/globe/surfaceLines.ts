import { Vector3, type Group } from 'three';
import { createGraticuleLines } from './geo';

/** Disjoint pairs keep adjacent parallels and meridians from joining. */
export function graticuleBatches(radius: number) {
  const reference = { width: 0.85, points: [] as Vector3[] };
  const minor = { width: 0.55, points: [] as Vector3[] };
  for (const line of createGraticuleLines(radius)) {
    const batch = line.coordinate === 0 ? reference : minor;
    for (let i = 1; i < line.points.length; i++) {
      batch.points.push(line.points[i - 1]!, line.points[i]!);
    }
  }
  return [minor, reference] as const;
}

const Z_AXIS = new Vector3(0, 0, 1);
const SEGMENTS = 192;
export const UNIT_RING = Array.from({ length: SEGMENTS + 1 }, (_, index) => {
  const angle = (2 * Math.PI * (index % SEGMENTS)) / SEGMENTS;
  return new Vector3(Math.cos(angle), Math.sin(angle), 0);
});

/** A small circle is the intersection with a plane normal to the centre.
 * Keep the signed plane offset for radii larger than a hemisphere. */
export function positionRing(
  group: Group,
  centre: Vector3,
  angle: number,
  radius: number,
) {
  group.visible = angle > 0;
  group.quaternion.setFromUnitVectors(Z_AXIS, centre);
  group.position.copy(centre).multiplyScalar(radius * Math.cos(angle));
  group.scale.setScalar(radius * Math.sin(angle));
}
