export type ThemeId = 'deep-sea' | 'pixel' | 'cyber-neon';

export type WaterPaletteId =
  | 'deep-ocean'
  | 'aurora-cyan'
  | 'twilight-purple'
  | 'emerald-abyss'
  | 'obsidian-black'
  | 'cyber-indigo'
  | 'custom';

export type TerrainType = 'sand' | 'reef' | 'grid' | 'none';
export type SubtitleMode = 'date' | 'offwork' | 'pomodoro' | 'breathing' | 'motto' | 'none';
export type AudioScene = 'deep-bubbles' | 'rain-surface' | 'ethereal-tide';
export type SignStyle = 'neon' | 'pixel' | 'minimal';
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
  hardwareLink: boolean;
}

export interface PresetSlot {
  id: string;
  name: string;
  savedAt: number;
  config: AquariumConfig;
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
