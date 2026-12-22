import { SUNLINE_MAX_TIME_MS } from './solar';

export interface SunlineSample {
  /** Exact simulated time, before rounding the public time to whole minutes. */
  timeMs: number;
  /** Monotonic browser clock when this sample was taken. */
  sampledAt: number;
}

const PLAYBACK_SPEED = 1440;

/** A hidden tab can suspend animation frames. Keep its first step bounded. */
export function playbackTime(sample: SunlineSample, now: number) {
  const elapsed = Math.max(0, Math.min(500, now - sample.sampledAt));
  return Math.min(
    SUNLINE_MAX_TIME_MS,
    sample.timeMs + elapsed * PLAYBACK_SPEED,
  );
}
