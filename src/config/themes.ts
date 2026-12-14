import type {
  AquariumConfig,
  ThemeId,
  ThemeMeta,
  WaterPalette,
  WaterPaletteId,
} from '../types';

export const WATER_PALETTES: WaterPalette[] = [
  {
    id: 'deep-ocean',
    name: '深海幽蓝',
    top: '#0b2540',
    mid: '#061528',
    bottom: '#030a14',
    accent: '#4deeea',
    secondary: '#74a8ff',
  },
  {
    id: 'aurora-cyan',
    name: '极光青',
    top: '#0c3547',
    mid: '#061e2b',
    bottom: '#020c12',
    accent: '#00f5d4',
    secondary: '#56cfe1',
  },
  {
    id: 'twilight-purple',
    name: '暮光紫',
    top: '#24143d',
    mid: '#120a24',
    bottom: '#070410',
    accent: '#c77dff',
    secondary: '#72efdd',
  },
  {
    id: 'emerald-abyss',
    name: '翡翠暗绿',
    top: '#0b302a',
    mid: '#051b18',
    bottom: '#020b09',
    accent: '#64dfdf',
    secondary: '#80ed99',
  },
  {
    id: 'obsidian-black',
    name: '极简纯黑',
    top: '#0d1117',
    mid: '#07090d',
    bottom: '#020305',
    accent: '#7dd3fc',
    secondary: '#a5b4fc',
  },
  {
    id: 'cyber-indigo',
    name: '赛博暗靛',
    top: '#0d1033',
    mid: '#07081c',
    bottom: '#03030c',
    accent: '#00f0ff',
    secondary: '#ff2a85',
  },
  {
    id: 'ink-paper',
    name: '宣纸水墨',
    top: '#ebe6dc',
    mid: '#dfd8cb',
    bottom: '#cfc6b6',
    accent: '#c93b2b',
    secondary: '#2b3a3a',
  },
  {
    id: 'ink-night',
    name: '夜墨荷塘',
    top: '#151c20',
    mid: '#0f1519',
    bottom: '#0a0f12',
    accent: '#e0523c',
    secondary: '#7aa899',
  },
];

export const THEME_METAS: Record<ThemeId, ThemeMeta> = {
  'deep-sea': {
    id: 'deep-sea',
    name: '流光深海',
    subtitle: '轻赛博微光 · 极简耐看',
    defaultSignText: 'STAY CALM',
    visualPatch: {
      theme: 'deep-sea',
      waterPalette: 'deep-ocean',
      waveIntensity: 0.45,
      caustics: true,
      lightRays: true,
      lightRayIntensity: 0.65,
      bubbleDensity: 0.45,
      planktonDensity: 0.65,
      glowIntensity: 0.9,
      vignette: 0.5,
      crtScanlines: false,
      terrain: 'sand',
      kelpDensity: 0.55,
      kelpSway: 0.85,
      showCorals: false,
      signStyle: 'minimal',
      signColor: '#4deeea',
      counts: {
        koi: 3,
        jellyfish: 4,
        tetras: 14,
        tropical: 2,
        crab: 0,
      },
    },
  },
  pixel: {
    id: 'pixel',
    name: '复古像素',
    subtitle: '16-bit 电子宠物 · 吸睛爆款',
    defaultSignText: 'CHILL MODE',
    visualPatch: {
      theme: 'pixel',
      waterPalette: 'aurora-cyan',
      waveIntensity: 0.55,
      caustics: true,
      lightRays: true,
      lightRayIntensity: 0.55,
      bubbleDensity: 0.65,
      planktonDensity: 0.45,
      glowIntensity: 0.7,
      vignette: 0.35,
      crtScanlines: true,
      terrain: 'sand',
      kelpDensity: 0.75,
      kelpSway: 0.9,
      showCorals: true,
      signStyle: 'pixel',
      signColor: '#ff70a6',
      counts: {
        koi: 2,
        jellyfish: 2,
        tetras: 10,
        tropical: 4,
        crab: 1,
      },
    },
  },
  'cyber-neon': {
    id: 'cyber-neon',
    name: '赛博霓虹',
    subtitle: '全息网格 · 机械鱼群',
    defaultSignText: 'CYBER TANK',
    visualPatch: {
      theme: 'cyber-neon',
      waterPalette: 'cyber-indigo',
      waveIntensity: 0.6,
      caustics: false,
      lightRays: false,
      lightRayIntensity: 0.3,
      bubbleDensity: 0.55,
      planktonDensity: 0.7,
      glowIntensity: 1.25,
      vignette: 0.6,
      crtScanlines: true,
      terrain: 'grid',
      kelpDensity: 0.65,
      kelpSway: 1.0,
      showCorals: true,
      signStyle: 'neon',
      signColor: '#00f0ff',
      counts: {
        koi: 3,
        jellyfish: 3,
        tetras: 16,
        tropical: 3,
        crab: 1,
      },
    },
  },
  'ink-koi': {
    id: 'ink-koi',
    name: '水墨锦鲤',
    subtitle: '新中式荷塘 · 宣纸禅意',
    defaultSignText: '清风徐来',
    visualPatch: {
      theme: 'ink-koi',
      waterPalette: 'ink-paper',
      waveIntensity: 0.35,
      caustics: false,
      lightRays: false,
      lightRayIntensity: 0.25,
      bubbleDensity: 0.25,
      planktonDensity: 0.35,
      glowIntensity: 0.4,
      vignette: 0.25,
      crtScanlines: false,
      terrain: 'sand',
      kelpDensity: 0.4,
      kelpSway: 0.7,
      showCorals: false,
      signStyle: 'ink',
      signColor: '#b83227',
      counts: {
        koi: 4,
        jellyfish: 1,
        tetras: 10,
        tropical: 2,
        crab: 0,
      },
    },
  },
};

