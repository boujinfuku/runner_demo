import * as THREE from '../vendor/three.module.min.js';
import {
  COLORS,
  createCurveFrame,
  getRoadElevation,
  getRoadSlope,
  LANES,
  LANE_WIDTH,
  OBSTACLE,
  PLAYER,
} from './config.js';

const HEIGHT_VARIANTS = [3.8, 4.4, 5.0];

export class ObstacleManager {
  constructor(scene) {
    this.scene = scene;
    this.pool = [];
    this.distToNextWave = 62;
    this.lastOpenLanes = [...LANES];
    this.lastWaveSpacing = 999;
    this.animTime = 0;

    this._buildSharedAssets();
    this._buildPool();
  }

  _buildSharedAssets() {
    this.coreMat = new THREE.MeshStandardMaterial({
      color: COLORS.HAZARD,
      emissive: 0xff1e44,
      emissiveIntensity: 1.85,
      roughness: 0.25,
      metalness: 0.35,
    });
    this.darkMat = new THREE.MeshStandardMaterial({
      color: COLORS.HAZARD_DARK,
      metalness: 0.82,
      roughness: 0.32,
    });
    this.ringMat = new THREE.MeshBasicMaterial({
      color: COLORS.HAZARD_GLOW,
    });
    this.padMat = new THREE.MeshBasicMaterial({
      color: COLORS.HAZARD,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.padBorderMat = new THREE.MeshBasicMaterial({
      color: 0xff6b82,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.basePadGeo = new THREE.CylinderGeometry(0.95, 0.98, 0.10, 8);
    this.baseBorderGeo = new THREE.RingGeometry(0.84, 0.98, 8);
    this.baseBorderGeo.rotateX(-Math.PI / 2);

    this.collarGeo = new THREE.CylinderGeometry(0.56, 0.66, 0.48, 6);
    this.topCapGeo = new THREE.CylinderGeometry(0.46, 0.58, 0.32, 6);
    this.hazardRingGeo = new THREE.TorusGeometry(0.62, 0.055, 8, 24);
    this.hazardRingGeo.rotateX(Math.PI / 2);

    this.coreGeos = HEIGHT_VARIANTS.map((h) => new THREE.CylinderGeometry(0.42, 0.48, h, 6));
    this.ribGeos = HEIGHT_VARIANTS.map((h) => new THREE.BoxGeometry(0.11, h - 0.24, 0.14));
  }

  _buildPool() {
    for (let i = 0; i < OBSTACLE.POOL_SIZE; i++) {
      const variantIdx = i % HEIGHT_VARIANTS.length;
      const height = HEIGHT_VARIANTS[variantIdx];

      const group = new THREE.Group();
      group.visible = false;

      // Lane warning base pad for immediate readability (embedded below deck to avoid gaps on crests)
      const pad = new THREE.Mesh(this.basePadGeo, this.padMat);
      pad.position.y = -0.01;
      group.add(pad);

      const border = new THREE.Mesh(this.baseBorderGeo, this.padBorderMat);
      border.position.y = 0.045;
      group.add(border);

      // Tall hexagonal glowing energy pillar
      const core = new THREE.Mesh(this.coreGeos[variantIdx], this.coreMat);
      core.position.y = height / 2;
      group.add(core);

      // Metallic bottom & top collars (bottom extends to -0.20 into deck)
      const bottomCollar = new THREE.Mesh(this.collarGeo, this.darkMat);
      bottomCollar.position.y = 0.04;
      group.add(bottomCollar);

      const topCap = new THREE.Mesh(this.topCapGeo, this.darkMat);
      topCap.position.y = height + 0.05;
      group.add(topCap);

      // 3 vertical dark structural ribs around the shaft
      for (let r = 0; r < 3; r++) {
        const angle = (r * Math.PI * 2) / 3;
        const rib = new THREE.Mesh(this.ribGeos[variantIdx], this.darkMat);
        rib.position.set(
          Math.sin(angle) * 0.45,
          height / 2,
          Math.cos(angle) * 0.45
        );
        rib.rotation.y = angle;
        group.add(rib);
      }

      // Animated hazard ring bobbing along the pillar
      const ring = new THREE.Mesh(this.hazardRingGeo, this.ringMat);
      ring.position.y = 1.6;
      group.add(ring);

      this.scene.add(group);
      this.pool.push({
        group,
        ring,
        height,
        phase: Math.random() * Math.PI * 2,
        active: false,
        lane: 0,
        x: 0,
        z: 0,
        passed: false,
      });
    }
  }

  _acquire() {
    for (const item of this.pool) {
      if (!item.active) return item;
    }
    return null;
  }

  _spawnPillar(lane, z, worldDistance = 0, curveFrame = null) {
    const item = this._acquire();
    if (!item) return null;
    const curve = curveFrame || createCurveFrame(worldDistance);
    item.active = true;
    item.lane = lane;
    item.x = lane * LANE_WIDTH;
    item.z = z;
    item.passed = false;
    const s = worldDistance - z;
    item.group.position.set(item.x + curve.x(item.z), getRoadElevation(s), item.z);
    item.group.rotation.order = 'YXZ';
    item.group.rotation.y = curve.yaw(item.z);
    item.group.rotation.x = Math.atan(getRoadSlope(s));
    item.group.visible = true;
    return item;
  }

  spawnTestPillarInLane(lane, z = -12, worldDistance = 0) {
    const clamped = Math.max(-1, Math.min(1, Math.round(lane)));
    return this._spawnPillar(clamped, z, worldDistance);
  }

  _spawnWave(elapsed, speed, worldDistance = 0, curveFrame = null) {
    let blockCount;
    if (elapsed < 6) {
      blockCount = 1;
    } else if (elapsed < 18) {
      blockCount = Math.random() < 0.55 ? 1 : 2;
    } else {
      blockCount = Math.random() < 0.30 ? 1 : 2;
    }

    const pickBlocked = () => {
      const shuffled = [...LANES];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled.slice(0, blockCount);
    };

    let blocked = pickBlocked();
    let openLanes = LANES.filter((l) => !blocked.includes(l));

    const calcMinShift = (prevOpen, nextOpen) => {
      let min = Infinity;
      for (const a of prevOpen) {
        for (const b of nextOpen) {
          const d = Math.abs(a - b);
          if (d < min) min = d;
        }
      }
      return min;
    };

    // Ensure solvable lane transition (never require an instant double-lane snap)
    if (calcMinShift(this.lastOpenLanes, openLanes) === 2 && this.lastWaveSpacing < speed * 0.65) {
      for (let attempt = 0; attempt < 5; attempt++) {
        blocked = pickBlocked();
        openLanes = LANES.filter((l) => !blocked.includes(l));
        if (calcMinShift(this.lastOpenLanes, openLanes) <= 1) break;
      }
      if (calcMinShift(this.lastOpenLanes, openLanes) === 2 && blocked.length > 1) {
        blocked.pop();
        openLanes = LANES.filter((l) => !blocked.includes(l));
      }
    }

    for (const lane of blocked) {
      this._spawnPillar(lane, OBSTACLE.SPAWN_Z, worldDistance, curveFrame);
    }

    const timeGap = Math.max(0.48, 0.90 - elapsed * 0.007);
    let spacing = speed * timeGap * (0.94 + Math.random() * 0.18);
    if (openLanes.length === 1) {
      spacing *= 1.12;
    }

    this.lastOpenLanes = openLanes;
    this.lastWaveSpacing = spacing;
    this.distToNextWave = spacing;
  }

  getActiveCount() {
    let count = 0;
    for (const item of this.pool) {
      if (item.active) count++;
    }
    return count;
  }

  reset() {
    for (const item of this.pool) {
      item.active = false;
      item.passed = false;
      item.group.visible = false;
    }
    this.distToNextWave = 62;
    this.lastOpenLanes = [...LANES];
    this.lastWaveSpacing = 999;
    this.animTime = 0;
  }

  update(dt, speed, elapsed, playerX, worldDistance = 0, curveFrame = null) {
    const curve = curveFrame || createCurveFrame(worldDistance);
    this.animTime += dt;

    this.distToNextWave -= speed * dt;
    if (this.distToNextWave <= 0) {
      this._spawnWave(elapsed, speed, worldDistance, curve);
    }

    let hit = null;
    let passedCount = 0;
    const hitW = PLAYER.HIT_HALF_W + OBSTACLE.HIT_HALF_W;

    for (const item of this.pool) {
      if (!item.active) continue;

      const prevZ = item.z;
      item.z += speed * dt;
      const s = worldDistance - item.z;
      item.group.position.set(item.x + curve.x(item.z), getRoadElevation(s), item.z);
      item.group.rotation.order = 'YXZ';
      item.group.rotation.y = curve.yaw(item.z);
      item.group.rotation.x = Math.atan(getRoadSlope(s));

      // Bobbing hazard ring animation
      const bob = 0.5 + 0.5 * Math.sin(this.animTime * 4.5 + item.phase);
      item.ring.position.y = 0.65 + bob * (item.height - 1.25);

      // Swept Z collision check prevents tunneling at high speeds
      if (
        !hit &&
        Math.abs(playerX - item.x) < hitW &&
        prevZ - OBSTACLE.HIT_HALF_Z <= PLAYER.HIT_HALF_Z &&
        item.z + OBSTACLE.HIT_HALF_Z >= -PLAYER.HIT_HALF_Z
      ) {
        hit = item;
      }

      if (!item.passed && item.z > PLAYER.Z + 1.2) {
        item.passed = true;
        passedCount++;
      }

      if (item.z > OBSTACLE.DESPAWN_Z) {
        item.active = false;
        item.group.visible = false;
      }
    }

    return { hit, passedCount };
  }

  syncToTerrain(dt, worldDistance = 0, curveFrame = null) {
    const curve = curveFrame || createCurveFrame(worldDistance);
    this.animTime += dt;
    for (const item of this.pool) {
      if (!item.active) continue;
      const s = worldDistance - item.z;
      item.group.position.set(item.x + curve.x(item.z), getRoadElevation(s), item.z);
      item.group.rotation.order = 'YXZ';
      item.group.rotation.y = curve.yaw(item.z);
      item.group.rotation.x = Math.atan(getRoadSlope(s));

      const bob = 0.5 + 0.5 * Math.sin(this.animTime * 4.5 + item.phase);
      item.ring.position.y = 0.65 + bob * (item.height - 1.25);
    }
  }
}
