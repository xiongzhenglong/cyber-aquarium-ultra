import type { AquariumConfig, AudioSpectrumState } from '../types';
import { resolveWaterPalette } from '../config/themes';
import type { LureState, ParticleSystem } from './ParticleSystem';

export type FishKind = 'koi' | 'jellyfish' | 'tetra' | 'tropical' | 'crab' | 'custom';

export interface SpineNode {
  x: number;
  y: number;
  angle: number;
  len: number;
}

export interface TentacleNode {
  x: number;
  y: number;
}

export interface FishEntity {
  id: string;
  kind: FishKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  depth: number; // 0.55 (far) to 1.0 (near)
  maxSpeed: number;
  size: number;
  phase: number;
  swimPhase: number;
  orderIndex: number;
  primaryColor: string;
  secondaryColor: string;
  trail: Array<{ x: number; y: number }>;
  spine?: SpineNode[];
  tentacles?: TentacleNode[][];
  eatGlow: number;
  startleTimer: number;
  customDataUrl?: string;
  customName?: string;
  customSizeScale?: number;
  crabDir?: number;
  crabPause?: number;
}

export interface RareEntity {
  active: boolean;
  kind: 'whale' | 'manta' | 'submarine';
  x: number;
  y: number;
  vx: number;
  phase: number;
}

const RAINBOW_PAIRS: Array<[string, string]> = [
  ['#00f5d4', '#00bbf9'],
  ['#ff70a6', '#ffd670'],
  ['#9b5de5', '#f15bb5'],
  ['#4deeea', '#74ee15'],
  ['#ff9770', '#ffd670'],
  ['#72efdd', '#5e60ce'],
];

export class BoidsSystem {
  entities: FishEntity[] = [];
  rare: RareEntity = {
    active: false,
    kind: 'whale',
    x: -300,
    y: 220,
    vx: 26,
    phase: 0,
  };
  private width = 1280;
  private height = 720;
  private idCounter = 1;
  private rareCooldown = 24;
  private onFishEat?: () => void;

  constructor(onFishEat?: () => void) {
    this.onFishEat = onFishEat;
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const minY = this.height < 220 ? 14 : 40;
    const maxY = Math.max(minY + 12, this.height - (this.height < 220 ? 14 : 45));
    for (const e of this.entities) {
      if (e.x > this.width) e.x = Math.random() * this.width;
      if (e.y < minY || e.y > maxY) {
        e.y = minY + Math.random() * (maxY - minY);
      }
    }
  }

  private pickColors(
    kind: FishKind,
    index: number,
    config: AquariumConfig
  ): [string, string] {
    const palette = resolveWaterPalette(
      config.waterPalette,
      config.customWaterColor
    );

    if (config.fishColorMode === 'rainbow') {
      return RAINBOW_PAIRS[index % RAINBOW_PAIRS.length];
    }
    if (config.fishColorMode === 'mono') {
      return [palette.accent, '#ffffff'];
    }

    if (config.theme === 'ink-koi') {
      if (kind === 'koi') {
        return index % 2 === 0 ? ['#d63826', '#242a2e'] : ['#e06324', '#1d2226'];
      }
      if (kind === 'jellyfish') return ['#5b8a82', '#d63826'];
      if (kind === 'tetra') return ['#344047', '#6c7c82'];
      if (kind === 'tropical') return ['#d97706', '#242a2e'];
      return ['#475569', '#94a3b8'];
    }

    if (config.theme === 'cyber-neon') {
      if (kind === 'koi') {
        return index % 2 === 0 ? ['#00f0ff', '#ff2a85'] : ['#ff2a85', '#00f0ff'];
      }
      if (kind === 'jellyfish') return ['#38bdf8', '#c084fc'];
      if (kind === 'tetra') return ['#00f0ff', '#7dd3fc'];
      if (kind === 'tropical') return ['#ff4ecd', '#00f0ff'];
      return ['#00f0ff', '#ff2a85'];
    }

    if (config.theme === 'pixel') {
      if (kind === 'koi') return ['#ff7b54', '#fff8f0'];
      if (kind === 'jellyfish') return ['#72efdd', '#c77dff'];
      if (kind === 'tetra') return ['#4cc9f0', '#f72585'];
      if (kind === 'tropical') {
        return index % 2 === 0 ? ['#ff6b35', '#ffffff'] : ['#ffd166', '#4cc9f0'];
      }
      return ['#ff595e', '#ffca3a'];
    }

    if (kind === 'koi') {
      return index % 2 === 0 ? ['#72efdd', '#48bfe3'] : ['#a5f3fc', '#60a5fa'];
    }
    if (kind === 'jellyfish') {
      return index % 2 === 0 ? ['#72efdd', '#a78bfa'] : ['#93c5fd', '#c4b5fd'];
    }
    if (kind === 'tetra') return [palette.accent, palette.secondary];
    if (kind === 'tropical') return ['#67e8f9', '#818cf8'];
    return ['#f472b6', '#fbcfe8'];
  }

