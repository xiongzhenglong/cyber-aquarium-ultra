import type { AquariumConfig } from '../types';
import type { HudSnapshotText } from '../engine/AquariumEngine';
import { isDesktopApp, type SystemStats } from '../desktop/bridge';

export interface HudStatsProvider {
  fps: number;
  creatures: number;
  feeds: number;
  sys?: SystemStats | null;
}

export class HudOverlay {
  private root: HTMLElement;
  private config: AquariumConfig;
  private clockEl: HTMLElement;
  private timeEl: HTMLElement;
  private subEl: HTMLElement;
  private pomoControls: HTMLElement;
  private breathWrap: HTMLElement;
  private breathOrb: HTMLElement;
  private breathLabel: HTMLElement;
  private signEl: HTMLElement;
  private telemetryEl: HTMLElement;
  private timer: number | null = null;
  private breathRaf: number | null = null;
  private getStats?: () => HudStatsProvider;

  private pomoRemaining = 25 * 60;
  private pomoRunning = false;

  constructor(
    root: HTMLElement,
    initialConfig: AquariumConfig,
    getStats?: () => HudStatsProvider
  ) {
    this.root = root;
    this.config = initialConfig;
    this.getStats = getStats;

    this.root.innerHTML = `
      <div class="hud-clock" id="hud-clock">
        <div class="hud-time" id="hud-time">00:00</div>
        <div class="hud-sub" id="hud-sub"></div>
        <div class="hud-pomo-actions" id="hud-pomo-actions" hidden>
          <button type="button" class="mini-btn" data-pomo="toggle">开始</button>
          <button type="button" class="mini-btn" data-pomo="reset">重置</button>
        </div>
        <div class="hud-breath-wrap" id="hud-breath-wrap" hidden>
          <span class="breath-orb" id="breath-orb"></span>
          <span class="breath-label" id="breath-label">吸气 · 慢慢放松</span>
        </div>
      </div>
      <div class="hud-telemetry" id="hud-telemetry" hidden></div>
      <div class="hud-sign" id="hud-sign"></div>
    `;

    this.clockEl = this.root.querySelector('#hud-clock') as HTMLElement;
    this.timeEl = this.root.querySelector('#hud-time') as HTMLElement;
    this.subEl = this.root.querySelector('#hud-sub') as HTMLElement;
    this.pomoControls = this.root.querySelector('#hud-pomo-actions') as HTMLElement;
    this.breathWrap = this.root.querySelector('#hud-breath-wrap') as HTMLElement;
    this.breathOrb = this.root.querySelector('#breath-orb') as HTMLElement;
    this.breathLabel = this.root.querySelector('#breath-label') as HTMLElement;
    this.signEl = this.root.querySelector('#hud-sign') as HTMLElement;
    this.telemetryEl = this.root.querySelector('#hud-telemetry') as HTMLElement;

    this.pomoControls.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-pomo]');
      if (!btn) return;
      const action = btn.dataset.pomo;
      if (action === 'toggle') {
        this.pomoRunning = !this.pomoRunning;
        btn.textContent = this.pomoRunning ? '暂停' : '继续';
      } else if (action === 'reset') {
        this.pomoRunning = false;
        this.pomoRemaining = 25 * 60;
        const toggleBtn = this.pomoControls.querySelector('[data-pomo="toggle"]');
        if (toggleBtn) toggleBtn.textContent = '开始';
      }
      this.tick();
    });

    this.applyConfig(initialConfig);
    this.tick();
    this.timer = window.setInterval(() => {
      if (this.pomoRunning && this.config.subtitleMode === 'pomodoro') {
        if (this.pomoRemaining > 0) this.pomoRemaining--;
        else this.pomoRunning = false;
      }
      this.tick();
    }, 1000);
  }

  getSnapshotText(): HudSnapshotText {
    return {
      timeText: this.timeEl.textContent || '',
      subText:
        this.config.subtitleMode === 'breathing'
          ? this.breathLabel.textContent || ''
          : this.subEl.textContent || '',
    };
  }

  applyConfig(config: AquariumConfig): void {
    this.config = config;

    this.clockEl.hidden = !config.clockEnabled;
    this.clockEl.className = `hud-clock theme-${config.theme} pos-${config.clockPosition}`;
    this.pomoControls.hidden = config.subtitleMode !== 'pomodoro';
    this.breathWrap.hidden = config.subtitleMode !== 'breathing';

    if (config.subtitleMode === 'breathing') {
      this.startBreathLoop();
    } else {
      this.stopBreathLoop();
    }

    this.telemetryEl.hidden = !config.showTelemetry;

    this.signEl.hidden = !config.signEnabled || config.signText.trim() === '';
    this.signEl.className = `hud-sign style-${config.signStyle} pos-${config.signPosition}`;
    this.signEl.style.setProperty('--sign-color', config.signColor);
    this.signEl.textContent = config.signText;

    this.tick();
  }

  private startBreathLoop(): void {
    if (this.breathRaf !== null) return;
    const cycleSec = 14; // 4s inhale, 4s hold, 6s exhale
    const tickBreath = (ts: number) => {
      this.breathRaf = requestAnimationFrame(tickBreath);
      const t = (ts / 1000) % cycleSec;
      let scale = 0.72;
      let label = '吸气 · 慢慢放松';
      if (t < 4) {
        const p = t / 4;
        const ease = 0.5 - 0.5 * Math.cos(Math.PI * p);
        scale = 0.72 + ease * 0.45;
        label = `吸气 (${Math.ceil(4 - t)}s) · 慢慢放松`;
      } else if (t < 8) {
        scale = 1.17;
        label = `屏息 (${Math.ceil(8 - t)}s) · 保持静谧`;
      } else {
        const p = (t - 8) / 6;
        const ease = 0.5 - 0.5 * Math.cos(Math.PI * p);
        scale = 1.17 - ease * 0.45;
        label = `呼气 (${Math.ceil(14 - t)}s) · 释放压力`;
      }
      this.breathOrb.style.transform = `scale(${scale.toFixed(3)})`;
      this.breathLabel.textContent = label;
    };
    this.breathRaf = requestAnimationFrame(tickBreath);
  }

  private stopBreathLoop(): void {
    if (this.breathRaf !== null) {
      cancelAnimationFrame(this.breathRaf);
      this.breathRaf = null;
    }
  }

  private tick(): void {
    const now = new Date();
    let h = now.getHours();
    const m = now.getMinutes();
    const s = now.getSeconds();
    let suffix = '';

    if (!this.config.clock24h) {
      suffix = h >= 12 ? ' PM' : ' AM';
      h = h % 12 || 12;
    }

    const hh = String(h).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    this.timeEl.textContent = this.config.clockSeconds
      ? `${hh}:${mm}:${ss}${suffix}`
      : `${hh}:${mm}${suffix}`;

    const mode = this.config.subtitleMode;
    this.subEl.hidden = mode === 'none' || mode === 'breathing';

    if (mode === 'date') {
      const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()];
      this.subEl.textContent = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} · ${week}`;
    } else if (mode === 'offwork') {
      const [thStr, tmStr] = (this.config.offworkTime || '18:00').split(':');
      const parsedH = Number(thStr);
      const parsedM = Number(tmStr);
      const th = Number.isFinite(parsedH) ? parsedH : 18;
      const tm = Number.isFinite(parsedM) ? parsedM : 0;
      const target = new Date(now);
      target.setHours(th, tm, 0, 0);
      const diffSec = Math.floor((target.getTime() - now.getTime()) / 1000);
      if (diffSec <= 0) {
        this.subEl.textContent = '已到下班时间 · 好好休息 ✨';
      } else {
        const dh = String(Math.floor(diffSec / 3600)).padStart(2, '0');
        const dm = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
        const ds = String(diffSec % 60).padStart(2, '0');
        this.subEl.textContent = `距离下班 ${dh}:${dm}:${ds}`;
      }
    } else if (mode === 'pomodoro') {
      const pm = String(Math.floor(this.pomoRemaining / 60)).padStart(2, '0');
      const ps = String(this.pomoRemaining % 60).padStart(2, '0');
      this.subEl.textContent =
        this.pomoRemaining === 0
          ? '专注完成 · 休息一下'
          : `专注番茄钟 ${pm}:${ps}`;
    } else if (mode === 'motto') {
      this.subEl.textContent = this.config.mottoText || '';
    }

    if (this.config.showTelemetry && this.getStats) {
      const s = this.getStats();
      if (isDesktopApp() && s.sys) {
        this.telemetryEl.textContent = `CPU ${Math.round(s.sys.cpu)}% · MEM ${s.sys.memPercent}% · ${s.fps} FPS`;
      } else {
        this.telemetryEl.textContent = `FPS ${s.fps} · 生物 ${s.creatures} · 投喂 ${s.feeds}`;
      }
    }
  }

  destroy(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    this.stopBreathLoop();
  }
}
