import { STORAGE_KEYS } from './config.js';

const BGM_CHORDS = [
  { root: 73.42, arp: [293.66, 349.23, 440.0, 587.33] }, // Dm
  { root: 58.27, arp: [233.08, 293.66, 349.23, 466.16] }, // Bb
  { root: 65.41, arp: [261.63, 329.63, 392.0, 523.25] }, // C
  { root: 55.0, arp: [220.0, 261.63, 329.63, 440.0] }, // Am
];

const BGM_LEAD_PHRASES = [
  [
    [587.33, 0, 0, 523.25, 0, 440.0, 0, 523.25, 587.33, 0, 698.46, 0, 659.25, 0, 587.33, 0],
    [466.16, 0, 0, 440.0, 0, 349.23, 0, 440.0, 466.16, 0, 587.33, 0, 523.25, 0, 466.16, 0],
    [523.25, 0, 0, 587.33, 0, 659.25, 0, 587.33, 523.25, 0, 392.0, 0, 440.0, 0, 523.25, 0],
    [440.0, 0, 0, 523.25, 0, 659.25, 0, 523.25, 440.0, 0, 392.0, 0, 329.63, 0, 440.0, 0],
  ],
  [
    [880.0, 0, 698.46, 0, 659.25, 0, 587.33, 0, 698.46, 0, 880.0, 0, 783.99, 0, 698.46, 0],
    [783.99, 0, 587.33, 0, 698.46, 0, 587.33, 0, 466.16, 0, 587.33, 0, 698.46, 0, 659.25, 0],
    [783.99, 0, 659.25, 0, 523.25, 0, 659.25, 0, 783.99, 0, 1046.5, 0, 880.0, 0, 783.99, 0],
    [880.0, 0, 783.99, 0, 659.25, 0, 587.33, 0, 659.25, 0, 523.25, 0, 440.0, 0, 523.25, 0],
  ],
];

