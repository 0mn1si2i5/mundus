import { expect, it } from 'vitest';
import { playbackTime } from './playback';
import { SUNLINE_MAX_TIME_MS } from './solar';

it('samples between panel updates and bounds suspended-tab jumps and the UTC range', () => {
  const sample = { timeMs: Date.UTC(2024, 0, 1), sampledAt: 100 };
  expect(playbackTime(sample, 99)).toBe(sample.timeMs);
  expect(playbackTime(sample, 116)).toBe(sample.timeMs + 16 * 1440);
  expect(playbackTime(sample, 132)).toBe(sample.timeMs + 32 * 1440);
  expect(playbackTime(sample, 1e7)).toBe(sample.timeMs + 500 * 1440);
  expect(
    playbackTime({ timeMs: SUNLINE_MAX_TIME_MS - 60000, sampledAt: 20 }, 100),
  ).toBe(SUNLINE_MAX_TIME_MS);
});
