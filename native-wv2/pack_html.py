import ctypes
import os
import re
import struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST_DIR = os.path.join(ROOT, "dist")
RELEASE_DIR = os.path.join(ROOT, "release")
BUILD_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "build")


def build_single_html() -> bytes:
    with open(os.path.join(DIST_DIR, "index.html"), "r", encoding="utf-8") as f:
        html = f.read()

    def inline_css(m: re.Match) -> str:
        href = m.group(1).lstrip("./")
        css_path = os.path.join(DIST_DIR, href.replace("/", os.sep))
        with open(css_path, "r", encoding="utf-8") as cf:
            css = cf.read()
        return f"<style>{css}</style>"

    def inline_js(m: re.Match) -> str:
        src = m.group(1).lstrip("./")
        js_path = os.path.join(DIST_DIR, src.replace("/", os.sep))
        with open(js_path, "r", encoding="utf-8") as jf:
            js = jf.read().replace("</script>", "<\\/script>")
        return f'<script type="module">{js}</script>'

    html = re.sub(
        r'<link\s+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>',
        inline_css,
        html,
    )
    html = re.sub(
        r'<script\s+type="module"[^>]*src="([^"]+)"[^>]*>\s*</script>',
        inline_js,
        html,
    )

    os.makedirs(RELEASE_DIR, exist_ok=True)
    offline_path = os.path.join(RELEASE_DIR, "CyberAquarium-Offline.html")
    raw_bytes = html.encode("utf-8")
    with open(offline_path, "wb") as out:
        out.write(raw_bytes)
    print(f"Wrote {offline_path} ({len(raw_bytes)} bytes)")
    return raw_bytes


def compress_lzms(data: bytes) -> bytes:
    cab = ctypes.WinDLL("cabinet")
    # COMPRESS_ALGORITHM_LZMS = 5
    alg_lzms = 5

    comp_h = ctypes.c_void_p()
    if not cab.CreateCompressor(alg_lzms, None, ctypes.byref(comp_h)):
        raise ctypes.WinError()

    try:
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

    # Round-trip verify with Decompress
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
            raise RuntimeError("Round-trip LZMS verification failed: output mismatch")
    finally:
        cab.CloseDecompressor(decomp_h)

    return struct.pack("<I", len(data)) + compressed


def main() -> None:
    raw = build_single_html()
    packed = compress_lzms(raw)
    os.makedirs(BUILD_DIR, exist_ok=True)
    bin_path = os.path.join(BUILD_DIR, "app_html.bin")
    with open(bin_path, "wb") as f:
        f.write(packed)
    print(f"Packed {bin_path}: {len(raw)} -> {len(packed)} bytes (LZMS verified)")


if __name__ == "__main__":
    main()