const BGM_MASTER_GAIN = 0.48;
const MASTER_GAIN = 2.0;
const BGM_LOOKAHEAD_SEC = 0.12;
const BGM_INTERVAL_MS = 25;

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.muted = this._loadMuted();

    // BGM sequencer state
    this.bgmActive = false;
    this.bgmBus = null;
    this.bgmTimer = null;
    this.bgmNextTime = 0;
    this.bgmStep = 0;
    this.bgmBpm = 132;
    this.bgmEnergy = 0;
    this.onBgmStateChange = null;
  }

  _loadMuted() {
    try {
      return window.localStorage.getItem(STORAGE_KEYS.MUTED) === '1';
    } catch {
      return false;
    }
  }

  _saveMuted() {
    try {
      window.localStorage.setItem(STORAGE_KEYS.MUTED, this.muted ? '1' : '0');
    } catch {
      // Ignore storage errors (private mode, quotas)
    }
  }

  _notifyBgmState() {
    if (typeof this.onBgmStateChange === 'function') {
      this.onBgmStateChange(this.isBgmPlaying());
    }
  }

  isMuted() {
    return this.muted;
  }

  isBgmActive() {
    return this.bgmActive;
  }

  isBgmPlaying() {
    return Boolean(this.bgmActive && !this.muted && this.bgmTimer !== null);
  }

  toggleMute() {
    this.muted = !this.muted;
    this._saveMuted();
    if (this.muted) {
      this._stopBgmScheduler(0.03);
    } else {
      this.unlock();
      if (this.bgmActive && this.ctx && this.ctx.state === 'running') {
        this._startBgmScheduler();
      }
      this.playLaneShift(1, 0.5);
    }
    this._notifyBgmState();
    return this.muted;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this._createMasterChain();
        this._createNoiseBuffer();
      } catch {
        this.ctx = null;
        return;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => {
          if (this.bgmActive && !this.muted && this.bgmTimer === null) {
            this._startBgmScheduler();
            this._notifyBgmState();
          }
        })
        .catch(() => {});
    }
  }

  _createMasterChain() {
    if (!this.ctx) return;
    const master = this.ctx.createGain();
    master.gain.value = MASTER_GAIN;
    if (typeof this.ctx.createDynamicsCompressor === 'function') {
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -8;
      comp.knee.value = 12;
      comp.ratio.value = 8;
      comp.attack.value = 0.005;
      comp.release.value = 0.12;
      master.connect(comp);
      comp.connect(this.ctx.destination);
      this.compressor = comp;
    } else {
      master.connect(this.ctx.destination);
      this.compressor = null;
    }
    this.masterGain = master;
  }

  _out() {
    return this.masterGain || (this.ctx ? this.ctx.destination : null);
  }

  _createNoiseBuffer() {
    if (!this.ctx) return;
    const duration = 0.45;
    const length = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  _ready() {
    return !this.muted && this.ctx && this.ctx.state === 'running';
  }

  setBgmSpeed(speed) {
    const excess = Math.max(0, speed - 22);
    this.bgmBpm = 132 + Math.min(22, excess * 0.35);
    this.bgmEnergy = Math.min(1, excess / 55);
  }

  startBgm(speed = 22) {
    this.bgmActive = true;
    this.bgmStep = 0;
    this.setBgmSpeed(speed);

    if (!this.muted) {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') {
        this._startBgmScheduler();
      }
    }
    this._notifyBgmState();
  }

  stopBgm() {
    this.bgmActive = false;
    this._stopBgmScheduler(0.03);
    this._notifyBgmState();
  }

  setTabHidden(hidden) {
    if (hidden) {
      this._stopBgmScheduler(0.03);
    } else if (this.bgmActive && !this.muted) {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running' && this.bgmTimer === null) {
        this._startBgmScheduler();
      }
    }
    this._notifyBgmState();
  }

  _startBgmScheduler() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this._stopBgmScheduler(0.015);

    const bus = this.ctx.createGain();
    const now = this.ctx.currentTime;
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.exponentialRampToValueAtTime(BGM_MASTER_GAIN, now + 0.04);
    bus.connect(this._out());
    this.bgmBus = bus;
    this.bgmNextTime = now + 0.02;

    this._scheduleBgmNotes();
    this.bgmTimer = window.setInterval(() => this._scheduleBgmNotes(), BGM_INTERVAL_MS);
  }

  _stopBgmScheduler(fadeSec = 0.03) {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }

    if (this.bgmBus && this.ctx) {
      const oldBus = this.bgmBus;
      this.bgmBus = null;
      const now = this.ctx.currentTime;
      try {
        if (typeof oldBus.gain.cancelScheduledValues === 'function') {
          oldBus.gain.cancelScheduledValues(now);
        }
        oldBus.gain.setValueAtTime(Math.max(0.0001, oldBus.gain.value || BGM_MASTER_GAIN), now);
        oldBus.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      } catch {
        // Ignore automation edge errors
      }
      window.setTimeout(() => {
        try {
          oldBus.disconnect();
        } catch {
          // Ignore disconnect errors
        }
      }, 60);
    }
  }

  _scheduleBgmNotes() {
    if (!this.bgmActive || this.muted || !this.bgmBus || !this.ctx) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (this.bgmNextTime < now - 0.2) {
      this.bgmNextTime = now + 0.02;
    }

    while (this.bgmNextTime < now + BGM_LOOKAHEAD_SEC) {
      const stepDuration = 60 / this.bgmBpm / 4;
      this._triggerBgmStep(this.bgmStep, this.bgmNextTime, stepDuration);
      this.bgmNextTime += stepDuration;
      this.bgmStep = (this.bgmStep + 1) % 128;
    }
  }

  _triggerBgmStep(step, t, stepDur) {
    const bus = this.bgmBus;
    if (!bus || !this.ctx) return;

    const bar = Math.floor((step % 64) / 16);
    const stepInBar = step % 16;
    const phrase = Math.floor((step % 128) / 64);
    const chord = BGM_CHORDS[bar];

    // Kick on every quarter beat
    if (stepInBar % 4 === 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.1);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.55, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(g);
      g.connect(bus);
      osc.start(t);
      osc.stop(t + 0.12);
    }

    // Snare on beats 2 and 4
    if (stepInBar === 4 || stepInBar === 12) {
      if (this.noiseBuffer) {
        const n = this.ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1800, t);
        bp.Q.value = 0.9;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.0001, t);
        ng.gain.exponentialRampToValueAtTime(0.24, t + 0.005);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
        n.connect(bp);
        bp.connect(ng);
        ng.connect(bus);
        n.start(t);
        n.stop(t + 0.11);
      }

      const snap = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(185, t);
      snap.frequency.exponentialRampToValueAtTime(110, t + 0.055);
      sg.gain.setValueAtTime(0.0001, t);
      sg.gain.exponentialRampToValueAtTime(0.18, t + 0.004);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      snap.connect(sg);
      sg.connect(bus);
      snap.start(t);
      snap.stop(t + 0.065);
    }

    // Hi-hats (brighter offbeats)
    if (this.noiseBuffer && stepInBar % 2 === 0) {
      const isOffbeat = stepInBar % 4 === 2;
      const hat = this.ctx.createBufferSource();
      hat.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(7500, t);
      const hg = this.ctx.createGain();
      const dur = isOffbeat ? 0.045 : 0.025;
      hg.gain.setValueAtTime(0.0001, t);
      hg.gain.exponentialRampToValueAtTime(isOffbeat ? 0.11 : 0.055, t + 0.003);
      hg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      hat.connect(hp);
      hp.connect(hg);
      hg.connect(bus);
      hat.start(t);
      hat.stop(t + dur + 0.005);
    }

    // Rolling 16th synthwave bass with octave bounce
    const bassFreq = stepInBar % 4 === 2 ? chord.root * 2 : chord.root;
    const bassOsc = this.ctx.createOscillator();
    const bassFilter = this.ctx.createBiquadFilter();
    const bassGain = this.ctx.createGain();
    bassOsc.type = 'sawtooth';
    bassOsc.frequency.setValueAtTime(bassFreq, t);
    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(420 + this.bgmEnergy * 520, t);
    bassFilter.Q.value = 2.6;
    const bassDur = stepDur * 0.88;
    bassGain.gain.setValueAtTime(0.0001, t);
    bassGain.gain.exponentialRampToValueAtTime(0.22, t + 0.008);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, t + bassDur);
    bassOsc.connect(bassFilter);
    bassFilter.connect(bassGain);
    bassGain.connect(bus);
    bassOsc.start(t);
    bassOsc.stop(t + bassDur + 0.01);

    // Cyber arpeggio pluck
    const arpFreq = chord.arp[stepInBar % chord.arp.length];
    const arpOsc = this.ctx.createOscillator();
    const arpFilter = this.ctx.createBiquadFilter();
    const arpGain = this.ctx.createGain();
    arpOsc.type = 'triangle';
    arpOsc.frequency.setValueAtTime(arpFreq, t);
    arpFilter.type = 'lowpass';
    arpFilter.frequency.setValueAtTime(2400 + this.bgmEnergy * 600, t);
    const arpDur = Math.min(0.09, stepDur * 0.85);
    arpGain.gain.setValueAtTime(0.0001, t);
    arpGain.gain.exponentialRampToValueAtTime(0.11, t + 0.006);
    arpGain.gain.exponentialRampToValueAtTime(0.0001, t + arpDur);
    arpOsc.connect(arpFilter);
    arpFilter.connect(arpGain);
    arpGain.connect(bus);
    arpOsc.start(t);
    arpOsc.stop(t + arpDur + 0.01);

    // Lead synth motif
    const leadFreq = BGM_LEAD_PHRASES[phrase][bar][stepInBar];
    if (leadFreq > 0) {
      const lead1 = this.ctx.createOscillator();
      const lead2 = this.ctx.createOscillator();
      const leadFilter = this.ctx.createBiquadFilter();
      const leadGain = this.ctx.createGain();
      lead1.type = 'triangle';
      lead2.type = 'square';
      lead1.frequency.setValueAtTime(leadFreq, t);
      lead2.frequency.setValueAtTime(leadFreq * 1.004, t);
      leadFilter.type = 'lowpass';
      leadFilter.frequency.setValueAtTime(2800, t);
      const leadDur = Math.min(0.26, stepDur * 1.85);
      leadGain.gain.setValueAtTime(0.0001, t);
      leadGain.gain.exponentialRampToValueAtTime(0.075, t + 0.01);
      leadGain.gain.exponentialRampToValueAtTime(0.0001, t + leadDur);
      const lead2Trim = this.ctx.createGain();
      lead2Trim.gain.value = 0.35;
      lead1.connect(leadFilter);
      lead2.connect(lead2Trim);
      lead2Trim.connect(leadFilter);
      leadFilter.connect(leadGain);
      leadGain.connect(bus);
      lead1.start(t);
      lead2.start(t);
      lead1.stop(t + leadDur + 0.015);
      lead2.stop(t + leadDur + 0.015);
    }
  }

  playLaneShift(dir = 1, gainScale = 1) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const startFreq = dir < 0 ? 420 : 480;
    const endFreq = dir < 0 ? 560 : 640;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(startFreq, now);
    osc1.frequency.exponentialRampToValueAtTime(endFreq, now + 0.07);
    osc2.frequency.setValueAtTime(startFreq * 1.5, now);
    osc2.frequency.exponentialRampToValueAtTime(endFreq * 1.5, now + 0.07);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08 * gainScale, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this._out());

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.08);
    osc2.stop(now + 0.08);
  }

  playEdgeBump() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.055);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.058);

    osc.connect(gain);
    gain.connect(this._out());
    osc.start(now);
    osc.stop(now + 0.062);
  }

  playStart() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.085, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      osc.connect(gain);
      gain.connect(this._out());
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  playLaunch() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(260, now);
    osc1.frequency.exponentialRampToValueAtTime(780, now + 0.15);
    osc2.frequency.setValueAtTime(130, now);
    osc2.frequency.exponentialRampToValueAtTime(390, now + 0.15);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.15);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.095, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.165);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this._out());
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.175);
    osc2.stop(now + 0.175);
  }

  playMilestone() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [880, 1318.51]; // A5, E6
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.065, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(gain);
      gain.connect(this._out());
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playCrash() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Low sub-bass drop
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(165, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.34);

    const subFilter = this.ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(520, now);
    subFilter.frequency.exponentialRampToValueAtTime(90, now + 0.34);

    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.22, now + 0.012);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(this._out());
    sub.start(now);
    sub.stop(now + 0.38);

    // Band-passed shatter noise
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1250, now);
      filter.frequency.exponentialRampToValueAtTime(360, now + 0.28);
      filter.Q.value = 0.85;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, now);
      nGain.gain.exponentialRampToValueAtTime(0.18, now + 0.01);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this._out());
      noise.start(now);
      noise.stop(now + 0.35);
    }
  }
}
