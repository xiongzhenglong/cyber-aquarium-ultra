import type { AquariumConfig, AudioSpectrumState } from '../types';
import { hexToRgb, resolveWaterPalette, scaleHex } from '../config/themes';

interface KelpStrand {
  xRatio: number;
  heightRatio: number;
  segments: number;
  phase: number;
  curPhase: number;
  natFreq: number;
  width: number;
  hueShift: number;
  farLayer: boolean;
}

interface CoralItem {
  xRatio: number;
  scale: number;
  kind: 'branch' | 'fan' | 'tube';
  colorIdx: number;
}

export class BackgroundRenderer {
  private kelps: KelpStrand[] = [];
  private corals: CoralItem[] = [];
  private waterPhase = 0;
  private causticPhase = 0;
  private lotusPhase = 0;

  constructor() {
    for (let i = 0; i < 30; i++) {
      const sideBias = i % 2 === 0 ? (i / 30) * 0.38 : 1 - (i / 30) * 0.38;
      const xRatio = Math.max(0.02, Math.min(0.98, sideBias + ((i * 17) % 11 - 5) * 0.015));
      const phase = i * 0.85;
      this.kelps.push({
        xRatio,
        heightRatio: 0.14 + ((i * 37) % 100) / 340,
        segments: 7 + (i % 5),
        phase,
        curPhase: phase,
        natFreq: 0.85 + ((i * 29) % 100) / 200,
        width: 4.5 + (i % 4) * 2.4,
        hueShift: i % 2,
        farLayer: i % 3 === 0,
      });
    }

    const coralPositions = [0.07, 0.14, 0.22, 0.76, 0.85, 0.92];
    const kinds: CoralItem['kind'][] = ['branch', 'fan', 'tube'];
    coralPositions.forEach((xRatio, idx) => {
      this.corals.push({
        xRatio,
        scale: 0.85 + (idx % 3) * 0.2,
        kind: kinds[idx % kinds.length],
        colorIdx: idx % 3,
      });
    });
  }

  private mixHex(hex: string, target: string, ratio: number): string {
    const a = hexToRgb(hex);
    const b = hexToRgb(target);
    const t = Math.max(0, Math.min(1, ratio));
    const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return `#${ch(a.r + (b.r - a.r) * t)}${ch(a.g + (b.g - a.g) * t)}${ch(a.b + (b.b - a.b) * t)}`;
  }

