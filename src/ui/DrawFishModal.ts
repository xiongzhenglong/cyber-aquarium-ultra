import type { CustomFishItem } from '../types';

export class DrawFishModal {
  private root: HTMLElement;
  private onAddFish: (fish: CustomFishItem) => void;
  private onClose?: () => void;

  private activeTab: 'draw' | 'upload' = 'draw';
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private previewCanvas!: HTMLCanvasElement;
  private previewCtx!: CanvasRenderingContext2D;
  private previewRaf: number | null = null;

  private drawing = false;
  private brushColor = '#4deeea';
  private brushSize = 6;
  private isEraser = false;
  private strokes: ImageData[] = [];
  private uploadedDataUrl: string | null = null;
  private uploadRoundBadge = false;

  constructor(
    root: HTMLElement,
    onAddFish: (fish: CustomFishItem) => void,
    onClose?: () => void
  ) {
    this.root = root;
    this.onAddFish = onAddFish;
    this.onClose = onClose;
    this.render();
  }

  open(): void {
    this.root.hidden = false;
    this.startPreviewLoop();
  }

  close(): void {
    this.root.hidden = true;
    if (this.previewRaf !== null) {
      cancelAnimationFrame(this.previewRaf);
      this.previewRaf = null;
    }
    this.onClose?.();
  }

  isOpen(): boolean {
    return !this.root.hidden;
  }

