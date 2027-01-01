export const LANES = [-1, 0, 1];
export const LANE_WIDTH = 2.6;
export const TRACK_WIDTH = 8.4;
export const TRACK_LENGTH = 220;

export const SPEED = {
  BASE: 22,
  MAX_ADD: 58,
  TAU: 65,
  TITLE_CRUISE: 13,
  KMH_SCALE: 5,
};

export function getSpeed(elapsedSeconds) {
  const t = Math.max(0, elapsedSeconds);
  return SPEED.BASE + SPEED.MAX_ADD * (1 - Math.exp(-t / SPEED.TAU));
}

export function toKmh(speed) {
  return Math.round(speed * SPEED.KMH_SCALE);
}

export const PLAYER = {
  Z: 0,
  LANE_LERP_RATE: 18,
  HIT_HALF_W: 0.42,
  HIT_HALF_Z: 0.45,
};

export const OBSTACLE = {
  SPAWN_Z: -155,
  DESPAWN_Z: 14,
  HIT_HALF_W: 0.62,
  HIT_HALF_Z: 0.62,
  POOL_SIZE: 26,
};

export const COLORS = {
  BG: 0x040914,
  FOG: 0x050e1f,
  TRACK_BASE: 0x08111f,
  CYAN: 0x00e5ff,
  CYAN_BRIGHT: 0x7ef9ff,
  CYAN_DIM: 0x0b4866,
  TEAL: 0x00a8cc,
  HAZARD: 0xff3355,
  HAZARD_GLOW: 0xff6b4a,
  HAZARD_DARK: 0x161b28,
  RUNNER_SUIT: 0x101c2e,
  RUNNER_ARMOR: 0x1a2d47,
  RUNNER_ACCENT: 0x00f0ff,
};

export const STORAGE_KEYS = {
  BEST_SCORE: 'cyber_runner_best_v1',
  MUTED: 'cyber_runner_muted_v1',
};