export function createDefaultConfig(): AquariumConfig {
  const deep = THEME_METAS['deep-sea'].visualPatch;
  return {
    theme: 'deep-sea',
    autoDayNight: false,
    brightness: 0.95,
    rareEasterEgg: true,

    waterPalette: deep.waterPalette ?? 'deep-ocean',
    customWaterColor: '#0c2d48',
    waveIntensity: deep.waveIntensity ?? 0.45,
    caustics: deep.caustics ?? true,
    lightRays: deep.lightRays ?? true,
    lightRayIntensity: deep.lightRayIntensity ?? 0.65,
    bubbleDensity: deep.bubbleDensity ?? 0.45,
    planktonDensity: deep.planktonDensity ?? 0.65,
    glowIntensity: deep.glowIntensity ?? 0.9,
    vignette: deep.vignette ?? 0.5,
    crtScanlines: deep.crtScanlines ?? false,

    counts: {
      koi: deep.counts?.koi ?? 3,
      jellyfish: deep.counts?.jellyfish ?? 4,
      tetras: deep.counts?.tetras ?? 14,
      tropical: deep.counts?.tropical ?? 2,
      crab: deep.counts?.crab ?? 0,
    },
    fishSize: 1.0,
    fishSpeed: 1.0,
    fishTrail: true,
    fishColorMode: 'theme',
    showFishNames: true,
    customFish: [],

    terrain: deep.terrain ?? 'sand',
    kelpDensity: deep.kelpDensity ?? 0.55,
    kelpSway: deep.kelpSway ?? 0.85,
    showCorals: deep.showCorals ?? false,
    signEnabled: true,
    signText: 'STAY CALM',
    signStyle: deep.signStyle ?? 'minimal',
    signColor: deep.signColor ?? '#4deeea',
    signPosition: 'bottom-center',

    clockEnabled: true,
    clockPosition: 'top-left',
    clock24h: true,
    clockSeconds: false,
    subtitleMode: 'offwork',
    offworkTime: '18:00',
    mottoText: '不用换水 · 绝对养不死',
    showTelemetry: false,
    clickToFeed: true,
    mouseRipple: true,
    audioEnabled: false,
    audioScene: 'deep-bubbles',
    audioVolume: 0.35,
    audioReactive: false,
    hardwareLink: true,
  };
}