  private buildSpine(
    x: number,
    y: number,
    dir: number,
    segments: number,
    segLen: number
  ): SpineNode[] {
    const spine: SpineNode[] = [];
    for (let i = 0; i < segments; i++) {
      spine.push({
        x: x - dir * i * segLen,
        y,
        angle: dir >= 0 ? 0 : Math.PI,
        len: segLen,
      });
    }
    return spine;
  }

  private buildTentacles(x: number, y: number, strands = 5, nodes = 7): TentacleNode[][] {
    const res: TentacleNode[][] = [];
    for (let s = 0; s < strands; s++) {
      const arr: TentacleNode[] = [];
      for (let n = 0; n < nodes; n++) {
        arr.push({ x: x + (s - 2) * 5, y: y + n * 7 });
      }
      res.push(arr);
    }
    return res;
  }

  private createEntity(
    kind: FishKind,
    index: number,
    config: AquariumConfig,
    custom?: { id: string; name: string; dataUrl: string; sizeScale: number }
  ): FishEntity {
    const [primaryColor, secondaryColor] = this.pickColors(kind, index, config);
    const dir = Math.random() > 0.5 ? 1 : -1;
    const isCrab = kind === 'crab';
    const isJelly = kind === 'jellyfish';
    const depth = isCrab ? 0.96 : 0.58 + Math.random() * 0.42;

    let baseSize = 24;
    let maxSpeed = 65;
    if (kind === 'koi') {
      baseSize = 52 + Math.random() * 14;
      maxSpeed = 58 + Math.random() * 18;
    } else if (kind === 'jellyfish') {
      baseSize = 26 + Math.random() * 12;
      maxSpeed = 20 + Math.random() * 10;
    } else if (kind === 'tetra') {
      baseSize = 11 + Math.random() * 4;
      maxSpeed = 88 + Math.random() * 24;
    } else if (kind === 'tropical') {
      baseSize = 26 + Math.random() * 8;
      maxSpeed = 68 + Math.random() * 18;
    } else if (kind === 'crab') {
      baseSize = 24;
      maxSpeed = 26;
    } else if (kind === 'custom') {
      baseSize = 42;
      maxSpeed = 62;
    }

    const x = Math.random() * Math.max(200, this.width);
    const padTop = this.height < 220 ? 16 : 60;
    const padBot = this.height < 220 ? 16 : 90;
    const y = isCrab
      ? this.height - (this.height < 220 ? 12 : 26)
      : padTop + Math.random() * Math.max(24, this.height - padTop - padBot);

    const spine =
      kind === 'koi'
        ? this.buildSpine(x, y, dir, 10, (baseSize * 0.115) * depth)
        : kind === 'tropical'
          ? this.buildSpine(x, y, dir, 7, (baseSize * 0.12) * depth)
          : undefined;

    const tentacles = isJelly ? this.buildTentacles(x, y, 5, 7) : undefined;
    const initPhase = Math.random() * Math.PI * 2;

    return {
      id: custom ? custom.id : `${kind}_${this.idCounter++}`,
      kind,
      x,
      y,
      vx: isCrab ? dir * 18 : isJelly ? (Math.random() - 0.5) * 12 : dir * maxSpeed * 0.7,
      vy: isCrab ? 0 : (Math.random() - 0.5) * 18,
      depth,
      maxSpeed,
      size: baseSize,
      phase: initPhase,
      swimPhase: initPhase,
      orderIndex: index,
      primaryColor,
      secondaryColor,
      trail: [],
      spine,
      tentacles,
      eatGlow: 0,
      startleTimer: 0,
      customDataUrl: custom?.dataUrl,
      customName: custom?.name,
      customSizeScale: custom?.sizeScale,
      crabDir: dir,
      crabPause: Math.random() * 3,
    };
  }

