# 赛博鱼缸 Ultra · Cyber Aquarium Ultra

> **58.0 KB（`59,392` 字节）单文件便携桌面赛博鱼缸 & Windows 原生 `.scr` 屏保**  
> **无 Electron · 无 Rust/Tauri 运行时 · 无静态 CRT · 无 `WebView2Loader` · 无 UPX 加壳 · 仅依赖 8 个 Windows 系统原生 DLL**

---

## 为什么只有 58 KB？

市面上同类桌面动态壁纸 / 鱼缸程序往往动辄几十 MB；本项目在保留 **100% 完整 Canvas 渲染、毛玻璃 UI、交互与音频** 的前提下，将 Windows 单文件体积压缩到了极致：

| 方案 | 最终单文件体积 | 依赖与技术路线 |
| :--- | :---: | :--- |
| Electron 桌面版 | `80–120 MB` | 完整 Chromium + Node.js |
| Tauri v2 桌面版 | `2.81 MB` | Rust std + Tauri + WRY + WebView2Loader |
| 方案 1：极简 Win32 + WebView2Loader | `188.0 KB` | Win32 C++ + 静态 CRT + `WebView2LoaderStatic.lib` + `XPRESS_HUFF` |
| **本仓库（方案 2）** | **`58.0 KB`（`59,392` B）** | **无 CRT（`/NODEFAULTLIB`）+ 直连 `EmbeddedBrowserWebView.dll` + Windows 原生 `LZMS` 压缩** |

### 核心极限压缩原理

1. **彻底去除 C/C++ 运行库（`/NODEFAULTLIB`）**：自定义入口 `WinMainCRTStartup`，使用 `HeapAlloc` / `HeapFree`、`Shlwapi` 与纯整型运算替代 CRT，通过 `/MERGE:.rdata=.text` 合并区段，全部本地原生控制代码 + 只读常量仅 **`14.4 KB`**（`.text` 虚大小 `0x3970`）。
2. **直连系统 WebView2 内核（零 `WebView2Loader`）**：移除 `WebView2LoaderStatic.lib`（省去 ~80 KB），程序启动时自动枚举 `EdgeWebView\Application` / 注册表 `EBWebView` / Edge 目录最高版本，动态加载 `EmbeddedBrowserWebView.dll` 并直接调用导出函数 `CreateWebViewEnvironmentWithOptionsInternal`。
3. **Windows 系统级 `cabinet.dll` LZMS 压缩**：打包期（`pack_html.py`）将零依赖前端产物内联为单页 `113,378` 字节，并通过 Windows 内置 `COMPRESS_ALGORITHM_LZMS` 极限压缩至 **`35,276` 字节** 嵌入 PE 资源，运行时零第三方解压库毫秒级还原并挂载内存流加载。
4. **全程零 UPX / 加壳**：纯标准 PE 结构，避免杀毒软件误报；仅链接 `KERNEL32`、`USER32`、`GDI32`、`SHELL32`、`ADVAPI32`、`ole32`、`SHLWAPI`、`Cabinet` 8 个系统原生 DLL。

---

## 完整功能特性

* **三大内置主题一键切换**：
  * **流光深海**：丁达尔顶光、水底焦散、发光水母与 Spine-IK 游动锦鲤
  * **复古像素**：16-bit 像素精灵、沙地珊瑚、挥钳小螃蟹与 CRT 扫描线
  * **赛博霓虹**：全息透视网格、机械装甲鱼群与线框水母
* **6 大模块毛玻璃定制抽屉**：水质光线 / 鱼群与粒子 / DIY 手绘造鱼与图片上传变鱼 / 造景与自定义发光灯牌 / 时钟・下班倒计时・番茄钟・4-4-6 呼吸 / 预设与 `CA1:` 配置码分享。
* **桌面交互与实时硬件联动**：
  * 左键单击投喂 · 长按召唤引鱼光球 · 双击敲击鱼缸震波 · `P` 键导出高清 PNG 壁纸
  * 内置 Web Audio API 实时合成 3 套白噪音（深海潜流 / 细雨 / 潮汐泛音）
  * 系统托盘控制、**桌面悬浮小窗（`460×280`）+ 鼠标穿透（摸鱼不挡操作）**、全屏屏保模式、窗口置顶、开机自启
  * 通过 Win32 API 实时采集本机 CPU / 内存占用并联动鱼缸气泡流速
  * 原生支持 Windows `.scr` 屏保参数（`/s` 全屏、`/c` 设置、`/p` 预览）

---

## 快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `S` | 展开 / 收起定制面板 |
| `F` / `F11` | 进入 / 退出全屏 |
| `H` | 进入 / 退出纯净屏保模式（隐藏光标与按钮） |
| `P` | 一键导出纯净高清壁纸 PNG |
| `M` | 静音 / 开启水声白噪音 |
| `Space` | 水面中央投喂鱼粮 |
| `Esc` | 关闭弹窗或退出全屏 / 纯净模式 |

---

## 本地构建

环境要求：Windows 10 / 11、Node.js 18+、Python 3.10+、Visual Studio 2022（带 C++ 桌面开发工具链与 Windows SDK）。

```bash
# 1. 安装前端构建依赖（仅 typescript + vite，零运行时依赖）
npm install

# 2. 启动网页版调试服务器
npm run dev

# 3. 一键构建 58 KB 单文件 .exe、.scr 与 109 KB 离线 HTML
npm run desktop:build
```

构建产物位于 `release/` 目录：
* `release/CyberAquarium-Ultra.exe`（`59,392` 字节）
* `release/CyberAquarium-Ultra.scr`（`59,392` 字节，右键可“测试”或“安装”为 Windows 屏保）
* `release/CyberAquarium-Offline.html`（`113,378` 字节，浏览器双击即可离线运行）