export function applyThemePreset(
  current: AquariumConfig,
  themeId: ThemeId
): AquariumConfig {
  const meta = THEME_METAS[themeId];
  const prevDefault = THEME_METAS[current.theme].defaultSignText;
  const shouldSwapSignText =
    current.signText.trim() === '' || current.signText === prevDefault;

  return {
    ...current,
    ...meta.visualPatch,
    counts: {
      ...current.counts,
      ...(meta.visualPatch.counts ?? {}),
    },
    signText: shouldSwapSignText ? meta.defaultSignText : current.signText,
  };
}

function clampHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 0;
    const g = parseInt(clean[1] + clean[1], 16) || 0;
    const b = parseInt(clean[2] + clean[2], 16) || 0;
    return { r, g, b };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 10, g: 32, b: 56 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function scaleHex(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `#${clampHexByte(r * factor)}${clampHexByte(g * factor)}${clampHexByte(b * factor)}`;
}

export function resolveWaterPalette(
  paletteId: WaterPaletteId,
  customColor: string
): WaterPalette {
  if (paletteId === 'custom') {
    return {
      id: 'deep-ocean',
      name: '自定义',
      top: scaleHex(customColor, 1.05),
      mid: scaleHex(customColor, 0.55),
      bottom: scaleHex(customColor, 0.22),
      accent: '#56cfe1',
      secondary: '#a5b4fc',
    };
  }
  return (
    WATER_PALETTES.find((p) => p.id === paletteId) ?? WATER_PALETTES[0]
  );
}

const RANDOM_SIGN_PHRASES = [
  'STAY CALM',
  '正在摸鱼',
  'CHILL MODE',
  'CYBER TANK',
  '请勿投喂老板',
  'DO NOT DISTURB',
  '电子避难所',
  'DEEP FOCUS',
  '清风徐来',
];

export function generateRandomConfig(current: AquariumConfig): AquariumConfig {
  const themes: ThemeId[] = ['deep-sea', 'pixel', 'cyber-neon', 'ink-koi'];
  const theme = themes[Math.floor(Math.random() * themes.length)];
  const base = applyThemePreset(current, theme);
  const palette =
    WATER_PALETTES[Math.floor(Math.random() * WATER_PALETTES.length)];
  const colorModes: AquariumConfig['fishColorMode'][] = [
    'theme',
    'rainbow',
    'mono',
  ];
  const signColors = [palette.accent, palette.secondary, '#ff70a6', '#72efdd', '#ffd166'];

  return {
    ...base,
    waterPalette: palette.id,
    lightRays: theme !== 'cyber-neon' ? Math.random() > 0.2 : Math.random() > 0.6,
    lightRayIntensity: Number((0.35 + Math.random() * 0.5).toFixed(2)),
    caustics: theme !== 'cyber-neon' ? Math.random() > 0.25 : false,
    bubbleDensity: Number((0.3 + Math.random() * 0.6).toFixed(2)),
    planktonDensity: Number((0.35 + Math.random() * 0.55).toFixed(2)),
    glowIntensity: Number((0.75 + Math.random() * 0.6).toFixed(2)),
    fishColorMode: colorModes[Math.floor(Math.random() * colorModes.length)],
    fishSize: Number((0.85 + Math.random() * 0.4).toFixed(2)),
    fishSpeed: Number((0.75 + Math.random() * 0.55).toFixed(2)),
    counts: {
      koi: 1 + Math.floor(Math.random() * 5),
      jellyfish: 1 + Math.floor(Math.random() * 5),
      tetras: 8 + Math.floor(Math.random() * 20),
      tropical: 1 + Math.floor(Math.random() * 6),
      crab: theme === 'deep-sea' ? (Math.random() > 0.65 ? 1 : 0) : 1 + Math.floor(Math.random() * 2),
    },
    kelpDensity: Number((0.35 + Math.random() * 0.55).toFixed(2)),
    showCorals: Math.random() > 0.35,
    signText:
      RANDOM_SIGN_PHRASES[
        Math.floor(Math.random() * RANDOM_SIGN_PHRASES.length)
      ],
    signColor: signColors[Math.floor(Math.random() * signColors.length)],
  };
}
