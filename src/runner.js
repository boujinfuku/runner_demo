import * as THREE from '../vendor/three.module.min.js';
import { COLORS, PLAYER } from './config.js';

const PARTICLE_COUNT = 48;

export class CyberRunner {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.position.set(0, 0, PLAYER.Z);
    this.scene.add(this.root);

    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    this.stridePhase = 0;
    this.crashTime = 0;
    this.dashPulse = 0;
    this.edgeBumpTilt = 0;
    this.currentGroundY = 0;
    this.currentSlope = 0;

    this._buildMaterials();
    this._buildHumanoid();
    this._buildGroundRing();
    this._buildParticlePool();
    this.reset();
  }

  _buildMaterials() {
    this.suitMat = new THREE.MeshStandardMaterial({
      color: COLORS.RUNNER_SUIT,
      metalness: 0.55,
      roughness: 0.42,
    });
    this.armorMat = new THREE.MeshStandardMaterial({
      color: COLORS.RUNNER_ARMOR,
      metalness: 0.72,
      roughness: 0.28,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: COLORS.CYAN_BRIGHT,
      emissive: COLORS.RUNNER_ACCENT,
      emissiveIntensity: 2.2,
      metalness: 0.2,
      roughness: 0.15,
    });
    this.visorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: COLORS.CYAN,
      emissiveIntensity: 2.6,
      roughness: 0.1,
      metalness: 0.1,
    });
  }

  _buildHumanoid() {
    // Pelvis / hips base at y = 0.94
    const pelvis = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.17, 0.24),
      this.armorMat
    );
    pelvis.position.set(0, 0.94, 0);
    this.bodyPivot.add(pelvis);

    const beltAccent = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.035, 0.26),
      this.accentMat
    );
    beltAccent.position.set(0, 0.985, 0);
    this.bodyPivot.add(beltAccent);

    // Lower torso / waist
    const waist = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.22, 0.21),
      this.suitMat
    );
    waist.position.set(0, 1.12, 0);
    this.bodyPivot.add(waist);

    // Sculpted upper torso / chest
    const chest = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.34, 0.26),
      this.armorMat
    );
    chest.position.set(0, 1.36, -0.01);
    this.bodyPivot.add(chest);

    // Front chest core emblem (clearly distinguishes front face when facing camera +Z)
    const chestCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.11, 0.03),
      this.visorMat
    );
    chestCore.position.set(0, 1.37, -0.145);
    chestCore.rotation.z = Math.PI / 4;
    this.bodyPivot.add(chestCore);

    const chestBarGeo = new THREE.BoxGeometry(0.14, 0.03, 0.025);
    const chestBarL = new THREE.Mesh(chestBarGeo, this.accentMat);
    chestBarL.position.set(-0.125, 1.43, -0.142);
    chestBarL.rotation.z = -0.32;
    this.bodyPivot.add(chestBarL);

    const chestBarR = new THREE.Mesh(chestBarGeo, this.accentMat);
    chestBarR.position.set(0.125, 1.43, -0.142);
    chestBarR.rotation.z = 0.32;
    this.bodyPivot.add(chestBarR);

    // Upper back pack / spine housing (high readability from chase camera +Z)
    const backPack = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.28, 0.11),
      this.suitMat
    );
    backPack.position.set(0, 1.37, 0.145);
    this.bodyPivot.add(backPack);

    // Dual glowing cyan spine light strips on back
    const spineGeo = new THREE.BoxGeometry(0.036, 0.31, 0.03);
    const spineLeft = new THREE.Mesh(spineGeo, this.accentMat);
    spineLeft.position.set(-0.075, 1.34, 0.195);
    this.bodyPivot.add(spineLeft);

    const spineRight = new THREE.Mesh(spineGeo, this.accentMat);
    spineRight.position.set(0.075, 1.34, 0.195);
    this.bodyPivot.add(spineRight);

    // Shoulder collar neon arc bars
    const collarGeo = new THREE.BoxGeometry(0.14, 0.032, 0.24);
    const collarL = new THREE.Mesh(collarGeo, this.accentMat);
    collarL.position.set(-0.22, 1.545, 0);
    collarL.rotation.z = 0.2;
    this.bodyPivot.add(collarL);

    const collarR = new THREE.Mesh(collarGeo, this.accentMat);
    collarR.position.set(0.22, 1.545, 0);
    collarR.rotation.z = -0.2;
    this.bodyPivot.add(collarR);

    // Shoulder pauldrons
    const pauldronGeo = new THREE.BoxGeometry(0.15, 0.12, 0.22);
    const pauldronL = new THREE.Mesh(pauldronGeo, this.armorMat);
    pauldronL.position.set(-0.285, 1.5, 0);
    pauldronL.rotation.z = 0.22;
    this.bodyPivot.add(pauldronL);

    const pauldronR = new THREE.Mesh(pauldronGeo, this.armorMat);
    pauldronR.position.set(0.285, 1.5, 0);
    pauldronR.rotation.z = -0.22;
    this.bodyPivot.add(pauldronR);

    // Neck
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.08, 0.11, 8),
      this.suitMat
    );
    neck.position.set(0, 1.57, 0);
    this.bodyPivot.add(neck);

    // Helmeted Head
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.72, 0);
    this.bodyPivot.add(this.headGroup);

    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 14, 12),
      this.armorMat
    );
    helmet.scale.set(0.95, 1.04, 1.08);
    this.headGroup.add(helmet);

    // Wrap-around glowing cyan visor centered symmetrically across front (-Z)
    const visor = new THREE.Mesh(
      new THREE.TorusGeometry(0.128, 0.024, 8, 24, Math.PI * 1.1),
      this.visorMat
    );
    visor.rotation.x = Math.PI / 2;
    visor.rotation.z = Math.PI * 0.95;
    visor.position.set(0, 0.015, 0);
    this.headGroup.add(visor);

    // Sleek rear helmet fin/crest for silhouette readability from behind
    const crest = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.09, 0.23),
      this.accentMat
    );
    crest.position.set(0, 0.11, 0.03);
    crest.rotation.x = -0.2;
    this.headGroup.add(crest);

    // Rear helmet core light
    const rearLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.036, 0.035),
      this.accentMat
    );
    rearLight.position.set(0, -0.02, 0.155);
    this.headGroup.add(rearLight);

    // Limbs
    this.leftArm = this._createArm(-1);
    this.rightArm = this._createArm(1);
    this.leftLeg = this._createLeg(-1);
    this.rightLeg = this._createLeg(1);
  }

  _createArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.295, 1.48, 0);
    this.bodyPivot.add(shoulder);

    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.052, 0.30, 8),
      this.suitMat
    );
    upperArm.position.set(0, -0.15, 0);
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.30, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.049, 0.042, 0.28, 8),
      this.armorMat
    );
    forearm.position.set(0, -0.14, 0);
    elbow.add(forearm);

    const wristCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.045, 8),
      this.accentMat
    );
    wristCuff.position.set(0, -0.23, 0);
    elbow.add(wristCuff);

    const hand = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, 0.075, 0.08),
      this.suitMat
    );
    hand.position.set(0, -0.30, 0);
    elbow.add(hand);

    return { shoulder, elbow };
  }

  _createLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.135, 0.94, 0);
    this.bodyPivot.add(hip);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.084, 0.068, 0.44, 8),
      this.suitMat
    );
    thigh.position.set(0, -0.22, 0);
    hip.add(thigh);

    const thighStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.30, 0.022),
      this.accentMat
    );
    thighStrip.position.set(side * 0.068, -0.22, 0.04);
    hip.add(thighStrip);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    hip.add(knee);

    const kneeGuard = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.1, 0.11),
      this.armorMat
    );
    kneeGuard.position.set(0, 0, -0.04);
    knee.add(kneeGuard);

    const kneeLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.082, 0.032, 0.022),
      this.accentMat
    );
    kneeLight.position.set(0, 0.005, -0.098);
    knee.add(kneeLight);

    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.066, 0.052, 0.42, 8),
      this.armorMat
    );
    shin.position.set(0, -0.21, 0);
    knee.add(shin);

    const calfLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.25, 0.024),
      this.accentMat
    );
    calfLight.position.set(0, -0.19, 0.062);
    knee.add(calfLight);

    // Cyber boot facing -Z
    const boot = new THREE.Mesh(
      new THREE.BoxGeometry(0.115, 0.095, 0.24),
      this.armorMat
    );
    boot.position.set(0, -0.45, -0.055);
    knee.add(boot);

    const bootSole = new THREE.Mesh(
      new THREE.BoxGeometry(0.125, 0.032, 0.255),
      this.accentMat
    );
    bootSole.position.set(0, -0.495, -0.055);
    knee.add(bootSole);

    return { hip, knee };
  }

  _buildGroundRing() {
    this.groundRingGroup = new THREE.Group();
    this.groundRingGroup.position.set(0, 0.028, 0);
    this.root.add(this.groundRingGroup);

    const ringGeo = new THREE.RingGeometry(0.46, 0.62, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.groundRingMat = new THREE.MeshBasicMaterial({
      color: COLORS.CYAN,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, this.groundRingMat);
    this.groundRingGroup.add(ring);

    const coreGeo = new THREE.CircleGeometry(0.38, 24);
    coreGeo.rotateX(-Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x02060d,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(coreGeo, coreMat);
    shadow.position.y = -0.005;
    this.groundRingGroup.add(shadow);
  }

  _buildParticlePool() {
    const geo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.particles = [];
    this.particleGroup = new THREE.Group();
    this.scene.add(this.particleGroup);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: COLORS.CYAN_BRIGHT,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.particleGroup.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 1,
      });
    }
    this.nextParticleIdx = 0;
  }

  _spawnParticle(x, y, z, vx, vy, vz, color, maxLife, scale) {
    const p = this.particles[this.nextParticleIdx];
    this.nextParticleIdx = (this.nextParticleIdx + 1) % PARTICLE_COUNT;
    p.mesh.visible = true;
    p.mesh.position.set(x, y, z);
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.scale = scale;
    p.mat.color.setHex(color);
    p.mat.opacity = 1;
    p.mesh.scale.setScalar(scale);
  }

  emitLaneBurst(dir) {
    const baseX = this.root.position.x;
    const baseY = this.root.position.y;
    const baseZ = this.root.position.z;
    for (let i = 0; i < 10; i++) {
      const sideSpread = -dir * (2.6 + Math.random() * 4.2);
      this._spawnParticle(
        baseX - dir * 0.2,
        baseY + 0.25 + Math.random() * 1.15,
        baseZ + (Math.random() - 0.5) * 0.4,
        sideSpread,
        (Math.random() - 0.2) * 2.4,
        3.5 + Math.random() * 5.5,
        i % 3 === 0 ? COLORS.CYAN_BRIGHT : COLORS.CYAN,
        0.26 + Math.random() * 0.16,
        0.9 + Math.random() * 0.8
      );
    }
  }

  emitCrashBurst() {
    const baseX = this.root.position.x;
    const baseY = this.root.position.y;
    const baseZ = this.root.position.z;
    for (let i = 0; i < 28; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 3.0 + Math.random() * 7.5;
      this._spawnParticle(
        baseX + (Math.random() - 0.5) * 0.35,
        baseY + 0.5 + Math.random() * 1.2,
        baseZ - 0.25,
        Math.cos(angle) * spd,
        1.8 + Math.random() * 6.5,
        Math.sin(angle) * spd + 1.5,
        i % 2 === 0 ? COLORS.HAZARD : (i % 3 === 0 ? COLORS.HAZARD_GLOW : COLORS.CYAN_BRIGHT),
        0.45 + Math.random() * 0.4,
        1.2 + Math.random() * 1.4
      );
    }
  }

  emitLaunchBurst() {
    const baseX = this.root.position.x;
    const baseY = this.root.position.y;
    const baseZ = this.root.position.z;
    for (let i = 0; i < 14; i++) {
      const spreadX = (Math.random() - 0.5) * 1.6;
      this._spawnParticle(
        baseX + (Math.random() - 0.5) * 0.42,
        baseY + 0.14 + Math.random() * 0.35,
        baseZ + 0.18 + Math.random() * 0.15,
        spreadX,
        0.5 + Math.random() * 1.8,
        5.5 + Math.random() * 6.5,
        i % 2 === 0 ? COLORS.CYAN_BRIGHT : COLORS.CYAN,
        0.30 + Math.random() * 0.16,
        1.0 + Math.random() * 0.8
      );
    }
  }

  triggerDash(dir) {
    this.dashPulse = 1;
    this.emitLaneBurst(dir);
  }

  triggerEdgeBump(dir) {
    this.edgeBumpTilt = dir * 0.18;
  }

  triggerCrash() {
    this.crashTime = 0;
    this.emitCrashBurst();
  }

  setX(x) {
    this.root.position.x = x;
  }

  setPosition(x, y, slope = 0) {
    this.root.position.x = x;
    this.root.position.y = y;
    this.currentGroundY = y;
    this.currentSlope = slope;
    this.groundRingGroup.rotation.x = Math.atan(slope);
  }

  reset(initialYaw = Math.PI) {
    this.facingYaw = initialYaw;
    this.root.position.set(0, 0, PLAYER.Z);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, initialYaw, 0);
    this.headGroup.rotation.set(0, 0, 0);
    this.groundRingGroup.visible = true;
    this.groundRingGroup.rotation.x = 0;
    this.groundRingMat.color.setHex(COLORS.CYAN);
    this.groundRingMat.opacity = 0.55;
    this.stridePhase = 0;
    this.crashTime = 0;
    this.dashPulse = 0;
    this.edgeBumpTilt = 0;
    this.currentGroundY = 0;
    this.currentSlope = 0;

    // Neutral athletic standing pose
    this.leftLeg.hip.rotation.set(0.08, 0, 0);
    this.leftLeg.knee.rotation.set(-0.16, 0, 0);
    this.rightLeg.hip.rotation.set(0.08, 0, 0);
    this.rightLeg.knee.rotation.set(-0.16, 0, 0);
    this.leftArm.shoulder.rotation.set(0.14, 0, -0.14);
    this.leftArm.elbow.rotation.set(0.55, 0, 0);
    this.rightArm.shoulder.rotation.set(0.14, 0, 0.14);
    this.rightArm.elbow.rotation.set(0.55, 0, 0);

    for (const p of this.particles) {
      p.life = 0;
      p.mesh.visible = false;
    }
  }

  _updateParticles(dt) {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 9.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(this.currentGroundY + 0.04, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 8 * dt;
      p.mesh.rotation.y += 6 * dt;
      const ratio = p.life / p.maxLife;
      p.mat.opacity = ratio;
      p.mesh.scale.setScalar(p.scale * (0.45 + 0.55 * ratio));
    }
  }

  update(dt, speed, lateralVelocity, state, startProgress = null) {
    this._updateParticles(dt);

    if (state === 'dying' || state === 'gameover') {
      this.facingYaw = 0;
      this.crashTime += dt;
      const t = Math.min(1, this.crashTime / 0.52);
      const easeOut = 1 - Math.pow(1 - t, 3);
      // Recoil backward & stumble down cleanly
      this.bodyPivot.position.y = -0.36 * easeOut + Math.sin(t * Math.PI) * 0.28;
      this.bodyPivot.position.z = 0.85 * easeOut;
      this.bodyPivot.rotation.x = -0.18 + 0.92 * easeOut;
      this.bodyPivot.rotation.y = 0;
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(
        this.bodyPivot.rotation.z,
        0.38 * easeOut,
        Math.min(1, dt * 8)
      );
      this.headGroup.rotation.x = -0.25 * easeOut;
      // Limbs splayed slightly back/out
      this.leftLeg.hip.rotation.x = 0.35 * easeOut;
      this.leftLeg.knee.rotation.x = -0.85 * easeOut;
      this.rightLeg.hip.rotation.x = -0.45 * easeOut;
      this.rightLeg.knee.rotation.x = -0.45 * easeOut;
      this.leftArm.shoulder.rotation.x = -0.65 * easeOut;
      this.leftArm.shoulder.rotation.z = -0.45 * easeOut;
      this.leftArm.elbow.rotation.x = 0.65;
      this.rightArm.shoulder.rotation.x = 0.25 * easeOut;
      this.rightArm.shoulder.rotation.z = 0.5 * easeOut;
      this.rightArm.elbow.rotation.x = 0.7;

      this.groundRingMat.color.setHex(COLORS.HAZARD);
      this.groundRingMat.opacity = 0.55 * (1 - easeOut * 0.65);
      return;
    }

    if (state === 'title') {
      this.facingYaw = Math.PI;
      this.stridePhase += dt * 2.4;
      const breath = Math.sin(this.stridePhase);

      this.bodyPivot.position.y = breath * 0.025;
      this.bodyPivot.position.z = 0;
      this.bodyPivot.rotation.set(-0.04, this.facingYaw, 0);
      this.headGroup.rotation.set(0.05 + breath * 0.025, 0, 0);

      // Poised athletic ready stance facing the camera (+Z)
      this.leftLeg.hip.rotation.set(0.08, 0, 0);
      this.leftLeg.knee.rotation.set(-0.16, 0, 0);
      this.rightLeg.hip.rotation.set(0.08, 0, 0);
      this.rightLeg.knee.rotation.set(-0.16, 0, 0);

      this.leftArm.shoulder.rotation.set(0.14 + breath * 0.03, 0, -0.15);
      this.leftArm.elbow.rotation.set(0.55, 0, 0);
      this.rightArm.shoulder.rotation.set(0.14 + breath * 0.03, 0, 0.15);
      this.rightArm.elbow.rotation.set(0.55, 0, 0);

      this.groundRingGroup.scale.setScalar(1.0 + breath * 0.05);
      this.groundRingMat.opacity = 0.56 + breath * 0.1;
      return;
    }

    if (state === 'starting' && startProgress) {
      const { phase, turnT = 0, launchT = 0 } = startProgress;

      if (phase === 'hold') {
        this.facingYaw = Math.PI;
        this.bodyPivot.position.set(0, 0, 0);
        this.bodyPivot.rotation.set(-0.05, this.facingYaw, 0);
        this.headGroup.rotation.set(0.04, 0, 0);

        this.leftLeg.hip.rotation.set(0.08, 0, 0);
        this.leftLeg.knee.rotation.set(-0.16, 0, 0);
        this.rightLeg.hip.rotation.set(0.08, 0, 0);
        this.rightLeg.knee.rotation.set(-0.16, 0, 0);
        this.leftArm.shoulder.rotation.set(0.14, 0, -0.15);
        this.leftArm.elbow.rotation.set(0.55, 0, 0);
        this.rightArm.shoulder.rotation.set(0.14, 0, 0.15);
        this.rightArm.elbow.rotation.set(0.55, 0, 0);

        this.groundRingGroup.scale.setScalar(1.08);
        this.groundRingMat.opacity = 0.72;
        return;
      }

      if (phase === 'turn') {
        // Cubic ease-in-out 180-degree turnaround: PI (+Z camera) -> 0 (-Z course)
        const eased =
          turnT < 0.5
            ? 4 * turnT * turnT * turnT
            : 1 - Math.pow(-2 * turnT + 2, 3) / 2;
        this.facingYaw = Math.PI * (1 - eased);
        const stepArc = Math.sin(turnT * Math.PI);

        this.bodyPivot.position.y = stepArc * 0.08;
        this.bodyPivot.position.z = 0;
        const lean = THREE.MathUtils.lerp(-0.05, -0.18, eased);
        this.bodyPivot.rotation.set(lean, this.facingYaw, -stepArc * 0.08);
        this.headGroup.rotation.x = -lean * 0.65;

        // Athletic pivot step lifting right knee slightly while arms tuck into sprint posture
        this.rightLeg.hip.rotation.x = 0.08 + stepArc * 0.42;
        this.rightLeg.knee.rotation.x = -0.16 - stepArc * 0.58;
        this.leftLeg.hip.rotation.x = 0.08 - stepArc * 0.22;
        this.leftLeg.knee.rotation.x = -0.16 - stepArc * 0.16;

        this.leftArm.shoulder.rotation.x = THREE.MathUtils.lerp(0.14, 0.25, eased);
        this.leftArm.shoulder.rotation.z = -0.15;
        this.leftArm.elbow.rotation.x = THREE.MathUtils.lerp(0.55, 1.0, eased);
        this.rightArm.shoulder.rotation.x = THREE.MathUtils.lerp(0.14, -0.25, eased);
        this.rightArm.shoulder.rotation.z = 0.15;
        this.rightArm.elbow.rotation.x = THREE.MathUtils.lerp(0.55, 1.0, eased);

        this.groundRingGroup.scale.setScalar(1.06 + stepArc * 0.14);
        this.groundRingMat.opacity = 0.62 + stepArc * 0.22;
        return;
      }

      // phase === 'launch': accelerate smoothly from pivot into full sprint
      this.facingYaw = 0;
      const launchOmega = 9.5 + launchT * 1.5;
      this.stridePhase += launchOmega * dt;
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);
      const amp = 0.52 + launchT * 0.24;

      this.bodyPivot.position.y = Math.abs(c) * (0.06 + launchT * 0.045);
      this.bodyPivot.position.z = 0;
      const slopeTilt = Math.atan(this.currentSlope) * 0.35;
      const targetLean = -0.24 + launchT * 0.06 + slopeTilt;
      this.bodyPivot.rotation.set(targetLean, 0, 0);
      this.headGroup.rotation.x = -targetLean * 0.72;

      this.leftLeg.hip.rotation.x = s * amp;
      this.rightLeg.hip.rotation.x = -s * amp;
      this.leftLeg.knee.rotation.x = -Math.min(1.35, Math.max(0, -c) * 1.15 + 0.14);
      this.rightLeg.knee.rotation.x = -Math.min(1.35, Math.max(0, c) * 1.15 + 0.14);

      this.leftArm.shoulder.rotation.x = -s * amp * 0.85;
      this.rightArm.shoulder.rotation.x = s * amp * 0.85;
      this.leftArm.shoulder.rotation.z = -0.16;
      this.rightArm.shoulder.rotation.z = 0.16;
      this.leftArm.elbow.rotation.x = 0.96 + Math.max(0, -s) * 0.4;
      this.rightArm.elbow.rotation.x = 0.96 + Math.max(0, s) * 0.4;

      this.groundRingGroup.scale.setScalar(1.22 - launchT * 0.16);
      this.groundRingMat.opacity = 0.78 - launchT * 0.24;
      return;
    }

    // Playing: full sprint scaling with speed
    this.facingYaw = 0;
    const omega = 9.5 + Math.max(0, speed - 22) * 0.14;
    this.stridePhase += omega * dt;

    const s = Math.sin(this.stridePhase);
    const c = Math.cos(this.stridePhase);
    const amp = 0.72 + Math.min(0.24, Math.max(0, speed - 22) * 0.005);

    // Bounce vertically twice per full stride cycle
    this.bodyPivot.position.y = Math.abs(c) * 0.105;
    this.bodyPivot.position.z = 0;

    // Forward sprint lean (-Z is forward -> negative rotation.x), gently tilted with course slope
    const slopeTilt = Math.atan(this.currentSlope) * 0.35;
    const targetLean = -0.16 - Math.min(0.12, Math.max(0, speed - 22) * 0.0022) + slopeTilt;

    this.edgeBumpTilt = THREE.MathUtils.lerp(this.edgeBumpTilt, 0, Math.min(1, dt * 14));
    this.dashPulse = Math.max(0, this.dashPulse - dt * 3.8);

    // Banking right (+X velocity) -> negative rotation.z
    const targetBank = THREE.MathUtils.clamp(-lateralVelocity * 0.026, -0.32, 0.32) - this.edgeBumpTilt;

    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, targetLean, Math.min(1, dt * 12));
    this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, targetBank, Math.min(1, dt * 14));
    this.bodyPivot.rotation.y = THREE.MathUtils.clamp(-lateralVelocity * 0.012, -0.16, 0.16);

    // Counter-pitch head slightly so visor stays aimed down the road
    this.headGroup.rotation.x = -targetLean * 0.72;

    // Legs (facing -Z): thigh forward = +rotation.x, knee backward bend = NEGATIVE rotation.x
    this.leftLeg.hip.rotation.x = s * amp;
    this.rightLeg.hip.rotation.x = -s * amp;

    const leftBend = Math.max(0, -c) * 1.15 + Math.max(0, s) * 0.18 + 0.14;
    const rightBend = Math.max(0, c) * 1.15 + Math.max(0, -s) * 0.18 + 0.14;
    this.leftLeg.knee.rotation.x = -Math.min(1.35, leftBend);
    this.rightLeg.knee.rotation.x = -Math.min(1.35, rightBend);

    // Arms opposite legs; elbow forward bend = POSITIVE rotation.x
    this.leftArm.shoulder.rotation.x = -s * amp * 0.85;
    this.rightArm.shoulder.rotation.x = s * amp * 0.85;
    this.leftArm.shoulder.rotation.z = -0.12 - this.dashPulse * 0.1;
    this.rightArm.shoulder.rotation.z = 0.12 + this.dashPulse * 0.1;

    this.leftArm.elbow.rotation.x = 0.92 + Math.max(0, -s) * 0.45;
    this.rightArm.elbow.rotation.x = 0.92 + Math.max(0, s) * 0.45;

    // Ground locator ring pulse
    const ringScale = 1 + this.dashPulse * 0.25 + Math.sin(this.stridePhase * 0.5) * 0.04;
    this.groundRingGroup.scale.setScalar(ringScale);
    this.groundRingMat.opacity = 0.48 + this.dashPulse * 0.35;
  }
}
