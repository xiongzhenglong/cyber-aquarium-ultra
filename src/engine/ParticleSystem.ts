import type { AquariumConfig, AudioSpectrumState } from '../types';
import { resolveWaterPalette } from '../config/themes';

export interface Bubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  wobblePhase: number;
  wobbleAmp: number;
  alpha: number;
}

export interface Plankton {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  curPhase: number;
  useAccent: boolean;
}

export interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
  shock?: boolean;
}

export interface FoodPellet {
  id: number;
  x: number;
  y: number;
  vy: number;
  vx: number;
  eaten: boolean;
  age: number;
}

export interface FloatingFeedback {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  kind: 'heart' | 'bubble';
  color: string;
}

export interface LureState {
  x: number;
  y: number;
  active: boolean;
  intensity: number;
}

export class ParticleSystem {
  bubbles: Bubble[] = [];
  plankton: Plankton[] = [];
  ripples: Ripple[] = [];
  foods: FoodPellet[] = [];
  feedbacks: FloatingFeedback[] = [];
  private nextFoodId = 1;
  private width = 1280;
  private height = 720;

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  private syncCounts(config: AquariumConfig): void {
    const targetBubbles = Math.round(config.bubbleDensity * 65);
    const targetPlankton = Math.round(config.planktonDensity * 90);

    while (this.bubbles.length < targetBubbles) {
      this.bubbles.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 1.5 + Math.random() * 4.5,
        vy: 22 + Math.random() * 38,
        wobblePhase: Math.random() * Math.PI * 2,
        wobbleAmp: 0.3 + Math.random() * 0.9,
        alpha: 0.25 + Math.random() * 0.45,
      });
    }
    if (this.bubbles.length > targetBubbles) {
      this.bubbles.length = targetBubbles;
    }

    while (this.plankton.length < targetPlankton) {
      const useAccent = Math.random() > 0.35;
      const phase = Math.random() * Math.PI * 2;
      this.plankton.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 0.8 + Math.random() * 2.0,
        vx: (Math.random() - 0.5) * 10,
        vy: -4 + Math.random() * 8,
        phase,
        curPhase: phase,
        useAccent,
      });
    }
    if (this.plankton.length > targetPlankton) {
      this.plankton.length = targetPlankton;
    }
  }

  addFoodBurst(x: number, y: number): void {
    const count = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      this.foods.push({
        id: this.nextFoodId++,
        x: x + (Math.random() - 0.5) * 28,
        y: y + (Math.random() - 0.5) * 14,
        vx: (Math.random() - 0.5) * 16,
        vy: 28 + Math.random() * 20,
        eaten: false,
        age: 0,
      });
    }
    if (this.foods.length > 48) {
      this.foods.splice(0, this.foods.length - 48);
    }
    this.addRipple(x, y, 42);
  }

  addRipple(x: number, y: number, maxR = 32, shock = false): void {
    if (this.ripples.length > 28) {
      this.ripples.shift();
    }
    this.ripples.push({
      x,
      y,
      r: 4,
      maxR,
      alpha: shock ? 0.85 : 0.55,
      shock,
    });
  }

  addShockwave(x: number, y: number): void {
    this.addRipple(x, y, 96, true);
    this.addRipple(x, y, 60, true);
    for (let i = 0; i < 6; i++) {
      this.spawnBubbleAt(
        x + (Math.random() - 0.5) * 34,
        y + (Math.random() - 0.5) * 24,
        2 + Math.random() * 3
      );
    }
  }

  addFeedback(x: number, y: number, kind: 'heart' | 'bubble', color: string): void {
    this.feedbacks.push({
      x,
      y,
      vy: -26 - Math.random() * 14,
      life: 0,
      maxLife: 1.25,
      kind,
      color,
    });
  }

  spawnBubbleAt(x: number, y: number, r = 2.5): void {
    if (this.bubbles.length > 105) return;
    this.bubbles.push({
      x,
      y,
      r,
      vy: 30 + Math.random() * 25,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleAmp: 0.6,
      alpha: 0.55,
    });
  }

  spawnRhythmBubbles(width: number, height: number, beatIndex: number): void {
    const slot = ((beatIndex % 5) + 5) % 5;
    const x = width * (0.18 + slot * 0.16) + (Math.random() - 0.5) * 18;
    const count = 1 + (beatIndex % 2);
    for (let i = 0; i < count; i++) {
      this.spawnBubbleAt(x + (i - 0.5) * 8, height - 10, 1.6 + Math.random() * 1.8);
    }
  }

  update(dt: number, time: number, config: AquariumConfig, hardwareLoad = 0, audio?: AudioSpectrumState): void {
    this.syncCounts(config);
    const waveSpeed = 0.5 + config.waveIntensity * 0.8;
    const hwBoost = 1 + Math.min(1, Math.max(0, hardwareLoad) / 100) * 0.85;
    const c = audio?.active ? audio.coherence : 0;
    const beatOmega = audio ? (Math.PI * 2) / Math.max(0.34, audio.beatPeriod) : 1.9;
    const beatHalf = audio ? audio.beatPhase * 0.5 : 0;

    for (const b of this.bubbles) {
      b.wobblePhase += (2.1 * (1 - c) + beatOmega * 0.5 * c + c * 2.0 * Math.sin(beatHalf - b.wobblePhase)) * dt;
      b.y -= b.vy * dt * (0.7 + config.waveIntensity * 0.5) * hwBoost;
      b.x += Math.sin(b.wobblePhase) * b.wobbleAmp * waveSpeed * 18 * dt;
      if (b.y < -12) {
        b.y = this.height - 18 + Math.random() * 12;
        b.x = Math.random() * this.width;
      }
      if (b.x < 0) b.x += this.width;
      if (b.x > this.width) b.x -= this.width;
    }

    for (const p of this.plankton) {
      const target = beatHalf - (p.x / Math.max(1, this.width)) * Math.PI * 1.4;
      p.curPhase += (1.9 * (1 - c) + beatOmega * 0.5 * c + c * 2.4 * Math.sin(target - p.curPhase)) * dt;
      p.x += (p.vx + Math.sin(time * 0.7 + p.phase) * 6 * config.waveIntensity) * dt;
      p.y += (p.vy + Math.cos(time * 0.5 + p.phase) * 4) * dt;
      if (p.x < 0) p.x += this.width;
      if (p.x > this.width) p.x -= this.width;
      if (p.y < 0) p.y += this.height;
      if (p.y > this.height) p.y -= this.height;
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.r += (rp.shock ? 150 : 48) * dt;
      const startAlpha = rp.shock ? 0.85 : 0.55;
      rp.alpha = Math.max(0, startAlpha * (1 - rp.r / rp.maxR));
      if (rp.r >= rp.maxR) {
        this.ripples.splice(i, 1);
      }
    }

    const seabedY = this.height - 26;
    for (let i = this.foods.length - 1; i >= 0; i--) {
      const f = this.foods[i];
      f.age += dt;
      f.x += f.vx * dt + Math.sin(time * 3 + f.id) * 6 * dt;
      f.vx *= 0.96;
      if (f.y < seabedY) {
        f.y += f.vy * dt;
      } else {
        f.y = seabedY;
      }
      if (f.eaten || f.age > 24) {
        this.foods.splice(i, 1);
      }
    }

    for (let i = this.feedbacks.length - 1; i >= 0; i--) {
      const fb = this.feedbacks[i];
      fb.life += dt;
      fb.y += fb.vy * dt;
      fb.x += Math.sin(fb.life * 6) * 10 * dt;
      if (fb.life >= fb.maxLife) {
        this.feedbacks.splice(i, 1);
      }
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    time: number,
    config: AquariumConfig,
    lure?: LureState,
    audio?: AudioSpectrumState
  ): void {
    const palette = resolveWaterPalette(
      config.waterPalette,
      config.customWaterColor
    );
    const isPixel = config.theme === 'pixel';
    const isCyber = config.theme === 'cyber-neon';
    const isInk = config.theme === 'ink-koi';
    const c = audio?.active ? audio.coherence : 0;

    // 1. Plankton glow particles (silky sweeping stardust wave, zero flickering)
    for (const p of this.plankton) {
      const wave = 0.5 + 0.5 * Math.sin(p.curPhase);
      const twinkle = 0.25 + 0.55 * wave;
      ctx.globalAlpha = twinkle * Math.min(1, 0.4 + config.glowIntensity * 0.5 + c * 0.22 * wave);
      ctx.fillStyle = p.useAccent ? palette.accent : palette.secondary;
      const rad = p.r * (1 + c * 0.2 * wave);
      if (isPixel) {
        const s = Math.max(2, Math.round(rad * 2));
        ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 2. Bubbles
    for (const b of this.bubbles) {
      ctx.globalAlpha = b.alpha;
      if (isPixel) {
        const s = Math.max(3, Math.round(b.r * 1.8));
        const px = Math.round(b.x);
        const py = Math.round(b.y);
        ctx.strokeStyle = '#b8f2ff';
        ctx.lineWidth = 1;
        ctx.strokeRect(px, py, s, s);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px + 1, py + 1, Math.max(1, Math.floor(s / 3)), Math.max(1, Math.floor(s / 3)));
      } else if (isCyber) {
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (isInk) {
        ctx.strokeStyle = 'rgba(42, 54, 58, 0.32)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(200, 240, 255, 0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        ctx.beginPath();
        ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, Math.max(0.6, b.r * 0.25), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 3. Water ripples & glass-tap shockwaves
    for (const rp of this.ripples) {
      ctx.save();
      ctx.globalAlpha = rp.alpha;
      ctx.strokeStyle = isInk
        ? 'rgba(34, 46, 52, 0.55)'
        : rp.shock
          ? '#ffffff'
          : palette.accent;
      ctx.lineWidth = rp.shock ? 2.2 : isPixel ? 2 : 1.2;
      if (isPixel) {
        const s = Math.round(rp.r * 2);
        const hRatio = rp.shock ? 1 : 0.45;
        ctx.strokeRect(
          Math.round(rp.x - rp.r),
          Math.round(rp.y - rp.r * hRatio),
          s,
          Math.round(s * hRatio)
        );
      } else {
        ctx.beginPath();
        if (rp.shock) {
          ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        } else {
          ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.4, 0, 0, Math.PI * 2);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Luminous Lure Orb (when holding pointer)
    if (lure && lure.intensity > 0.02) {
      ctx.save();
      const pulse = 1 + 0.14 * Math.sin(time * 6);
      const rOuter = 36 * pulse * lure.intensity;
      const grad = ctx.createRadialGradient(lure.x, lure.y, 2, lure.x, lure.y, rOuter);
      grad.addColorStop(0, `rgba(255, 255, 255, ${0.85 * lure.intensity})`);
      grad.addColorStop(0.35, `rgba(114, 239, 221, ${0.45 * lure.intensity})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lure.x, lure.y, rOuter, 0, Math.PI * 2);
      ctx.fill();

      // Orbiting sparkles
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 4; i++) {
        const a = time * 3.6 + (i * Math.PI) / 2;
        const ox = lure.x + Math.cos(a) * 18 * lure.intensity;
        const oy = lure.y + Math.sin(a) * 18 * lure.intensity;
        ctx.beginPath();
        ctx.arc(ox, oy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Food pellets
    for (const f of this.foods) {
      ctx.save();
      const pulse = 0.85 + 0.2 * Math.sin(time * 8 + f.id);
      if (isPixel) {
        const px = Math.round(f.x);
        const py = Math.round(f.y);
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(px - 2, py - 2, 5, 5);
        ctx.fillStyle = '#fff3b0';
        ctx.fillRect(px - 1, py - 1, 2, 2);
      } else {
        ctx.fillStyle = 'rgba(255, 214, 102, 0.35)';
        ctx.beginPath();
        ctx.arc(f.x, f.y, 6 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(f.x, f.y, 3 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Floating eat feedback (heart / happy bubble)
    for (const fb of this.feedbacks) {
      const alpha = Math.max(0, 1 - fb.life / fb.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (fb.kind === 'heart') {
        const x = Math.round(fb.x);
        const y = Math.round(fb.y);
        ctx.fillStyle = '#ff6b9d';
        if (isPixel) {
          const s = 2;
          ctx.fillRect(x - 2 * s, y - s, s, s);
          ctx.fillRect(x - s, y - 2 * s, s, s);
          ctx.fillRect(x + s, y - 2 * s, s, s);
          ctx.fillRect(x + 2 * s, y - s, s, s);
          ctx.fillRect(x - 2 * s, y, s * 5, s);
          ctx.fillRect(x - s, y + s, s * 3, s);
          ctx.fillRect(x, y + 2 * s, s, s);
        } else {
          ctx.beginPath();
          ctx.moveTo(x, y + 4);
          ctx.bezierCurveTo(x - 6, y - 2, x - 6, y - 7, x, y - 3);
          ctx.bezierCurveTo(x + 6, y - 7, x + 6, y - 2, x, y + 4);
          ctx.fill();
        }
      } else {
        ctx.strokeStyle = fb.color;
        ctx.beginPath();
        ctx.arc(fb.x, fb.y, 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
