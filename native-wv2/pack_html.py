import ctypes
import json
import os
import pathlib
import re
import struct
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
RELEASE_DIR = ROOT / "release"
BUILD_DIR = pathlib.Path(__file__).resolve().parent / "build"

# Compact native WebView2 bridge shim injected directly into HTML head so main.cpp
# needs zero 1.3 KB UTF-16 script literal in .rdata (harmless no-op in regular browsers).
WV2_SHIM_JS = (
    "if(window.chrome&&chrome.webview){let s=1,p=new Map();"
    "chrome.webview.addEventListener('message',e=>{"
    "let m=typeof e.data=='string'?JSON.parse(e.data):e.data;"
    "if(!m)return;"
    "if(m.event=='fft'){window.__onAudioFft&&__onAudioFft(m.b);return}"
    "if(m.event=='cursor'){window.__onNativeCursor&&__onNativeCursor(m.x,m.y,m.c);return}"
    "if(m.event=='audio'){window.__onAudioLevel&&__onAudioLevel(m.level);return}"
    "let d=p.get(m.id);if(d){p.delete(m.id);d.resolve(m.result)}});"
    "window.__TAURI__={core:{invoke:(cmd,a={})=>new Promise(resolve=>{"
    "let id=s++;p.set(id,{resolve});"
    "chrome.webview.postMessage(JSON.stringify({id,cmd,...a}))})}}}"
)


def collect_safe_mangle_props() -> list[str]:
    """Collect class-private & internal engine property names safe to mangle without touching persisted config or DOM."""
    src_files = list((ROOT / "src").rglob("*.ts"))
    all_ts = "\n".join(p.read_text(encoding="utf-8") for p in src_files)
    priv_props = set(re.findall(r"\bprivate\s+(?:readonly\s+)?([a-zA-Z_][a-zA-Z0-9_]{2,})\s*[:=(]", all_ts))
    internal_extra = {
        "primaryColor", "secondaryColor", "eatGlow", "startleTimer",
        "customDataUrl", "customName", "customSizeScale", "crabDir", "crabPause",
        "tentacles", "spine", "entities", "maxSpeed",
        "beatPhase", "beatPeriod", "beatWave", "barPhase", "coherence", "melodyWave",
        "updateConfig", "dropCenterFood", "setHardwareLoad", "setTransparentMode",
        "setFloatingDragEnabled", "handleNativeCursor", "setHostPaused",
        "setAudioLevel", "setAudioFft", "exportWallpaperDataUrl",
        "syncDesktopState", "applyConfig", "getSnapshotText", "playEatChime",
        "addFoodBurst", "addRipple", "startleAt", "syncWithConfig",
        "renderBackground", "renderForeground", "renderInkPondDecor",
    }
    config_block = (ROOT / "src" / "types.ts").read_text(encoding="utf-8")
    protected = set(re.findall(r"^\s*([a-zA-Z_][a-zA-Z0-9_]*)\??:", config_block, re.M))
    protected |= {
        "id", "name", "type", "value", "style", "width", "height", "top", "mid", "bottom",
        "accent", "secondary", "subtitle", "defaultSignText", "visualPatch",
        "canvas", "ctx", "root", "config", "audio", "start", "stop", "open", "close",
        "resize", "update", "render", "active", "kind", "depth", "size", "phase",
        "trail", "mode", "alwaysOnTop", "clickThrough", "audioReactive",
        "cpu", "memPercent", "memUsedGb", "memTotalGb", "fps", "creatures", "feeds", "sys",
        "timeText", "subText", "length", "push", "pop", "shift", "map", "filter", "forEach",
        "isOpen", "opened", "currentWinMode", "toggle", "unlock", "setState",
        "dataUrl", "createdAt", "savedAt", "sizeScale", "counts",
    }
    return sorted((priv_props | internal_extra) - protected)


def terser_minify_js(js_code: str) -> str:
    node_exe = r"C:\Program Files\nodejs\node.exe"
    if not os.path.exists(node_exe):
        node_exe = "node"
    mangle_props = collect_safe_mangle_props()
    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf_in:
        tf_in.write(js_code)
        in_path = tf_in.name
    out_path = in_path + ".min.js"
    try:
        runner = (
            "const fs=require('fs'),{minify}=require('terser');"
            "(async()=>{"
            "const code=fs.readFileSync(process.argv[1],'utf8');"
            "const re=new RegExp('^('+JSON.parse(process.argv[2]).join('|')+')$');"
            "const r=await minify(code,{module:true,ecma:2022,"
            "compress:{passes:4,unsafe_arrows:true,unsafe_math:true,unsafe_methods:true,drop_console:true},"
            "mangle:{toplevel:true,properties:{regex:re}}});"
            "if(!r.code)throw new Error('terser returned empty');"
            "fs.writeFileSync(process.argv[3],r.code);"
            "})().catch(e=>{console.error(e);process.exit(1);});"
        )
        subprocess.run(
            [node_exe, "-e", runner, in_path, json.dumps(mangle_props), out_path],
            cwd=str(ROOT),
            check=True,
        )
        return pathlib.Path(out_path).read_text(encoding="utf-8")
    finally:
        for p in (in_path, out_path):
            try:
                os.unlink(p)
            except OSError:
                pass


