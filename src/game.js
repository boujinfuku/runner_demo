import * as THREE from '../vendor/three.module.min.js';
import { SoundEngine } from './audio.js';
import {
  createCurveFrame,
  getRoadCurvature,
  getRoadElevation,
  getRoadSlope,
  getSpeed,
  LANE_WIDTH,
  PLAYER,
  SPEED,
  STORAGE_KEYS,
  toKmh,
} from './config.js';
import { ObstacleManager } from './obstacles.js';
import { CyberRunner } from './runner.js';
import { CyberWorld } from './world.js';

const DYING_DURATION = 0.65;
const HINT_DURATION = 3.5;
const START_HOLD = 0.24;
const START_TURN = 0.42;
const START_LAUNCH = 0.22;
const START_TOTAL = START_HOLD + START_TURN + START_LAUNCH;
const HERO_CAM_Z_OFFSET = -1.1;

export class CyberRunnerGame {
  constructor() {
    this.gameRoot = document.getElementById('game-root');
    this.canvas = document.getElementById('game-canvas');
    this.hud = document.getElementById('hud');
    this.titleOverlay = document.getElementById('title-overlay');
    this.gameoverOverlay = document.getElementById('gameover-overlay');
    this.webglError = document.getElementById('webgl-error');

    this.scoreValue = document.getElementById('score-value');
    this.bestValue = document.getElementById('best-value');
    this.speedValue = document.getElementById('speed-value');
    this.speedBarFill = document.getElementById('speed-bar-fill');
    this.timeValue = document.getElementById('time-value');

    this.titleBestWrap = document.getElementById('title-best-wrap');
    this.titleBestValue = document.getElementById('title-best-value');

    this.newRecordBadge = document.getElementById('new-record-badge');
    this.finalScoreValue = document.getElementById('final-score-value');
    this.finalDistanceValue = document.getElementById('final-distance-value');
    this.finalTimeValue = document.getElementById('final-time-value');
    this.finalMaxSpeedValue = document.getElementById('final-maxspeed-value');
    this.finalBestValue = document.getElementById('final-best-value');

    this.tapHint = document.getElementById('tap-hint');
    this.tapFeedbackLeft = document.getElementById('tap-feedback-left');
    this.tapFeedbackRight = document.getElementById('tap-feedback-right');
    this.damageFlash = document.getElementById('damage-flash');

    this.startBtn = document.getElementById('start-btn');
    this.retryBtn = document.getElementById('retry-btn');
    this.soundBtn = document.getElementById('sound-btn');

    this.audio = new SoundEngine();
    this.audio.onBgmStateChange = () => this._syncBgmAttribute();
    this._syncBgmAttribute();

    // Game state
    this.state = 'title';
    this.targetLane = 0;
    this.playerX = 0;
    this.lateralVelocity = 0;
    this.speed = 0;
    this.elapsed = 0;
    this.distance = 0;
    this.worldDistance = 24;
    this.score = 0;
    this.bestScore = this._loadBestScore();
    this.maxSpeedKmh = toKmh(SPEED.BASE);
    this.lastMilestone = 0;
    this.startTimer = 0;
    this.launchTriggered = false;
    this.dyingTimer = 0;
    this.hintTimer = 0;
    this.hintDismissed = false;
    this.shakeAmount = 0;
    this.feedbackTimers = { left: null, right: null, flash: null };

    // Camera defaults (updated on resize)
    this.baseFov = 60;
    this.baseCamZ = 7.4;
    this.baseCamY = 3.15;
    this.camZOffset = HERO_CAM_Z_OFFSET;
    this.camY = getRoadElevation(this.worldDistance) + this.baseCamY;
    this.camLookY = getRoadElevation(this.worldDistance) + 1.35;
    this.camLookX = 0;
    this.camRoll = 0;
    this.currentCurveFrame = createCurveFrame(this.worldDistance);

    this._lastFrameTime = 0;
    this._rafId = null;

    if (!this._initRenderer()) {
      this._showWebGLError();
      return;
    }

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 260);
    this.world = new CyberWorld(this.scene, this.renderer.capabilities.getMaxAnisotropy());
    this.runner = new CyberRunner(this.scene);
    this.obstacles = new ObstacleManager(this.scene);