  private getDayNightProfile(config: AquariumConfig): {
    scale: number;
    tintColor: string;
    tintMix: number;
    washCss: string | null;
  } {
    if (!config.autoDayNight) {
      return { scale: 1.0, tintColor: '#000000', tintMix: 0, washCss: null };
    }
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 8) {
      // Dawn: soft warm-rose & teal lift
      return {
        scale: 1.25,
        tintColor: '#2a4b6e',
        tintMix: 0.38,
        washCss: 'rgba(255, 175, 130, 0.10)',
      };
    }
    if (hour >= 8 && hour < 17) {
      // Daylight: brighter sunlit azure-cyan
      return {
        scale: 1.38,
        tintColor: '#1a6890',
        tintMix: 0.42,
        washCss: 'rgba(130, 230, 255, 0.11)',
      };
    }
    if (hour >= 17 && hour < 20) {
      // Dusk (sunset): warm amber-violet twilight shift
      return {
        scale: 1.08,
        tintColor: '#4c2658',
        tintMix: 0.48,
        washCss: 'rgba(255, 145, 95, 0.12)',
      };
    }
    // Night: deeper midnight abyss blue-indigo
    return {
      scale: 0.62,
      tintColor: '#04081a',
      tintMix: 0.45,
      washCss: 'rgba(4, 8, 28, 0.22)',
    };
  }

  private sampleMelody(audio: AudioSpectrumState | undefined, xRatio: number): number {
    if (!audio?.active) return 0;
    const pos = Math.max(0, Math.min(1, xRatio)) * 15;
    const i0 = Math.floor(pos);
    const i1 = Math.min(15, i0 + 1);
    const t = pos - i0;
    return audio.melodyWave[i0] * (1 - t) + audio.melodyWave[i1] * t;
  }

  update(dt: number, config: AquariumConfig, audio?: AudioSpectrumState): void {
    const c = audio?.active ? audio.coherence : 0;
    const musicHalfOmega = audio ? Math.PI / Math.max(0.34, audio.beatPeriod) : Math.PI;

    this.waterPhase += dt * (1.1 + config.waveIntensity * 0.85);
    this.causticPhase += dt * (0.72 + config.waveIntensity * 0.55);
    this.lotusPhase += dt * 0.42;

    for (const k of this.kelps) {
      const target = (audio ? audio.beatPhase * 0.5 : 0) - k.xRatio * Math.PI * 1.15;
      const baseOmega = k.natFreq * (1 - c) + musicHalfOmega * c;
      const coupling = c * 2.6 * Math.sin(target - k.curPhase);
      k.curPhase += (baseOmega + coupling) * dt;
    }
  }

  renderBackground(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    config: AquariumConfig,
    transparentMode = false,
    audio?: AudioSpectrumState
  ): void {
    const palette = resolveWaterPalette(
      config.waterPalette,
      config.customWaterColor
    );
    const c = audio?.active ? audio.coherence : 0;
    const breath = audio?.active ? c * audio.beatWave * (0.25 + audio.energy * 0.35) : 0;

    if (transparentMode) {
      ctx.clearRect(0, 0, width, height);
      const { r, g, b } = hexToRgb(palette.bottom);
      const mist = ctx.createLinearGradient(0, height - 34, 0, height);
      mist.addColorStop(0, 'rgba(0,0,0,0)');
      mist.addColorStop(0.65, `rgba(${r}, ${g}, ${b}, 0.16)`);
      mist.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.26)`);
      ctx.fillStyle = mist;
      ctx.fillRect(0, height - 34, width, 34);

      this.renderFlora(ctx, width, height, time, config, palette.accent, palette.secondary, true, audio);
      return;
    }

    const dn = this.getDayNightProfile(config);
    const topCol = scaleHex(this.mixHex(palette.top, dn.tintColor, dn.tintMix), dn.scale);
    const midCol = scaleHex(this.mixHex(palette.mid, dn.tintColor, dn.tintMix * 0.85), dn.scale);
    const botCol = scaleHex(this.mixHex(palette.bottom, dn.tintColor, dn.tintMix * 0.7), dn.scale);

    // 1. Deep water gradient
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, topCol);
    grad.addColorStop(0.55, midCol);
    grad.addColorStop(1, botCol);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    if (dn.washCss) {
      const wash = ctx.createLinearGradient(0, 0, 0, height * 0.75);
      wash.addColorStop(0, dn.washCss);
      wash.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, width, height * 0.75);
    }

    // Ink-wash pond ambient Lotus leaves & paper texture
    if (config.theme === 'ink-koi') {
      this.renderInkPondDecor(ctx, width, height, time, palette.secondary, palette.accent, audio);
    }

    // 2. Dynamic water surface meniscus (smoothly transitions to WMP Ocean Mist wave)
    this.renderWaterSurface(ctx, width, config, palette.accent, palette.secondary, audio);

    // 3. Distant background silhouettes (depth parallax layer)
    if (config.theme !== 'ink-koi') {
      this.renderFarSilhouettes(ctx, width, height, config);
    }

    // 4. Cyber-neon holographic perspective grid + horizon glow
    if (config.theme === 'cyber-neon' || config.terrain === 'grid') {
      this.renderCyberGrid(
        ctx,
        width,
        height,
        time,
        palette.accent,
        palette.secondary,
        config.theme === 'cyber-neon',
        breath
      );
    }

    // 5. Tyndall light rays
    if (config.lightRays && config.lightRayIntensity > 0.02) {
      this.renderLightRays(ctx, width, height, time, config, palette.accent, breath);
    }

    // 6. Screen-blend underwater caustics / ink-pond water currents
    if ((config.theme === 'ink-koi' && c > 0.04) || (config.theme !== 'ink-koi' && config.caustics)) {
      this.renderCaustics(ctx, width, height, config, palette.accent, palette.secondary, audio);
    }

    // 7. Terrain & seabed
    if (config.theme !== 'ink-koi') {
      this.renderTerrain(ctx, width, height, config, palette.accent);
    }

    // 8. Kelp & corals (Kuramoto phase-locked ocean wave)
    this.renderFlora(ctx, width, height, time, config, palette.accent, palette.secondary, false, audio);
  }

  renderPostEffects(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    config: AquariumConfig,
    transparentMode = false
  ): void {
    if (transparentMode) return;
    if (config.vignette > 0.02) {
      const v = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        Math.min(width, height) * 0.25,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.78
      );
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, `rgba(0, 4, 10, ${(config.theme === 'ink-koi' ? 0.28 : 0.72) * config.vignette})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, width, height);
    }

    if (config.brightness < 0.99) {
      const dim = Math.max(0, Math.min(0.7, 1 - config.brightness));
      ctx.fillStyle = `rgba(0, 2, 6, ${dim})`;
      ctx.fillRect(0, 0, width, height);
    } else if (config.brightness > 1.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const lift = Math.min(0.32, (config.brightness - 1) * 1.4);
      ctx.fillStyle = `rgba(155, 220, 255, ${lift})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  private renderInkPondDecor(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    inkSecondary: string,
    inkAccent: string,
    audio?: AudioSpectrumState
  ): void {
    ctx.save();
    // Subtle translucent ink mist wash bands
    const mistGrad = ctx.createRadialGradient(width * 0.78, height * 0.28, 20, width * 0.78, height * 0.28, width * 0.45);
    mistGrad.addColorStop(0, 'rgba(130, 152, 146, 0.14)');
    mistGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, 0, width, height);

    // Floating Lotus pads near corners
    const pads = [
      { x: width * 0.14, y: height * 0.72, r: 54, notch: 0.4, phase: 0.2, flower: true },
      { x: width * 0.22, y: height * 0.82, r: 36, notch: 2.1, phase: 1.5, flower: false },
      { x: width * 0.84, y: height * 0.22, r: 58, notch: 3.4, phase: 2.4, flower: true },
      { x: width * 0.91, y: height * 0.34, r: 34, notch: 4.5, phase: 0.9, flower: false },
    ];
    const { r: sr, g: sg, b: sb } = hexToRgb(inkSecondary);
    const { r: ar, g: ag, b: ab } = hexToRgb(inkAccent);
    const c = audio?.active ? audio.coherence : 0;
    const beatQuarter = audio ? audio.beatPhase * 0.25 : 0;

    for (const p of pads) {
      const chaosBobX = Math.sin(this.lotusPhase + p.phase) * 5;
      const chaosBobY = Math.cos(this.lotusPhase * 0.85 + p.phase) * 3;
      const orderBobX = Math.sin(beatQuarter + p.phase * 0.25) * 5.5;
      const orderBobY = Math.cos(beatQuarter + p.phase * 0.25) * 3.5;
      const cx = p.x + chaosBobX * (1 - c) + orderBobX * c;
      const cy = p.y + chaosBobY * (1 - c) + orderBobY * c;
      const rad = p.r;

      // Soft ink shadow
      ctx.fillStyle = 'rgba(20, 32, 34, 0.08)';
      ctx.beginPath();
      ctx.arc(cx + 8, cy + 10, rad, p.notch + 0.28, p.notch + Math.PI * 2 - 0.15);
      ctx.lineTo(cx + 8, cy + 10);
      ctx.closePath();
      ctx.fill();

      // Pad fill
      const pGrad = ctx.createRadialGradient(cx - rad * 0.2, cy - rad * 0.2, 4, cx, cy, rad);
      pGrad.addColorStop(0, `rgba(${sr + 40}, ${sg + 55}, ${sb + 42}, 0.56)`);
      pGrad.addColorStop(1, `rgba(${sr}, ${sg + 15}, ${sb + 8}, 0.48)`);
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, p.notch + 0.28, p.notch + Math.PI * 2 - 0.15);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(${sr}, ${sg}, ${sb}, 0.25)`;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Delicate leaf veins
      for (let v = 0; v < 7; v++) {
        const va = p.notch + 0.55 + (v / 7) * (Math.PI * 2 - 0.7);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(va) * rad * 0.85, cy + Math.sin(va) * rad * 0.85);
        ctx.stroke();
      }

      if (p.flower) {
        const fx = cx - rad * 0.22;
        const fy = cy - rad * 0.12;
        for (let pet = 0; pet < 6; pet++) {
          const ang = (pet / 6) * Math.PI * 2 + time * 0.05;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(ang);
          ctx.fillStyle = `rgba(${ar}, ${Math.min(255, ag + 70)}, ${Math.min(255, ab + 90)}, 0.72)`;
          ctx.beginPath();
          ctx.ellipse(9, 0, 9, 4.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = 'rgba(245, 195, 95, 0.88)';
        ctx.beginPath();
        ctx.arc(fx, fy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private renderWaterSurface(
    ctx: CanvasRenderingContext2D,
    width: number,
    config: AquariumConfig,
    accent: string,
    secondary: string,
    audio?: AudioSpectrumState
  ): void {
    const { r, g, b } = hexToRgb(accent);
    const { r: r2, g: g2, b: b2 } = hexToRgb(secondary);
    const c = audio?.active ? audio.coherence : 0;
    const energy = audio?.active ? audio.energy : 0;
    const wave = 0.4 + config.waveIntensity * 0.9;
    const isPixel = config.theme === 'pixel';
    const beatHalf = audio ? audio.beatPhase * 0.5 : 0;

    ctx.save();
    const topGlow = ctx.createLinearGradient(0, 0, 0, 56);
    topGlow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.16 + c * energy * 0.08})`);
    topGlow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, width, 56);

    ctx.strokeStyle =
      config.theme === 'ink-koi'
        ? `rgba(${r}, ${g}, ${b}, ${0.14 + c * 0.1})`
        : `rgba(210, 250, 255, ${0.22 + config.waveIntensity * 0.14 + c * 0.14})`;
    ctx.lineWidth = isPixel ? 3 : 1.5;
    ctx.beginPath();
    const step = isPixel ? 16 : 24;
    for (let x = 0; x <= width; x += step) {
      const xRatio = x / Math.max(1, width);
      const chaosY =
        Math.sin(x * 0.012 + this.waterPhase) * 3.5 * wave +
        Math.cos(x * 0.025 - this.waterPhase * 0.72) * 2.0 * wave;
      const mel = this.sampleMelody(audio, xRatio);
      const orderY =
        Math.sin(x * 0.016 - beatHalf) * (4.5 + mel * 8.5) +
        Math.sin(x * 0.032 - (audio?.beatPhase ?? 0)) * (1.2 + mel * 2.2);
      const y = 12 + chaosY * (1 - c) + orderY * c;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, isPixel ? Math.round(y / 3) * 3 : y);
    }
    ctx.stroke();

    // WMP Scope-inspired secondary harmonic line for cyber-neon
    if (config.theme === 'cyber-neon' && c > 0.05) {
      ctx.strokeStyle = `rgba(${r2}, ${g2}, ${b2}, ${0.32 * c})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let x = 0; x <= width; x += step) {
        const xRatio = x / Math.max(1, width);
        const mel = this.sampleMelody(audio, xRatio);
        const orderY =
          Math.sin(x * 0.016 - beatHalf + 0.55) * (4.5 + mel * 8.5) +
          Math.sin(x * 0.032 - (audio?.beatPhase ?? 0) + 0.55) * (1.2 + mel * 2.2);
        const y = 16 + orderY * c;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderFarSilhouettes(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    config: AquariumConfig
  ): void {
    if (config.terrain === 'none') return;
    ctx.save();
    ctx.fillStyle =
      config.theme === 'pixel'
        ? 'rgba(7, 25, 36, 0.48)'
        : 'rgba(2, 10, 20, 0.42)';

    ctx.beginPath();
    ctx.moveTo(0, height);
    const step = config.theme === 'pixel' ? 24 : 44;
    for (let x = 0; x <= width; x += step) {
      const ridge =
        Math.sin(x * 0.0055 + 1.2) * 28 +
        Math.cos(x * 0.014) * 14 +
        (x < width * 0.2 || x > width * 0.8 ? 22 : 0);
      const y = height - 48 - ridge;
      ctx.lineTo(x, config.theme === 'pixel' ? Math.round(y / 4) * 4 : y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();

    // Far background swaying kelp (entrained via k.curPhase)
    const farKelps = this.kelps.filter((k) => k.farLayer);
    const limit = Math.round(config.kelpDensity * farKelps.length);
    ctx.strokeStyle = 'rgba(4, 18, 30, 0.55)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < limit; i++) {
      const k = farKelps[i];
      const bx = k.xRatio * width;
      const by = height - 38;
      const th = height * k.heightRatio * 1.15;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      for (let s = 1; s <= 5; s++) {
        const t = s / 5;
        const sway = Math.sin(k.curPhase + t * 2) * 12 * t * config.kelpSway;
        ctx.lineTo(bx + sway, by - th * t);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderLightRays(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    config: AquariumConfig,
    accent: string,
    audioPulse = 0
  ): void {
    const { r, g, b } = hexToRgb(accent);
    const alphaBase = 0.095 * config.lightRayIntensity * (1 + audioPulse * 0.55);
    const isPixel = config.theme === 'pixel';
    const rayCount = 5;

    ctx.save();
    for (let i = 0; i < rayCount; i++) {
      const originX = width * (0.14 + i * 0.16) + Math.sin(time * 0.25 + i) * 35;
      const spreadTop = 28 + (i % 2) * 18;
      const spreadBot = 128 + (i % 3) * 45;
      const skew = 90 + Math.sin(time * 0.18 + i * 1.4) * 40;

      if (isPixel) {
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alphaBase * 0.85})`;
        const steps = 14;
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          const y0 = Math.round((t * height * 0.82) / 6) * 6;
          const h = Math.round((height * 0.82) / steps / 6) * 6 + 6;
          const cx = originX + t * skew;
          const w = spreadTop + (spreadBot - spreadTop) * t;
          ctx.globalAlpha = 1 - t * 0.85;
          ctx.fillRect(Math.round((cx - w * 0.5) / 4) * 4, y0, Math.round(w / 4) * 4, h);
        }
      } else {
        const grad = ctx.createLinearGradient(originX, 0, originX + skew, height * 0.86);
        grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alphaBase})`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(originX - spreadTop * 0.5, 0);
        ctx.lineTo(originX + spreadTop * 0.5, 0);
        ctx.lineTo(originX + skew + spreadBot * 0.5, height * 0.88);
        ctx.lineTo(originX + skew - spreadBot * 0.5, height * 0.88);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private renderCaustics(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    config: AquariumConfig,
    accent: string,
    secondary: string,
    audio?: AudioSpectrumState
  ): void {
    const { r, g, b } = hexToRgb(accent);
    const { r: r2, g: g2, b: b2 } = hexToRgb(secondary);
    const c = audio?.active ? audio.coherence : 0;
    const isPixel = config.theme === 'pixel';
    const beatHalf = audio ? audio.beatPhase * 0.5 : 0;

    ctx.save();
    if (config.theme === 'ink-koi') {
      if (c > 0.04) {
        const step = 28;
        for (let i = 0; i < 2; i++) {
          const col = i === 0 ? `${r2}, ${g2}, ${b2}` : `${r}, ${g}, ${b}`;
          ctx.strokeStyle = `rgba(${col}, ${0.075 * c})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          const yBase = height * (0.36 + i * 0.28);
          for (let x = 0; x <= width; x += step) {
            const mel = this.sampleMelody(audio, x / Math.max(1, width));
            const y = yBase + Math.sin(x * 0.011 - beatHalf + i * 1.3) * (10 + mel * 12);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      ctx.restore();
      return;
    }

    ctx.globalCompositeOperation = 'screen';

    // Upper-to-mid soft caustic light ribbons (smoothly align into WMP Ocean Mist wave)
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.028 + c * 0.048})`;
    ctx.lineWidth = isPixel ? 3 : 7;
    const step = isPixel ? 20 : 32;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      const yBase = height * (0.14 + i * 0.16);
      for (let x = 0; x <= width; x += step) {
        const mel = this.sampleMelody(audio, x / Math.max(1, width));
        const chaosY =
          Math.sin(x * 0.007 + this.causticPhase + i * 1.3) * 22 +
          Math.cos(x * 0.015 - this.causticPhase * 0.78) * 11;
        const orderY = Math.sin(x * 0.011 - beatHalf + i * 0.85) * (12 + mel * 14);
        const y = yBase + chaosY * (1 - c) + orderY * c;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, isPixel ? Math.round(y / 4) * 4 : y);
      }
      ctx.stroke();
    }

    // Seabed glowing caustic ribbons
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.16 + c * 0.08})`;
    ctx.lineWidth = isPixel ? 3 : 1.6;
    const baseY = height - 22;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += isPixel ? 16 : 24) {
        const mel = this.sampleMelody(audio, x / Math.max(1, width));
        const chaosY =
          Math.sin(x * 0.016 + this.causticPhase * 1.45 + k * 2.1) * 6 +
          Math.cos(x * 0.032 - this.causticPhase * 1.15) * 4;
        const orderY = Math.sin(x * 0.014 - beatHalf + k * 1.1) * (4 + mel * 6);
        const y = baseY + chaosY * (1 - c) + orderY * c;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, isPixel ? Math.round(y / 4) * 4 : y);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderCyberGrid(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    accent: string,
    secondary: string,
    fullCube: boolean,
    audioPulse = 0
  ): void {
    const { r, g, b } = hexToRgb(accent);
    const { r: r2, g: g2, b: b2 } = hexToRgb(secondary);
    ctx.save();

    const floorY = height - 34;
    const horizonY = height * 0.72;

    if (fullCube) {
      const pulse = 0.08 + 0.04 * Math.sin(time * 1.8) + audioPulse * 0.14;
      const hGrad = ctx.createLinearGradient(0, horizonY - 40, 0, horizonY + 40);
      hGrad.addColorStop(0, 'rgba(0,0,0,0)');
      hGrad.addColorStop(0.5, `rgba(${r2}, ${g2}, ${b2}, ${pulse})`);
      hGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hGrad;
      ctx.fillRect(width * 0.12, horizonY - 40, width * 0.76, 80);
    }

    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.13)`;
    ctx.lineWidth = 1;

    const cols = 14;
    for (let i = 0; i <= cols; i++) {
      const t = i / cols;
      const topX = width * 0.12 + t * width * 0.76;
      const botX = -width * 0.1 + t * width * 1.2;
      ctx.beginPath();
      ctx.moveTo(topX, horizonY);
      ctx.lineTo(botX, height);
      ctx.stroke();
    }

    for (let j = 0; j <= 5; j++) {
      const t = (j / 5) * (j / 5);
      const y = horizonY + (height - horizonY) * t;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    if (fullCube) {
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.08)`;
      ctx.strokeRect(width * 0.12, height * 0.14, width * 0.76, horizonY - height * 0.14);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(width * 0.12, height * 0.14);
      ctx.moveTo(width, 0);
      ctx.lineTo(width * 0.88, height * 0.14);
      ctx.moveTo(0, floorY);
      ctx.lineTo(width * 0.12, horizonY);
      ctx.moveTo(width, floorY);
      ctx.lineTo(width * 0.88, horizonY);
      ctx.stroke();

      // Subtle side ruler ticks
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.25)`;
      for (let i = 0; i < 8; i++) {
        const y = height * 0.22 + i * (height * 0.07);
        ctx.fillRect(14, y, i % 2 === 0 ? 10 : 5, 1.5);
        ctx.fillRect(width - (i % 2 === 0 ? 24 : 19), y, i % 2 === 0 ? 10 : 5, 1.5);
      }
    }
    ctx.restore();
  }

  private renderTerrain(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    config: AquariumConfig,
    accent: string
  ): void {
    if (config.terrain === 'none' || config.terrain === 'grid') return;

    const isPixel = config.theme === 'pixel';
    ctx.save();

    if (config.terrain === 'sand') {
      if (isPixel) {
        // Multi-tone crisp pixel sand bed
        for (let x = 0; x < width; x += 8) {
          const ridge = Math.round((Math.sin(x * 0.008) * 10 + Math.cos(x * 0.021) * 5) / 4) * 4;
          const topY = height - 30 + ridge;
          ctx.fillStyle = '#255066';
          ctx.fillRect(x, topY, 8, 4);
          ctx.fillStyle = '#173445';
          ctx.fillRect(x, topY + 4, 8, 12);
          ctx.fillStyle = '#0e222e';
          ctx.fillRect(x, topY + 16, 8, height - topY);
        }
      } else {
        const grad = ctx.createLinearGradient(0, height - 48, 0, height);
        grad.addColorStop(0, '#071726');
        grad.addColorStop(1, '#02070d');
        ctx.fillStyle = grad;

        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += 30) {
          const ridge = Math.sin(x * 0.008) * 10 + Math.cos(x * 0.021) * 5;
          ctx.lineTo(x, height - 28 + ridge);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fill();
      }

      const { r, g, b } = hexToRgb(accent);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.14)`;
      for (let i = 0; i < 12; i++) {
        const px = ((i * 173) % 100) / 100 * width;
        const py = height - 10 - ((i * 37) % 14);
        if (isPixel) {
          ctx.fillRect(Math.round(px / 4) * 4, Math.round(py / 4) * 4, 8, 4);
        } else {
          ctx.beginPath();
          ctx.ellipse(px, py, 9 + (i % 4) * 4, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (config.terrain === 'reef') {
      ctx.fillStyle = '#040b14';
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 40) {
        const mound =
          Math.abs(Math.sin(x * 0.011)) * 26 +
          (x < width * 0.25 || x > width * 0.75 ? 24 : 0);
        ctx.lineTo(x, height - 16 - mound);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  private renderFlora(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    _time: number,
    config: AquariumConfig,
    accent: string,
    secondary: string,
    transparentMode = false,
    audio?: AudioSpectrumState
  ): void {
    const nearKelps = this.kelps.filter((k) => !k.farLayer);
    const kelpCount = Math.round(config.kelpDensity * nearKelps.length);
    const isPixel = config.theme === 'pixel';
    const isCyber = config.theme === 'cyber-neon';
    const isInk = config.theme === 'ink-koi';
    const c = audio?.active ? audio.coherence : 0;

    if (config.showCorals && !isInk) {
      const coralColors = [accent, secondary, '#ff70a6'];
      const coralGlow = config.glowIntensity + (audio?.active ? c * audio.beatWave * 0.25 : 0);
      for (const cor of this.corals) {
        const cx = cor.xRatio * width;
        const cy = height - (transparentMode ? 6 : 18);
        const color = coralColors[cor.colorIdx % coralColors.length];
        this.drawCoral(
          ctx,
          cx,
          cy,
          cor.scale * (transparentMode ? 0.65 : 1),
          cor.kind,
          color,
          isPixel,
          isCyber,
          coralGlow
        );
      }
    }

    const audioSwayBoost = 1 + c * 0.24;
    for (let i = 0; i < kelpCount; i++) {
      const k = nearKelps[i];
      const baseX = k.xRatio * width;
      const baseY = height - (transparentMode ? 4 : 12);
      const totalH = transparentMode
        ? Math.min(height * 0.72, height * k.heightRatio * 1.45)
        : height * k.heightRatio;
      const waveGlow = c * (0.5 + 0.5 * Math.sin(k.curPhase));
      const color = k.hueShift === 0 ? accent : secondary;

      ctx.save();
      if (isInk) {
        const { r, g, b } = hexToRgb(secondary);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.28 + waveGlow * 0.14})`;
        ctx.lineCap = 'round';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        for (let s = 1; s <= k.segments; s++) {
          const t = s / k.segments;
          const sway = Math.sin(k.curPhase + t * 2.1) * 14 * t * config.kelpSway * audioSwayBoost;
          ctx.lineTo(baseX + sway, baseY - totalH * 0.85 * t);
        }
        ctx.stroke();
      } else if (isCyber) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = Math.min(1, 0.75 + waveGlow * 0.22);
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        for (let s = 1; s <= k.segments; s++) {
          const t = s / k.segments;
          const sway =
            Math.sin(k.curPhase + t * 2.4) * 18 * t * config.kelpSway * audioSwayBoost;
          ctx.lineTo(baseX + sway, baseY - totalH * t);
        }
        ctx.stroke();
      } else if (isPixel) {
        const segH = Math.max(6, Math.round(totalH / k.segments));
        for (let s = 0; s < k.segments; s++) {
          const t = s / k.segments;
          const sway =
            Math.sin(k.curPhase + t * 2.2) * 14 * t * config.kelpSway * audioSwayBoost;
          const px = Math.round((baseX + sway) / 4) * 4;
          const py = Math.round((baseY - (s + 1) * segH) / 4) * 4;
          ctx.fillStyle = s % 2 === 0 ? '#186a5e' : '#2ec4b6';
          ctx.fillRect(px, py, 6, segH - 1);
          if (s === k.segments - 1) {
            ctx.fillStyle = waveGlow > 0.55 ? '#ffffff' : color;
            ctx.fillRect(px, py, 6, 4);
          }
        }
      } else {
        const { r, g, b } = hexToRgb(color);
        ctx.strokeStyle = 'rgba(8, 28, 42, 0.9)';
        ctx.lineCap = 'round';
        let prevX = baseX;
        let prevY = baseY;
        for (let s = 1; s <= k.segments; s++) {
          const t = s / k.segments;
          const sway =
            Math.sin(k.curPhase + t * 2.1) * 16 * t * config.kelpSway * audioSwayBoost;
          const nx = baseX + sway;
          const ny = baseY - totalH * t;
          ctx.lineWidth = Math.max(1.5, k.width * (1 - t * 0.72));
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(nx, ny);
          ctx.stroke();
          prevX = nx;
          prevY = ny;
        }
        if (config.glowIntensity > 0.2 || waveGlow > 0.1) {
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${Math.min(0.95, 0.5 * Math.min(1, config.glowIntensity) + waveGlow * 0.42)})`;
          ctx.beginPath();
          ctx.arc(prevX, prevY, 2.8 + waveGlow * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  private drawCoral(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    scale: number,
    kind: CoralItem['kind'],
    color: string,
    isPixel: boolean,
    isCyber: boolean,
    glow: number
  ): void {
    const { r, g, b } = hexToRgb(color);
    ctx.save();
    const h = 36 * scale;

    if (isPixel) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.82;
      const px = Math.round(x / 4) * 4;
      const py = Math.round(y / 4) * 4;
      ctx.fillRect(px - 4, py - 20, 8, 20);
      ctx.fillRect(px - 12, py - 28, 8, 12);
      ctx.fillRect(px + 4, py - 24, 8, 10);
      ctx.restore();
      return;
    }

    ctx.strokeStyle = isCyber
      ? color
      : `rgba(${r}, ${g}, ${b}, ${0.5 + glow * 0.25})`;
    ctx.lineWidth = isCyber ? 1.8 : 3.2;
    ctx.lineCap = 'round';

    if (kind === 'branch') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - h * 0.55);
      ctx.lineTo(x - 14 * scale, y - h);
      ctx.moveTo(x, y - h * 0.55);
      ctx.lineTo(x + 13 * scale, y - h * 0.9);
      ctx.moveTo(x, y - h * 0.3);
      ctx.lineTo(x + 18 * scale, y - h * 0.6);
      ctx.stroke();
    } else if (kind === 'fan') {
      for (let a = -2; a <= 2; a++) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + a * 6 * scale, y - h * 0.5, x + a * 11 * scale, y - h * 0.85);
        ctx.stroke();
      }
    } else {
      for (let t = -1; t <= 1; t++) {
        const th = h * (0.65 + (1 - Math.abs(t)) * 0.35);
        ctx.beginPath();
        ctx.moveTo(x + t * 9 * scale, y);
        ctx.lineTo(x + t * 10 * scale, y - th);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
