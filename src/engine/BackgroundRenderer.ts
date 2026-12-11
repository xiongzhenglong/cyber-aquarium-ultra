import type { AquariumConfig } from '../types';
import { hexToRgb, resolveWaterPalette, scaleHex } from '../config/themes';

interface KelpStrand {
  xRatio: number;
  heightRatio: number;
  segments: number;
  phase: number;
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

  constructor() {
    for (let i = 0; i < 30; i++) {
      const sideBias = i % 2 === 0 ? (i / 30) * 0.38 : 1 - (i / 30) * 0.38;
      const xRatio = Math.max(0.02, Math.min(0.98, sideBias + ((i * 17) % 11 - 5) * 0.015));
      this.kelps.push({
        xRatio,
        heightRatio: 0.14 + ((i * 37) % 100) / 340,
        segments: 7 + (i % 5),
        phase: i * 0.85,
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

  renderBackground(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    config: AquariumConfig
  ): void {
    const palette = resolveWaterPalette(
      config.waterPalette,
      config.customWaterColor
    );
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

    // 2. Dynamic water surface meniscus & shimmering highlight band
    this.renderWaterSurface(ctx, width, time, config, palette.accent);

    // 3. Distant background silhouettes (depth parallax layer)
    this.renderFarSilhouettes(ctx, width, height, time, config);

    // 4. Cyber-neon holographic perspective grid + horizon glow
    if (config.theme === 'cyber-neon' || config.terrain === 'grid') {
      this.renderCyberGrid(ctx, width, height, time, palette.accent, palette.secondary, config.theme === 'cyber-neon');
    }

    // 5. Tyndall light rays
    if (config.lightRays && config.lightRayIntensity > 0.02) {
      this.renderLightRays(ctx, width, height, time, config, palette.accent);
    }

    // 6. Screen-blend underwater caustics
    if (config.caustics) {
      this.renderCaustics(ctx, width, height, time, config, palette.accent);
    }

    // 7. Terrain & seabed
    this.renderTerrain(ctx, width, height, config, palette.accent);

    // 8. Kelp & corals (far kelp first, then near kelp)
    this.renderFlora(ctx, width, height, time, config, palette.accent, palette.secondary);
  }

  renderPostEffects(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    config: AquariumConfig
  ): void {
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
      v.addColorStop(1, `rgba(0, 4, 10, ${0.72 * config.vignette})`);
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

  private renderWaterSurface(
    ctx: CanvasRenderingContext2D,
    width: number,
    time: number,
    config: AquariumConfig,
    accent: string
  ): void {
    const { r, g, b } = hexToRgb(accent);
    const wave = 0.4 + config.waveIntensity * 0.9;
    const isPixel = config.theme === 'pixel';

    ctx.save();
    const topGlow = ctx.createLinearGradient(0, 0, 0, 56);
    topGlow.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.16)`);
    topGlow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, 0, width, 56);

    ctx.strokeStyle = `rgba(210, 250, 255, ${0.22 + config.waveIntensity * 0.14})`;
    ctx.lineWidth = isPixel ? 3 : 1.5;
    ctx.beginPath();
    const step = isPixel ? 16 : 24;
    for (let x = 0; x <= width; x += step) {
      const y =
        10 +
        Math.sin(x * 0.012 + time * 1.6 * wave) * 3.5 * wave +
        Math.cos(x * 0.025 - time * 1.1 * wave) * 2 * wave;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, isPixel ? Math.round(y / 3) * 3 : y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private renderFarSilhouettes(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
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

    // Far background swaying kelp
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
        const sway = Math.sin(time * 0.85 + k.phase + t * 2) * 12 * t * config.kelpSway;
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
    accent: string
  ): void {
    const { r, g, b } = hexToRgb(accent);
    const alphaBase = 0.095 * config.lightRayIntensity;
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
    time: number,
    config: AquariumConfig,
    accent: string
  ): void {
    const { r, g, b } = hexToRgb(accent);
    const wave = 0.5 + config.waveIntensity;
    const isPixel = config.theme === 'pixel';

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Upper-to-mid soft caustic light ribbons
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.028)`;
    ctx.lineWidth = isPixel ? 3 : 7;
    const step = isPixel ? 20 : 32;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      const yBase = height * (0.14 + i * 0.16);
      for (let x = 0; x <= width; x += step) {
        const y =
          yBase +
          Math.sin(x * 0.007 + time * 0.9 * wave + i * 1.3) * 22 +
          Math.cos(x * 0.015 - time * 0.7 * wave) * 11;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, isPixel ? Math.round(y / 4) * 4 : y);
      }
      ctx.stroke();
    }

    // Seabed glowing caustic ribbons
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.16)`;
    ctx.lineWidth = isPixel ? 3 : 1.6;
    const baseY = height - 22;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += isPixel ? 16 : 24) {
        const y =
          baseY +
          Math.sin(x * 0.016 + time * 1.4 * wave + k * 2.1) * 6 +
          Math.cos(x * 0.032 - time * 1.1 * wave) * 4;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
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
    fullCube: boolean
  ): void {
    const { r, g, b } = hexToRgb(accent);
    const { r: r2, g: g2, b: b2 } = hexToRgb(secondary);
    ctx.save();

    const floorY = height - 34;
    const horizonY = height * 0.72;

    if (fullCube) {
      const pulse = 0.08 + 0.04 * Math.sin(time * 1.8);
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
    time: number,
    config: AquariumConfig,
    accent: string,
    secondary: string
  ): void {
    const nearKelps = this.kelps.filter((k) => !k.farLayer);
    const kelpCount = Math.round(config.kelpDensity * nearKelps.length);
    const isPixel = config.theme === 'pixel';
    const isCyber = config.theme === 'cyber-neon';

    if (config.showCorals) {
      const coralColors = [accent, secondary, '#ff70a6'];
      for (const c of this.corals) {
        const cx = c.xRatio * width;
        const cy = height - 18;
        const color = coralColors[c.colorIdx % coralColors.length];
        this.drawCoral(ctx, cx, cy, c.scale, c.kind, color, isPixel, isCyber, config.glowIntensity);
      }
    }

    for (let i = 0; i < kelpCount; i++) {
      const k = nearKelps[i];
      const baseX = k.xRatio * width;
      const baseY = height - 12;
      const totalH = height * k.heightRatio;
      const color = k.hueShift === 0 ? accent : secondary;

      ctx.save();
      if (isCyber) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.moveTo(baseX, baseY);
        for (let s = 1; s <= k.segments; s++) {
          const t = s / k.segments;
          const sway =
            Math.sin(time * 1.4 + k.phase + t * 2.4) * 18 * t * config.kelpSway;
          ctx.lineTo(baseX + sway, baseY - totalH * t);
        }
        ctx.stroke();
      } else if (isPixel) {
        const segH = Math.max(6, Math.round(totalH / k.segments));
        for (let s = 0; s < k.segments; s++) {
          const t = s / k.segments;
          const sway =
            Math.sin(time * 1.3 + k.phase + t * 2.2) * 14 * t * config.kelpSway;
          const px = Math.round((baseX + sway) / 4) * 4;
          const py = Math.round((baseY - (s + 1) * segH) / 4) * 4;
          ctx.fillStyle = s % 2 === 0 ? '#186a5e' : '#2ec4b6';
          ctx.fillRect(px, py, 6, segH - 1);
          if (s === k.segments - 1) {
            ctx.fillStyle = color;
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
            Math.sin(time * 1.1 + k.phase + t * 2.1) * 16 * t * config.kelpSway;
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
        if (config.glowIntensity > 0.2) {
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.5 * Math.min(1, config.glowIntensity)})`;
          ctx.beginPath();
          ctx.arc(prevX, prevY, 2.8, 0, Math.PI * 2);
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