    // Seat front-facing runner cleanly on title elevation
    this.runner.reset(Math.PI);
    this.runner.setPosition(
      0,
      getRoadElevation(this.worldDistance),
      getRoadSlope(this.worldDistance)
    );
    this.world.update(0.001, 0, 0, this.worldDistance, this.currentCurveFrame);

    this._bindEvents();
    this._updateSoundButton();
    this._updateBestDisplays();
    this._handleResize();
    this._exposeDebugHook();

    this._lastFrameTime = performance.now();
    this._loop(this._lastFrameTime);
  }

  _initRenderer() {
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      return true;
    } catch {
      return false;
    }
  }

  _showWebGLError() {
    if (this.titleOverlay) this.titleOverlay.classList.add('hidden');
    if (this.hud) this.hud.classList.add('hidden');
    if (this.webglError) this.webglError.classList.remove('hidden');
  }

  _loadBestScore() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.BEST_SCORE);
      const parsed = Number.parseInt(raw || '0', 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  _saveBestScore(val) {
    try {
      window.localStorage.setItem(STORAGE_KEYS.BEST_SCORE, String(val));
    } catch {
      // Ignore storage errors
    }
  }

  _updateBestDisplays() {
    const formatted = this.bestScore.toLocaleString('en-US');
    if (this.bestValue) this.bestValue.textContent = formatted;
    if (this.finalBestValue) this.finalBestValue.textContent = formatted;
    if (this.titleBestValue && this.titleBestWrap) {
      if (this.bestScore > 0) {
        this.titleBestValue.textContent = formatted;
        this.titleBestWrap.classList.remove('hidden');
      } else {
        this.titleBestWrap.classList.add('hidden');
      }
    }
  }

  _syncBgmAttribute() {
    if (this.gameRoot) {
      this.gameRoot.dataset.bgm = this.audio.isBgmPlaying() ? 'playing' : 'stopped';
    }
  }

  _updateSoundButton() {
    if (!this.soundBtn) return;
    const muted = this.audio.isMuted();
    this.soundBtn.setAttribute('aria-pressed', String(!muted));
    this.soundBtn.setAttribute('aria-label', muted ? 'サウンドをオンにする' : 'サウンドをミュートにする');
    this.soundBtn.classList.toggle('is-muted', muted);
    const labelEl = this.soundBtn.querySelector('.sound-label');
    if (labelEl) {
      labelEl.textContent = muted ? 'OFF' : 'ON';
    }
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._handleResize());
    window.addEventListener('pointerdown', (e) => this._handlePointerDown(e));
    window.addEventListener('keydown', (e) => this._handleKeyDown(e));
    document.addEventListener('visibilitychange', () => this.audio.setTabHidden(document.hidden));

    if (this.startBtn) {
      this.startBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.startGame();
      });
    }
    if (this.retryBtn) {
      this.retryBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.startGame();
      });
    }
    if (this.soundBtn) {
      this.soundBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.audio.toggleMute();
        this._updateSoundButton();
      });
    }
  }

  _handleResize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const aspect = width / height;
    const effectiveAspect = Math.max(aspect, 0.42);
    this.camera.aspect = aspect;

    if (aspect >= 1.0) {
      this.baseFov = 60;
      this.baseCamZ = 7.4;
      this.baseCamY = 3.15;
    } else {
      const t = Math.min(1, (1.0 - aspect) / 0.55);
      this.baseFov = 60 + 18 * t;
      const halfVFovRad = THREE.MathUtils.degToRad(this.baseFov / 2);
      const minD = 10.4 / (2 * Math.tan(halfVFovRad) * effectiveAspect);
      this.baseCamZ = Math.min(14.5, Math.max(7.4, minD));
      this.baseCamY = 3.15 + (this.baseCamZ - 7.4) * 0.16;
    }

    const playerY = getRoadElevation(this.worldDistance);
    const playerSlope = getRoadSlope(this.worldDistance);
    this.camY = playerY + this.baseCamY - playerSlope * 1.1;
    const lookAheadY = getRoadElevation(this.worldDistance + 18);
    const tangentLookY = playerY + 1.35 + playerSlope * 11.5;
    this.camLookY = THREE.MathUtils.lerp(tangentLookY, lookAheadY + 1.2, 0.35);

    this.camera.fov = this.baseFov;
    this.camera.position.set(this.playerX * 0.32, this.camY, this.baseCamZ);
    this.camera.lookAt(this.playerX * 0.25, this.camLookY, -18);
    this.camera.updateProjectionMatrix();
  }

  _handlePointerDown(e) {
    if (this.state !== 'playing') return;
    if (e.target instanceof Element && e.target.closest('button')) return;
    this.audio.unlock();

    const rect = this.canvas.getBoundingClientRect();
    const isRight = e.clientX - rect.left >= rect.width / 2;
    this.moveLane(isRight ? 1 : -1);
  }

  _handleKeyDown(e) {
    if (e.repeat) return;
    if (e.code === 'KeyM') {
      this.audio.toggleMute();
      this._updateSoundButton();
      return;
    }

    if (this.state === 'playing') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        this.audio.unlock();
        this.moveLane(-1);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        this.audio.unlock();
        this.moveLane(1);
      }
      return;
    }

    if (
      (this.state === 'title' || this.state === 'gameover') &&
      (e.code === 'Space' || e.code === 'Enter')
    ) {
      e.preventDefault();
      this.startGame();
    }
  }

  _pulseSideFeedback(side) {
    const el = side < 0 ? this.tapFeedbackLeft : this.tapFeedbackRight;
    const key = side < 0 ? 'left' : 'right';
    if (!el) return;
    el.classList.remove('active');
    void el.offsetWidth;
    el.classList.add('active');
    if (this.feedbackTimers[key]) window.clearTimeout(this.feedbackTimers[key]);
    this.feedbackTimers[key] = window.setTimeout(() => {
      el.classList.remove('active');
    }, 180);
  }

  _triggerDamageFlash() {
    if (!this.damageFlash) return;
    this.damageFlash.classList.remove('active');
    void this.damageFlash.offsetWidth;
    this.damageFlash.classList.add('active');
    if (this.feedbackTimers.flash) window.clearTimeout(this.feedbackTimers.flash);
    this.feedbackTimers.flash = window.setTimeout(() => {
      this.damageFlash.classList.remove('active');
    }, 420);
  }

  _dismissTapHint() {
    if (this.hintDismissed) return;
    this.hintDismissed = true;
    if (this.tapHint) this.tapHint.classList.add('hidden');
  }

  moveLane(delta) {
    if (this.state !== 'playing') return false;
    const dir = delta < 0 ? -1 : 1;
    const next = Math.max(-1, Math.min(1, this.targetLane + dir));
    this._pulseSideFeedback(dir);

    if (next !== this.targetLane) {
      this.targetLane = next;
      this.runner.triggerDash(dir);
      this.audio.playLaneShift(dir);
      this._dismissTapHint();
      return true;
    }

    this.runner.triggerEdgeBump(dir);
    this.audio.playEdgeBump();
    return false;
  }

  startGame() {
    this.audio.unlock();
    this.audio.stopBgm();
    this.state = 'starting';
    this.startTimer = 0;
    this.launchTriggered = false;
    this.targetLane = 0;
    this.playerX = 0;
    this.lateralVelocity = 0;
    this.speed = 0;
    this.elapsed = 0;
    this.distance = 0;
    this.worldDistance = 0;
    this.score = 0;
    this.maxSpeedKmh = toKmh(SPEED.BASE);
    this.lastMilestone = 0;
    this.dyingTimer = 0;
    this.hintTimer = HINT_DURATION;
    this.hintDismissed = false;
    this.shakeAmount = 0;
    this.camZOffset = HERO_CAM_Z_OFFSET;

    this.runner.reset(Math.PI);
    this.obstacles.reset();

    const startY = getRoadElevation(0);
    const startSlope = getRoadSlope(0);
    this.runner.setPosition(0, startY, startSlope);
    this.world.update(0.001, 0, 0, 0);

    // Snap camera immediately to s = 0 hero framing
    this.camY = startY + this.baseCamY - startSlope * 1.1;
    const lookAheadY = getRoadElevation(18);
    const tangentLookY = startY + 1.35 + startSlope * 11.5;
    this.camLookY = THREE.MathUtils.lerp(tangentLookY, lookAheadY + 1.2, 0.35);

    if (this.titleOverlay) this.titleOverlay.classList.add('hidden');
    if (this.gameoverOverlay) this.gameoverOverlay.classList.add('hidden');
    if (this.hud) this.hud.classList.remove('hidden');
    if (this.tapHint) this.tapHint.classList.add('hidden');
    if (this.newRecordBadge) this.newRecordBadge.classList.add('hidden');

    this._updateHud();
    this.audio.playStart();
  }

  _handleCrash() {
    this.audio.stopBgm();
    this.state = 'dying';
    this.dyingTimer = DYING_DURATION;
    this.shakeAmount = 0.65;
    this.runner.triggerCrash();
    this.audio.playCrash();
    this._triggerDamageFlash();
    this._dismissTapHint();

    this.finalScore = this.score;
    this.finalDistance = Math.floor(this.distance);
    this.finalTime = this.elapsed;
    this.isNewRecord = this.finalScore > this.bestScore;

    if (this.isNewRecord) {
      this.bestScore = this.finalScore;
      this._saveBestScore(this.bestScore);
      this._updateBestDisplays();
    }
  }

  _showGameOver() {
    this.state = 'gameover';
    if (this.finalScoreValue) {
      this.finalScoreValue.textContent = this.finalScore.toLocaleString('en-US');
    }
    if (this.finalDistanceValue) {
      this.finalDistanceValue.textContent = `${this.finalDistance.toLocaleString('en-US')} m`;
    }
    if (this.finalTimeValue) {
      this.finalTimeValue.textContent = `${this.finalTime.toFixed(1)} s`;
    }
    if (this.finalMaxSpeedValue) {
      this.finalMaxSpeedValue.textContent = `${this.maxSpeedKmh} km/h`;
    }
    if (this.finalBestValue) {
      this.finalBestValue.textContent = this.bestScore.toLocaleString('en-US');
    }
    if (this.newRecordBadge) {
      this.newRecordBadge.classList.toggle('hidden', !this.isNewRecord);
    }
    if (this.gameoverOverlay) {
      this.gameoverOverlay.classList.remove('hidden');
    }
  }

  _updateHud() {
    if (this.scoreValue) {
      this.scoreValue.textContent = this.score.toLocaleString('en-US');
    }
    const kmh = toKmh(this.speed);
    if (this.speedValue) {
      this.speedValue.textContent = String(kmh);
    }
    if (this.speedBarFill) {
      const ratio = THREE.MathUtils.clamp((this.speed - SPEED.BASE) / SPEED.MAX_ADD, 0, 1);
      this.speedBarFill.style.transform = `scaleX(${Math.max(0.06, ratio)})`;
    }
    if (this.timeValue) {
      this.timeValue.textContent = `${this.elapsed.toFixed(1)}s`;
    }
  }

  _updateCamera(dt) {
    let targetFov = this.baseFov;
    if (this.state === 'playing') {
      targetFov = this.baseFov + Math.min(14, Math.max(0, this.speed - SPEED.BASE) * 0.24);
    }
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 5));
      this.camera.updateProjectionMatrix();
    }

    const inHeroView =
      this.state === 'title' ||
      (this.state === 'starting' && this.startTimer < START_HOLD + START_TURN);
    const targetZOffset = inHeroView ? HERO_CAM_Z_OFFSET : 0;
    this.camZOffset = THREE.MathUtils.lerp(
      this.camZOffset,
      targetZOffset,
      1 - Math.exp(-8 * dt)
    );

    const playerY = getRoadElevation(this.worldDistance);
    const playerSlope = getRoadSlope(this.worldDistance);
    const targetCamY = playerY + this.baseCamY - playerSlope * 1.1;
    const lookAheadY = getRoadElevation(this.worldDistance + 18);
    const tangentLookY = playerY + 1.35 + playerSlope * 11.5;
    const targetLookY = THREE.MathUtils.lerp(tangentLookY, lookAheadY + 1.2, 0.35);

    const smooth = 1 - Math.exp(-12 * dt);
    this.camY = THREE.MathUtils.lerp(this.camY, targetCamY, smooth);
    this.camLookY = THREE.MathUtils.lerp(this.camLookY, targetLookY, smooth);

    const followX = this.playerX * 0.32;
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, followX, Math.min(1, dt * 9));
    this.camera.position.y = this.camY;
    this.camera.position.z = this.baseCamZ + this.camZOffset;

    if (this.shakeAmount > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmount;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeAmount * 0.7;
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.35);
    }

    const curveLeadX = this.currentCurveFrame ? this.currentCurveFrame.x(-26) * 0.38 : 0;
    const targetLookX = this.playerX * 0.25 + curveLeadX;
    this.camLookX = THREE.MathUtils.lerp(this.camLookX, targetLookX, 1 - Math.exp(-8 * dt));
    this.camera.lookAt(this.camLookX, this.camLookY, -18);

    const k0 = getRoadCurvature(this.worldDistance);
    const targetRoll =
      this.state === 'playing'
        ? THREE.MathUtils.clamp(-k0 * this.speed * 0.45, -0.055, 0.055)
        : 0;
    this.camRoll = THREE.MathUtils.lerp(this.camRoll, targetRoll, 1 - Math.exp(-6 * dt));
    this.camera.rotation.z = this.camRoll;
  }

  _loop(now) {
    this._rafId = window.requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastFrameTime) / 1000));
    this._lastFrameTime = now;

    if (this.state === 'title') {
      this.speed = 0;
      this.currentCurveFrame = createCurveFrame(this.worldDistance);
      this.runner.setPosition(
        0,
        getRoadElevation(this.worldDistance),
        getRoadSlope(this.worldDistance)
      );
      this.world.update(dt, 0, 0, this.worldDistance, this.currentCurveFrame);
      this.runner.update(dt, 0, 0, 'title');
    } else if (this.state === 'starting') {
      this.startTimer += dt;
      let startProgress;
      if (this.startTimer < START_HOLD) {
        this.speed = 0;
        startProgress = { phase: 'hold', turnT: 0, launchT: 0 };
      } else if (this.startTimer < START_HOLD + START_TURN) {
        const turnT = (this.startTimer - START_HOLD) / START_TURN;
        this.speed = 0;
        startProgress = { phase: 'turn', turnT, launchT: 0 };
      } else if (this.startTimer < START_TOTAL) {
        if (!this.launchTriggered) {
          this.launchTriggered = true;
          this.runner.emitLaunchBurst();
          this.audio.playLaunch();
        }
        const launchT = (this.startTimer - START_HOLD - START_TURN) / START_LAUNCH;
        this.speed = SPEED.BASE * (0.25 + 0.75 * launchT * launchT);
        this.worldDistance += this.speed * dt;
        startProgress = { phase: 'launch', turnT: 1, launchT };
      } else {
        this.state = 'playing';
        this.speed = SPEED.BASE;
        this.audio.startBgm(this.speed);
        this.hintTimer = HINT_DURATION;
        this.hintDismissed = false;
        if (this.tapHint) this.tapHint.classList.remove('hidden');
        startProgress = null;
      }

      this.currentCurveFrame = createCurveFrame(this.worldDistance);
      this.runner.setPosition(
        0,
        getRoadElevation(this.worldDistance),
        getRoadSlope(this.worldDistance)
      );
      this.world.update(dt, this.speed, 0, this.worldDistance, this.currentCurveFrame);
      if (startProgress) {
        this.runner.update(dt, this.speed, 0, 'starting', startProgress);
      } else {
        this.runner.update(dt, this.speed, 0, 'playing');
      }
      this._updateHud();
    } else if (this.state === 'playing') {
      this.elapsed += dt;
      this.speed = getSpeed(this.elapsed);
      this.audio.setBgmSpeed(this.speed);
      this.distance += this.speed * dt;
      this.worldDistance += this.speed * dt;
      this.score = Math.floor(this.distance * 10);

      const kmh = toKmh(this.speed);
      if (kmh > this.maxSpeedKmh) this.maxSpeedKmh = kmh;

      // 500m milestone audio + visual pulse
      const milestone = Math.floor(this.distance / 500);
      if (milestone > this.lastMilestone) {
        this.lastMilestone = milestone;
        this.audio.playMilestone();
        if (this.speedValue) {
          this.speedValue.classList.remove('milestone-pulse');
          void this.speedValue.offsetWidth;
          this.speedValue.classList.add('milestone-pulse');
        }
      }

      // Smooth exponential lane movement
      const targetX = this.targetLane * LANE_WIDTH;
      const prevX = this.playerX;
      this.playerX = THREE.MathUtils.lerp(
        this.playerX,
        targetX,
        1 - Math.exp(-PLAYER.LANE_LERP_RATE * dt)
      );
      if (Math.abs(this.playerX - targetX) < 0.004) {
        this.playerX = targetX;
      }
      this.lateralVelocity = (this.playerX - prevX) / dt;
      this.currentCurveFrame = createCurveFrame(this.worldDistance);
      this.runner.setPosition(
        this.playerX,
        getRoadElevation(this.worldDistance),
        getRoadSlope(this.worldDistance)
      );

      // Dismiss tap hint automatically after timeout
      if (!this.hintDismissed) {
        this.hintTimer -= dt;
        if (this.hintTimer <= 0) this._dismissTapHint();
      }

      this.world.update(dt, this.speed, this.playerX, this.worldDistance, this.currentCurveFrame);
      this.runner.update(dt, this.speed, this.lateralVelocity, 'playing');

      const { hit } = this.obstacles.update(
        dt,
        this.speed,
        this.elapsed,
        this.playerX,
        this.worldDistance,
        this.currentCurveFrame
      );
      if (hit) {
        this._handleCrash();
      }

      this._updateHud();
    } else if (this.state === 'dying') {
      // Stop forward motion at impact site and keep all pillars locked to terrain & curve
      this.currentCurveFrame = createCurveFrame(this.worldDistance);
      this.runner.setPosition(
        this.playerX,
        getRoadElevation(this.worldDistance),
        getRoadSlope(this.worldDistance)
      );
      this.world.update(dt, 0, this.playerX, this.worldDistance, this.currentCurveFrame);
      this.obstacles.syncToTerrain(dt, this.worldDistance, this.currentCurveFrame);
      this.runner.update(dt, 0, 0, 'dying');
      this.dyingTimer -= dt;
      if (this.dyingTimer <= 0) {
        this._showGameOver();
      }
    } else if (this.state === 'gameover') {
      this.currentCurveFrame = createCurveFrame(this.worldDistance);
      this.runner.setPosition(
        this.playerX,
        getRoadElevation(this.worldDistance),
        getRoadSlope(this.worldDistance)
      );
      this.world.update(dt, 0, this.playerX, this.worldDistance, this.currentCurveFrame);
      this.obstacles.syncToTerrain(dt, this.worldDistance, this.currentCurveFrame);
      this.runner.update(dt, 0, 0, 'gameover');
    }

    this._updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _exposeDebugHook() {
    const self = this;
    window.__RUNNER_GAME__ = {
      get state() {
        return self.state;
      },
      get lane() {
        return self.targetLane;
      },
      get playerX() {
        return self.playerX;
      },
      get facingYaw() {
        return self.runner.facingYaw;
      },
      get bgmActive() {
        return self.audio.isBgmActive();
      },
      get bgmPlaying() {
        return self.audio.isBgmPlaying();
      },
      get speed() {
        return self.speed;
      },
      get speedKmh() {
        return toKmh(self.speed);
      },
      get elapsed() {
        return self.elapsed;
      },
      get distance() {
        return self.distance;
      },
      get worldDistance() {
        return self.worldDistance;
      },
      get elevation() {
        return getRoadElevation(self.worldDistance);
      },
      get slope() {
        return getRoadSlope(self.worldDistance);
      },
      get curvature() {
        return getRoadCurvature(self.worldDistance);
      },
      get score() {
        return self.score;
      },
      get bestScore() {
        return self.bestScore;
      },
      get activeObstacles() {
        return self.obstacles.getActiveCount();
      },
      moveLane(delta) {
        return self.moveLane(delta);
      },
      spawnTestPillarInLane(lane, z = -12) {
        return Boolean(self.obstacles.spawnTestPillarInLane(lane, z, self.worldDistance));
      },
    };
  }
}