  private render(): void {
    this.root.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="DIY 专属小鱼">
        <div class="modal-head">
          <h3>DIY 专属小鱼 · 放生入缸</h3>
          <button type="button" class="icon-close" id="draw-close" aria-label="关闭">✕</button>
        </div>

        <div class="modal-tabs">
          <button type="button" class="tab-pill active" data-mode="draw">手绘涂鸦造鱼</button>
          <button type="button" class="tab-pill" data-mode="upload">上传图片变鱼</button>
        </div>

        <div id="pane-draw" class="modal-pane">
          <div class="draw-tip">提示：鱼头朝<strong>右侧</strong>画，游动摆尾方向最自然</div>
          <div class="draw-stage">
            <canvas id="draw-canvas" width="380" height="220"></canvas>
            <div class="preview-box">
              <div class="preview-label">游动预览</div>
              <canvas id="preview-canvas" width="140" height="100"></canvas>
            </div>
          </div>

          <div class="draw-toolbar">
            <div class="color-swatches">
              ${['#4deeea', '#ff70a6', '#ffd166', '#72efdd', '#a5b4fc', '#ffffff']
                .map(
                  (c, idx) =>
                    `<button type="button" class="swatch ${idx === 0 ? 'active' : ''}" data-color="${c}" style="background:${c}"></button>`
                )
                .join('')}
              <input type="color" id="draw-color-picker" value="#4deeea" title="自定义画笔颜色" />
            </div>

            <div class="tool-actions">
              <label class="inline-range">
                <span>笔刷</span>
                <input type="range" id="draw-brush-size" min="2" max="18" value="6" />
              </label>
              <button type="button" class="btn-ghost" id="draw-eraser">橡皮擦</button>
              <button type="button" class="btn-ghost" id="draw-undo">撤销</button>
              <button type="button" class="btn-ghost" id="draw-clear">清空</button>
            </div>
          </div>
        </div>

        <div id="pane-upload" class="modal-pane" hidden>
          <label class="upload-dropzone" for="fish-file-input">
            <input type="file" id="fish-file-input" accept="image/*" hidden />
            <div id="upload-preview-wrap">
              <div class="upload-hint">点击选择宠物照、头像或透明 PNG 表情包</div>
              <div class="upload-sub">自动轻量化压缩（≤160px），不占存储空间</div>
            </div>
          </label>
          <label class="checkbox-row">
            <input type="checkbox" id="upload-circle-crop" />
            <span>裁成圆形发光徽章（适合正方形头像/照片）</span>
          </label>
        </div>

        <div class="modal-footer">
          <input type="text" id="fish-name-input" class="text-input" maxlength="14" placeholder="给小鱼起个名字（如：摸鱼之王，可留空）" />
          <div class="footer-btns">
            <button type="button" class="btn-ghost" id="draw-cancel">取消</button>
            <button type="button" class="btn-primary" id="draw-submit">放生入缸 ✨</button>
          </div>
        </div>
      </div>
    `;

    this.canvas = this.root.querySelector('#draw-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.previewCanvas = this.root.querySelector('#preview-canvas') as HTMLCanvasElement;
    this.previewCtx = this.previewCanvas.getContext('2d')!;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.root.addEventListener('click', (ev) => {
      if (ev.target === this.root) this.close();
    });
    this.root.querySelector('#draw-close')?.addEventListener('click', () => this.close());
    this.root.querySelector('#draw-cancel')?.addEventListener('click', () => this.close());

    // Tabs
    this.root.querySelectorAll<HTMLElement>('.tab-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode as 'draw' | 'upload';
        this.activeTab = mode;
        this.root.querySelectorAll('.tab-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        (this.root.querySelector('#pane-draw') as HTMLElement).hidden = mode !== 'draw';
        (this.root.querySelector('#pane-upload') as HTMLElement).hidden = mode !== 'upload';
      });
    });

    // Swatches
    this.root.querySelectorAll<HTMLElement>('.swatch').forEach((sw) => {
      sw.addEventListener('click', () => {
        this.isEraser = false;
        this.root.querySelector('#draw-eraser')?.classList.remove('active');
        this.brushColor = sw.dataset.color || '#4deeea';
        this.root.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
        sw.classList.add('active');
      });
    });

    const picker = this.root.querySelector('#draw-color-picker') as HTMLInputElement;
    picker.addEventListener('input', () => {
      this.isEraser = false;
      this.root.querySelector('#draw-eraser')?.classList.remove('active');
      this.brushColor = picker.value;
    });

    const sizeInput = this.root.querySelector('#draw-brush-size') as HTMLInputElement;
    sizeInput.addEventListener('input', () => {
      this.brushSize = Number(sizeInput.value) || 6;
    });

    const eraserBtn = this.root.querySelector('#draw-eraser') as HTMLButtonElement;
    eraserBtn.addEventListener('click', () => {
      this.isEraser = !this.isEraser;
      eraserBtn.classList.toggle('active', this.isEraser);
    });

    this.root.querySelector('#draw-undo')?.addEventListener('click', () => {
      const prev = this.strokes.pop();
      if (prev) this.ctx.putImageData(prev, 0, 0);
    });

    this.root.querySelector('#draw-clear')?.addEventListener('click', () => {
      this.pushUndo();
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    });

    // Drawing pointer events
    const getPos = (ev: PointerEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / rect.width) * this.canvas.width,
        y: ((ev.clientY - rect.top) / rect.height) * this.canvas.height,
      };
    };

    this.canvas.addEventListener('pointerdown', (ev) => {
      this.pushUndo();
      this.drawing = true;
      this.canvas.setPointerCapture(ev.pointerId);
      const { x, y } = getPos(ev);
      this.ctx.beginPath();
      this.ctx.moveTo(x, y);
      this.drawPoint(x, y);
    });

    this.canvas.addEventListener('pointermove', (ev) => {
      if (!this.drawing) return;
      const { x, y } = getPos(ev);
      this.drawStrokeTo(x, y);
    });

    const stopDraw = () => {
      this.drawing = false;
      this.ctx.globalCompositeOperation = 'source-over';
    };
    this.canvas.addEventListener('pointerup', stopDraw);
    this.canvas.addEventListener('pointercancel', stopDraw);

    // File upload
    const fileInput = this.root.querySelector('#fish-file-input') as HTMLInputElement;
    const circleCheck = this.root.querySelector('#upload-circle-crop') as HTMLInputElement;

    const refreshUpload = () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      this.processUploadedFile(file);
    };

    fileInput.addEventListener('change', refreshUpload);
    circleCheck.addEventListener('change', () => {
      this.uploadRoundBadge = circleCheck.checked;
      refreshUpload();
    });

    // Submit
    this.root.querySelector('#draw-submit')?.addEventListener('click', () => {
      this.handleSubmit();
    });
  }

  private pushUndo(): void {
    if (this.strokes.length >= 20) this.strokes.shift();
    this.strokes.push(this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height));
  }

  private configureBrush(): void {
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.lineWidth = this.isEraser ? this.brushSize * 2 : this.brushSize;
    this.ctx.globalCompositeOperation = this.isEraser ? 'destination-out' : 'source-over';
    this.ctx.strokeStyle = this.brushColor;
    this.ctx.fillStyle = this.brushColor;
  }

  private drawPoint(x: number, y: number): void {
    this.configureBrush();
    this.ctx.beginPath();
    this.ctx.arc(x, y, this.ctx.lineWidth / 2, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.beginPath();
    this.ctx.moveTo(x, y);
  }

  private drawStrokeTo(x: number, y: number): void {
    this.configureBrush();
    this.ctx.lineTo(x, y);
    this.ctx.stroke();
  }

  private startPreviewLoop(): void {
    if (this.previewRaf !== null) return;
    const start = performance.now();
    const tick = (ts: number) => {
      this.previewRaf = requestAnimationFrame(tick);
      if (this.activeTab !== 'draw') return;
      const t = (ts - start) / 1000;
      const pw = this.previewCanvas.width;
      const ph = this.previewCanvas.height;
      this.previewCtx.clearRect(0, 0, pw, ph);

      const slices = 10;
      const sw = this.canvas.width / slices;
      const dw = (pw * 0.78) / slices;
      const dh = ph * 0.65;
      const ox = pw * 0.11;
      const oy = (ph - dh) / 2;

      for (let i = 0; i < slices; i++) {
        const tailFactor = 1 - i / slices;
        const dy = Math.sin(t * 7 + i * 0.55) * 4 * tailFactor;
        this.previewCtx.drawImage(
          this.canvas,
          i * sw,
          0,
          sw,
          this.canvas.height,
          ox + i * dw,
          oy + dy,
          dw + 0.5,
          dh
        );
      }
    };
    this.previewRaf = requestAnimationFrame(tick);
  }

  private processUploadedFile(file: File): void {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 160;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(24, Math.round(img.width * scale));
        const h = Math.max(24, Math.round(img.height * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const cctx = c.getContext('2d')!;

        if (this.uploadRoundBadge) {
          const side = Math.min(w, h);
          c.width = side;
          c.height = side;
          cctx.beginPath();
          cctx.arc(side / 2, side / 2, side / 2 - 2, 0, Math.PI * 2);
          cctx.clip();
          const sx = (img.width - Math.min(img.width, img.height)) / 2;
          const sy = (img.height - Math.min(img.width, img.height)) / 2;
          const sSide = Math.min(img.width, img.height);
          cctx.drawImage(img, sx, sy, sSide, sSide, 0, 0, side, side);
          cctx.strokeStyle = '#4deeea';
          cctx.lineWidth = 3;
          cctx.beginPath();
          cctx.arc(side / 2, side / 2, side / 2 - 2, 0, Math.PI * 2);
          cctx.stroke();
        } else {
          cctx.drawImage(img, 0, 0, w, h);
        }

        this.uploadedDataUrl = c.toDataURL('image/png');
        const wrap = this.root.querySelector('#upload-preview-wrap') as HTMLElement;
        wrap.innerHTML = `<img src="${this.uploadedDataUrl}" alt="预览" class="upload-thumb" /><div class="upload-sub">已就绪，点击可重新选择</div>`;
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  }

  private cropDrawnCanvas(): string | null {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const data = this.ctx.getImageData(0, 0, w, h).data;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 10) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;

    const pad = 8;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad);
    maxY = Math.min(h - 1, maxY + pad);

    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;
    const scale = Math.min(1, 160 / Math.max(cw, ch));
    const out = document.createElement('canvas');
    out.width = Math.max(20, Math.round(cw * scale));
    out.height = Math.max(20, Math.round(ch * scale));
    out.getContext('2d')!.drawImage(this.canvas, minX, minY, cw, ch, 0, 0, out.width, out.height);
    return out.toDataURL('image/png');
  }

  private handleSubmit(): void {
    const nameInput = this.root.querySelector('#fish-name-input') as HTMLInputElement;
    const name = nameInput.value.trim();

    let dataUrl: string | null = null;
    if (this.activeTab === 'draw') {
      dataUrl = this.cropDrawnCanvas();
      if (!dataUrl) {
        nameInput.placeholder = '请先在画布上画一条鱼哦~';
        return;
      }
    } else {
      dataUrl = this.uploadedDataUrl;
      if (!dataUrl) {
        return;
      }
    }

    this.onAddFish({
      id: `cf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      dataUrl,
      sizeScale: 1,
      createdAt: Date.now(),
    });

    // Reset inputs
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.strokes = [];
    this.uploadedDataUrl = null;
    const fileInput = this.root.querySelector('#fish-file-input') as HTMLInputElement | null;
    if (fileInput) fileInput.value = '';
    const uploadWrap = this.root.querySelector('#upload-preview-wrap') as HTMLElement | null;
    if (uploadWrap) {
      uploadWrap.innerHTML =
        '<div class="upload-hint">点击选择宠物照、头像或透明 PNG 表情包</div>' +
        '<div class="upload-sub">自动轻量化压缩（≤160px），不占存储空间</div>';
    }
    nameInput.value = '';
    this.close();
  }
}
