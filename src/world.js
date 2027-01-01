import * as THREE from '../vendor/three.module.min.js';
import {
  COLORS,
  createCurveFrame,
  getRoadElevation,
  getRoadSlope,
  LANE_WIDTH,
  TRACK_LENGTH,
  TRACK_WIDTH,
} from './config.js';

const ARCH_COUNT = 16;
const ARCH_SPACING = 14;
const MONOLITH_COUNT = 32;
const MONOLITH_SPAN = 224;
const STREAK_COUNT = 180;
const TILE_LENGTH = 14;
const ROAD_SEGMENTS = 140;
const ROAD_CENTER_Z = -85;
const ABYSS_Y = -12.0;

export class CyberWorld {
  constructor(scene, maxAnisotropy = 4) {
    this.scene = scene;
    this.maxAnisotropy = Math.min(8, maxAnisotropy || 1);
    this.deformableMeshes = [];

    this.scene.background = new THREE.Color(COLORS.BG);
    this.scene.fog = new THREE.FogExp2(COLORS.FOG, 0.0085);

    this._buildLights();
    this._buildRoad();
    this._buildGuardRails();
    this._buildAbyssFloor();
    this._buildArches();
    this._buildMonoliths();
    this._buildHorizonLandmark();
    this._buildSpeedStreaks();
    this._updateTrackGeometry(0, createCurveFrame(0));
  }

