import type { AquariumConfig, AudioSpectrumState } from '../types';
import { BackgroundRenderer } from './BackgroundRenderer';
import { BoidsSystem } from './BoidsSystem';
import { CreatureRenderer } from './CreatureRenderer';
import { ParticleSystem, type LureState } from './ParticleSystem';

export interface HudSnapshotText {
  timeText: string;
  subText: string;
}

export class AquariumEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private config: AquariumConfig;
  private bg = new BackgroundRenderer();
  private boids: BoidsSystem;
  private creatures = new CreatureRenderer();
  private particles = new ParticleSystem();

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTs = 0;
  private elapsed = 0;
  private paused = false;
  private hostPaused = false;
  private transparentMode = false;
  private rawBands: number[] = new Array(16).fill(0);
  private agcEnv = 0.25;
  private slowBass = 0;
  private kickCooldown = 0;
  private lastBeatTs = 0;
  private beatPhaseNudge = 0;
  private beatCounter = 0;
  private audioState: AudioSpectrumState = {
    active: false,
    bands: new Array(16).fill(0),
    peaks: new Array(16).fill(0),
    bass: 0,
    mid: 0,
    treble: 0,
    kick: 0,
    overall: 0,
    coherence: 0,
    beatPhase: 0,
    beatPeriod: 0.5,
    beatWave: 0.5,
    barPhase: 0,
    energy: 0,
    melodyWave: new Array(16).fill(0),
  };
  private mouse = { x: 0, y: 0, active: false };
  private lure: LureState = { x: 0, y: 0, active: false, intensity: 0 };
  private holdTimer: number | null = null;
  private pointerDownPos = { x: 0, y: 0 };
  private didHoldLure = false;
  private pointerActiveOnCanvas = false;
  private lastRippleTs = 0;
  private onInteract?: () => void;
  private onDragWindow?: () => void;
  private floatingDragEnabled = false;
  private didStartDrag = false;
  private fps = 60;
  private frameCounter = 0;
  private fpsWindowStart = 0;
  private feedCount = 0;
  private hardwareLoad = 0;

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: AquariumConfig,
    onInteract?: () => void,
    onFishEat?: () => void,
    onDragWindow?: () => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
    this.config = initialConfig;
    this.onInteract = onInteract;
    this.onDragWindow = onDragWindow;
    this.boids = new BoidsSystem(onFishEat);

    this.resize();
    this.boids.syncWithConfig(this.config);
    this.bindEvents();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.canvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      this.onInteract?.();
      this.pointerActiveOnCanvas = true;
      this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
      this.didHoldLure = false;
      this.didStartDrag = false;
      this.lure.x = ev.clientX;
      this.lure.y = ev.clientY;

      if (this.holdTimer !== null) window.clearTimeout(this.holdTimer);
      this.holdTimer = window.setTimeout(() => {
        this.didHoldLure = true;
        this.lure.active = true;
      }, 220);
    });

    this.canvas.addEventListener('pointermove', (ev) => {
      this.mouse.x = ev.clientX;
      this.mouse.y = ev.clientY;
      this.mouse.active = true;
      if (this.pointerActiveOnCanvas && this.floatingDragEnabled && !this.lure.active && !this.didStartDrag) {
        const dragDist = Math.hypot(
          ev.clientX - this.pointerDownPos.x,
          ev.clientY - this.pointerDownPos.y
        );
        if (dragDist >= 6) {
          this.didStartDrag = true;
          this.pointerActiveOnCanvas = false;
          if (this.holdTimer !== null) {
            window.clearTimeout(this.holdTimer);
            this.holdTimer = null;
          }
          this.onDragWindow?.();
          return;
        }
      }
      if (this.lure.active) {
        this.lure.x = ev.clientX;
        this.lure.y = ev.clientY;
      }

      const now = performance.now();
      if (this.config.mouseRipple && !this.lure.active && now - this.lastRippleTs > 130) {
        this.lastRippleTs = now;
        this.particles.addRipple(ev.clientX, ev.clientY, 26);
      }
    });

    const releasePointer = (ev: PointerEvent) => {
      if (!this.pointerActiveOnCanvas) return;
      this.pointerActiveOnCanvas = false;
      if (this.holdTimer !== null) {
        window.clearTimeout(this.holdTimer);
        this.holdTimer = null;
      }
      if (this.lure.active) {
        this.lure.active = false;
      } else if (!this.didHoldLure && ev.type === 'pointerup' && ev.button === 0) {
        const dist = Math.hypot(
          ev.clientX - this.pointerDownPos.x,
          ev.clientY - this.pointerDownPos.y
        );
        if (dist < 14) {
          if (this.config.clickToFeed) {
            this.particles.addFoodBurst(ev.clientX, ev.clientY);
            this.feedCount++;
          } else if (this.config.mouseRipple) {
            this.particles.addRipple(ev.clientX, ev.clientY, 45);
          }
        }
      }
    };

    window.addEventListener('pointerup', releasePointer);
    this.canvas.addEventListener('pointercancel', releasePointer);
    this.canvas.addEventListener('pointerleave', () => {
      this.mouse.active = false;
      this.lure.active = false;
      this.pointerActiveOnCanvas = false;
    });

    // Double-click "敲鱼缸" glass tap shockwave & playful scatter
    this.canvas.addEventListener('dblclick', (ev) => {
      this.onInteract?.();
      this.boids.startleAt(ev.clientX, ev.clientY, this.particles);
    });
  }

  private handleResize = (): void => {
    this.resize();
  };

  private handleVisibility = (): void => {
    this.paused = document.hidden;
    if (!this.paused) {
      this.lastTs = performance.now();
    }
  };

  resize(): void {
    const nextW = Math.max(240, window.innerWidth);
    const nextH = Math.max(80, window.innerHeight);
    const nextDpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.floor(nextW * nextDpr);
    const targetH = Math.floor(nextH * nextDpr);
    if (
      this.canvas.width === targetW &&
      this.canvas.height === targetH &&
      this.width === nextW &&
      this.height === nextH &&
      this.dpr === nextDpr
    ) {
      return;
    }

    this.width = nextW;
    this.height = nextH;
    this.dpr = nextDpr;

    this.canvas.width = targetW;
    this.canvas.height = targetH;
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.boids.resize(this.width, this.height);
    this.particles.resize(this.width, this.height);
    if (this.lastTs > 0) {
      this.renderFrame();
    }
  }

  private renderFrame(): void {
    const st = this.audioState;
    this.ctx.imageSmoothingEnabled = this.config.theme !== 'pixel';
    this.bg.renderBackground(
      this.ctx,
      this.width,
      this.height,
      this.elapsed,
      this.config,
      this.transparentMode,
      st
    );
    this.creatures.renderRare(this.ctx, this.boids.rare, this.elapsed, this.config);
    this.creatures.renderEntities(
      this.ctx,
      this.boids.entities,
      this.elapsed,
      this.config,
      st
    );
    this.particles.render(this.ctx, this.elapsed, this.config, this.lure, st);
    this.bg.renderPostEffects(this.ctx, this.width, this.height, this.config, this.transparentMode);
  }

  updateConfig(nextConfig: AquariumConfig): void {
    this.config = nextConfig;
    this.boids.syncWithConfig(this.config);
  }

  dropCenterFood(): void {
    this.particles.addFoodBurst(
      this.width * (0.35 + Math.random() * 0.3),
      this.height * 0.22
    );
    this.feedCount++;
  }

  setHardwareLoad(cpuPercent: number): void {
    this.hardwareLoad = Math.max(0, Math.min(100, cpuPercent));
  }

  setTransparentMode(on: boolean): void {
    this.transparentMode = on;
  }

  setFloatingDragEnabled(enabled: boolean): void {
    this.floatingDragEnabled = enabled;
  }

  handleNativeCursor(x: number, y: number, clickCode: number): void {
    if (x < 0 || y < 0) {
      this.mouse.active = false;
      return;
    }
    this.mouse.x = x;
    this.mouse.y = y;
    this.mouse.active = true;

    const now = performance.now();
    if (this.config.mouseRipple && now - this.lastRippleTs > 130) {
      this.lastRippleTs = now;
      this.particles.addRipple(x, y, 22);
    }

    if (clickCode === 1) {
      if (this.config.clickToFeed) {
        this.particles.addFoodBurst(x, y);
        this.feedCount++;
      } else if (this.config.mouseRipple) {
        this.particles.addRipple(x, y, 36);
      }
    } else if (clickCode === 2) {
      this.boids.startleAt(x, y, this.particles);
    }
  }

  setHostPaused(paused: boolean): void {
    this.hostPaused = paused;
    if (!paused) {
      this.lastTs = performance.now();
    }
  }

  setAudioLevel(level0to1000: number): void {
    const v = Math.max(0, Math.min(1, level0to1000 / 1000));
    for (let i = 0; i < 16; i++) this.rawBands[i] = v;
  }

  setAudioFft(bands0to255: number[]): void {
    for (let i = 0; i < 16; i++) {
      this.rawBands[i] = Math.max(0, Math.min(1, (bands0to255[i] ?? 0) / 255));
    }
  }

  getStats(): { fps: number; creatures: number; feeds: number } {
    return {
      fps: this.fps,
      creatures: this.boids.entities.length,
      feeds: this.feedCount,
    };
  }

  exportWallpaperDataUrl(hudText: HudSnapshotText): string {
    const out = document.createElement('canvas');
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const octx = out.getContext('2d')!;
    octx.drawImage(this.canvas, 0, 0);

    octx.save();
    octx.scale(this.dpr, this.dpr);

    // Optional CRT scanline bake
    if (this.config.crtScanlines) {
      octx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      for (let y = 2; y < this.height; y += 4) {
        octx.fillRect(0, y, this.width, 2);
      }
    }

    // Clock & subtitle bake
    if (this.config.clockEnabled) {
      const fontSize = Math.min(84, Math.max(46, this.width * 0.06));
      let cx = 48;
      let cy = 40;
      let align: CanvasTextAlign = 'left';

      if (this.config.clockPosition === 'top-center') {
        cx = this.width / 2;
        cy = 36;
        align = 'center';
      } else if (this.config.clockPosition === 'center') {
        cx = this.width / 2;
        cy = this.height * 0.4;
        align = 'center';
      }

      octx.textAlign = align;
      octx.textBaseline = 'top';
      octx.font =
        this.config.theme === 'pixel'
          ? `700 ${fontSize}px Consolas, monospace`
          : `200 ${fontSize}px -apple-system, "Segoe UI", sans-serif`;
      octx.fillStyle =
        this.config.theme === 'cyber-neon'
          ? 'rgba(168, 248, 255, 0.94)'
          : this.config.theme === 'ink-koi'
            ? 'rgba(24, 32, 36, 0.9)'
            : 'rgba(242, 250, 255, 0.92)';
      octx.fillText(hudText.timeText, cx, cy);

      if (hudText.subText && this.config.subtitleMode !== 'none') {
        octx.font = '14px -apple-system, "PingFang SC", sans-serif';
        octx.fillStyle = 'rgba(208, 234, 248, 0.8)';
        octx.fillText(hudText.subText, cx, cy + fontSize + 8);
      }
    }

    // Glowing sign bake
    if (this.config.signEnabled && this.config.signText.trim()) {
      const text = this.config.signText.trim();
      octx.font =
        this.config.signStyle === 'pixel'
          ? '600 18px Consolas, monospace'
          : '600 18px -apple-system, "PingFang SC", sans-serif';
      const tw = octx.measureText(text).width;
      const bw = tw + 40;
      const bh = 38;
      const by = this.height - 28 - bh;
      let bx = (this.width - bw) / 2;
      if (this.config.signPosition === 'bottom-left') bx = 36;
      else if (this.config.signPosition === 'bottom-right') bx = this.width - 36 - bw;

      octx.fillStyle = 'rgba(6, 14, 28, 0.62)';
      octx.strokeStyle = this.config.signColor;
      octx.lineWidth = this.config.signStyle === 'minimal' ? 1 : 2;
      octx.beginPath();
      octx.roundRect(bx, by, bw, bh, this.config.signStyle === 'pixel' ? 4 : 10);
      octx.fill();
      octx.stroke();

      octx.fillStyle = this.config.signColor;
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillText(text, bx + bw / 2, by + bh / 2);
    }

    octx.restore();
    return out.toDataURL('image/png');
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastTs = performance.now();
    this.fpsWindowStart = this.lastTs;
    const tick = (ts: number) => {
      this.rafId = requestAnimationFrame(tick);
      if (this.paused || this.hostPaused) return;

      this.frameCounter++;
      if (ts - this.fpsWindowStart >= 500) {
        this.fps = Math.round((this.frameCounter * 1000) / (ts - this.fpsWindowStart));
        this.frameCounter = 0;
        this.fpsWindowStart = ts;
      }

      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.elapsed += dt;

      // 16-band FFT AGC + Tempo Beat PLL + WMP Ocean Mist fluid smoother
      let maxRaw = 0;
      if (this.config.audioReactive) {
        for (let i = 0; i < 16; i++) {
          if (this.rawBands[i] > maxRaw) maxRaw = this.rawBands[i];
        }
      }
      if (maxRaw > this.agcEnv) {
        this.agcEnv += (maxRaw - this.agcEnv) * Math.min(1, dt * 8);
      } else {
        this.agcEnv = Math.max(0.14, this.agcEnv * (1 - dt * 0.22));
      }

      const st = this.audioState;
      let energySum = 0;
      let rawBassSum = 0;
      for (let i = 0; i < 16; i++) {
        const target = this.config.audioReactive && maxRaw > 0.015
          ? Math.min(1, this.rawBands[i] / this.agcEnv)
          : 0;
        const rate = target > st.bands[i] ? 10 : 3.5;
        st.bands[i] += (target - st.bands[i]) * Math.min(1, dt * rate);
        if (st.bands[i] < 0.004) st.bands[i] = 0;
        if (st.bands[i] >= st.peaks[i]) {
          st.peaks[i] = st.bands[i];
        } else {
          st.peaks[i] = Math.max(0, st.peaks[i] - dt * 0.42);
        }
        energySum += st.bands[i];
        if (i < 3) rawBassSum += target;
      }

      const rawBass = rawBassSum / 3;
      st.bass = (st.bands[0] + st.bands[1] + st.bands[2]) / 3;
      st.mid =
        (st.bands[3] + st.bands[4] + st.bands[5] + st.bands[6] + st.bands[7] + st.bands[8] + st.bands[9]) /
        7;
      st.treble =
        (st.bands[10] + st.bands[11] + st.bands[12] + st.bands[13] + st.bands[14] + st.bands[15]) / 6;
      st.overall = energySum / 16;
      st.energy += (st.overall - st.energy) * Math.min(1, dt * 1.4);

      const isPlaying = this.config.audioReactive && st.overall > 0.015;
      if (isPlaying) {
        st.coherence = Math.min(1, st.coherence + dt * 0.58);
      } else {
        st.coherence = Math.max(0, st.coherence - dt * 0.38);
      }
      st.active = this.config.audioReactive && st.coherence > 0.01;

      this.kickCooldown = Math.max(0, this.kickCooldown - dt);
      if (
        this.config.audioReactive &&
        rawBass > 0.24 &&
        rawBass - this.slowBass > 0.14 &&
        this.kickCooldown <= 0
      ) {
        this.kickCooldown = 0.28;
        st.kick = Math.min(1, (rawBass - this.slowBass) * 2.0 + 0.35);
        const ioi = this.elapsed - this.lastBeatTs;
        this.lastBeatTs = this.elapsed;
        if (ioi >= 0.34 && ioi <= 0.95) {
          st.beatPeriod += (ioi - st.beatPeriod) * 0.18;
        } else if (ioi > 0.95 && ioi <= 1.85) {
          st.beatPeriod += (ioi * 0.5 - st.beatPeriod) * 0.12;
        }
        st.beatPeriod = Math.max(0.34, Math.min(0.95, st.beatPeriod));
        const phaseErr = Math.atan2(-Math.sin(st.beatPhase), Math.cos(st.beatPhase));
        this.beatPhaseNudge = Math.max(-1.2, Math.min(1.2, this.beatPhaseNudge + phaseErr * 0.28));
      } else {
        st.kick = Math.max(0, st.kick - dt * 2.5);
      }
      this.slowBass += (rawBass - this.slowBass) * Math.min(1, dt * 3.2);

      // Strictly monotonic beat phase integration (zero phase-jump jitter)
      const omega = (Math.PI * 2) / st.beatPeriod;
      const nudgeStep = this.beatPhaseNudge * Math.min(1, dt * 3.5);
      this.beatPhaseNudge -= nudgeStep;
      const dPhase = Math.max(
        omega * dt * 0.55,
        omega * dt + Math.max(-0.35 * omega * dt, Math.min(0.45 * omega * dt, nudgeStep))
      );
      const prevBeatIndex = Math.floor(st.beatPhase / (Math.PI * 2));
      st.beatPhase += dPhase;
      const curBeatIndex = Math.floor(st.beatPhase / (Math.PI * 2));
      if (curBeatIndex > prevBeatIndex && st.coherence > 0.35) {
        this.particles.spawnRhythmBubbles(this.width, this.height, ++this.beatCounter);
      }
      st.beatWave = 0.5 + 0.5 * Math.cos(st.beatPhase);
      st.barPhase = st.beatPhase * 0.25;

      // WMP Ocean Mist spatially + temporally smoothed melody wave
      for (let i = 0; i < 16; i++) {
        const bPrev = st.bands[Math.max(0, i - 1)];
        const bCurr = st.bands[i];
        const bNext = st.bands[Math.min(15, i + 1)];
        const avg = 0.25 * bPrev + 0.5 * bCurr + 0.25 * bNext;
        st.melodyWave[i] += (avg - st.melodyWave[i]) * Math.min(1, dt * 4.2);
      }

      const cssPulse = st.active ? st.coherence * st.beatWave * (0.3 + st.energy * 0.55) : 0;
      document.documentElement.style.setProperty('--audio-pulse', cssPulse.toFixed(3));

      // Smooth lure intensity ramp
      if (this.lure.active) {
        this.lure.intensity = Math.min(1, this.lure.intensity + dt * 5);
      } else {
        this.lure.intensity = Math.max(0, this.lure.intensity - dt * 4);
      }

      this.particles.update(
        dt,
        this.elapsed,
        this.config,
        this.config.hardwareLink ? this.hardwareLoad : 0,
        st
      );
      this.boids.update(
        dt,
        this.elapsed,
        this.config,
        this.particles,
        this.mouse,
        this.lure,
        st
      );
      this.bg.update(dt, this.config, st);
      this.renderFrame();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibility);
  }
}
