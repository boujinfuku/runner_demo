export const LANES = [-1, 0, 1];
export const LANE_WIDTH = 2.6;
export const TRACK_WIDTH = 8.4;
export const TRACK_LENGTH = 220;

export const SPEED = {
  BASE: 22,
  MAX_ADD: 116,
  TAU: 65,
  TITLE_CRUISE: 13,
  KMH_SCALE: 3.6,
};

export function getSpeed(elapsedSeconds) {
  const t = Math.max(0, elapsedSeconds);
  return SPEED.BASE + SPEED.MAX_ADD * (1 - Math.exp(-t / SPEED.TAU));
}

export function toKmh(speed) {
  return Math.round(speed * SPEED.KMH_SCALE);
}

export const TERRAIN = {
  CREST_PERIOD: 150,
  CREST_FIRST: 72,
  CREST_HALF_WIDTH: 44,
  CREST_BASE_HEIGHT: 7.4,
};

export function getRoadElevation(s) {
  const k1 = (Math.PI * 2) / 230;
  const k2 = (Math.PI * 2) / 137;
  const roll = 1.45 * Math.sin(s * k1) + 0.85 * Math.sin(s * k2 + 0.7);

  const shifted = s - TERRAIN.CREST_FIRST;
  const crestIndex = Math.round(shifted / TERRAIN.CREST_PERIOD);
  const u = shifted - crestIndex * TERRAIN.CREST_PERIOD;
  let crest = 0;
  if (Math.abs(u) < TERRAIN.CREST_HALF_WIDTH) {
    const heightMod = 1 + 0.11 * Math.sin(crestIndex * 1.9 + 0.4);
    const c = Math.cos((Math.PI * u) / (2 * TERRAIN.CREST_HALF_WIDTH));
    crest = TERRAIN.CREST_BASE_HEIGHT * heightMod * c * c;
  }

  return roll + crest;
}

export function getRoadSlope(s) {
  const k1 = (Math.PI * 2) / 230;
  const k2 = (Math.PI * 2) / 137;
  const dRoll = 1.45 * k1 * Math.cos(s * k1) + 0.85 * k2 * Math.cos(s * k2 + 0.7);

  const shifted = s - TERRAIN.CREST_FIRST;
  const crestIndex = Math.round(shifted / TERRAIN.CREST_PERIOD);
  const u = shifted - crestIndex * TERRAIN.CREST_PERIOD;
  let dCrest = 0;
  if (Math.abs(u) < TERRAIN.CREST_HALF_WIDTH) {
    const w = TERRAIN.CREST_HALF_WIDTH;
    const heightMod = 1 + 0.11 * Math.sin(crestIndex * 1.9 + 0.4);
    dCrest =
      -TERRAIN.CREST_BASE_HEIGHT *
      heightMod *
      (Math.PI / (2 * w)) *
      Math.sin((Math.PI * u) / w);
  }

  return dRoll + dCrest;
}

export const PLAYER = {
  Z: 0,
  LANE_LERP_RATE: 21,
  HIT_HALF_W: 0.42,
  HIT_HALF_Z: 0.45,
};

export const OBSTACLE = {
  SPAWN_Z: -170,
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