  syncWithConfig(config: AquariumConfig): void {
    const reconcileKind = (kind: Exclude<FishKind, 'custom'>, target: number) => {
      const existing = this.entities.filter((e) => e.kind === kind);
      if (existing.length < target) {
        for (let i = existing.length; i < target; i++) {
          this.entities.push(this.createEntity(kind, i, config));
        }
      } else if (existing.length > target) {
        let toRemove = existing.length - target;
        for (let i = this.entities.length - 1; i >= 0 && toRemove > 0; i--) {
          if (this.entities[i].kind === kind) {
            this.entities.splice(i, 1);
            toRemove--;
          }
        }
      }
      let idx = 0;
      for (const e of this.entities) {
        if (e.kind === kind) {
          e.orderIndex = idx;
          const [p, s] = this.pickColors(kind, idx++, config);
          e.primaryColor = p;
          e.secondaryColor = s;
        }
      }
    };

    reconcileKind('koi', config.counts.koi);
    reconcileKind('jellyfish', config.counts.jellyfish);
    reconcileKind('tetra', config.counts.tetras);
    reconcileKind('tropical', config.counts.tropical);
    reconcileKind('crab', config.counts.crab);

    const desiredIds = new Set(config.customFish.map((c) => c.id));
    this.entities = this.entities.filter(
      (e) => e.kind !== 'custom' || desiredIds.has(e.id)
    );
    const presentIds = new Set(
      this.entities.filter((e) => e.kind === 'custom').map((e) => e.id)
    );
    for (let i = 0; i < config.customFish.length; i++) {
      const cf = config.customFish[i];
      if (!presentIds.has(cf.id)) {
        this.entities.push(this.createEntity('custom', i, config, cf));
      } else {
        const match = this.entities.find((e) => e.id === cf.id);
        if (match) {
          match.orderIndex = i;
          match.customName = cf.name;
          match.customSizeScale = cf.sizeScale;
          const [p, s] = this.pickColors('custom', i, config);
          match.primaryColor = p;
          match.secondaryColor = s;
        }
      }
    }

    // Sort back-to-front by depth for authentic 3D parallax layering
    this.entities.sort((a, b) => a.depth - b.depth);
  }

