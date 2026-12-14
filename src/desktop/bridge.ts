export interface SystemStats {
  cpu: number;
  memPercent: number;
  memUsedGb: number;
  memTotalGb: number;
}

export type WindowMode = 'normal' | 'fullscreen' | 'floating' | 'taskbar' | 'wallpaper';

export interface DesktopWindowState {
  mode: WindowMode;
  alwaysOnTop: boolean;
  clickThrough: boolean;
  audioReactive?: boolean;
  saved?: boolean;
}

interface TauriGlobal {
  core?: {
    invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
}

function getInvoke() {
  return (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__?.core?.invoke;
}

export function isDesktopApp(): boolean {
  return typeof getInvoke() === 'function';
}

async function safeInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  const invoke = getInvoke();
  if (!invoke) return null;
  try {
    return await invoke<T>(cmd, args);
  } catch {
    return null;
  }
}

export function getSystemStats(): Promise<SystemStats | null> {
  return safeInvoke<SystemStats>('get_system_stats');
}

export function setWindowMode(mode: WindowMode): Promise<void | null> {
  return safeInvoke<void>('set_window_mode', { mode });
}

export function setClickThrough(enabled: boolean): Promise<void | null> {
  return safeInvoke<void>('set_click_through', { enabled });
}

export function setAlwaysOnTop(enabled: boolean): Promise<void | null> {
  return safeInvoke<void>('set_always_on_top', { enabled });
}

export async function getAutostart(): Promise<boolean> {
  const res = await safeInvoke<boolean>('get_autostart');
  return Boolean(res);
}

export async function setAutostart(enabled: boolean): Promise<boolean> {
  const res = await safeInvoke<boolean>('set_autostart', { enabled });
  return Boolean(res);
}

export function exitApp(): Promise<void | null> {
  return safeInvoke<void>('exit_app');
}

export function startWindowDrag(): Promise<void | null> {
  return safeInvoke<void>('start_drag');
}

export function getDesktopState(): Promise<DesktopWindowState | null> {
  return safeInvoke<DesktopWindowState>('get_desktop_state');
}

export async function setAudioReactive(enabled: boolean): Promise<boolean> {
  const res = await safeInvoke<boolean>('set_audio_reactive', { enabled });
  return Boolean(res);
}

export function toggleWindowVisible(): Promise<void | null> {
  return safeInvoke<void>('toggle_visible');
}