  _registerDeformable(mesh, centerZ, updateNormals = false) {
    const pos = mesh.geometry.attributes.position;
    const count = pos.count;
    const baseX = new Float32Array(count);
    const baseY = new Float32Array(count);
    const baseZ = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      baseX[i] = pos.getX(i);
      baseY[i] = pos.getY(i);
      baseZ[i] = pos.getZ(i);
    }
    mesh.frustumCulled = false;
    this.deformableMeshes.push({
      geometry: mesh.geometry,
      baseX,
      baseY,
      baseZ,
      centerZ,
      updateNormals,
    });
  }

  _updateTrackGeometry(worldDistance, curveFrame) {
    const elevCache = new Map();
    const slopeCache = new Map();

    const sampleElev = (worldZ) => {
      const key = Math.round(worldZ * 100);
      let val = elevCache.get(key);
      if (val === undefined) {
        val = getRoadElevation(worldDistance - worldZ);
        elevCache.set(key, val);
      }
      return val;
    };

    const sampleSlope = (worldZ) => {
      const key = Math.round(worldZ * 100);
      let val = slopeCache.get(key);
      if (val === undefined) {
        val = getRoadSlope(worldDistance - worldZ);
        slopeCache.set(key, val);
      }
      return val;
    };

    for (const entry of this.deformableMeshes) {
      const pos = entry.geometry.attributes.position;
      const norm = entry.updateNormals ? entry.geometry.attributes.normal : null;
      const count = pos.count;
      for (let i = 0; i < count; i++) {
        const localZ = entry.baseZ[i];
        const worldZ = entry.centerZ + localZ;
        pos.setX(i, entry.baseX[i] + curveFrame.x(worldZ));
        pos.setY(i, entry.baseY[i] + sampleElev(worldZ));
        if (norm) {
          const slope = sampleSlope(worldZ);
          const invLen = 1 / Math.hypot(1, slope);
          norm.setXYZ(i, 0, invLen, slope * invLen);
        }
      }
      pos.needsUpdate = true;
      if (norm) norm.needsUpdate = true;
    }
  }

  _buildLights() {
    const hemi = new THREE.HemisphereLight(0x4ddcff, 0x091326, 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xb2f2ff, 1.35);
    key.position.set(6, 18, -14);
    this.scene.add(key);

    const backFill = new THREE.DirectionalLight(0x0088aa, 0.85);
    backFill.position.set(-5, 8, 14);
    this.scene.add(backFill);

    this.runnerLight = new THREE.PointLight(COLORS.CYAN, 2.2, 11, 1.6);
    this.runnerLight.position.set(0, 2.4, 2.2);
    this.scene.add(this.runnerLight);
  }

  _createTrackTexture() {
    const w = 512;
    const h = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Deep obsidian road base
    ctx.fillStyle = '#07101e';
    ctx.fillRect(0, 0, w, h);

    // Subtle track panel surface variation
    const laneLeftX = w * ((TRACK_WIDTH / 2 - LANE_WIDTH * 1.5) / TRACK_WIDTH);
    const laneSpanPx = w * ((LANE_WIDTH * 3) / TRACK_WIDTH);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#040a14');
    grad.addColorStop(0.08, '#0b182c');
    grad.addColorStop(0.5, '#091426');
    grad.addColorStop(0.92, '#0b182c');
    grad.addColorStop(1, '#040a14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Horizontal panel seams & subtle distance ticks
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.14)';
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 128) {
      ctx.beginPath();
      ctx.moveTo(0, y + 1);
      ctx.lineTo(w, y + 1);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let y = 64; y < h; y += 128) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }

    // Center-lane forward chevrons (point UP on canvas -> toward -Z horizon)
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.24)';
    ctx.lineWidth = 4;
    for (let laneIdx = 0; laneIdx < 3; laneIdx++) {
      const cx = laneLeftX + (laneIdx + 0.5) * (laneSpanPx / 3);
      for (const cy of [256, 768]) {
        ctx.beginPath();
        ctx.moveTo(cx - 28, cy + 20);
        ctx.lineTo(cx, cy - 16);
        ctx.lineTo(cx + 28, cy + 20);
        ctx.stroke();
      }
    }

    // Crisp luminous cyan lane dividers separating the 3 lanes
    const div1X = laneLeftX + laneSpanPx / 3;
    const div2X = laneLeftX + (laneSpanPx * 2) / 3;
    for (const dx of [div1X, div2X]) {
      // Soft outer glow
      ctx.fillStyle = 'rgba(0, 229, 255, 0.18)';
      ctx.fillRect(dx - 8, 0, 16, h);
      // Dashed core segments for high-speed motion readability
      ctx.fillStyle = '#00e5ff';
      for (let seg = 0; seg < 4; seg++) {
        ctx.fillRect(dx - 2.5, seg * 256 + 24, 5, 168);
      }
      ctx.fillStyle = 'rgba(126, 249, 255, 0.85)';
      for (let seg = 0; seg < 4; seg++) {
        ctx.fillRect(dx - 1, seg * 256 + 24, 2, 168);
      }
    }

    // High-contrast outer road edge lines
    for (const ex of [laneLeftX, laneLeftX + laneSpanPx]) {
      ctx.fillStyle = 'rgba(0, 229, 255, 0.28)';
      ctx.fillRect(ex - 10, 0, 20, h);
      ctx.fillStyle = '#7ef9ff';
      ctx.fillRect(ex - 3, 0, 6, h);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, TRACK_LENGTH / TILE_LENGTH);
    texture.anisotropy = this.maxAnisotropy;
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  _buildRoad() {
    this.trackTexture = this._createTrackTexture();
    const roadGeo = new THREE.PlaneGeometry(TRACK_WIDTH, TRACK_LENGTH, 1, ROAD_SEGMENTS);
    roadGeo.rotateX(-Math.PI / 2);

    const roadMat = new THREE.MeshStandardMaterial({
      map: this.trackTexture,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: this.trackTexture,
      emissiveIntensity: 0.72,
      roughness: 0.36,
      metalness: 0.65,
    });

    this.road = new THREE.Mesh(roadGeo, roadMat);
    this.road.position.set(0, 0, ROAD_CENTER_Z);
    this._registerDeformable(this.road, ROAD_CENTER_Z, true);
    this.scene.add(this.road);
  }

  _buildGuardRails() {
    const railX = TRACK_WIDTH / 2 + 0.16;
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x0e1a2e,
      metalness: 0.75,
      roughness: 0.32,
    });
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x060d18,
      metalness: 0.45,
      roughness: 0.68,
      depthWrite: true,
    });
    const stripMat = new THREE.MeshBasicMaterial({
      color: COLORS.CYAN,
    });

    for (const side of [-1, 1]) {
      const curbGeo = new THREE.BoxGeometry(0.32, 0.26, TRACK_LENGTH, 1, 1, ROAD_SEGMENTS);
      const curb = new THREE.Mesh(curbGeo, curbMat);
      curb.position.set(side * railX, 0.13, ROAD_CENTER_Z);
      this._registerDeformable(curb, ROAD_CENTER_Z, false);
      this.scene.add(curb);

      const stripGeo = new THREE.BoxGeometry(0.08, 0.08, TRACK_LENGTH, 1, 1, ROAD_SEGMENTS);
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(side * (railX - side * 0.14), 0.25, ROAD_CENTER_Z);
      this._registerDeformable(strip, ROAD_CENTER_Z, false);
      this.scene.add(strip);
    }

    // Solid 3.6-deep opaque bridge hull underneath road deck so crests fully occlude behind the ridge
    const baseBeamGeo = new THREE.BoxGeometry(
      TRACK_WIDTH + 0.64,
      3.6,
      TRACK_LENGTH,
      1,
      1,
      ROAD_SEGMENTS
    );
    const baseBeam = new THREE.Mesh(baseBeamGeo, hullMat);
    baseBeam.position.set(0, -1.81, ROAD_CENTER_Z);
    this._registerDeformable(baseBeam, ROAD_CENTER_Z, false);
    this.scene.add(baseBeam);
  }

  _buildAbyssFloor() {
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 256;
    floorCanvas.height = 256;
    const ctx = floorCanvas.getContext('2d');
    ctx.fillStyle = '#030812';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(0, 168, 204, 0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 254, 254);

    this.abyssTexture = new THREE.CanvasTexture(floorCanvas);
    this.abyssTexture.wrapS = THREE.RepeatWrapping;
    this.abyssTexture.wrapT = THREE.RepeatWrapping;
    this.abyssTexture.repeat.set(16, 20);

    const floorGeo = new THREE.PlaneGeometry(180, 260);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshBasicMaterial({
      map: this.abyssTexture,
      transparent: true,
      opacity: 0.72,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, ABYSS_Y, -95);
    this.scene.add(floor);
  }

  _buildArches() {
    this.arches = [];
    const pillarGeo = new THREE.BoxGeometry(0.46, 7.6, 0.56);
    const beamGeo = new THREE.BoxGeometry(10.8, 0.42, 0.58);
    const lightPillarGeo = new THREE.BoxGeometry(0.08, 7.1, 0.09);
    const lightBeamGeo = new THREE.BoxGeometry(9.6, 0.08, 0.09);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x0c192d,
      metalness: 0.8,
      roughness: 0.35,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: COLORS.CYAN,
      transparent: true,
      opacity: 0.78,
    });

    for (let i = 0; i < ARCH_COUNT; i++) {
      const group = new THREE.Group();

      const left = new THREE.Mesh(pillarGeo, frameMat);
      left.position.set(-5.15, 3.6, 0);
      left.rotation.z = -0.06;
      group.add(left);

      const right = new THREE.Mesh(pillarGeo, frameMat);
      right.position.set(5.15, 3.6, 0);
      right.rotation.z = 0.06;
      group.add(right);

      const top = new THREE.Mesh(beamGeo, frameMat);
      top.position.set(0, 7.25, 0);
      group.add(top);

      const lightL = new THREE.Mesh(lightPillarGeo, glowMat);
      lightL.position.set(-4.82, 3.55, 0.28);
      lightL.rotation.z = -0.06;
      group.add(lightL);

      const lightR = new THREE.Mesh(lightPillarGeo, glowMat);
      lightR.position.set(4.82, 3.55, 0.28);
      lightR.rotation.z = 0.06;
      group.add(lightR);

      const lightTop = new THREE.Mesh(lightBeamGeo, glowMat);
      lightTop.position.set(0, 7.0, 0.28);
      group.add(lightTop);

      group.position.z = 16 - i * ARCH_SPACING;
      this.scene.add(group);
      this.arches.push(group);
    }
  }

  _buildMonoliths() {
    this.monoliths = [];
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x071222,
      metalness: 0.65,
      roughness: 0.45,
    });
    const stripCyanMat = new THREE.MeshBasicMaterial({ color: COLORS.CYAN, transparent: true, opacity: 0.62 });
    const stripTealMat = new THREE.MeshBasicMaterial({ color: COLORS.TEAL, transparent: true, opacity: 0.48 });

    for (let i = 0; i < MONOLITH_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const w = 1.8 + Math.random() * 2.6;
      const d = 2.0 + Math.random() * 3.0;
      const h = 18 + Math.random() * 28;

      const group = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMat);
      body.position.y = h / 2 + ABYSS_Y;
      group.add(body);

      const stripMat = i % 3 === 0 ? stripCyanMat : stripTealMat;
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, h * 0.78, d + 0.06),
        stripMat
      );
      strip.position.set(-side * (w / 2 - 0.12), h * 0.48 + ABYSS_Y, 0);
      group.add(strip);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.08, 0.18, d + 0.08),
        stripMat
      );
      cap.position.y = h + ABYSS_Y;
      group.add(cap);

      const xDist = 9.8 + Math.random() * 15.8;
      group.userData.baseX = side * xDist;
      group.position.set(side * xDist, 0, 18 - (i / MONOLITH_COUNT) * MONOLITH_SPAN);
      this.scene.add(group);
      this.monoliths.push(group);
    }
  }

  _buildHorizonLandmark() {
    this.horizonGroup = new THREE.Group();
    this.horizonGroup.position.set(0, 14, -182);
    this.scene.add(this.horizonGroup);

    // Radial glow halo sprite
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 256;
    glowCanvas.height = 256;
    const ctx = glowCanvas.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
    g.addColorStop(0, 'rgba(126, 249, 255, 0.55)');
    g.addColorStop(0.32, 'rgba(0, 229, 255, 0.25)');
    g.addColorStop(0.7, 'rgba(0, 120, 180, 0.06)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    const haloTex = new THREE.CanvasTexture(glowCanvas);
    const haloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(82, 82, 1);
    this.horizonGroup.add(halo);

    // Concentric cyber rings framing the vanishing point
    this.outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(22, 0.52, 8, 64),
      new THREE.MeshBasicMaterial({
        color: COLORS.CYAN,
        transparent: true,
        opacity: 0.52,
        fog: false,
      })
    );
    this.horizonGroup.add(this.outerRing);

    this.innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(14.5, 0.28, 8, 48),
      new THREE.MeshBasicMaterial({
        color: COLORS.CYAN_BRIGHT,
        transparent: true,
        opacity: 0.68,
        fog: false,
      })
    );
    this.horizonGroup.add(this.innerRing);
  }

  _buildSpeedStreaks() {
    const geo = new THREE.BoxGeometry(0.055, 0.055, 1);
    this.streakMat = new THREE.MeshBasicMaterial({
      color: COLORS.CYAN_BRIGHT,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.streakMesh = new THREE.InstancedMesh(geo, this.streakMat, STREAK_COUNT);
    this.streakMesh.frustumCulled = false;
    this.scene.add(this.streakMesh);

    this.streakData = [];
    this._dummy = new THREE.Object3D();

    for (let i = 0; i < STREAK_COUNT; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const d = {
        x: side * (5.1 + Math.random() * 14.5),
        y: 0.6 + Math.random() * 12.5,
        z: 18 - Math.random() * 185,
        speedMul: 0.9 + Math.random() * 0.75,
        baseLen: 2.2 + Math.random() * 3.8,
      };
      this.streakData.push(d);
    }
  }

  update(dt, speed, playerX, worldDistance = 0, curveFrame = null) {
    const curve = curveFrame || createCurveFrame(worldDistance);

    // Scroll road texture toward +Z camera (increase offset.y on rotated PlaneGeometry)
    this.trackTexture.offset.y = (this.trackTexture.offset.y + (speed * dt) / TILE_LENGTH) % 1;
    this.abyssTexture.offset.y = (this.abyssTexture.offset.y + (speed * dt) / 13) % 1;

    // Deform subdivided road deck, curbs, strips, and solid bridge hull (elevation + curve)
    this._updateTrackGeometry(worldDistance, curve);

    // Gentle point light follows runner horizontally and vertically
    this.runnerLight.position.x = THREE.MathUtils.lerp(
      this.runnerLight.position.x,
      playerX,
      Math.min(1, dt * 10)
    );
    this.runnerLight.position.y = getRoadElevation(worldDistance) + 2.4;

    // Recycle gantry arches and seat them along course elevation, slope, and curve
    const archLoopLen = ARCH_COUNT * ARCH_SPACING;
    for (const arch of this.arches) {
      arch.position.z += speed * dt;
      if (arch.position.z > 18) {
        arch.position.z -= archLoopLen;
      }
      const s = worldDistance - arch.position.z;
      arch.position.x = curve.x(arch.position.z);
      arch.position.y = getRoadElevation(s);
      arch.rotation.order = 'YXZ';
      arch.rotation.y = curve.yaw(arch.position.z);
      arch.rotation.x = Math.atan(getRoadSlope(s)) * 0.65;
    }

    // Recycle flanking data monoliths following the curving canyon
    for (const m of this.monoliths) {
      m.position.z += speed * dt;
      if (m.position.z > 20) {
        m.position.z -= MONOLITH_SPAN;
      }
      m.position.x = (m.userData.baseX || 0) + curve.x(m.position.z);
    }

    // Subtle horizon ring rotation and gentle lateral drift with the curve
    this.horizonGroup.position.x = curve.x(-182) * 0.55;
    this.outerRing.rotation.z += dt * 0.08;
    this.innerRing.rotation.z -= dt * 0.14;

    // Speed-scaled data-stream streaks tracking road elevation & curve
    const speedFactor = THREE.MathUtils.clamp((speed - 12) / 55, 0, 1);
    this.streakMat.opacity = 0.24 + speedFactor * 0.56;
    const lenScale = 1 + speedFactor * 2.1;

    for (let i = 0; i < STREAK_COUNT; i++) {
      const s = this.streakData[i];
      s.z += speed * s.speedMul * dt;
      if (s.z > 18) {
        s.z -= 185;
      }
      this._dummy.position.set(
        s.x + curve.x(s.z),
        getRoadElevation(worldDistance - s.z) + s.y,
        s.z
      );
      this._dummy.scale.set(1, 1, s.baseLen * lenScale);
      this._dummy.updateMatrix();
      this.streakMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.streakMesh.instanceMatrix.needsUpdate = true;
  }
}
