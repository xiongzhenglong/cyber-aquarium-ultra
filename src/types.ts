export type ThemeId = 'deep-sea' | 'pixel' | 'cyber-neon' | 'ink-koi';

export type WaterPaletteId =
  | 'deep-ocean'
  | 'aurora-cyan'
  | 'twilight-purple'
  | 'emerald-abyss'
  | 'obsidian-black'
  | 'cyber-indigo'
  | 'ink-paper'
  | 'ink-night'
  | 'custom';

export type TerrainType = 'sand' | 'reef' | 'grid' | 'none';
export type SubtitleMode = 'date' | 'offwork' | 'pomodoro' | 'breathing' | 'motto' | 'none';
export type AudioScene = 'deep-bubbles' | 'rain-surface' | 'ethereal-tide';
export type SignStyle = 'neon' | 'pixel' | 'minimal' | 'ink';
export type SignPosition = 'bottom-center' | 'bottom-left' | 'bottom-right';
export type ClockPosition = 'top-left' | 'center' | 'top-center';
export type FishColorMode = 'theme' | 'rainbow' | 'mono';

export interface CustomFishItem {
  id: string;
  name: string;
  dataUrl: string;
  sizeScale: number;
  createdAt: number;
}

export interface CreatureCounts {
  koi: number;
  jellyfish: number;
  tetras: number;
  tropical: number;
  crab: number;
}

export interface AquariumConfig {
  // 1. 风格与氛围
  theme: ThemeId;
  autoDayNight: boolean;
  brightness: number; // 0.35 - 1.15
  rareEasterEgg: boolean;

  // 2. 水体与光影
  waterPalette: WaterPaletteId;
  customWaterColor: string;
  waveIntensity: number; // 0 - 1
  caustics: boolean;
  lightRays: boolean;
  lightRayIntensity: number; // 0 - 1
  bubbleDensity: number; // 0 - 1
  planktonDensity: number; // 0 - 1
  glowIntensity: number; // 0 - 1.5
  vignette: number; // 0 - 1
  crtScanlines: boolean;

  // 3. 生物与鱼群
  counts: CreatureCounts;
  fishSize: number; // 0.6 - 1.6
  fishSpeed: number; // 0.4 - 2.0
  fishTrail: boolean;
  fishColorMode: FishColorMode;
  showFishNames: boolean;
  customFish: CustomFishItem[];

  // 4. 缸底造景与霓虹灯牌
  terrain: TerrainType;
  kelpDensity: number; // 0 - 1
  kelpSway: number; // 0 - 1.5
  showCorals: boolean;
  signEnabled: boolean;
  signText: string;
  signStyle: SignStyle;
  signColor: string;
  signPosition: SignPosition;

  // 5. 屏保实用挂件与轻交互
  clockEnabled: boolean;
  clockPosition: ClockPosition;
  clock24h: boolean;
  clockSeconds: boolean;
  subtitleMode: SubtitleMode;
  offworkTime: string; // "HH:MM"
  mottoText: string;
  showTelemetry: boolean;
  clickToFeed: boolean;
  mouseRipple: boolean;
  audioEnabled: boolean;
  audioScene: AudioScene;
  audioVolume: number; // 0 - 1
  audioReactive: boolean;
  hardwareLink: boolean;
}

export interface PresetSlot {
  id: string;
  name: string;
  savedAt: number;
  config: AquariumConfig;
}

export interface AudioSpectrumState {
  active: boolean;
  bands: number[];      // 16 normalized bands (0..1)
  peaks: number[];      // 16 falling peak-hold values (0..1)
  bass: number;         // 0..1 (bands 0..2)
  mid: number;          // 0..1 (bands 3..9)
  treble: number;       // 0..1 (bands 10..15)
  kick: number;         // 0..1 decaying beat shock
  overall: number;      // 0..1
  coherence: number;    // 0..1: 0 = silent unordered chaos, 1 = music-entrained order
  beatPhase: number;    // monotonically increasing radians
  beatPeriod: number;   // estimated seconds per beat, clamped 0.34..0.95
  beatWave: number;     // 0.5 + 0.5 * Math.cos(beatPhase)
  barPhase: number;     // beatPhase * 0.25 (4-beat musical phrase cycle)
  energy: number;       // heavily smoothed 0..1 musical intensity
  melodyWave: number[]; // 16 spatially & temporally smoothed WMP Ocean Mist values (0..1)
}

export interface WaterPalette {
  id: Exclude<WaterPaletteId, 'custom'>;
  name: string;
  top: string;
  mid: string;
  bottom: string;
  accent: string;
  secondary: string;
}

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
  defaultSignText: string;
  visualPatch: Partial<AquariumConfig>;
}
