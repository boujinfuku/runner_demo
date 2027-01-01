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

export const CURVE = {
  PERIOD: 145,
  FIRST: 40,
  LENGTH: 95,
  BASE_CURVATURE: 0.0028,
  PATTERN: [1, -1, 1, 0, -1, 1, -1, -1, 1, 0],
};

export function getRoadCurvature(s) {
  const shifted = s - CURVE.FIRST;
  if (shifted < 0) return 0;
  const idx = Math.floor(shifted / CURVE.PERIOD);
  const local = shifted - idx * CURVE.PERIOD;
  if (local >= CURVE.LENGTH) return 0;
  const dir = CURVE.PATTERN[idx % CURVE.PATTERN.length];
  if (dir === 0) return 0;
  const t = local / CURVE.LENGTH;
  const weight = 0.5 * (1 - Math.cos(Math.PI * 2 * t));
  return dir * CURVE.BASE_CURVATURE * weight;
}

const CURVE_MIN_Z = -195;
const CURVE_MAX_Z = 25;
const CURVE_STEP = 1.0;
const CURVE_SAMPLES = Math.round((CURVE_MAX_Z - CURVE_MIN_Z) / CURVE_STEP) + 1;

export function createCurveFrame(worldDistance) {
  const dMin = -CURVE_MAX_Z; // -25 (behind runner)
  const dMax = -CURVE_MIN_Z; // +195 (ahead of runner)
  const xs = new Float32Array(CURVE_SAMPLES);
  const ms = new Float32Array(CURVE_SAMPLES);
  const zeroIdx = Math.round((0 - dMin) / CURVE_STEP);

  // Forward integration from d = 0 (ahead of runner, z < 0)
  for (let i = zeroIdx + 1; i < CURVE_SAMPLES; i++) {
    const dPrev = dMin + (i - 1) * CURVE_STEP;
    const kPrev = getRoadCurvature(worldDistance + dPrev);
    const kCurr = getRoadCurvature(worldDistance + dPrev + CURVE_STEP);
    const kMid = 0.5 * (kPrev + kCurr);
    ms[i] = ms[i - 1] + kMid * CURVE_STEP;
    xs[i] = xs[i - 1] + 0.5 * (ms[i - 1] + ms[i]) * CURVE_STEP;
  }

  // Backward integration from d = 0 (behind runner, z > 0)
  for (let i = zeroIdx - 1; i >= 0; i--) {
    const dCurr = dMin + i * CURVE_STEP;
    const kCurr = getRoadCurvature(worldDistance + dCurr);
    const kNext = getRoadCurvature(worldDistance + dCurr + CURVE_STEP);
    const kMid = 0.5 * (kCurr + kNext);
    ms[i] = ms[i + 1] - kMid * CURVE_STEP;
    xs[i] = xs[i + 1] - 0.5 * (ms[i] + ms[i + 1]) * CURVE_STEP;
  }

  const sample = (arr, z) => {
    const d = -z;
    const f = (d - dMin) / CURVE_STEP;
    if (f <= 0) return arr[0];
    if (f >= CURVE_SAMPLES - 1) return arr[CURVE_SAMPLES - 1];
    const i = Math.floor(f);
    const frac = f - i;
    return arr[i] + (arr[i + 1] - arr[i]) * frac;
  };

  return {
    x(z) {
      return sample(xs, z);
    },
    slope(z) {
      return sample(ms, z);
    },
    yaw(z) {
      return -Math.atan(sample(ms, z));
    },
  };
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
