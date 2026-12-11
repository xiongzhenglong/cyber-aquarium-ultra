import type { AquariumConfig } from '../types';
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
  private mouse = { x: 0, y: 0, active: false };
  private lure: LureState = { x: 0, y: 0, active: false, intensity: 0 };
  private holdTimer: number | null = null;
  private pointerDownPos = { x: 0, y: 0 };
  private didHoldLure = false;
  private pointerActiveOnCanvas = false;
  private lastRippleTs = 0;
  private onInteract?: () => void;
  private fps = 60;
  private frameCounter = 0;
  private fpsWindowStart = 0;
  private feedCount = 0;
  private hardwareLoad = 0;

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: AquariumConfig,
    onInteract?: () => void,
    onFishEat?: () => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
    this.config = initialConfig;
    this.onInteract = onInteract;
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
    this.width = Math.max(320, window.innerWidth);
    this.height = Math.max(240, window.innerHeight);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.boids.resize(this.width, this.height);
    this.particles.resize(this.width, this.height);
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
      if (this.paused) return;

      this.frameCounter++;
      if (ts - this.fpsWindowStart >= 500) {
        this.fps = Math.round((this.frameCounter * 1000) / (ts - this.fpsWindowStart));
        this.frameCounter = 0;
        this.fpsWindowStart = ts;
      }

      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.elapsed += dt;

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
        this.config.hardwareLink ? this.hardwareLoad : 0
      );
      this.boids.update(
        dt,
        this.elapsed,
        this.config,
        this.particles,
        this.mouse,
        this.lure
      );

      this.ctx.imageSmoothingEnabled = this.config.theme !== 'pixel';
      this.bg.renderBackground(this.ctx, this.width, this.height, this.elapsed, this.config);
      this.creatures.renderRare(this.ctx, this.boids.rare, this.elapsed, this.config);
      this.creatures.renderEntities(this.ctx, this.boids.entities, this.elapsed, this.config);
      this.particles.render(this.ctx, this.elapsed, this.config, this.lure);
      this.bg.renderPostEffects(this.ctx, this.width, this.height, this.config);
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
