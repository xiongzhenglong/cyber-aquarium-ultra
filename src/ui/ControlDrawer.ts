import type {
  AquariumConfig,
  AudioScene,
  ClockPosition,
  FishColorMode,
  PresetSlot,
  SignPosition,
  SignStyle,
  SubtitleMode,
  TerrainType,
  ThemeId,
  WaterPaletteId,
} from '../types';
import {
  THEME_METAS,
  WATER_PALETTES,
  applyThemePreset,
  createDefaultConfig,
  generateRandomConfig,
} from '../config/themes';
import {
  decodeShareCode,
  deletePresetSlot,
  downloadConfigJson,
  encodeShareCode,
  loadPresets,
  savePresetSlot,
} from '../config/storage';
import {
  getAutostart,
  isDesktopApp,
  setAlwaysOnTop,
  setAudioReactive,
  setAutostart,
  setClickThrough,
  setWindowMode,
  type DesktopWindowState,
  type WindowMode,
} from '../desktop/bridge';

type TabId = 'theme' | 'water' | 'creatures' | 'scenery' | 'widgets' | 'presets';

interface ControlCallbacks {
  onChange: (next: AquariumConfig) => void;
  onOpenDraw: () => void;
  onToggleFullscreen: () => void;
  onEnterPureMode: () => void;
  onSnapshot: () => void;
  onToast: (msg: string) => void;
}

export class ControlDrawer {
  private drawerEl: HTMLElement;
  private quickBarEl: HTMLElement;
  private config: AquariumConfig;
  private cb: ControlCallbacks;
  private activeTab: TabId = 'theme';
  private isOpen = false;
  private presets: PresetSlot[] = loadPresets();
  private winMode: WindowMode = 'normal';
  private alwaysOnTop = false;
  private clickThrough = false;
  private autostart = false;

  constructor(
    drawerEl: HTMLElement,
    quickBarEl: HTMLElement,
    initialConfig: AquariumConfig,
    cb: ControlCallbacks
  ) {
    this.drawerEl = drawerEl;
    this.quickBarEl = quickBarEl;
    this.config = initialConfig;
    this.cb = cb;

    this.renderQuickBar();
    this.renderDrawer();

    if (isDesktopApp()) {
      void getAutostart().then((on) => {
        this.autostart = on;
        if (this.activeTab === 'widgets') this.renderDrawer();
      });
    }
  }

  get opened(): boolean {
    return this.isOpen;
  }

  get currentWinMode(): WindowMode {
    return this.winMode;
  }

  syncDesktopState(st: DesktopWindowState): void {
    this.winMode = st.mode;
    this.alwaysOnTop = st.alwaysOnTop;
    this.clickThrough = st.clickThrough;
    document.body.classList.toggle('floating-mode', st.mode === 'floating');
    document.documentElement.classList.toggle('taskbar-mode', st.mode === 'taskbar');
    document.body.classList.toggle('taskbar-mode', st.mode === 'taskbar');
    if (typeof st.audioReactive === 'boolean' && st.audioReactive !== this.config.audioReactive) {
      this.config = { ...this.config, audioReactive: st.audioReactive };
      this.cb.onChange(this.config);
    }
    if (this.activeTab === 'widgets') {
      this.renderDrawer();
    }
  }

  setOpen(open: boolean): void {
    this.isOpen = open;
    this.drawerEl.classList.toggle('open', open);
    document.body.classList.toggle('drawer-open', open);
  }

  toggle(): void {
    this.setOpen(!this.isOpen);
  }

  updateConfig(config: AquariumConfig, rerenderDrawer = false): void {
    this.config = config;
    this.renderQuickBar();
    if (rerenderDrawer) {
      this.renderDrawer();
    }
  }

  private emit(next: AquariumConfig, rerenderDrawer = false): void {
    this.config = next;
    this.cb.onChange(next);
    this.renderQuickBar();
    if (rerenderDrawer) {
      this.renderDrawer();
    }
  }

