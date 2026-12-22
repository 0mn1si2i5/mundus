import assert from 'node:assert/strict';

const directions = new Set(['north', 'east', 'south', 'west', 'none']);

// Keep the full envelope search as build evidence. Published tuples share
// country constants and keep the indices used by the exact-text layouts.
export function compactWordmarkSlots(countries) {
  const slots = {};
  for (const [id, pool] of Object.entries(countries)) {
    const first = pool.find((slot) => slot.landSafe);
    if (!first) {
      assert(
        pool.every((slot) => slot.unavailableReason === 'no-safe-envelope'),
        id,
      );
      continue;
    }
    const { countryScaleCap, areaSteradians } = first;
    assert(Number.isFinite(countryScaleCap) && countryScaleCap > 0, id);
    assert(Number.isFinite(areaSteradians) && areaSteradians > 0, id);
    const positions = pool.map((slot) => {
      if (!slot.landSafe) {
        assert.equal(slot.unavailableReason, 'no-safe-envelope', id);
        return null;
      }
      assert.equal(slot.countryScaleCap, countryScaleCap, id);
      assert.equal(slot.areaSteradians, areaSteradians, id);
      assert.equal(slot.layout, 'straight', id);
      assert.equal(slot.curvature, 0, id);
      const { latitude, longitude } = slot.center;
      assert(Number.isFinite(latitude) && Math.abs(latitude) <= 90, id);
      assert(Number.isFinite(longitude) && Math.abs(longitude) <= 180, id);
      assert(
        Number.isFinite(slot.rotationDegrees) &&
          directions.has(slot.oceanDirection),
        id,
      );
      return [latitude, longitude, slot.rotationDegrees, slot.oceanDirection];
    });
    slots[id] = [countryScaleCap, areaSteradians, positions];
  }
  return { schemaVersion: 1, slots };
}
