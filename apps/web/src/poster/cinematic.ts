import type { PowerType } from "@wanted/shared";

export interface PosterCinematicTiming {
  power: PowerType;
  epithet: string;
  durationMs: number;
  timeScale: number;
  whipPanPeak: number;
}

export function createPosterCinematicTiming(
  power: PowerType,
  epithet: string,
): PosterCinematicTiming {
  return {
    power,
    epithet,
    durationMs: 1400,
    timeScale: 0.15,
    whipPanPeak: 0.42,
  };
}

/**
 * Returns normalized 0..1 whip-pan blend weight for the 1.4s slow-mo poster cinematic.
 * Snaps toward the nearest Wanted Poster kiosk, lingers briefly, then whips back to player.
 */
export function evaluateWhipPanWeight(progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  if (t < 0.25) {
    const u = t / 0.25;
    return 1 - Math.pow(1 - u, 3);
  }
  if (t < 0.72) {
    return 1;
  }
  const u = (t - 0.72) / 0.28;
  return 1 - u * u;
}
