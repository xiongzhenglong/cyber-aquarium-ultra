import type { AquariumConfig, PresetSlot } from '../types';
import { createDefaultConfig } from './themes';

const CONFIG_KEY = 'cyber_aquarium_config_v1';
const PRESETS_KEY = 'cyber_aquarium_presets_v1';
const MAX_PRESETS = 5;

export function mergeWithDefaults(
  raw: Partial<AquariumConfig> | null | undefined
): AquariumConfig {
  const def = createDefaultConfig();
  if (!raw || typeof raw !== 'object') return def;

  return {
    ...def,
    ...raw,
    counts: {
      ...def.counts,
      ...(raw.counts ?? {}),
    },
    customFish: Array.isArray(raw.customFish) ? raw.customFish : def.customFish,
  };
}

export function loadConfig(): AquariumConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return createDefaultConfig();
    return mergeWithDefaults(JSON.parse(raw) as Partial<AquariumConfig>);
  } catch {
    return createDefaultConfig();
  }
}

export function saveConfig(config: AquariumConfig): boolean {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

export function loadPresets(): PresetSlot[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PresetSlot[];
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_PRESETS).map((slot) => ({
      ...slot,
      config: mergeWithDefaults(slot.config),
    }));
  } catch {
    return [];
  }
}

export function savePresetSlot(name: string, config: AquariumConfig): PresetSlot[] {
  const existing = loadPresets();
  const next: PresetSlot = {
    id: `preset_${Date.now()}`,
    name: name.trim() || '我的预设',
    savedAt: Date.now(),
    config: JSON.parse(JSON.stringify(config)) as AquariumConfig,
  };
  const list = [next, ...existing].slice(0, MAX_PRESETS);
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(list));
  } catch {
    // ignore quota error
  }
  return list;
}

export function deletePresetSlot(id: string): PresetSlot[] {
  const list = loadPresets().filter((p) => p.id !== id);
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
  return list;
}

export function encodeShareCode(config: AquariumConfig): string {
  // Exclude large uploaded image dataUrls to keep share code concise
  const compact: AquariumConfig = {
    ...config,
    customFish: [],
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return 'CA1:' + btoa(binary);
}

export function decodeShareCode(input: string): AquariumConfig | null {
  try {
    const trimmed = input.trim();
    if (trimmed.startsWith('{')) {
      return mergeWithDefaults(JSON.parse(trimmed) as Partial<AquariumConfig>);
    }
    const payload = trimmed.startsWith('CA1:') ? trimmed.slice(4) : trimmed;
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return mergeWithDefaults(JSON.parse(json) as Partial<AquariumConfig>);
  } catch {
    return null;
  }
}

export function downloadConfigJson(config: AquariumConfig): void {
  const blob = new Blob([JSON.stringify(config, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cyber-aquarium-${config.theme}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