def build_single_html() -> bytes:
    html = (DIST_DIR / "index.html").read_text(encoding="utf-8")

    def inline_css(m: re.Match) -> str:
        href = m.group(1).lstrip("./")
        css = (DIST_DIR / href).read_text(encoding="utf-8").strip()
        css = re.sub(r"\s*([{}:;,])\s*", lambda mm: mm.group(1) if mm.group(1) != ":" else ":", css)
        # Keep space before pseudo-class if any descendant selector existed (none in main.css, vite already minified)
        css = css.replace(";}", "}")
        return f"<style>{css}</style>"

    def inline_js(m: re.Match) -> str:
        src = m.group(1).lstrip("./")
        js = (DIST_DIR / src).read_text(encoding="utf-8").strip()
        js = re.sub(r">\n[ \t]+<", "><", js)
        js = re.sub(r"\n[ \t]{2,}", " ", js)
        js = terser_minify_js(js)
        js = js.replace("</script>", "<\\/script>")
        return f'<script type="module">{WV2_SHIM_JS};{js}</script>'

    html = re.sub(r'<link\s+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>', inline_css, html)
    html = re.sub(r'<script\s+type="module"[^>]*src="([^"]+)"[^>]*>\s*</script>', inline_js, html)
    html = re.sub(r">\s+<", "><", html).strip()

    RELEASE_DIR.mkdir(parents=True, exist_ok=True)
    offline_path = RELEASE_DIR / "CyberAquarium-Offline.html"
    raw_bytes = html.encode("utf-8")
    offline_path.write_bytes(raw_bytes)
    print(f"Wrote {offline_path} ({len(raw_bytes)} bytes)")
    return raw_bytes


def compress_lzms_1mb(data: bytes) -> bytes:
    cab = ctypes.WinDLL("cabinet")
    alg_lzms = 5  # COMPRESS_ALGORITHM_LZMS

    comp_h = ctypes.c_void_p()
    if not cab.CreateCompressor(alg_lzms, None, ctypes.byref(comp_h)):
        raise ctypes.WinError()

    try:
        # Use 1 MB single LZMS block so the entire HTML shares one dictionary (default 64 KB resets every 64 KB)
        blk = ctypes.c_uint32(1 << 20)
        cab.SetCompressorInformation(comp_h, 1, ctypes.byref(blk), 4)

        in_buf = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
        need = ctypes.c_size_t(0)
        cab.Compress(comp_h, in_buf, len(data), None, 0, ctypes.byref(need))
        if need.value == 0:
            raise ctypes.WinError()

        out_buf = (ctypes.c_ubyte * need.value)()
        final_size = ctypes.c_size_t(0)
        if not cab.Compress(comp_h, in_buf, len(data), out_buf, need.value, ctypes.byref(final_size)):
            raise ctypes.WinError()
        compressed = bytes(out_buf[: final_size.value])
    finally:
        cab.CloseCompressor(comp_h)

    # Round-trip verify with default CreateDecompressor(LZMS) (zero extra flags needed in C++)
    decomp_h = ctypes.c_void_p()
    if not cab.CreateDecompressor(alg_lzms, None, ctypes.byref(decomp_h)):
        raise ctypes.WinError()
    try:
        de_in = (ctypes.c_ubyte * len(compressed)).from_buffer_copy(compressed)
        de_buf = (ctypes.c_ubyte * len(data))()
        de_size = ctypes.c_size_t(0)
        if not cab.Decompress(decomp_h, de_in, len(compressed), de_buf, len(data), ctypes.byref(de_size)):
            raise ctypes.WinError()
        if de_size.value != len(data) or bytes(de_buf) != data:
            raise RuntimeError("Round-trip LZMS verification failed")
    finally:
        cab.CloseDecompressor(decomp_h)

    return struct.pack("<I", len(data)) + compressed


def main() -> None:
    raw = build_single_html()
    packed = compress_lzms_1mb(raw)
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    bin_path = BUILD_DIR / "app_html.bin"
    bin_path.write_bytes(packed)
    print(f"Packed {bin_path}: {len(raw)} -> {len(packed)} bytes (LZMS 1MB-block verified)")


if __name__ == "__main__":
    main()
