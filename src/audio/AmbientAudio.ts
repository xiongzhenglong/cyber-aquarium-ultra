import type { AudioScene } from '../types';

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];

export class AmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private bedGain: GainNode | null = null;
  private accentTimer: number | null = null;
  private enabled = false;
  private volume = 0.35;
  private scene: AudioScene = 'deep-bubbles';
  private lastEatChimeTs = 0;

  setState(enabled: boolean, volume: number, scene: AudioScene): void {
    const sceneChanged = this.scene !== scene;
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
    this.scene = scene;

    if (enabled) {
      this.ensureContext();
      this.resume();
      this.applySceneFilter();
      this.updateGain();
      if (sceneChanged || this.accentTimer === null) {
        this.stopAccentLoop();
        this.startAccentLoop();
      }
    } else {
      this.updateGain();
      this.stopAccentLoop();
    }
  }

  unlock(): void {
    if (!this.enabled) return;
    this.ensureContext();
    this.resume();
    this.applySceneFilter();
    this.updateGain();
  }

  playEatChime(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return;
    }
    const nowMs = performance.now();
    if (nowMs - this.lastEatChimeTs < 240) return; // rate-limit chimes during feeding frenzy
    this.lastEatChimeTs = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const freq = PENTATONIC_HZ[Math.floor(Math.random() * PENTATONIC_HZ.length)] * 2;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.92, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.04);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Synthesize soft brown-noise base (zero audio files needed)
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.022 * white) / 1.022;
      data[i] = lastOut * 2.8;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 260;
    this.lowpass = lowpass;

    const bedGain = ctx.createGain();
    bedGain.gain.value = 0.32;
    this.bedGain = bedGain;

    noise.connect(lowpass);
    lowpass.connect(bedGain);
    bedGain.connect(master);
    noise.start();
  }

  private applySceneFilter(): void {
    if (!this.ctx || !this.lowpass || !this.bedGain) return;
    const now = this.ctx.currentTime;
    if (this.scene === 'rain-surface') {
      this.lowpass.frequency.setTargetAtTime(1150, now, 0.25);
      this.bedGain.gain.setTargetAtTime(0.24, now, 0.25);
    } else if (this.scene === 'ethereal-tide') {
      this.lowpass.frequency.setTargetAtTime(420, now, 0.25);
      this.bedGain.gain.setTargetAtTime(0.26, now, 0.25);
    } else {
      this.lowpass.frequency.setTargetAtTime(240, now, 0.25);
      this.bedGain.gain.setTargetAtTime(0.34, now, 0.25);
    }
  }

  private resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private updateGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.enabled ? this.volume * 0.48 : 0;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.2);
  }

  private startAccentLoop(): void {
    if (this.accentTimer !== null) return;
    const scheduleNext = () => {
      if (!this.enabled) return;
      if (this.scene === 'deep-bubbles') {
        this.playBubblePop();
        this.accentTimer = window.setTimeout(scheduleNext, 450 + Math.random() * 1300);
      } else if (this.scene === 'rain-surface') {
        this.playRainDrop();
        this.accentTimer = window.setTimeout(scheduleNext, 180 + Math.random() * 520);
      } else {
        this.playEtherealPad();
        this.accentTimer = window.setTimeout(scheduleNext, 2600 + Math.random() * 2400);
      }
    };
    this.accentTimer = window.setTimeout(scheduleNext, 350);
  }

  private stopAccentLoop(): void {
    if (this.accentTimer !== null) {
      window.clearTimeout(this.accentTimer);
      this.accentTimer = null;
    }
  }

  private playBubblePop(): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const baseFreq = 320 + Math.random() * 440;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.9, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private playRainDrop(): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const freq = 750 + Math.random() * 950;

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.68, now + 0.06);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private playEtherealPad(): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freq = PENTATONIC_HZ[Math.floor(Math.random() * PENTATONIC_HZ.length)];
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 3.5);
  }
}
