import type { AquariumConfig, AudioSpectrumState } from '../types';
import { hexToRgb, scaleHex } from '../config/themes';
import type { FishEntity, RareEntity } from './BoidsSystem';

// Richer pixel sprites: '.' = transparent, '#' = primary, 'h' = highlight, 's' = shadow, 'o' = secondary, 'w' = white, 'k' = dark eye
const PIXEL_CLOWNFISH_F1 = [
  '.....hhhhhh.....',
  '...##hw##wh##...',
  '..##hww##ww##s..',
  '.k##ww####ww##s.',
  '#####w####w###ss',
  '.###ww####ww#ss.',
  '...###w##w##s...',
  '.....ssssss.....',
];
const PIXEL_CLOWNFISH_F2 = [
  '.....hhhhhh.....',
  '...##hw##wh##...',
  '..##hww##ww##...',
  '.k##ww####ww###s',
  '#####w####w##sss',
  '.###ww####ww##s.',
  '...###w##w##s...',
  '.....ssssss.....',
];

const PIXEL_KOI_F1 = [
  '.......hhhhhhh........',
  '....###hoo###oo##.....',
  '..##hoooo####ooo###...',
  '.k##www#######www##oo.',
  '####www#######www####o',
  '.###www#######www##oo.',
  '..##soooo####ooo##s...',
  '....###soo###oo#s.....',
  '.......sssssss........',
];
const PIXEL_KOI_F2 = [
  '.......hhhhhhh........',
  '....###hoo###oo###....',
  '..##hoooo####ooo####..',
  '.k##www#######www###oo',
  '####www#######www###o.',
  '.###www#######www###oo',
  '..##soooo####ooo###...',
  '....###soo###oo##s....',
  '.......sssssss........',
];

const PIXEL_TROPICAL = [
  '....hhhhh...',
  '..##hooo##..',
  '.k##oooo####',
  '######oo###s',
  '.###oooo##s.',
  '..##sooo#s..',
  '....sssss...',
];

const PIXEL_JELLY = [
  '...hhhhhh...',
  '.##oooooo##.',
  '##oowwwwwo##',
  '##ssssssss##',
  '.#..o..#..o.',
  '.o..#..o..#.',
  '..#..o..#..o',
  '..o.....o...',
];

const PIXEL_CRAB_F1 = [
  '.hh......hh.',
  '###.hhhh.###',
  '.#.######.#.',
  '..#k####k#..',
  '.###ssss###.',
  '#.##.##.##.#',
  '#.#......#.#',
];
const PIXEL_CRAB_F2 = [
  'hh........hh',
  '###.hhhh.###',
  '.#.######.#.',
  '..#k####k#..',
  '.###ssss###.',
  '.#.##..##.#.',
  '.#.#....#.#.',
];

// Koi organic thickness profile (fraction of size along spine 0..9)
const KOI_WIDTH_PROFILE = [0.16, 0.27, 0.29, 0.26, 0.22, 0.17, 0.13, 0.09, 0.06, 0.035];
const TROPICAL_WIDTH_PROFILE = [0.18, 0.34, 0.36, 0.3, 0.21, 0.12, 0.05];

export class CreatureRenderer {
  private customImgCache = new Map<string, HTMLImageElement>();