  private renderQuickBar(): void {
    const themes: ThemeId[] = ['deep-sea', 'pixel', 'cyber-neon', 'ink-koi'];
    this.quickBarEl.innerHTML = `
      <div class="quick-group">
        ${themes
          .map(
            (id) =>
              `<button type="button" class="q-pill ${this.config.theme === id ? 'active' : ''}" data-q-theme="${id}">${THEME_METAS[id].name}</button>`
          )
          .join('')}
      </div>
      <div class="quick-group">
        <button type="button" class="q-btn" data-q-action="draw" title="手绘/传图造鱼">🎨 造鱼</button>
        ${
          isDesktopApp()
            ? '<button type="button" class="q-btn" data-q-action="taskbar" title="一键贴底任务栏透明鱼缸">📌 任务栏</button>'
            : ''
        }
        <button type="button" class="q-btn" data-q-action="snapshot" title="导出高清壁纸 PNG (P)">📷 壁纸</button>
        <button type="button" class="q-btn ${this.config.audioEnabled ? 'active' : ''}" data-q-action="audio" title="水声白噪音 (M)">${this.config.audioEnabled ? '🔊' : '🔇'}</button>
        <button type="button" class="q-btn" data-q-action="pure" title="纯净屏保模式 (H)">🌙 纯净</button>
        <button type="button" class="q-btn" data-q-action="fullscreen" title="全屏 (F)">⛶</button>
        <button type="button" class="q-btn primary" data-q-action="settings" title="定制设置 (S)">⚙ 定制</button>
      </div>
    `;

    this.quickBarEl.querySelectorAll<HTMLElement>('[data-q-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.qTheme as ThemeId;
        this.emit(applyThemePreset(this.config, id), true);
      });
    });

    this.quickBarEl.querySelectorAll<HTMLElement>('[data-q-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.qAction;
        if (act === 'draw') this.cb.onOpenDraw();
        else if (act === 'taskbar') {
          this.setOpen(false);
          this.winMode = 'taskbar';
          document.documentElement.classList.add('taskbar-mode');
          document.body.classList.add('taskbar-mode');
          void setWindowMode('taskbar');
          this.cb.onToast('已贴底任务栏（右键右下角托盘图标或按 Ctrl+Alt+H 切换）');
        } else if (act === 'snapshot') this.cb.onSnapshot();
        else if (act === 'audio') {
          this.emit({ ...this.config, audioEnabled: !this.config.audioEnabled }, true);
        } else if (act === 'pure') this.cb.onEnterPureMode();
        else if (act === 'fullscreen') this.cb.onToggleFullscreen();
        else if (act === 'settings') this.toggle();
      });
    });
  }

  private renderDrawer(): void {
    const tabs: Array<{ id: TabId; label: string }> = [
      { id: 'theme', label: '风格' },
      { id: 'water', label: '水体' },
      { id: 'creatures', label: '生物' },
      { id: 'scenery', label: '造景' },
      { id: 'widgets', label: '挂件' },
      { id: 'presets', label: '预设' },
    ];

    this.drawerEl.innerHTML = `
      <div class="drawer-head">
        <div>
          <h2>赛博鱼缸定制</h2>
          <p class="drawer-sub">实时生效 · 自动保存</p>
        </div>
        <button type="button" class="icon-close" id="drawer-close" aria-label="收起">✕</button>
      </div>

      <div class="drawer-tabs">
        ${tabs
          .map(
            (t) =>
              `<button type="button" class="d-tab ${this.activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`
          )
          .join('')}
      </div>

      <div class="drawer-body" id="drawer-body">
        ${this.renderTabContent()}
      </div>

      <div class="drawer-foot">
        <button type="button" class="btn-ghost" id="btn-random">🎲 随机灵感</button>
        <button type="button" class="btn-ghost" id="btn-reset">↺ 恢复默认</button>
      </div>
    `;

    this.drawerEl.querySelector('#drawer-close')?.addEventListener('click', () => {
      this.setOpen(false);
    });

    this.drawerEl.querySelectorAll<HTMLElement>('.d-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as TabId;
        this.renderDrawer();
      });
    });

    this.drawerEl.querySelector('#btn-random')?.addEventListener('click', () => {
      this.emit(generateRandomConfig(this.config), true);
      this.cb.onToast('已生成一套随机鱼缸灵感 ✨');
    });

    this.drawerEl.querySelector('#btn-reset')?.addEventListener('click', () => {
      const fresh = createDefaultConfig();
      fresh.customFish = this.config.customFish;
      this.emit(fresh, true);
      this.cb.onToast('已恢复默认配置');
    });

    this.bindTabEvents();
  }

  private slider(
    id: string,
    label: string,
    val: number,
    min: number,
    max: number,
    step: number,
    display: string
  ): string {
    return `
      <div class="ctrl-row">
        <div class="ctrl-label">
          <span>${label}</span>
          <span class="ctrl-val" data-val-for="${id}">${display}</span>
        </div>
        <input type="range" data-bind="${id}" min="${min}" max="${max}" step="${step}" value="${val}" />
      </div>
    `;
  }

  private toggleRow(id: string, label: string, checked: boolean): string {
    return `
      <label class="toggle-row">
        <span>${label}</span>
        <input type="checkbox" data-check="${id}" ${checked ? 'checked' : ''} />
      </label>
    `;
  }

  private renderTabContent(): string {
    const c = this.config;

    if (this.activeTab === 'theme') {
      const themes: ThemeId[] = ['deep-sea', 'pixel', 'cyber-neon', 'ink-koi'];
      return `
        <div class="section-title">内置三大屏保风格</div>
        <div class="theme-cards">
          ${themes
            .map((id) => {
              const m = THEME_METAS[id];
              return `
                <button type="button" class="theme-card ${c.theme === id ? 'active' : ''}" data-pick-theme="${id}">
                  <div class="tc-name">${m.name}</div>
                  <div class="tc-sub">${m.subtitle}</div>
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="section-title">屏保与彩蛋</div>
        ${this.slider('brightness', '护眼亮度', c.brightness, 0.35, 1.15, 0.05, `${Math.round(c.brightness * 100)}%`)}
        ${this.toggleRow('autoDayNight', '随真实时间昼夜变色', c.autoDayNight)}
        ${this.toggleRow('rareEasterEgg', '稀有巨物定时游过彩蛋', c.rareEasterEgg)}
        <div class="hint-box">交互：<b>单击</b>投喂 · <b>长按</b>召唤引鱼光球 · <b>双击</b>敲鱼缸<br/>快捷键：<b>S</b> 定制 · <b>F</b> 全屏 · <b>H</b> 纯净 · <b>P</b> 拍壁纸 · <b>M</b> 静音</div>
      `;
    }

    if (this.activeTab === 'water') {
      return `
        <div class="section-title">水体色板</div>
        <div class="palette-grid">
          ${WATER_PALETTES.map(
            (p) => `
              <button type="button" class="palette-chip ${c.waterPalette === p.id ? 'active' : ''}" data-palette="${p.id}">
                <span class="p-dot" style="background:linear-gradient(135deg,${p.top},${p.accent})"></span>
                <span>${p.name}</span>
              </button>
            `
          ).join('')}
        </div>
        <div class="ctrl-row inline-split">
          <span>自定义深水底色</span>
          <input type="color" id="custom-water-color" value="${c.customWaterColor}" />
        </div>

        <div class="section-title">光影与粒子</div>
        ${this.slider('waveIntensity', '水流波动强度', c.waveIntensity, 0, 1, 0.05, `${Math.round(c.waveIntensity * 100)}%`)}
        ${this.slider('lightRayIntensity', '丁达尔顶光强弱', c.lightRayIntensity, 0, 1, 0.05, `${Math.round(c.lightRayIntensity * 100)}%`)}
        ${this.toggleRow('lightRays', '开启顶光光束', c.lightRays)}
        ${this.toggleRow('caustics', '水底焦散波纹光', c.caustics)}
        ${this.slider('bubbleDensity', '气泡密度', c.bubbleDensity, 0, 1, 0.05, `${Math.round(c.bubbleDensity * 100)}%`)}
        ${this.slider('planktonDensity', '微光浮游颗粒', c.planktonDensity, 0, 1, 0.05, `${Math.round(c.planktonDensity * 100)}%`)}
        ${this.slider('glowIntensity', '生物霓虹辉光', c.glowIntensity, 0, 1.5, 0.05, `${Math.round(c.glowIntensity * 100)}%`)}
        ${this.slider('vignette', '电影感暗角', c.vignette, 0, 1, 0.05, `${Math.round(c.vignette * 100)}%`)}
        ${this.toggleRow('crtScanlines', 'CRT 复古扫描线滤镜', c.crtScanlines)}
      `;
    }

    if (this.activeTab === 'creatures') {
      return `
        <div class="section-title">按鱼种自由配比数量</div>
        ${this.slider('count.koi', '主角锦鲤', c.counts.koi, 0, 10, 1, `${c.counts.koi} 条`)}
        ${this.slider('count.jellyfish', '发光水母', c.counts.jellyfish, 0, 8, 1, `${c.counts.jellyfish} 只`)}
        ${this.slider('count.tetras', '荧光灯鱼群', c.counts.tetras, 0, 40, 1, `${c.counts.tetras} 条`)}
        ${this.slider('count.tropical', '热带/小丑鱼', c.counts.tropical, 0, 10, 1, `${c.counts.tropical} 条`)}
        ${this.slider('count.crab', '缸底小螃蟹', c.counts.crab, 0, 3, 1, `${c.counts.crab} 只`)}

        <div class="section-title">习性与外观</div>
        ${this.slider('fishSize', '生物体型大小', c.fishSize, 0.6, 1.6, 0.05, `${c.fishSize.toFixed(2)}x`)}
        ${this.slider('fishSpeed', '游动快慢', c.fishSpeed, 0.4, 2.0, 0.05, `${c.fishSpeed.toFixed(2)}x`)}
        <div class="ctrl-row inline-split">
          <span>鱼群配色模式</span>
          <select id="sel-fish-color">
            <option value="theme" ${c.fishColorMode === 'theme' ? 'selected' : ''}>随当前主题</option>
            <option value="rainbow" ${c.fishColorMode === 'rainbow' ? 'selected' : ''}>梦幻彩虹</option>
            <option value="mono" ${c.fishColorMode === 'mono' ? 'selected' : ''}>极简统一色</option>
          </select>
        </div>
        ${this.toggleRow('fishTrail', '游动流光拖尾', c.fishTrail)}
        ${this.toggleRow('showFishNames', '显示自定义鱼名牌', c.showFishNames)}

        <div class="section-title">我的 DIY 鱼（${c.customFish.length} 条）</div>
        <button type="button" class="btn-primary full-w" id="open-draw-in-tab">🎨 手绘 / 传图新增一条鱼</button>
        <div class="custom-fish-list">
          ${
            c.customFish.length === 0
              ? '<div class="empty-tip">还没有 DIY 鱼，点击上方画一条或传表情包试试！</div>'
              : c.customFish
                  .map(
                    (f) => `
                  <div class="cf-item">
                    <img src="${f.dataUrl}" alt="fish" />
                    <span class="cf-name">${f.name || '未命名小鱼'}</span>
                    <button type="button" class="btn-del" data-del-fish="${f.id}">删除</button>
                  </div>
                `
                  )
                  .join('')
          }
        </div>
      `;
    }

    if (this.activeTab === 'scenery') {
      return `
        <div class="section-title">缸底地形与植物</div>
        <div class="ctrl-row inline-split">
          <span>缸底地形</span>
          <select id="sel-terrain">
            <option value="sand" ${c.terrain === 'sand' ? 'selected' : ''}>深海细沙</option>
            <option value="reef" ${c.terrain === 'reef' ? 'selected' : ''}>暗黑礁石</option>
            <option value="grid" ${c.terrain === 'grid' ? 'selected' : ''}>赛博全息网格</option>
            <option value="none" ${c.terrain === 'none' ? 'selected' : ''}>极简纯空</option>
          </select>
        </div>
        ${this.slider('kelpDensity', '水草茂密度', c.kelpDensity, 0, 1, 0.05, `${Math.round(c.kelpDensity * 100)}%`)}
        ${this.slider('kelpSway', '水草摇曳幅度', c.kelpSway, 0, 1.5, 0.05, `${Math.round(c.kelpSway * 100)}%`)}
        ${this.toggleRow('showCorals', '显示发光珊瑚', c.showCorals)}

        <div class="section-title">自定义发光灯牌</div>
        ${this.toggleRow('signEnabled', '显示水底灯牌', c.signEnabled)}
        <div class="ctrl-row">
          <div class="ctrl-label"><span>灯牌文案（支持中英文）</span></div>
          <input type="text" id="input-sign-text" class="text-input" maxlength="20" value="${this.escapeHtml(c.signText)}" />
        </div>
        <div class="ctrl-row inline-split">
          <span>灯牌样式</span>
          <select id="sel-sign-style">
            <option value="minimal" ${c.signStyle === 'minimal' ? 'selected' : ''}>极简微光</option>
            <option value="neon" ${c.signStyle === 'neon' ? 'selected' : ''}>赛博霓虹管</option>
            <option value="pixel" ${c.signStyle === 'pixel' ? 'selected' : ''}>复古像素牌</option>
            <option value="ink" ${c.signStyle === 'ink' ? 'selected' : ''}>水墨印章</option>
          </select>
        </div>
        <div class="ctrl-row inline-split">
          <span>灯牌位置</span>
          <select id="sel-sign-pos">
            <option value="bottom-center" ${c.signPosition === 'bottom-center' ? 'selected' : ''}>底部居中</option>
            <option value="bottom-left" ${c.signPosition === 'bottom-left' ? 'selected' : ''}>底部左侧</option>
            <option value="bottom-right" ${c.signPosition === 'bottom-right' ? 'selected' : ''}>底部右侧</option>
          </select>
        </div>
        <div class="ctrl-row inline-split">
          <span>灯牌发光颜色</span>
          <input type="color" id="input-sign-color" value="${c.signColor}" />
        </div>
      `;
    }

    if (this.activeTab === 'widgets') {
      return `
        <div class="section-title">屏保时钟与摸鱼挂件</div>
        ${this.toggleRow('clockEnabled', '显示屏保时钟', c.clockEnabled)}
        <div class="ctrl-row inline-split">
          <span>时钟位置</span>
          <select id="sel-clock-pos">
            <option value="top-left" ${c.clockPosition === 'top-left' ? 'selected' : ''}>左上角</option>
            <option value="top-center" ${c.clockPosition === 'top-center' ? 'selected' : ''}>顶部居中</option>
            <option value="center" ${c.clockPosition === 'center' ? 'selected' : ''}>正中屏保位</option>
          </select>
        </div>
        ${this.toggleRow('clock24h', '24 小时制', c.clock24h)}
        ${this.toggleRow('clockSeconds', '显示秒数', c.clockSeconds)}
        ${this.toggleRow(
          'showTelemetry',
          isDesktopApp() ? '左下角实时状态条（CPU / 内存 / FPS）' : '左下角实时状态条（帧率 / 生物 / 投喂）',
          c.showTelemetry
        )}

        <div class="ctrl-row inline-split">
          <span>副标题信息</span>
          <select id="sel-subtitle-mode">
            <option value="offwork" ${c.subtitleMode === 'offwork' ? 'selected' : ''}>下班倒计时</option>
            <option value="breathing" ${c.subtitleMode === 'breathing' ? 'selected' : ''}>4-4-6 呼吸引导解压</option>
            <option value="pomodoro" ${c.subtitleMode === 'pomodoro' ? 'selected' : ''}>25分钟番茄钟</option>
            <option value="date" ${c.subtitleMode === 'date' ? 'selected' : ''}>日期星期</option>
            <option value="motto" ${c.subtitleMode === 'motto' ? 'selected' : ''}>自定义签名</option>
            <option value="none" ${c.subtitleMode === 'none' ? 'selected' : ''}>隐藏副标题</option>
          </select>
        </div>

        ${
          c.subtitleMode === 'offwork'
            ? `<div class="ctrl-row inline-split"><span>下班时间</span><input type="time" id="input-offwork" value="${c.offworkTime}" /></div>`
            : ''
        }
        ${
          c.subtitleMode === 'motto'
            ? `<div class="ctrl-row"><input type="text" id="input-motto" class="text-input" maxlength="24" value="${this.escapeHtml(c.mottoText)}" placeholder="输入你的签名" /></div>`
            : ''
        }

        <div class="section-title">交互与水声白噪音</div>
        ${this.toggleRow('clickToFeed', '点击水面撒鱼粮喂食', c.clickToFeed)}
        ${this.toggleRow('mouseRipple', '鼠标划过产生水波与避让', c.mouseRipple)}
        ${this.toggleRow('audioEnabled', '开启水声白噪音（吃食带清脆水滴音）', c.audioEnabled)}
        <div class="ctrl-row inline-split">
          <span>声景模式</span>
          <select id="sel-audio-scene">
            <option value="deep-bubbles" ${c.audioScene === 'deep-bubbles' ? 'selected' : ''}>深海潜流与气泡</option>
            <option value="rain-surface" ${c.audioScene === 'rain-surface' ? 'selected' : ''}>细雨敲击水面</option>
            <option value="ethereal-tide" ${c.audioScene === 'ethereal-tide' ? 'selected' : ''}>空灵潮汐泛音</option>
          </select>
        </div>
        ${this.slider('audioVolume', '白噪音音量', c.audioVolume, 0, 1, 0.05, `${Math.round(c.audioVolume * 100)}%`)}
        ${
          isDesktopApp()
            ? `
          <div class="section-title">桌面与屏保控制（Windows 版）</div>
          <div class="win-mode-grid">
            <button type="button" class="btn-ghost ${this.winMode === 'normal' ? 'active' : ''}" data-win-mode="normal">正常窗口</button>
            <button type="button" class="btn-ghost ${this.winMode === 'fullscreen' ? 'active' : ''}" data-win-mode="fullscreen">全屏屏保</button>
            <button type="button" class="btn-ghost ${this.winMode === 'floating' ? 'active' : ''}" data-win-mode="floating">悬浮小窗</button>
            <button type="button" class="btn-ghost ${this.winMode === 'taskbar' ? 'active' : ''}" data-win-mode="taskbar">任务栏鱼缸</button>
            <button type="button" class="btn-ghost ${this.winMode === 'wallpaper' ? 'active' : ''}" data-win-mode="wallpaper">桌面壁纸</button>
          </div>
          <label class="toggle-row">
            <span>听歌轻律动（仅监听本机播放，不开麦）</span>
            <input type="checkbox" id="chk-audio-reactive" ${c.audioReactive ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <span>窗口始终置顶</span>
            <input type="checkbox" id="chk-aot" ${this.alwaysOnTop ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <span>鼠标穿透（托盘右键可关闭）</span>
            <input type="checkbox" id="chk-click-through" ${this.clickThrough ? 'checked' : ''} />
          </label>
          <label class="toggle-row">
            <span>开机自动启动</span>
            <input type="checkbox" id="chk-autostart" ${this.autostart ? 'checked' : ''} />
          </label>
          ${this.toggleRow('hardwareLink', 'CPU 负载联动气泡速度', c.hardwareLink)}
        `
            : ''
        }
      `;
    }

    // presets tab
    return `
      <div class="section-title">保存当前配置为预设槽（最多 5 个）</div>
      <div class="preset-save-row">
        <input type="text" id="preset-name-input" class="text-input" maxlength="14" placeholder="如：夜间助眠 / 像素摸鱼" />
        <button type="button" class="btn-primary" id="btn-save-preset">保存</button>
      </div>

      <div class="preset-list">
        ${
          this.presets.length === 0
            ? '<div class="empty-tip">暂无自定义预设，调好后点上方保存即可一键切换。</div>'
            : this.presets
                .map(
                  (p) => `
                <div class="preset-item">
                  <button type="button" class="preset-load" data-load-preset="${p.id}">
                    <span>${this.escapeHtml(p.name)}</span>
                    <small>${THEME_METAS[p.config.theme].name}</small>
                  </button>
                  <button type="button" class="btn-del" data-del-preset="${p.id}">删</button>
                </div>
              `
                )
                .join('')
        }
      </div>

      <div class="section-title">导入 / 导出分享</div>
      <div class="share-actions">
        <button type="button" class="btn-ghost" id="btn-copy-code">📋 复制配置码</button>
        <button type="button" class="btn-ghost" id="btn-export-json">⬇ 导出 JSON</button>
      </div>
      <div class="preset-save-row" style="margin-top:8px;">
        <input type="text" id="import-code-input" class="text-input" placeholder="粘贴配置码 CA1:..." />
        <button type="button" class="btn-ghost" id="btn-import-code">导入</button>
      </div>
      <label class="btn-ghost full-w file-import-btn" for="import-json-file">
        📂 从本地 .json 文件恢复配置
        <input type="file" id="import-json-file" accept=".json,application/json" hidden />
      </label>
    `;
  }

  private bindTabEvents(): void {
    // Theme picks
    this.drawerEl.querySelectorAll<HTMLElement>('[data-pick-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.pickTheme as ThemeId;
        this.emit(applyThemePreset(this.config, id), true);
      });
    });

    // Water palette picks
    this.drawerEl.querySelectorAll<HTMLElement>('[data-palette]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.palette as WaterPaletteId;
        this.emit({ ...this.config, waterPalette: id }, true);
      });
    });

    const customWater = this.drawerEl.querySelector('#custom-water-color') as HTMLInputElement | null;
    customWater?.addEventListener('input', () => {
      this.drawerEl.querySelectorAll('.palette-chip.active').forEach((el) => el.classList.remove('active'));
      this.emit({
        ...this.config,
        waterPalette: 'custom',
        customWaterColor: customWater.value,
      });
    });

    // Generic sliders (no full rerender to keep dragging silky smooth)
    this.drawerEl.querySelectorAll<HTMLInputElement>('input[data-bind]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.bind!;
        const val = Number(input.value);
        const valSpan = this.drawerEl.querySelector(`[data-val-for="${key}"]`);

        if (key.startsWith('count.')) {
          const k = key.split('.')[1] as keyof AquariumConfig['counts'];
          const unit = k === 'jellyfish' || k === 'crab' ? ' 只' : ' 条';
          if (valSpan) valSpan.textContent = `${val}${unit}`;
          this.emit({
            ...this.config,
            counts: { ...this.config.counts, [k]: val },
          });
        } else {
          if (valSpan) {
            valSpan.textContent =
              key === 'fishSize' || key === 'fishSpeed'
                ? `${val.toFixed(2)}x`
                : `${Math.round(val * 100)}%`;
          }
          this.emit({ ...this.config, [key]: val });
        }
      });
    });

    // Generic checkboxes
    this.drawerEl.querySelectorAll<HTMLInputElement>('input[data-check]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const key = chk.dataset.check! as keyof AquariumConfig;
        this.emit({ ...this.config, [key]: chk.checked });
      });
    });

    // Creatures tab extras
    const fishColorSel = this.drawerEl.querySelector('#sel-fish-color') as HTMLSelectElement | null;
    fishColorSel?.addEventListener('change', () => {
      this.emit({ ...this.config, fishColorMode: fishColorSel.value as FishColorMode });
    });

    this.drawerEl.querySelector('#open-draw-in-tab')?.addEventListener('click', () => {
      this.cb.onOpenDraw();
    });

    this.drawerEl.querySelectorAll<HTMLElement>('[data-del-fish]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delFish!;
        this.emit(
          {
            ...this.config,
            customFish: this.config.customFish.filter((f) => f.id !== id),
          },
          true
        );
      });
    });

    // Scenery tab
    const terrainSel = this.drawerEl.querySelector('#sel-terrain') as HTMLSelectElement | null;
    terrainSel?.addEventListener('change', () => {
      this.emit({ ...this.config, terrain: terrainSel.value as TerrainType });
    });

    const signInput = this.drawerEl.querySelector('#input-sign-text') as HTMLInputElement | null;
    signInput?.addEventListener('input', () => {
      this.emit({ ...this.config, signText: signInput.value });
    });

    const signStyle = this.drawerEl.querySelector('#sel-sign-style') as HTMLSelectElement | null;
    signStyle?.addEventListener('change', () => {
      this.emit({ ...this.config, signStyle: signStyle.value as SignStyle });
    });

    const signPos = this.drawerEl.querySelector('#sel-sign-pos') as HTMLSelectElement | null;
    signPos?.addEventListener('change', () => {
      this.emit({ ...this.config, signPosition: signPos.value as SignPosition });
    });

    const signColor = this.drawerEl.querySelector('#input-sign-color') as HTMLInputElement | null;
    signColor?.addEventListener('input', () => {
      this.emit({ ...this.config, signColor: signColor.value });
    });

    // Widgets tab
    const clockPos = this.drawerEl.querySelector('#sel-clock-pos') as HTMLSelectElement | null;
    clockPos?.addEventListener('change', () => {
      this.emit({ ...this.config, clockPosition: clockPos.value as ClockPosition });
    });

    const subMode = this.drawerEl.querySelector('#sel-subtitle-mode') as HTMLSelectElement | null;
    subMode?.addEventListener('change', () => {
      this.emit({ ...this.config, subtitleMode: subMode.value as SubtitleMode }, true);
    });

    const offwork = this.drawerEl.querySelector('#input-offwork') as HTMLInputElement | null;
    offwork?.addEventListener('change', () => {
      this.emit({ ...this.config, offworkTime: offwork.value || '18:00' });
    });

    const motto = this.drawerEl.querySelector('#input-motto') as HTMLInputElement | null;
    motto?.addEventListener('input', () => {
      this.emit({ ...this.config, mottoText: motto.value });
    });

    const audioScene = this.drawerEl.querySelector('#sel-audio-scene') as HTMLSelectElement | null;
    audioScene?.addEventListener('change', () => {
      this.emit({ ...this.config, audioScene: audioScene.value as AudioScene });
    });

    // Desktop-only controls
    this.drawerEl.querySelectorAll<HTMLElement>('[data-win-mode]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const mode = btn.dataset.winMode as WindowMode;
        this.winMode = mode;
        document.body.classList.toggle('floating-mode', mode === 'floating');
        document.documentElement.classList.toggle('taskbar-mode', mode === 'taskbar');
        document.body.classList.toggle('taskbar-mode', mode === 'taskbar');
        if (mode === 'floating') this.alwaysOnTop = true;
        if (mode === 'taskbar' || mode === 'wallpaper') {
          this.setOpen(false);
          this.cb.onToast(
            mode === 'taskbar'
              ? '已贴底任务栏（鼠标穿透 · 右键托盘或 Ctrl+Alt+H 控制）'
              : '已设为动态桌面壁纸（全屏时自动休眠 · 右键托盘可切回）'
          );
        }
        if (mode === 'normal') {
          this.alwaysOnTop = false;
          this.clickThrough = false;
        }
        await setWindowMode(mode);
        this.renderDrawer();
      });
    });

    const audioReactChk = this.drawerEl.querySelector('#chk-audio-reactive') as HTMLInputElement | null;
    audioReactChk?.addEventListener('change', async () => {
      const ok = await setAudioReactive(audioReactChk.checked);
      this.emit({ ...this.config, audioReactive: ok });
      this.cb.onToast(ok ? '已开启听歌轻律动（不请求麦克风）' : '已关闭听歌律动');
    });

    const aotChk = this.drawerEl.querySelector('#chk-aot') as HTMLInputElement | null;
    aotChk?.addEventListener('change', async () => {
      this.alwaysOnTop = aotChk.checked;
      await setAlwaysOnTop(this.alwaysOnTop);
    });

    const ctChk = this.drawerEl.querySelector('#chk-click-through') as HTMLInputElement | null;
    ctChk?.addEventListener('change', async () => {
      this.clickThrough = ctChk.checked;
      if (this.clickThrough) {
        this.cb.onToast('已开启鼠标穿透 · 右键右下角托盘图标可恢复');
      }
      await setClickThrough(this.clickThrough);
    });

    const autoChk = this.drawerEl.querySelector('#chk-autostart') as HTMLInputElement | null;
    autoChk?.addEventListener('change', async () => {
      const ok = await setAutostart(autoChk.checked);
      this.autostart = ok;
      this.cb.onToast(ok ? '已设置开机自启 ✓' : '已取消开机自启');
    });

    // Presets tab
    this.drawerEl.querySelector('#btn-save-preset')?.addEventListener('click', () => {
      const inp = this.drawerEl.querySelector('#preset-name-input') as HTMLInputElement;
      this.presets = savePresetSlot(inp.value, this.config);
      this.cb.onToast('已保存到预设槽 ✓');
      this.renderDrawer();
    });

    this.drawerEl.querySelectorAll<HTMLElement>('[data-load-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = this.presets.find((p) => p.id === btn.dataset.loadPreset);
        if (slot) {
          this.emit(JSON.parse(JSON.stringify(slot.config)) as AquariumConfig, true);
          this.cb.onToast(`已切换到「${slot.name}」`);
        }
      });
    });

    this.drawerEl.querySelectorAll<HTMLElement>('[data-del-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.presets = deletePresetSlot(btn.dataset.delPreset!);
        this.renderDrawer();
      });
    });

    this.drawerEl.querySelector('#btn-copy-code')?.addEventListener('click', async () => {
      const code = encodeShareCode(this.config);
      try {
        await navigator.clipboard.writeText(code);
        this.cb.onToast('配置码已复制到剪贴板 ✓');
      } catch {
        window.prompt('请手动复制配置码：', code);
      }
    });

    this.drawerEl.querySelector('#btn-export-json')?.addEventListener('click', () => {
      downloadConfigJson(this.config);
      this.cb.onToast('已导出 JSON 配置文件');
    });

    this.drawerEl.querySelector('#btn-import-code')?.addEventListener('click', () => {
      const inp = this.drawerEl.querySelector('#import-code-input') as HTMLInputElement;
      const decoded = decodeShareCode(inp.value);
      if (!decoded) {
        this.cb.onToast('配置码格式无效，请检查');
        return;
      }
      this.emit(decoded, true);
      this.cb.onToast('配置导入成功 ✓');
    });

    const jsonFile = this.drawerEl.querySelector('#import-json-file') as HTMLInputElement | null;
    jsonFile?.addEventListener('change', () => {
      const file = jsonFile.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const decoded = decodeShareCode(String(reader.result || ''));
        if (!decoded) {
          this.cb.onToast('JSON 文件格式无效');
          return;
        }
        this.emit(decoded, true);
        this.cb.onToast('已从文件恢复配置 ✓');
      };
      reader.readAsText(file);
      jsonFile.value = '';
    });
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
