import './styles/main.css';
import type { AquariumConfig } from './types';
import { loadConfig, saveConfig } from './config/storage';
import { AquariumEngine } from './engine/AquariumEngine';
import { AmbientAudio } from './audio/AmbientAudio';
import { HudOverlay } from './ui/HudOverlay';
import { ControlDrawer } from './ui/ControlDrawer';
import { DrawFishModal } from './ui/DrawFishModal';
import {
  exitApp,
  getDesktopState,
  getSystemStats,
  isDesktopApp,
  setAudioReactive,
  setWindowMode,
  startWindowDrag,
  type DesktopWindowState,
  type SystemStats,
} from './desktop/bridge';

function bootstrap(): void {
  const canvas = document.getElementById('aquarium-canvas') as HTMLCanvasElement;
  const crtOverlay = document.getElementById('crt-overlay') as HTMLElement;
  const hudEl = document.getElementById('hud-overlay') as HTMLElement;
  const quickBarEl = document.getElementById('quick-bar') as HTMLElement;
  const drawerEl = document.getElementById('control-drawer') as HTMLElement;
  const modalEl = document.getElementById('draw-modal') as HTMLElement;
  const toastEl = document.getElementById('toast-container') as HTMLElement;
  const dragStripEl = document.getElementById('drag-strip');

  dragStripEl?.addEventListener('pointerdown', (ev) => {
    if (isDesktopApp() && ev.button === 0) {
      void startWindowDrag();
    }
  });

  let config: AquariumConfig = loadConfig();
  let pureMode = false;
  let idleTimer: number | null = null;
  let toastTimer: number | null = null;
  let latestSys: SystemStats | null = null;

  const showToast = (msg: string) => {
    toastEl.innerHTML = `<div class="toast">${msg}</div>`;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.innerHTML = '';
    }, 2400);
  };

  const audio = new AmbientAudio();
  const engine = new AquariumEngine(
    canvas,
    config,
    () => {
      audio.unlock();
    },
    () => {
      audio.playEatChime();
    },
    () => {
      if (isDesktopApp()) void startWindowDrag();
    }
  );
  const hud = new HudOverlay(hudEl, config, () => ({
    ...engine.getStats(),
    sys: latestSys,
  }));

  const applyAll = (next: AquariumConfig) => {
    config = next;
    saveConfig(config);
    engine.updateConfig(config);
    hud.applyConfig(config);
    crtOverlay.classList.toggle('active', config.crtScanlines);
    audio.setState(config.audioEnabled, config.audioVolume, config.audioScene);
  };

  const downloadSnapshot = () => {
    const url = engine.exportWallpaperDataUrl(hud.getSnapshotText());
    const a = document.createElement('a');
    a.href = url;
    a.download = `cyber-aquarium-${config.theme}.png`;
    a.click();
    showToast('高清壁纸已保存为 PNG 📷');
  };

  const toggleFullscreen = async () => {
    if (isDesktopApp()) {
      const nextMode = drawer.currentWinMode === 'fullscreen' ? 'normal' : 'fullscreen';
      await setWindowMode(nextMode);
      const st = await getDesktopState();
      if (st) drawer.syncDesktopState(st);
      return;
    }
    if (!document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        showToast('浏览器限制了全屏，请按 F11');
      }
    } else {
      await document.exitFullscreen();
    }
  };

  const setPureMode = (on: boolean) => {
    pureMode = on;
    document.body.classList.toggle('pure-mode', on);
    if (on) {
      drawer.setOpen(false);
      showToast('已进入纯净屏保模式，按 H 或 Esc 退出');
    }
  };

  const drawer = new ControlDrawer(drawerEl, quickBarEl, config, {
    onChange: (next) => applyAll(next),
    onOpenDraw: () => drawModal.open(),
    onToggleFullscreen: () => void toggleFullscreen(),
    onEnterPureMode: () => setPureMode(true),
    onSnapshot: () => downloadSnapshot(),
    onToast: showToast,
  });

  const drawModal = new DrawFishModal(modalEl, (newFish) => {
    const next: AquariumConfig = {
      ...config,
      customFish: [...config.customFish, newFish],
    };
    applyAll(next);
    drawer.updateConfig(next, true);
    showToast(`「${newFish.name || '小鱼'}」已游入鱼缸 ✨`);
  });

  // Expose tray hooks for native tray menu, window state sync, eco auto-pause & audio pulse
  const winAny = window as unknown as {
    __openCyberDrawer?: () => void;
    __syncDesktopState?: (st: DesktopWindowState) => void;
    __setHostPaused?: (paused: boolean) => void;
    __onAudioLevel?: (level: number) => void;
    __onAudioFft?: (bands: number[]) => void;
    __onNativeCursor?: (x: number, y: number, click: number) => void;
  };
  winAny.__openCyberDrawer = () => {
    if (pureMode) setPureMode(false);
    drawer.setOpen(true);
  };
  winAny.__syncDesktopState = (st) => {
    engine.setTransparentMode(st.mode === 'taskbar');
    engine.setFloatingDragEnabled(st.mode === 'floating');
    drawer.syncDesktopState(st);
  };
  winAny.__setHostPaused = (paused) => {
    engine.setHostPaused(Boolean(paused));
  };
  winAny.__onAudioLevel = (level) => {
    engine.setAudioLevel(Number(level) || 0);
  };
  winAny.__onAudioFft = (bands) => {
    if (Array.isArray(bands)) engine.setAudioFft(bands);
  };
  winAny.__onNativeCursor = (x, y, click) => {
    engine.handleNativeCursor(Number(x), Number(y), Number(click) || 0);
  };

  // Initial sync
  crtOverlay.classList.toggle('active', config.crtScanlines);
  audio.setState(config.audioEnabled, config.audioVolume, config.audioScene);
  engine.start();

  // Desktop mode: hardware telemetry polling + initial state + Windows .scr launch modes
  if (isDesktopApp()) {
    void getDesktopState().then((st) => {
      if (st) {
        engine.setTransparentMode(st.mode === 'taskbar');
        engine.setFloatingDragEnabled(st.mode === 'floating');
        if (!st.saved && config.audioReactive) {
          void setAudioReactive(true).then((ok) => {
            drawer.syncDesktopState({ ...st, audioReactive: ok });
          });
        } else {
          drawer.syncDesktopState(st);
        }
      }
    });
    const pollStats = async () => {
      const sys = await getSystemStats();
      if (sys) {
        latestSys = sys;
        engine.setHardwareLoad(sys.cpu);
      }
    };
    void pollStats();
    window.setInterval(() => void pollStats(), 1500);

    const modeParam = new URLSearchParams(window.location.search).get('mode');
    if (modeParam === 'screensaver') {
      setPureMode(true);
      const startTs = performance.now();
      let startPos: { x: number; y: number } | null = null;
      const exitSaver = () => {
        if (performance.now() - startTs < 1200) return;
        void exitApp();
      };
      window.addEventListener('keydown', exitSaver);
      window.addEventListener('pointerdown', exitSaver);
      window.addEventListener('pointermove', (ev) => {
        if (performance.now() - startTs < 1200) return;
        if (!startPos) {
          startPos = { x: ev.clientX, y: ev.clientY };
          return;
        }
        if (Math.hypot(ev.clientX - startPos.x, ev.clientY - startPos.y) > 24) {
          void exitApp();
        }
      });
    } else if (modeParam === 'config') {
      drawer.setOpen(true);
    }
  }

  // Smart top-edge wake for quick-bar + immediate hide on canvas click so interaction stays unobstructed
  let isOverQuickBar = false;
  const hideQuickBarNow = () => {
    if (idleTimer !== null) {
      window.clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (!drawer.opened && !drawModal.isOpen()) {
      quickBarEl.classList.add('idle-hidden');
    }
  };
  const scheduleQuickBarHide = (ms: number) => {
    if (idleTimer !== null) window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (!isOverQuickBar && !drawer.opened && !drawModal.isOpen()) {
        quickBarEl.classList.add('idle-hidden');
      }
    }, ms);
  };
  const showQuickBar = (hideDelayMs = 1400) => {
    if (pureMode || drawer.opened || drawModal.isOpen() || drawer.currentWinMode === 'taskbar') return;
    quickBarEl.classList.remove('idle-hidden');
    if (!isOverQuickBar) scheduleQuickBarHide(hideDelayMs);
  };

  quickBarEl.addEventListener('pointerenter', () => {
    isOverQuickBar = true;
    if (idleTimer !== null) {
      window.clearTimeout(idleTimer);
      idleTimer = null;
    }
  });
  quickBarEl.addEventListener('pointerleave', () => {
    isOverQuickBar = false;
    scheduleQuickBarHide(850);
  });
  window.addEventListener('pointermove', (ev) => {
    if (pureMode || drawer.opened || drawModal.isOpen() || drawer.currentWinMode === 'taskbar') return;
    const hotY = drawer.currentWinMode === 'floating' ? 64 : 72;
    if (ev.clientY <= hotY || isOverQuickBar) {
      showQuickBar(1400);
    } else if (!quickBarEl.classList.contains('idle-hidden')) {
      scheduleQuickBarHide(650);
    }
  });
  canvas.addEventListener('pointerdown', () => {
    audio.unlock();
    hideQuickBarNow();
  });
  showQuickBar(2400);

  // Prevent accidental file drops from navigating WebView2 away from the aquarium
  window.addEventListener('dragover', (ev) => ev.preventDefault());
  window.addEventListener('drop', (ev) => ev.preventDefault());

  // Keyboard shortcuts
  window.addEventListener('keydown', (ev) => {
    const target = ev.target as HTMLElement | null;
    const tag = target?.tagName;
    const inputType = tag === 'INPUT' ? (target as HTMLInputElement).type : '';
    const isTextEntry =
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      (tag === 'INPUT' &&
        inputType !== 'range' &&
        inputType !== 'checkbox' &&
        inputType !== 'radio' &&
        inputType !== 'button' &&
        inputType !== 'color');

    if (ev.key === 'Escape') {
      if (drawModal.isOpen()) drawModal.close();
      else if (drawer.opened) drawer.setOpen(false);
      else if (pureMode) setPureMode(false);
      else if (isDesktopApp() && drawer.currentWinMode === 'fullscreen') void toggleFullscreen();
      return;
    }

    if (isTextEntry) return;

    const k = ev.key.toLowerCase();
    if (k === 's') {
      ev.preventDefault();
      if (pureMode) setPureMode(false);
      drawer.toggle();
    } else if (k === 'f' || (ev.key === 'F11' && isDesktopApp())) {
      ev.preventDefault();
      void toggleFullscreen();
    } else if (k === 'h') {
      ev.preventDefault();
      setPureMode(!pureMode);
    } else if (k === 'm') {
      ev.preventDefault();
      const next = { ...config, audioEnabled: !config.audioEnabled };
      applyAll(next);
      drawer.updateConfig(next, true);
      showToast(next.audioEnabled ? '白噪音已开启 🔊' : '白噪音已静音 🔇');
    } else if (k === 'p') {
      ev.preventDefault();
      downloadSnapshot();
    } else if (ev.code === 'Space') {
      ev.preventDefault();
      engine.dropCenterFood();
    }
  });
}

bootstrap();