  startleAt(x: number, y: number, particles: ParticleSystem): void {
    particles.addShockwave(x, y);
    for (const e of this.entities) {
      if (e.kind === 'crab') continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < 260) {
        const nx = dist > 1 ? dx / dist : Math.random() > 0.5 ? 1 : -1;
        const ny = dist > 1 ? dy / dist : -0.4;
        const boost = (1 - dist / 260) * 190 + 95;
        e.vx = nx * boost;
        e.vy = ny * boost;
        e.startleTimer = 1.1;
        if (Math.random() > 0.45) {
          particles.spawnBubbleAt(e.x, e.y, 2.2);
        }
      }
    }
  }

  update(
    dt: number,
    time: number,
    config: AquariumConfig,
    particles: ParticleSystem,
    mouse: { x: number; y: number; active: boolean },
    lure: LureState,
    audio?: AudioSpectrumState
  ): void {
    const c = audio?.active ? audio.coherence : 0;
    const energy = audio?.active ? audio.energy : 0;
    const speedScale = config.fishSpeed * (1 + c * energy * 0.14);
    const barPhase = audio ? audio.barPhase : 0;
    const tetras = this.entities.filter((e) => e.kind === 'tetra');
    const compact = this.height < 220;
    const marginX = compact ? 32 : 70;
    const marginTop = compact ? 14 : 58;
    const marginBottom = compact ? 14 : 75;

    for (const e of this.entities) {
      if (e.eatGlow > 0) e.eatGlow = Math.max(0, e.eatGlow - dt * 1.4);
      if (e.startleTimer > 0) e.startleTimer = Math.max(0, e.startleTimer - dt);

      if (e.kind === 'crab') {
        this.updateCrab(e, dt, speedScale);
        continue;
      }

      if (e.kind === 'jellyfish') {
        this.updateJellyfish(e, dt, speedScale, marginX, marginTop, marginBottom, audio);
        continue;
      }

      let ax = 0;
      let ay = 0;

      // Flocking for tetras (widens view & tightens alignment/cohesion during music)
      if (e.kind === 'tetra' && tetras.length > 1) {
        let sepX = 0;
        let sepY = 0;
        let aliX = 0;
        let aliY = 0;
        let cohX = 0;
        let cohY = 0;
        let neighbors = 0;
        const viewR = 85 + c * 175;
        const viewR2 = viewR * viewR;

        for (const other of tetras) {
          if (other === e) continue;
          const dx = other.x - e.x;
          const dy = other.y - e.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < viewR2 && d2 > 0.001) {
            const d = Math.sqrt(d2);
            neighbors++;
            aliX += other.vx;
            aliY += other.vy;
            cohX += other.x;
            cohY += other.y;
            if (d < 28) {
              sepX -= (dx / d) * (28 - d);
              sepY -= (dy / d) * (28 - d);
            }
          }
        }

        if (neighbors > 0) {
          aliX /= neighbors;
          aliY /= neighbors;
          cohX = cohX / neighbors - e.x;
          cohY = cohY / neighbors - e.y;
          ax += sepX * 2.2 + (aliX - e.vx) * (0.9 + c * 1.5) + cohX * (0.55 + c * 0.65);
          ay += sepY * 2.2 + (aliY - e.vy) * (0.9 + c * 1.5) + cohY * (0.55 + c * 0.65);
        }
      } else {
        const wanderY = Math.sin(time * 0.65 + e.phase) * 18 * (1 - c * 0.8);
        ay += wanderY;
        const signX = e.vx >= 0 ? 1 : -1;
        ax += signX * 14 * (1 - c);
      }

      // Luminous Lure Orb orbital swirling when user holds pointer
      if (lure.active) {
        const dx = lure.x - e.x;
        const dy = lure.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d < 380 && d > 1) {
          const orbitRadius = e.kind === 'tetra' ? 46 : 78;
          const pull = (d - orbitRadius) * 0.85;
          // Tangential swirl vector (perpendicular)
          const tx = -dy / d;
          const ty = dx / d;
          ax += (dx / d) * pull + tx * 145;
          ay += (dy / d) * pull + ty * 145;
        }
      }

      // Food attraction
      let nearestFood = null as (typeof particles.foods)[0] | null;
      let nearestFoodDist = 290;
      for (const f of particles.foods) {
        if (f.eaten) continue;
        const dx = f.x - e.x;
        const dy = f.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d < nearestFoodDist) {
          nearestFoodDist = d;
          nearestFood = f;
        }
      }

      if (nearestFood) {
        const dx = nearestFood.x - e.x;
        const dy = nearestFood.y - e.y;
        const d = Math.max(1, nearestFoodDist);
        ax += (dx / d) * 255;
        ay += (dy / d) * 255;
        if (d < 16 + e.size * 0.25) {
          nearestFood.eaten = true;
          e.eatGlow = 1.0;
          this.onFishEat?.();
          particles.addFeedback(
            e.x,
            e.y - e.size * 0.35,
            Math.random() > 0.35 ? 'heart' : 'bubble',
            e.primaryColor
          );
        }
      }

      // Chaos -> Order synchronized ribbon / elliptical procession when music plays
      if (c > 0.02 && !lure.active && !nearestFood && e.startleTimer <= 0) {
        if (e.kind === 'tetra') {
          let fx = 0;
          let fy = 0;
          if (compact) {
            const flowDir = Math.cos(barPhase * 0.25) >= 0 ? 1 : -1;
            const targetY =
              this.height * (0.5 + 0.2 * Math.sin(barPhase + (e.x / Math.max(1, this.width)) * Math.PI * 1.2));
            fx = flowDir * 42 * c;
            fy = (targetY - e.y) * 1.2 * c;
          } else {
            const guideX = this.width * (0.5 + 0.34 * Math.sin(barPhase * 0.55));
            const guideY = this.height * (0.46 + 0.18 * Math.sin(barPhase * 1.1));
            const tangentX = this.width * 0.34 * 0.55 * Math.cos(barPhase * 0.55);
            const tangentY = this.height * 0.18 * 1.1 * Math.cos(barPhase * 1.1);
            const tMag = Math.hypot(tangentX, tangentY) || 1;
            fx = ((guideX - e.x) * 0.35 + (tangentX / tMag) * 48) * c;
            fy = ((guideY - e.y) * 0.45 + (tangentY / tMag) * 48) * c;
          }
          const fMag = Math.hypot(fx, fy);
          if (fMag > 65) {
            fx = (fx / fMag) * 65;
            fy = (fy / fMag) * 65;
          }
          ax += fx;
          ay += fy;
        } else if (e.kind === 'koi' || e.kind === 'tropical' || e.kind === 'custom') {
          let fx = 0;
          let fy = 0;
          if (compact) {
            const usableH = Math.max(12, this.height - marginTop - marginBottom);
            const laneY = marginTop + (((e.orderIndex % 3) + 0.5) / 3) * usableH;
            fx = 28 * c;
            fy = (laneY - e.y) * 1.0 * c;
          } else {
            const laneScale = 0.78 + (e.orderIndex % 3) * 0.14;
            const cx = this.width * 0.5;
            const cy = this.height * 0.52;
            const rx = Math.max(60, this.width * 0.35 * laneScale);
            const ry = Math.max(40, this.height * 0.27 * laneScale);
            const nx = (e.x - cx) / rx;
            const ny = (e.y - cy) / ry;
            const nr = Math.hypot(nx, ny) || 1;
            const rawTx = (-ny / nr) * rx;
            const rawTy = (nx / nr) * ry;
            const tMag = Math.hypot(rawTx, rawTy) || 1;
            const tx = rawTx / tMag;
            const ty = rawTy / tMag;
            const radialErr = 1 - nr;
            fx = (tx * 34 + (nx / nr) * radialErr * 28) * c;
            fy = (ty * 34 + (ny / nr) * radialErr * 28) * c;
          }
          const maxF = 38 * c;
          const fMag = Math.hypot(fx, fy);
          if (fMag > maxF && fMag > 0.001) {
            fx = (fx / fMag) * maxF;
            fy = (fy / fMag) * maxF;
          }
          ax += fx;
          ay += fy;
        }
      }

      // Mouse ripple gentle avoidance (disabled while luring)
      if (!lure.active && config.mouseRipple && mouse.active) {
        const dx = e.x - mouse.x;
        const dy = e.y - mouse.y;
        const d = Math.hypot(dx, dy);
        const avoidR = compact ? 68 : 105;
        if (d < avoidR && d > 1) {
          const push = ((avoidR - d) / avoidR) * 200;
          ax += (dx / d) * push;
          ay += (dy / d) * push;
        }
      }

      // Soft screen edge turnaround
      if (e.x < marginX) ax += (marginX - e.x) * 3.2;
      if (e.x > this.width - marginX) ax -= (e.x - (this.width - marginX)) * 3.2;
      if (e.y < marginTop) ay += (marginTop - e.y) * 3.2;
      if (e.y > this.height - marginBottom) {
        ay -= (e.y - (this.height - marginBottom)) * 3.2;
      }

      e.vx += ax * dt;
      e.vy += ay * dt;

      const startleMult = e.startleTimer > 0 ? 1.85 : 1;
      const depthSpeed = 0.72 + e.depth * 0.28;
      const maxV =
        e.maxSpeed *
        speedScale *
        depthSpeed *
        (nearestFood ? 1.45 : lure.active ? 1.35 : 1) *
        startleMult;
      const minV = maxV * 0.35;
      const spd = Math.hypot(e.vx, e.vy) || 1;
      if (spd > maxV) {
        e.vx = (e.vx / spd) * maxV;
        e.vy = (e.vy / spd) * maxV;
      } else if (spd < minV) {
        e.vx = (e.vx / spd) * minV;
        e.vy = (e.vy / spd) * minV;
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      // Update Spine IK chain with monotonic rhythm-entrained tail wave
      if (e.spine && e.spine.length > 0) {
        this.updateSpineIK(e, dt, config, audio);
      }

      // Trail tracking (illuminates tetras smoothly during ordered music)
      const showTrail = config.fishTrail && (e.kind !== 'tetra' || c > 0.25);
      if (showTrail) {
        const last = e.trail[0];
        if (!last || Math.hypot(e.x - last.x, e.y - last.y) > 6) {
          e.trail.unshift({ x: e.x, y: e.y });
          if (e.trail.length > (e.kind === 'tetra' ? 9 : 14)) e.trail.pop();
        }
      } else if (e.trail.length > 0) {
        e.trail.length = 0;
      }
    }

    this.updateRare(dt, config);
  }

  private updateSpineIK(
    e: FishEntity,
    dt: number,
    config: AquariumConfig,
    audio?: AudioSpectrumState
  ): void {
    const spine = e.spine!;
    const segScale = config.fishSize * e.depth;
    const baseLen = (e.kind === 'koi' ? e.size * 0.115 : e.size * 0.12) * segScale;

    const headAngle = Math.atan2(e.vy, e.vx);
    spine[0].x = e.x;
    spine[0].y = e.y;
    spine[0].angle = headAngle;
    spine[0].len = baseLen;

    const baseFreq = (e.kind === 'koi' ? 5.2 : 6.8) * config.fishSpeed;
    const c = audio?.active ? audio.coherence : 0;
    const beatOmega = audio ? (Math.PI * 2) / Math.max(0.34, audio.beatPeriod) : baseFreq;
    const target = (audio ? audio.beatPhase : 0) - e.orderIndex * 0.45;
    e.swimPhase += (baseFreq * (1 - c * 0.45) + beatOmega * c * 0.45 + c * 1.3 * Math.sin(target - e.swimPhase)) * dt;

    for (let i = 1; i < spine.length; i++) {
      const prev = spine[i - 1];
      const curr = spine[i];
      curr.len = baseLen * (1 - i * 0.03);

      const dx = prev.x - curr.x;
      const dy = prev.y - curr.y;
      const ang = Math.atan2(dy, dx);
      curr.angle = ang;

      // Lateral undulation wave propagating head -> tail (strictly monotonic swimPhase)
      const waveAmp = (i / spine.length) * (e.size * 0.042 * segScale);
      const wave = Math.sin(e.swimPhase - i * 0.72) * waveAmp;
      const perpX = -Math.sin(ang);
      const perpY = Math.cos(ang);

      curr.x = prev.x - Math.cos(ang) * curr.len + perpX * wave * 0.35;
      curr.y = prev.y - Math.sin(ang) * curr.len + perpY * wave * 0.35;
    }
  }

  private updateJellyfish(
    e: FishEntity,
    dt: number,
    speedScale: number,
    marginX: number,
    marginTop: number,
    marginBottom: number,
    audio?: AudioSpectrumState
  ): void {
    const c = audio?.active ? audio.coherence : 0;
    const musicHalfOmega = audio ? Math.PI / Math.max(0.34, audio.beatPeriod) : 1.85;
    const target = (audio ? audio.beatPhase * 0.5 : 0) - e.orderIndex * 0.5;
    e.swimPhase += (1.85 * (1 - c) + musicHalfOmega * c + c * 2.5 * Math.sin(target - e.swimPhase)) * dt;

    const pulse = Math.max(0, Math.sin(e.swimPhase));
    const lift = -23 * pulse + 9;
    e.vx += Math.sin(e.swimPhase * 0.35 + e.phase) * 10 * dt;
    e.vy += (lift - e.vy) * 1.8 * dt;

    if (e.x < marginX) e.vx += 24 * dt;
    if (e.x > this.width - marginX) e.vx -= 24 * dt;
    if (e.y < marginTop + 20) e.vy += 35 * dt;
    if (e.y > this.height - marginBottom - 30) e.vy -= 45 * dt;

    e.vx = Math.max(-22, Math.min(22, e.vx));
    e.x += e.vx * dt * speedScale;
    e.y += e.vy * dt * speedScale;

    // Physically trailing tentacle chains synced with bell propulsion
    if (e.tentacles) {
      const bellW = e.size * e.depth * (0.9 + Math.sin(e.swimPhase) * 0.1);
      const segLen = Math.max(4.5, e.size * 0.22 * e.depth);
      const count = e.tentacles.length;
      for (let s = 0; s < count; s++) {
        const strand = e.tentacles[s];
        const offsetRatio = (s / (count - 1) - 0.5) * 1.1;
        strand[0].x = e.x + offsetRatio * bellW;
        strand[0].y = e.y + e.size * 0.08 * e.depth;
        for (let n = 1; n < strand.length; n++) {
          const prev = strand[n - 1];
          const curr = strand[n];
          curr.y += 16 * dt;
          curr.x += Math.sin(e.swimPhase * 1.15 + n * 0.65 + s) * 14 * dt;
          const dx = curr.x - prev.x;
          const dy = curr.y - prev.y;
          const dist = Math.hypot(dx, dy) || 1;
          curr.x = prev.x + (dx / dist) * segLen;
          curr.y = prev.y + (dy / dist) * segLen;
        }
      }
    }
  }

  private updateCrab(e: FishEntity, dt: number, speedScale: number): void {
    e.y = this.height - (this.height < 220 ? 10 : 20);
    if ((e.crabPause ?? 0) > 0) {
      e.crabPause = (e.crabPause ?? 0) - dt;
      e.vx = 0;
      if ((e.crabPause ?? 0) <= 0 && Math.random() > 0.45) {
        e.crabDir = -(e.crabDir ?? 1);
      }
      return;
    }

    const dir = e.crabDir ?? 1;
    e.vx = dir * e.maxSpeed * speedScale;
    e.x += e.vx * dt;

    if (e.x < 48) {
      e.x = 48;
      e.crabDir = 1;
    } else if (e.x > this.width - 48) {
      e.x = this.width - 48;
      e.crabDir = -1;
    }

    if (Math.random() < dt * 0.25) {
      e.crabPause = 1.2 + Math.random() * 2.4;
    }
  }

  private updateRare(dt: number, config: AquariumConfig): void {
    if (!config.rareEasterEgg) {
      this.rare.active = false;
      return;
    }

    if (!this.rare.active) {
      this.rareCooldown -= dt;
      if (this.rareCooldown <= 0) {
        const dir = Math.random() > 0.5 ? 1 : -1;
        const kind: RareEntity['kind'] =
          config.theme === 'pixel'
            ? 'submarine'
            : config.theme === 'cyber-neon'
              ? 'manta'
              : 'whale';
        this.rare = {
          active: true,
          kind,
          x: dir === 1 ? -260 : this.width + 260,
          y: this.height * (0.24 + Math.random() * 0.34),
          vx: dir * (28 + Math.random() * 14),
          phase: Math.random() * Math.PI * 2,
        };
      }
      return;
    }

    this.rare.x += this.rare.vx * dt;
    this.rare.phase += dt;
    if (
      (this.rare.vx > 0 && this.rare.x > this.width + 300) ||
      (this.rare.vx < 0 && this.rare.x < -300)
    ) {
      this.rare.active = false;
      this.rareCooldown = 45 + Math.random() * 45;
    }
  }
}