  private getCustomImage(dataUrl: string): HTMLImageElement | null {
    let img = this.customImgCache.get(dataUrl);
    if (!img) {
      img = new Image();
      img.src = dataUrl;
      this.customImgCache.set(dataUrl, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  renderRare(
    ctx: CanvasRenderingContext2D,
    rare: RareEntity,
    time: number,
    config: AquariumConfig
  ): void {
    if (!rare.active) return;
    const facing = rare.vx >= 0 ? 1 : -1;
    ctx.save();
    ctx.translate(rare.x, rare.y + Math.sin(time * 0.7) * 14);
    ctx.scale(facing, 1);

    if (rare.kind === 'submarine') {
      ctx.globalAlpha = 0.45;
      const p = 6;
      const drawRect = (gx: number, gy: number, gw: number, gh: number, col: string) => {
        ctx.fillStyle = col;
        ctx.fillRect(gx * p, gy * p, gw * p, gh * p);
      };
      drawRect(-4, -5, 4, 2, '#4cc9f0');
      drawRect(-2, -3, 3, 2, '#4cc9f0');
      drawRect(-10, -1, 20, 6, '#3a86ff');
      drawRect(-13, 0, 3, 4, '#4cc9f0');
      drawRect(-5, 1, 2, 2, '#ffd166');
      drawRect(0, 1, 2, 2, '#ffd166');
      drawRect(5, 1, 2, 2, '#ffd166');
    } else if (rare.kind === 'manta') {
      ctx.globalAlpha = 0.32;
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 1.6;
      const flap = Math.sin(time * 2.2) * 14;
      ctx.beginPath();
      ctx.moveTo(75, 0);
      ctx.quadraticCurveTo(10, -68 + flap, -45, -10);
      ctx.lineTo(-120, Math.sin(time * 3) * 8);
      ctx.lineTo(-45, 10);
      ctx.quadraticCurveTo(10, 68 - flap, 75, 0);
      ctx.stroke();

      ctx.strokeStyle = '#ff2a85';
      ctx.beginPath();
      ctx.moveTo(45, 0);
      ctx.lineTo(-40, 0);
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.26;
      const tailWave = Math.sin(time * 1.4) * 12;
      const grad = ctx.createLinearGradient(-150, 0, 140, 0);
      grad.addColorStop(0, 'rgba(77, 238, 234, 0.05)');
      grad.addColorStop(0.7, 'rgba(114, 239, 221, 0.45)');
      grad.addColorStop(1, 'rgba(165, 243, 252, 0.65)');
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(130, 6);
      ctx.quadraticCurveTo(95, -38, 10, -34);
      ctx.quadraticCurveTo(-75, -26, -135, tailWave - 4);
      ctx.lineTo(-165, tailWave - 28);
      ctx.lineTo(-148, tailWave);
      ctx.lineTo(-165, tailWave + 26);
      ctx.lineTo(-135, tailWave + 6);
      ctx.quadraticCurveTo(-60, 26, 20, 30);
      ctx.quadraticCurveTo(105, 32, 130, 6);
      ctx.closePath();
      ctx.fill();

      if (config.glowIntensity > 0.2) {
        ctx.fillStyle = 'rgba(165, 243, 252, 0.72)';
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.arc(65 - i * 26, -8 + Math.sin(i) * 8, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  renderEntities(
    ctx: CanvasRenderingContext2D,
    entities: FishEntity[],
    time: number,
    config: AquariumConfig,
    audio?: AudioSpectrumState
  ): void {
    const c = audio?.active ? audio.coherence : 0;
    const audioGlow = audio?.active ? c * audio.beatWave * 0.18 : 0;
    for (const e of entities) {
      const depthAlpha = e.kind === 'custom' ? 1 : 0.56 + e.depth * 0.44;
      ctx.save();
      ctx.globalAlpha = depthAlpha;

      if (config.fishTrail && e.trail.length > 1 && e.kind !== 'crab' && e.kind !== 'jellyfish') {
        this.renderTrail(ctx, e, config, depthAlpha, c);
      }

      if (e.kind === 'custom') {
        this.renderCustomFish(ctx, e, time, config, audioGlow);
      } else if (config.theme === 'ink-koi') {
        this.renderInkEntity(ctx, e, time, config, audio);
      } else if (config.theme === 'pixel') {
        this.renderPixelEntity(ctx, e, time, config, audio);
      } else if (config.theme === 'cyber-neon') {
        this.renderCyberEntity(ctx, e, time, config, audio);
      } else {
        this.renderDeepSeaEntity(ctx, e, time, config, audioGlow, audio);
      }
      ctx.restore();
    }
  }

  private renderTrail(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    config: AquariumConfig,
    depthAlpha: number,
    coherence = 0
  ): void {
    const { r, g, b } = hexToRgb(e.primaryColor);
    for (let i = 1; i < e.trail.length; i++) {
      const pt = e.trail[i];
      const alpha =
        depthAlpha *
        (1 - i / e.trail.length) *
        (0.16 + coherence * 0.08) *
        Math.min(1.3, config.glowIntensity + e.eatGlow * 0.6);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      const rad = Math.max(1.2, e.size * e.depth * 0.11 * (1 - i / e.trail.length));
      if (config.theme === 'pixel') {
        const s = Math.max(2, Math.round(rad * 2));
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), s, s);
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private renderDeepSeaEntity(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    time: number,
    config: AquariumConfig,
    audioPulse = 0,
    audio?: AudioSpectrumState
  ): void {
    const s = e.size * config.fishSize * e.depth;
    const { r, g, b } = hexToRgb(e.primaryColor);
    const { r: r2, g: g2, b: b2 } = hexToRgb(e.secondaryColor);
    const boostGlow = config.glowIntensity + e.eatGlow * 0.7 + audioPulse * 0.55;

    if (e.kind === 'jellyfish') {
      const pulse = Math.sin(e.swimPhase);
      const bellW = s * (0.9 + pulse * 0.12);
      const bellH = s * (0.68 - pulse * 0.09);

      if (boostGlow > 0.1) {
        const aura = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, s * 1.45);
        aura.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.24 * boostGlow})`);
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(e.x, e.y, s * 1.45, 0, Math.PI * 2);
        ctx.fill();
      }

      // Physically trailing tentacle chains
      if (e.tentacles) {
        for (let t = 0; t < e.tentacles.length; t++) {
          const strand = e.tentacles[t];
          ctx.strokeStyle =
            t % 2 === 0
              ? `rgba(${r}, ${g}, ${b}, 0.56)`
              : `rgba(${r2}, ${g2}, ${b2}, 0.48)`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(strand[0].x, strand[0].y);
          for (let n = 1; n < strand.length; n++) {
            ctx.lineTo(strand[n].x, strand[n].y);
          }
          ctx.stroke();
        }
      }

      ctx.save();
      ctx.translate(e.x, e.y);
      const bellGrad = ctx.createRadialGradient(0, -bellH * 0.35, 2, 0, 0, bellW);
      bellGrad.addColorStop(0, 'rgba(255, 255, 255, 0.82)');
      bellGrad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.58)`);
      bellGrad.addColorStop(1, `rgba(${r2}, ${g2}, ${b2}, 0.22)`);
      ctx.fillStyle = bellGrad;
      ctx.beginPath();
      ctx.moveTo(-bellW, bellH * 0.12);
      ctx.bezierCurveTo(-bellW, -bellH * 1.1, bellW, -bellH * 1.1, bellW, bellH * 0.12);
      ctx.quadraticCurveTo(0, bellH * 0.28, -bellW, bellH * 0.12);
      ctx.fill();

      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.78)`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (e.kind === 'crab') {
      this.renderSmoothCrab(ctx, e, time, s, false, audio);
      return;
    }

    if (e.kind === 'tetra') {
      const angle = Math.atan2(e.vy, e.vx);
      const facingLeft = Math.abs(angle) > Math.PI / 2;
      const wag = Math.sin(time * 11 * config.fishSpeed + e.phase);
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(angle);
      if (facingLeft) ctx.scale(1, -1);

      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.9)`;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.7, s * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-s * 0.45, 0);
      ctx.lineTo(s * 0.45, 0);
      ctx.stroke();

      ctx.fillStyle = `rgba(${r2}, ${g2}, ${b2}, 0.85)`;
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, 0);
      ctx.lineTo(-s * 1.05, -s * 0.34 + wag * 2.5);
      ctx.lineTo(-s * 1.05, s * 0.34 + wag * 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    // Spine-IK organic mesh fish (koi & tropical)
    if (e.spine && e.spine.length >= 4) {
      this.renderSpineDeepSeaFish(ctx, e, s, boostGlow, time, config);
    }
  }

  private renderSpineDeepSeaFish(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    s: number,
    boostGlow: number,
    time: number,
    config: AquariumConfig
  ): void {
    const spine = e.spine!;
    const profile = e.kind === 'koi' ? KOI_WIDTH_PROFILE : TROPICAL_WIDTH_PROFILE;
    const { r, g, b } = hexToRgb(e.primaryColor);
    const { r: r2, g: g2, b: b2 } = hexToRgb(e.secondaryColor);
    const head = spine[0];
    const tail = spine[spine.length - 1];

    // Bioluminescent aura
    if (boostGlow > 0.15) {
      const glow = ctx.createRadialGradient(head.x, head.y, 2, head.x, head.y, s * 1.05);
      glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.2 * boostGlow})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(head.x, head.y, s * 1.05, 0, Math.PI * 2);
      ctx.fill();
    }

    // Compute left/right contour points from perpendicular spine normals
    const leftPts: Array<{ x: number; y: number }> = [];
    const rightPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < spine.length; i++) {
      const node = spine[i];
      const w = s * (profile[i] ?? 0.05);
      const nx = -Math.sin(node.angle);
      const ny = Math.cos(node.angle);
      leftPts.push({ x: node.x + nx * w, y: node.y + ny * w });
      rightPts.push({ x: node.x - nx * w, y: node.y - ny * w });
    }

    // Sweeping pectoral fins attached at shoulder spine[2]
    const sh = spine[2];
    const finFlutter = Math.sin(time * 5 * config.fishSpeed + e.phase) * 0.25;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.angle + side * (1.05 + finFlutter));
      ctx.fillStyle = `rgba(${r2}, ${g2}, ${b2}, 0.36)`;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * 0.22, side * s * 0.15, s * 0.38, 0);
      ctx.quadraticCurveTo(s * 0.18, -side * s * 0.08, 0, 0);
      ctx.fill();
      ctx.restore();
    }

    // Flowing forked tail fin from last spine segment
    const prevTail = spine[spine.length - 2];
    const tailAng = Math.atan2(tail.y - prevTail.y, tail.x - prevTail.x);
    const tailBackX = tail.x + Math.cos(tailAng) * s * 0.44;
    const tailBackY = tail.y + Math.sin(tailAng) * s * 0.44;
    const tPerpX = -Math.sin(tailAng) * s * 0.3;
    const tPerpY = Math.cos(tailAng) * s * 0.3;

    ctx.fillStyle = `rgba(${r2}, ${g2}, ${b2}, 0.56)`;
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.quadraticCurveTo(
      tail.x + Math.cos(tailAng) * s * 0.22 + tPerpX * 0.9,
      tail.y + Math.sin(tailAng) * s * 0.22 + tPerpY * 0.9,
      tailBackX + tPerpX,
      tailBackY + tPerpY
    );
    ctx.quadraticCurveTo(
      tail.x + Math.cos(tailAng) * s * 0.24,
      tail.y + Math.sin(tailAng) * s * 0.24,
      tailBackX - tPerpX,
      tailBackY - tPerpY
    );
    ctx.quadraticCurveTo(
      tail.x + Math.cos(tailAng) * s * 0.22 - tPerpX * 0.9,
      tail.y + Math.sin(tailAng) * s * 0.22 - tPerpY * 0.9,
      tail.x,
      tail.y
    );
    ctx.fill();

    // Organic tapered body envelope
    const bodyGrad = ctx.createLinearGradient(head.x, head.y, tail.x, tail.y);
    bodyGrad.addColorStop(0, 'rgba(235, 255, 255, 0.94)');
    bodyGrad.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, 0.88)`);
    bodyGrad.addColorStop(1, `rgba(${r2}, ${g2}, ${b2}, 0.68)`);
    ctx.fillStyle = bodyGrad;

    ctx.beginPath();
    const snoutX = head.x + Math.cos(head.angle) * s * 0.18;
    const snoutY = head.y + Math.sin(head.angle) * s * 0.18;
    ctx.moveTo(snoutX, snoutY);
    for (let i = 0; i < leftPts.length; i++) {
      ctx.lineTo(leftPts[i].x, leftPts[i].y);
    }
    for (let i = rightPts.length - 1; i >= 0; i--) {
      ctx.lineTo(rightPts[i].x, rightPts[i].y);
    }
    ctx.closePath();
    ctx.fill();

    // Bioluminescent dorsal spine line
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.42 + e.eatGlow * 0.45})`;
    ctx.lineWidth = e.kind === 'koi' ? 1.4 : 1;
    ctx.beginPath();
    ctx.moveTo(spine[1].x, spine[1].y);
    for (let i = 2; i < spine.length - 2; i++) {
      ctx.lineTo(spine[i].x, spine[i].y);
    }
    ctx.stroke();

    // Eyes on both sides of head
    const eyeOff = s * 0.085;
    const exPerp = -Math.sin(head.angle) * eyeOff;
    const eyPerp = Math.cos(head.angle) * eyeOff;
    const eyeFwdX = head.x + Math.cos(head.angle) * s * 0.03;
    const eyeFwdY = head.y + Math.sin(head.angle) * s * 0.03;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(eyeFwdX + exPerp, eyeFwdY + eyPerp, Math.max(1.4, s * 0.042), 0, Math.PI * 2);
    ctx.arc(eyeFwdX - exPerp, eyeFwdY - eyPerp, Math.max(1.4, s * 0.042), 0, Math.PI * 2);
    ctx.fill();
  }

  private renderInkEntity(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    time: number,
    config: AquariumConfig,
    audio?: AudioSpectrumState
  ): void {
    const s = e.size * config.fishSize * e.depth;
    const { r, g, b } = hexToRgb(e.primaryColor);
    const { r: r2, g: g2, b: b2 } = hexToRgb(e.secondaryColor);

    if (e.kind === 'jellyfish') {
      const pulse = Math.sin(e.swimPhase);
      const bellW = s * (0.85 + pulse * 0.1);
      const bellH = s * (0.62 - pulse * 0.08);
      if (e.tentacles) {
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.38)`;
        ctx.lineWidth = 1.2;
        for (const strand of e.tentacles) {
          ctx.beginPath();
          ctx.moveTo(strand[0].x, strand[0].y);
          for (let n = 1; n < strand.length; n++) ctx.lineTo(strand[n].x, strand[n].y);
          ctx.stroke();
        }
      }
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.28)`;
      ctx.strokeStyle = `rgba(${r2}, ${g2}, ${b2}, 0.55)`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-bellW, bellH * 0.1);
      ctx.bezierCurveTo(-bellW, -bellH, bellW, -bellH, bellW, bellH * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (e.kind === 'crab') {
      this.renderSmoothCrab(ctx, e, time, s, false, audio);
      return;
    }

    if (e.kind === 'tetra') {
      const angle = Math.atan2(e.vy, e.vx);
      const facingLeft = Math.abs(angle) > Math.PI / 2;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(angle);
      if (facingLeft) ctx.scale(1, -1);
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.72)`;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.72, s * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(${r2}, ${g2}, ${b2}, 0.55)`;
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, 0);
      ctx.lineTo(-s * 1.15, -s * 0.28);
      ctx.lineTo(-s * 1.15, s * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (e.spine && e.spine.length >= 4) {
      this.renderSpineInkKoi(ctx, e, s, time, config);
    }
  }

  private renderSpineInkKoi(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    s: number,
    time: number,
    config: AquariumConfig
  ): void {
    const spine = e.spine!;
    const profile = e.kind === 'koi' ? KOI_WIDTH_PROFILE : TROPICAL_WIDTH_PROFILE;
    const head = spine[0];
    const tail = spine[spine.length - 1];
    const prevTail = spine[spine.length - 2];
    const tailAng = Math.atan2(tail.y - prevTail.y, tail.x - prevTail.x);
    const { r, g, b } = hexToRgb(e.primaryColor);
    const { r: r2, g: g2, b: b2 } = hexToRgb(e.secondaryColor);

    const leftPts: Array<{ x: number; y: number }> = [];
    const rightPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < spine.length; i++) {
      const node = spine[i];
      const w = s * (profile[i] ?? 0.05);
      const nx = -Math.sin(node.angle);
      const ny = Math.cos(node.angle);
      leftPts.push({ x: node.x + nx * w, y: node.y + ny * w });
      rightPts.push({ x: node.x - nx * w, y: node.y - ny * w });
    }

    const snoutX = head.x + Math.cos(head.angle) * s * 0.18;
    const snoutY = head.y + Math.sin(head.angle) * s * 0.18;

    // Soft underwater drop shadow for top-down pond depth
    ctx.fillStyle = 'rgba(18, 28, 30, 0.12)';
    ctx.beginPath();
    ctx.moveTo(snoutX + 9, snoutY + 11);
    for (let i = 0; i < leftPts.length; i++) ctx.lineTo(leftPts[i].x + 9, leftPts[i].y + 11);
    for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i].x + 9, rightPts[i].y + 11);
    ctx.closePath();
    ctx.fill();

    // Flowing veil pectoral fins
    const sh = spine[2];
    const finFlutter = Math.sin(time * 4.5 * config.fishSpeed + e.phase) * 0.22;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.angle + side * (1.02 + finFlutter));
      ctx.fillStyle = 'rgba(248, 244, 236, 0.55)';
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.25)`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * 0.22, side * s * 0.15, s * 0.36, 0);
      ctx.quadraticCurveTo(s * 0.16, -side * s * 0.07, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Translucent split tail fin
    const tailBackX = tail.x + Math.cos(tailAng) * s * 0.45;
    const tailBackY = tail.y + Math.sin(tailAng) * s * 0.45;
    const tPerpX = -Math.sin(tailAng) * s * 0.3;
    const tPerpY = Math.cos(tailAng) * s * 0.3;
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.45)`;
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.quadraticCurveTo(
      tail.x + Math.cos(tailAng) * s * 0.22 + tPerpX * 0.9,
      tail.y + Math.sin(tailAng) * s * 0.22 + tPerpY * 0.9,
      tailBackX + tPerpX,
      tailBackY + tPerpY
    );
    ctx.quadraticCurveTo(
      tail.x + Math.cos(tailAng) * s * 0.22,
      tail.y + Math.sin(tailAng) * s * 0.22,
      tailBackX - tPerpX,
      tailBackY - tPerpY
    );
    ctx.quadraticCurveTo(
      tail.x + Math.cos(tailAng) * s * 0.22 - tPerpX * 0.9,
      tail.y + Math.sin(tailAng) * s * 0.22 - tPerpY * 0.9,
      tail.x,
      tail.y
    );
    ctx.fill();

    // Pearl-white koi body + ink outline
    ctx.fillStyle = '#faf6ee';
    ctx.strokeStyle = 'rgba(30, 38, 42, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(snoutX, snoutY);
    for (let i = 0; i < leftPts.length; i++) ctx.lineTo(leftPts[i].x, leftPts[i].y);
    for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Kohaku / Sanke vermilion-red & charcoal-ink dorsal spots
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.88)`;
    ctx.beginPath();
    ctx.arc(head.x, head.y, Math.max(2, s * 0.14), 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(spine[3].x, spine[3].y, Math.max(2.2, s * 0.19), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(${r2}, ${g2}, ${b2}, 0.82)`;
    ctx.beginPath();
    ctx.arc(spine[6].x, spine[6].y, Math.max(1.6, s * 0.11), 0, Math.PI * 2);
    ctx.fill();
  }

  private renderCyberEntity(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    time: number,
    config: AquariumConfig,
    audio?: AudioSpectrumState
  ): void {
    const s = e.size * config.fishSize * e.depth;

    if (e.kind === 'jellyfish') {
      const pulse = Math.sin(e.swimPhase);
      const bellW = s * (0.9 + pulse * 0.1);
      const bellH = s * (0.65 - pulse * 0.08);

      if (e.tentacles) {
        ctx.strokeStyle = e.primaryColor;
        ctx.lineWidth = 1.25;
        for (const strand of e.tentacles) {
          ctx.beginPath();
          ctx.moveTo(strand[0].x, strand[0].y);
          for (let n = 1; n < strand.length; n++) {
            ctx.lineTo(strand[n].x, strand[n].y);
          }
          ctx.stroke();
        }
      }

      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.strokeStyle = e.secondaryColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-bellW, bellH * 0.1);
      ctx.bezierCurveTo(-bellW, -bellH, bellW, -bellH, bellW, bellH * 0.1);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = e.primaryColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, -bellH * 0.22, bellW * 0.6, bellH * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (e.kind === 'crab') {
      this.renderSmoothCrab(ctx, e, time, s, true, audio);
      return;
    }

    if (e.kind === 'tetra') {
      const angle = Math.atan2(e.vy, e.vx);
      const facingLeft = Math.abs(angle) > Math.PI / 2;
      const wag = Math.sin(time * 8 * config.fishSpeed + e.phase);
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(angle);
      if (facingLeft) ctx.scale(1, -1);

      ctx.strokeStyle = e.primaryColor;
      ctx.fillStyle = e.secondaryColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(s * 0.7, 0);
      ctx.lineTo(-s * 0.4, -s * 0.3);
      ctx.lineTo(-s * 0.9, wag * s * 0.2);
      ctx.lineTo(-s * 0.4, s * 0.3);
      ctx.closePath();
      ctx.stroke();
      ctx.fillRect(-s * 0.1, -1, s * 0.4, 2);
      ctx.restore();
      return;
    }

    if (e.spine && e.spine.length >= 4) {
      this.renderSpineCyberFish(ctx, e, s);
    }
  }

  private renderSpineCyberFish(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    s: number
  ): void {
    const spine = e.spine!;
    const profile = e.kind === 'koi' ? KOI_WIDTH_PROFILE : TROPICAL_WIDTH_PROFILE;
    const head = spine[0];
    const tail = spine[spine.length - 1];
    const prevTail = spine[spine.length - 2];
    const tailAng = Math.atan2(tail.y - prevTail.y, tail.x - prevTail.x);

    // Thruster cyber tail fin
    const tailBackX = tail.x + Math.cos(tailAng) * s * 0.46;
    const tailBackY = tail.y + Math.sin(tailAng) * s * 0.46;
    const tPerpX = -Math.sin(tailAng) * s * 0.32;
    const tPerpY = Math.cos(tailAng) * s * 0.32;
    ctx.fillStyle = '#0c162e';
    ctx.strokeStyle = e.secondaryColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(tailBackX + tPerpX, tailBackY + tPerpY);
    ctx.lineTo(tail.x + Math.cos(tailAng) * s * 0.22, tail.y + Math.sin(tailAng) * s * 0.22);
    ctx.lineTo(tailBackX - tPerpX, tailBackY - tPerpY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Articulated armored plates along the real spine
    const leftPts: Array<{ x: number; y: number }> = [];
    const rightPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < spine.length; i++) {
      const node = spine[i];
      const w = s * (profile[i] ?? 0.05);
      const nx = -Math.sin(node.angle);
      const ny = Math.cos(node.angle);
      leftPts.push({ x: node.x + nx * w, y: node.y + ny * w });
      rightPts.push({ x: node.x - nx * w, y: node.y - ny * w });
    }

    ctx.fillStyle = '#09142b';
    ctx.strokeStyle = e.primaryColor;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    const snoutX = head.x + Math.cos(head.angle) * s * 0.2;
    const snoutY = head.y + Math.sin(head.angle) * s * 0.2;
    ctx.moveTo(snoutX, snoutY);
    for (let i = 0; i < leftPts.length; i++) ctx.lineTo(leftPts[i].x, leftPts[i].y);
    for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Armor rib plates & glowing core wire
    ctx.strokeStyle = e.secondaryColor;
    ctx.lineWidth = 1.05;
    for (let i = 2; i < spine.length - 2; i += 2) {
      ctx.beginPath();
      ctx.moveTo(leftPts[i].x, leftPts[i].y);
      ctx.lineTo(spine[i + 1].x, spine[i + 1].y);
      ctx.lineTo(rightPts[i].x, rightPts[i].y);
      ctx.stroke();
    }

    // Cyber eyes
    const eyeOff = s * 0.085;
    const ex = -Math.sin(head.angle) * eyeOff;
    const ey = Math.cos(head.angle) * eyeOff;
    ctx.fillStyle = e.secondaryColor;
    ctx.beginPath();
    ctx.arc(head.x + ex, head.y + ey, Math.max(1.6, s * 0.048), 0, Math.PI * 2);
    ctx.arc(head.x - ex, head.y - ey, Math.max(1.6, s * 0.048), 0, Math.PI * 2);
    ctx.fill();
  }

  private renderPixelEntity(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    time: number,
    config: AquariumConfig,
    _audio?: AudioSpectrumState
  ): void {
    const scale = Math.max(2, Math.round((e.size / 14) * config.fishSize * (0.75 + e.depth * 0.25)));
    const frame2 = Math.floor(time * 5 * config.fishSpeed + e.phase) % 2 === 1;

    let matrix = PIXEL_TROPICAL;
    if (e.kind === 'koi') matrix = frame2 ? PIXEL_KOI_F2 : PIXEL_KOI_F1;
    else if (e.kind === 'tropical') matrix = frame2 ? PIXEL_CLOWNFISH_F2 : PIXEL_CLOWNFISH_F1;
    else if (e.kind === 'jellyfish') matrix = PIXEL_JELLY;
    else if (e.kind === 'crab') matrix = frame2 && Math.abs(e.vx) > 1 ? PIXEL_CRAB_F2 : PIXEL_CRAB_F1;
    else if (e.kind === 'tetra') matrix = ['..hhh.', '.k##o#', '..sss.'];

    const rows = matrix.length;
    const cols = matrix[0].length;
    const facingRight = e.kind === 'crab' ? true : e.vx >= 0;
    const bobY =
      e.kind === 'crab'
        ? 0
        : Math.round(Math.sin(time * 4 + e.phase) * 2);

    const hiColor = scaleHex(e.primaryColor, 1.25);
    const shColor = scaleHex(e.primaryColor, 0.65);

    ctx.save();
    ctx.translate(Math.round(e.x), Math.round(e.y + bobY));
    if (facingRight && e.kind !== 'jellyfish' && e.kind !== 'crab') {
      ctx.scale(-1, 1);
    }

    const ox = -Math.floor((cols * scale) / 2);
    const oy = -Math.floor((rows * scale) / 2);

    for (let r = 0; r < rows; r++) {
      const row = matrix[r];
      for (let c = 0; c < cols; c++) {
        const ch = row[c];
        if (ch === '.') continue;
        if (ch === '#') ctx.fillStyle = e.primaryColor;
        else if (ch === 'h') ctx.fillStyle = hiColor;
        else if (ch === 's') ctx.fillStyle = shColor;
        else if (ch === 'o') ctx.fillStyle = e.secondaryColor;
        else if (ch === 'w') ctx.fillStyle = '#ffffff';
        else ctx.fillStyle = '#09111a';
        ctx.fillRect(ox + c * scale, oy + r * scale, scale, scale);
      }
    }
    ctx.restore();
  }

  private renderSmoothCrab(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    time: number,
    s: number,
    cyber = false,
    audio?: AudioSpectrumState
  ): void {
    const snap =
      audio?.active && audio.coherence > 0.4
        ? audio.beatWave > 0.92
          ? -3.5
          : 0
        : Math.sin(time * 4 + e.phase) > 0.85
          ? -4
          : 0;
    ctx.save();
    ctx.translate(e.x, e.y);

    ctx.strokeStyle = cyber ? e.primaryColor : '#ff7b54';
    ctx.fillStyle = cyber ? '#0d1630' : '#ff6b57';
    ctx.lineWidth = 2;

    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const step = Math.abs(e.vx) > 1 ? Math.sin(time * 14 + i * 2) * 3 : 0;
        ctx.beginPath();
        ctx.moveTo(side * (s * 0.25 + i * 4), 2);
        ctx.lineTo(side * (s * 0.45 + i * 5), 9 + step);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(side * s * 0.35, -3);
      ctx.lineTo(side * s * 0.55, -10 + snap);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(side * s * 0.58, -12 + snap, 4, 0, Math.PI * 1.5);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.45, s * 0.28, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    if (cyber) ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-s * 0.15, -s * 0.28, 2.2, 0, Math.PI * 2);
    ctx.arc(s * 0.15, -s * 0.28, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private renderCustomFish(
    ctx: CanvasRenderingContext2D,
    e: FishEntity,
    time: number,
    config: AquariumConfig,
    audioPulse = 0
  ): void {
    if (!e.customDataUrl) return;
    const img = this.getCustomImage(e.customDataUrl);
    if (!img) return;

    const targetW = e.size * config.fishSize * (e.customSizeScale ?? 1) * 1.4;
    const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
    const targetH = targetW * aspect;
    const facingRight = e.vx >= 0;

    ctx.save();
    ctx.translate(e.x, e.y);

    if (config.glowIntensity > 0.2 || audioPulse > 0.05) {
      const { r, g, b } = hexToRgb(e.primaryColor);
      const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, targetW * 0.65);
      aura.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.22 * (config.glowIntensity + audioPulse * 0.5)})`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, targetW * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }

    if (config.showFishNames && e.customName) {
      ctx.save();
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      const label = e.customName;
      const metrics = ctx.measureText(label);
      const padX = 8;
      const bw = metrics.width + padX * 2;
      const by = -targetH * 0.6 - 18;
      ctx.fillStyle = 'rgba(6, 16, 30, 0.72)';
      ctx.strokeStyle = 'rgba(120, 230, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-bw / 2, by - 10, bw, 20, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e8f7ff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, by);
      ctx.restore();
    }

    const tilt = Math.max(-0.35, Math.min(0.35, (e.vy / Math.max(40, Math.abs(e.vx) + 40)) * 0.4));
    ctx.rotate(facingRight ? tilt : -tilt);
    if (!facingRight) ctx.scale(-1, 1);

    const slices = 10;
    const sw = img.naturalWidth / slices;
    const dw = targetW / slices;
    for (let i = 0; i < slices; i++) {
      const tailFactor = 1 - i / slices;
      const waveY =
        Math.sin(time * 7 * config.fishSpeed + e.phase + i * 0.55) *
        4.5 *
        tailFactor;
      ctx.drawImage(
        img,
        i * sw,
        0,
        sw,
        img.naturalHeight,
        -targetW / 2 + i * dw,
        -targetH / 2 + waveY,
        dw + 0.6,
        targetH
      );
    }

    ctx.restore();
  }
}
