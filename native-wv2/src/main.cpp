#include "wv2_min.h"
#include <ole2.h>
#include <shellapi.h>
#include <compressapi.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <stdint.h>

// Minimal CRT-free wide string helpers (eliminates entire SHLWAPI.dll dependency)
static int StrCmpNW_Min(const wchar_t* a, const wchar_t* b, int n) {
    for (int i = 0; i < n; i++) {
        if (a[i] != b[i] || !a[i]) return (int)a[i] - (int)b[i];
    }
    return 0;
}

static const wchar_t* StrStrW_Min(const wchar_t* hay, const wchar_t* needle) {
    if (!*needle) return hay;
    for (; *hay; hay++) {
        const wchar_t* h = hay;
        const wchar_t* n = needle;
        while (*h && *n && *h == *n) { h++; n++; }
        if (!*n) return hay;
    }
    return nullptr;
}

static int StrToIntW_Min(const wchar_t* s) {
    int sign = 1, v = 0;
    if (*s == L'-') { sign = -1; s++; }
    while (*s >= L'0' && *s <= L'9') v = v * 10 + (*s++ - L'0');
    return v * sign;
}

// ---------------------------------------------------------------------------
// Minimal CRT-Free Runtime Glue (/NODEFAULTLIB; memset/memcpy in crt_stubs.cpp)
// ---------------------------------------------------------------------------
void* __cdecl operator new(size_t n) {
    return HeapAlloc(GetProcessHeap(), HEAP_ZERO_MEMORY, n ? n : 1);
}

void __cdecl operator delete(void* p) noexcept {
    if (p) HeapFree(GetProcessHeap(), 0, p);
}

void __cdecl operator delete(void* p, size_t) noexcept {
    if (p) HeapFree(GetProcessHeap(), 0, p);
}

static float AbsF(float x) { return x < 0.0f ? -x : x; }

static float FastSqrt(float x) {
    if (x <= 0.0f) return 0.0f;
    float g = x > 1.0f ? x * 0.5f : 0.5f;
    for (int i = 0; i < 6; i++) g = 0.5f * (g + x / g);
    return g;
}

static float FastSin(float x) {
    const float PI = 3.14159265f;
    const float TWO_PI = 6.28318530f;
    while (x > PI) x -= TWO_PI;
    while (x < -PI) x += TWO_PI;
    float y = 1.27323954f * x - 0.405284735f * x * AbsF(x);
    return 0.225f * (y * AbsF(y) - y) + y;
}

static float FastCos(float x) {
    return FastSin(x + 1.57079632f);
}

static const GUID IID_IUnknown_Min =
    { 0x00000000, 0x0000, 0x0000, { 0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46 } };
static const GUID CLSID_MMDeviceEnumerator_Min =
    { 0xBCDE0395, 0xE52F, 0x467C, { 0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E } };
static const GUID IID_IMMDeviceEnumerator_Min =
    { 0xA95664D2, 0x9614, 0x4F35, { 0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6 } };
static const GUID IID_IAudioClient_Min =
    { 0x1CB9AD4C, 0xDBFA, 0x4C32, { 0xB1, 0x78, 0xC2, 0xF5, 0x68, 0xA7, 0x03, 0xB2 } };
static const GUID IID_IAudioCaptureClient_Min =
    { 0xC8ADBD64, 0xE71E, 0x48A0, { 0xA4, 0xDE, 0x18, 0x5C, 0x39, 0x5C, 0xD3, 0x17 } };
static const GUID KSDATAFORMAT_SUBTYPE_IEEE_FLOAT_Min =
    { 0x00000003, 0x0000, 0x0010, { 0x80, 0x00, 0x00, 0xAA, 0x00, 0x38, 0x9B, 0x71 } };
static const GUID KSDATAFORMAT_SUBTYPE_PCM_Min =
    { 0x00000001, 0x0000, 0x0010, { 0x80, 0x00, 0x00, 0xAA, 0x00, 0x38, 0x9B, 0x71 } };

static bool GuidEq(REFGUID a, REFGUID b) {
    const DWORD* pa = (const DWORD*)&a;
    const DWORD* pb = (const DWORD*)&b;
    return pa[0] == pb[0] && pa[1] == pb[1] && pa[2] == pb[2] && pa[3] == pb[3];
}

// ---------------------------------------------------------------------------
// App State & Constants
// ---------------------------------------------------------------------------
#define WM_TRAY_ICON (WM_APP + 10)
#define WM_APP_START_DRAG (WM_APP + 11)
#define WM_APP_WAKE_EXISTING (WM_APP + 12)
#define TIMER_ECO 1
#define TIMER_AUDIO 2
#define TIMER_CURSOR 3
#define HOTKEY_BOSS 1
#ifndef WS_EX_NOACTIVATE
#define WS_EX_NOACTIVATE 0x08000000L
#endif
#ifndef WAVE_FORMAT_IEEE_FLOAT
#define WAVE_FORMAT_IEEE_FLOAT 0x0003
#endif
#ifndef WAVE_FORMAT_EXTENSIBLE
#define WAVE_FORMAT_EXTENSIBLE 0xFFFE
#endif

enum TrayCmdId {
    ID_TRAY_SHOW = 2001,
    ID_TRAY_FULLSCREEN,
    ID_TRAY_FLOATING,
    ID_TRAY_NORMAL,
    ID_TRAY_CLICK_THROUGH,
    ID_TRAY_ALWAYS_ON_TOP,
    ID_TRAY_SETTINGS,
    ID_TRAY_EXIT,
    ID_TRAY_TASKBAR,
    ID_TRAY_WALLPAPER,
    ID_TRAY_AUDIO_REACTIVE
};

enum LaunchMode {
    MODE_NORMAL = 0,
    MODE_SCREENSAVER = 1,
    MODE_CONFIG = 2
};

enum WinMode {
    WIN_NORMAL = 0,
    WIN_FULLSCREEN,
    WIN_FLOATING,
    WIN_TASKBAR,
    WIN_WALLPAPER
};

static const wchar_t* const WIN_MODE_NAMES[5] = {
    L"normal", L"fullscreen", L"floating", L"taskbar", L"wallpaper"
};

static HWND g_hwnd = nullptr;
static HICON g_icon = nullptr;
static HMODULE g_wv2Dll = nullptr;
static UINT g_wmTaskbarCreated = 0;
static LaunchMode g_launchMode = MODE_NORMAL;
static WinMode g_winMode = WIN_NORMAL;
static bool g_clickThrough = false;
static bool g_alwaysOnTop = false;
static bool g_isWallpaper = false;
static bool g_hostPaused = false;
static bool g_audioReactive = false;
static bool g_trayAdded = false;
static HANDLE g_singleMutex = nullptr;
static bool g_cursorInside = false;
static int g_lastCurX = 0;
static int g_lastCurY = 0;
static bool g_prevLBtnDown = false;
static DWORD g_lastClickTick = 0;

static ICoreWebView2Environment_Min* g_env = nullptr;
static ICoreWebView2Controller_Min* g_ctrl = nullptr;
static ICoreWebView2_Min* g_web = nullptr;

static BYTE* g_htmlBytes = nullptr;
static HBRUSH g_bgBrush = nullptr;
static ULONG g_htmlSize = 0;
static int g_lastBoundsW = 0;
static int g_lastBoundsH = 0;
static bool g_needEraseBg = false;

static uint64_t g_prevIdle = 0;
static uint64_t g_prevKernel = 0;
static uint64_t g_prevUser = 0;
static bool g_cpuInit = false;

#define FFT_N 512
#define FFT_BANDS 16
static HANDLE g_audioThread = nullptr;
static volatile LONG g_audioStop = 0;
static volatile LONG g_fftBands[FFT_BANDS] = {};
static float g_ring[FFT_N] = {};
static float g_fftRe[FFT_N] = {};
static float g_fftIm[FFT_N] = {};
static float g_hann[FFT_N] = {};
static int g_ringPos = 0;
static bool g_hannInit = false;
static bool g_lastFftNonZero = false;

static const wchar_t* RUN_SUBKEY = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
static const wchar_t* RUN_VALNAME = L"CyberAquariumUltra";
static const wchar_t* STATE_SUBKEY = L"Software\\CyberAquariumUltra";
static const wchar_t* STATE_VALNAME = L"State";

struct PersistedState {
    uint32_t magic;   // 0x31414355 ('UCA1')
    uint8_t mode;     // last non-fullscreen WinMode
    uint8_t flags;    // b0:top, b1:clickThrough, b2:audioReactive, b3:hasFloatPos, b4:hasNormalRect
    uint16_t pad;
    int32_t floatX, floatY;
    int32_t normX, normY, normW, normH;
};

static PersistedState g_savedState = {};
static bool g_hasSavedState = false;
static bool g_stateReady = false;

// ---------------------------------------------------------------------------
// Native Windows cabinet.dll LZMS Decompression (1MB Single-Block Stream)
// ---------------------------------------------------------------------------
static __forceinline bool LoadEmbeddedHtml() {
    HRSRC hRes = FindResourceW(nullptr, MAKEINTRESOURCEW(102), RT_RCDATA);
    if (!hRes) return false;
    HGLOBAL hMem = LoadResource(nullptr, hRes);
    if (!hMem) return false;
    DWORD rawSize = SizeofResource(nullptr, hRes);
    const BYTE* raw = (const BYTE*)LockResource(hMem);
    if (!raw || rawSize <= 4) return false;
    ULONG origLen = *(const ULONG*)raw;
    if (origLen == 0 || origLen > 16 * 1024 * 1024) return false;
    DECOMPRESSOR_HANDLE hDec = nullptr;
    if (!CreateDecompressor(COMPRESS_ALGORITHM_LZMS, nullptr, &hDec)) return false;
    BYTE* out = (BYTE*)HeapAlloc(GetProcessHeap(), 0, origLen + 1);
    SIZE_T finalLen = 0;
    BOOL ok = out && Decompress(hDec, raw + 4, (SIZE_T)(rawSize - 4), out, origLen, &finalLen);
    CloseDecompressor(hDec);
    if (!ok || finalLen != origLen) {
        if (out) HeapFree(GetProcessHeap(), 0, out);
        return false;
    }
    out[finalLen] = 0;
    g_htmlBytes = out;
    g_htmlSize = (ULONG)finalLen;
    return true;
}

// ---------------------------------------------------------------------------
// Direct Dynamic EmbeddedBrowserWebView.dll Loader (No WebView2LoaderStatic)
// ---------------------------------------------------------------------------
static bool FileExistsW(const wchar_t* path) {
    DWORD attr = GetFileAttributesW(path);
    return attr != INVALID_FILE_ATTRIBUTES && !(attr & FILE_ATTRIBUTE_DIRECTORY);
}

static __forceinline bool ParseVer4(const wchar_t* s, uint32_t out[4]) {
    if (!s || *s < L'0' || *s > L'9') return false;
    int part = 0;
    uint32_t cur = 0;
    bool hasDigit = false;
    while (*s) {
        if (*s >= L'0' && *s <= L'9') {
            cur = cur * 10 + (uint32_t)(*s - L'0');
            hasDigit = true;
        } else if (*s == L'.') {
            if (!hasDigit || part >= 3) return false;
            out[part++] = cur;
            cur = 0;
            hasDigit = false;
        } else {
            return false;
        }
        s++;
    }
    if (!hasDigit || part == 0) return false;
    out[part] = cur;
    for (int i = part + 1; i < 4; i++) out[i] = 0;
    return true;
}

static bool VerGreater(const uint32_t a[4], const uint32_t b[4]) {
    for (int i = 0; i < 4; i++) {
        if (a[i] != b[i]) return a[i] > b[i];
    }
    return false;
}

static void ScanAppDirForDll(const wchar_t* appDir, wchar_t* bestPath, uint32_t bestVer[4]) {
    int baseLen = lstrlenW(appDir);
    if (baseLen <= 0 || baseLen + 48 >= MAX_PATH) return;

    wchar_t buf[MAX_PATH];
    wsprintfW(buf, L"%s\\*", appDir);

    WIN32_FIND_DATAW fd{};
    HANDLE hFind = FindFirstFileW(buf, &fd);
    if (hFind == INVALID_HANDLE_VALUE) return;

    do {
        if ((fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) &&
            fd.cFileName[0] >= L'0' && fd.cFileName[0] <= L'9') {
            uint32_t ver[4]{};
            if (ParseVer4(fd.cFileName, ver) && VerGreater(ver, bestVer)) {
                int subLen = lstrlenW(fd.cFileName);
                if (baseLen + subLen + 42 < MAX_PATH) {
                    wsprintfW(buf, L"%s\\%s\\EBWebView\\x64\\EmbeddedBrowserWebView.dll", appDir, fd.cFileName);
                    if (FileExistsW(buf)) {
                        for (int i = 0; i < 4; i++) bestVer[i] = ver[i];
                        lstrcpynW(bestPath, buf, MAX_PATH);
                    }
                }
            }
        }
    } while (FindNextFileW(hFind, &fd));

    FindClose(hFind);
}

static void CheckEnvAppRoot(const wchar_t* envName, const wchar_t* suffix, wchar_t* bestPath, uint32_t bestVer[4]) {
    wchar_t root[MAX_PATH];
    wchar_t dir[MAX_PATH];
    DWORD n = GetEnvironmentVariableW(envName, root, MAX_PATH);
    if (n == 0 || n + lstrlenW(suffix) + 2 >= MAX_PATH) return;
    wsprintfW(dir, L"%s%s", root, suffix);
    ScanAppDirForDll(dir, bestPath, bestVer);
}

static bool TryRegEbWebView(HKEY rootKey, REGSAM extraFlags, const wchar_t* subKey, wchar_t* outPath) {
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(rootKey, subKey, 0, KEY_READ | extraFlags, &hKey) != ERROR_SUCCESS) return false;
    wchar_t val[MAX_PATH];
    DWORD cb = sizeof(val);
    DWORD type = 0;
    LONG st = RegQueryValueExW(hKey, L"EBWebView", nullptr, &type, (LPBYTE)val, &cb);
    RegCloseKey(hKey);
    if (st != ERROR_SUCCESS || (type != REG_SZ && type != REG_EXPAND_SZ) || !val[0]) return false;

    int len = lstrlenW(val);
    if (len + 32 < MAX_PATH) {
        wsprintfW(outPath, L"%s\\x64\\EmbeddedBrowserWebView.dll", val);
        if (FileExistsW(outPath)) return true;
    }
    if (FileExistsW(val)) {
        lstrcpynW(outPath, val, MAX_PATH);
        return true;
    }
    return false;
}

static HRESULT CreateWebView2EnvironmentDirect(LPCWSTR userDataDir, ICoreWebView2CreateEnvHandler_Min* envH) {
    static wchar_t s_dllPath[MAX_PATH];
    s_dllPath[0] = 0;
    uint32_t bestVer[4]{};

    CheckEnvAppRoot(L"ProgramFiles(x86)", L"\\Microsoft\\EdgeWebView\\Application", s_dllPath, bestVer);
    if (!s_dllPath[0]) CheckEnvAppRoot(L"ProgramFiles", L"\\Microsoft\\EdgeWebView\\Application", s_dllPath, bestVer);
    if (!s_dllPath[0]) CheckEnvAppRoot(L"LOCALAPPDATA", L"\\Microsoft\\EdgeWebView\\Application", s_dllPath, bestVer);

    static const wchar_t* kEdgeClientState = L"SOFTWARE\\Microsoft\\EdgeUpdate\\ClientState\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    if (!s_dllPath[0]) {
        TryRegEbWebView(HKEY_LOCAL_MACHINE, KEY_WOW64_32KEY, kEdgeClientState, s_dllPath);
    }
    if (!s_dllPath[0]) {
        TryRegEbWebView(HKEY_CURRENT_USER, 0, kEdgeClientState, s_dllPath);
    }

    if (!s_dllPath[0]) CheckEnvAppRoot(L"ProgramFiles(x86)", L"\\Microsoft\\Edge\\Application", s_dllPath, bestVer);
    if (!s_dllPath[0]) CheckEnvAppRoot(L"ProgramFiles", L"\\Microsoft\\Edge\\Application", s_dllPath, bestVer);
    if (!s_dllPath[0]) CheckEnvAppRoot(L"LOCALAPPDATA", L"\\Microsoft\\Edge\\Application", s_dllPath, bestVer);

    if (!s_dllPath[0]) return HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND);

    g_wv2Dll = LoadLibraryExW(s_dllPath, nullptr, LOAD_WITH_ALTERED_SEARCH_PATH);
    if (!g_wv2Dll) g_wv2Dll = LoadLibraryW(s_dllPath);
    if (!g_wv2Dll) return HRESULT_FROM_WIN32(GetLastError());

    auto fn = (PFN_CreateWebViewEnvironmentWithOptionsInternal)GetProcAddress(
        g_wv2Dll, "CreateWebViewEnvironmentWithOptionsInternal");
    if (!fn) return HRESULT_FROM_WIN32(ERROR_PROC_NOT_FOUND);

    return fn(true, 0, userDataDir, nullptr, envH);
}

// ---------------------------------------------------------------------------
// DWM Transparency (Taskbar Strip) & Desktop Wallpaper (WorkerW / 24H2 Safe)
// ---------------------------------------------------------------------------
struct MARGINS_MIN {
    int cxLeftWidth;
    int cxRightWidth;
    int cyTopHeight;
    int cyBottomHeight;
};
typedef HRESULT (WINAPI* PFN_DwmExtendFrameIntoClientArea)(HWND, const MARGINS_MIN*);
typedef HRESULT (WINAPI* PFN_DwmSetWindowAttribute)(HWND, DWORD, LPCVOID, DWORD);

static void SetDwmTransparentFrame(HWND hwnd, bool enabled) {
    static PFN_DwmExtendFrameIntoClientArea pDwm = nullptr;
    static PFN_DwmSetWindowAttribute pDwmAttr = nullptr;
    if (!pDwm) {
        HMODULE hDwm = LoadLibraryW(L"dwmapi.dll");
        if (hDwm) {
            pDwm = (PFN_DwmExtendFrameIntoClientArea)GetProcAddress(hDwm, "DwmExtendFrameIntoClientArea");
            pDwmAttr = (PFN_DwmSetWindowAttribute)GetProcAddress(hDwm, "DwmSetWindowAttribute");
        }
    }
    if (pDwmAttr) {
        DWORD corner = enabled ? 1u : 0u;           // DWMWCP_DONOTROUND : DWMWCP_DEFAULT
        DWORD border = enabled ? 0xFFFFFFFEu : 0xFFFFFFFFu; // DWMWA_COLOR_NONE : DWMWA_COLOR_DEFAULT
        pDwmAttr(hwnd, 33, &corner, sizeof(corner));
        pDwmAttr(hwnd, 34, &border, sizeof(border));
    }
    if (pDwm) {
        MARGINS_MIN m = enabled ? MARGINS_MIN{ -1, -1, -1, -1 } : MARGINS_MIN{ 0, 0, 0, 0 };
        pDwm(hwnd, &m);
    }
}

static void SetWebViewTransparentBg(bool transparent) {
    if (!g_ctrl) return;
    ICoreWebView2Controller2_Min* ctrl2 = nullptr;
    if (SUCCEEDED(g_ctrl->QueryInterface(IID_ICoreWebView2Controller2_Min, (void**)&ctrl2)) && ctrl2) {
        COREWEBVIEW2_COLOR c = transparent ? COREWEBVIEW2_COLOR{ 0, 0, 0, 0 } : COREWEBVIEW2_COLOR{ 255, 3, 10, 20 };
        ctrl2->put_DefaultBackgroundColor(c);
        ctrl2->Release();
    }
}

struct WallpaperSearch {
    HWND shellView;
    HWND workerW;
};

static BOOL CALLBACK EnumWorkerWProc(HWND hwnd, LPARAM lParam) {
    WallpaperSearch* ws = (WallpaperSearch*)lParam;
    HWND sv = FindWindowExW(hwnd, nullptr, L"SHELLDLL_DefView", nullptr);
    if (sv) {
        ws->shellView = sv;
        ws->workerW = FindWindowExW(nullptr, hwnd, L"WorkerW", nullptr);
    }
    return TRUE;
}

static bool AttachToDesktopWallpaper() {
    HWND hProgman = FindWindowW(L"Progman", nullptr);
    if (!hProgman) return false;

    DWORD_PTR res = 0;
    SendMessageTimeoutW(hProgman, 0x052C, 0xD, 0x1, SMTO_NORMAL, 1000, &res);
    SendMessageTimeoutW(hProgman, 0x052C, 0, 0, SMTO_NORMAL, 1000, &res);

    WallpaperSearch ws{};
    EnumWindows(EnumWorkerWProc, (LPARAM)&ws);
    if (!ws.shellView) {
        ws.shellView = FindWindowExW(hProgman, nullptr, L"SHELLDLL_DefView", nullptr);
    }

    int screenW = GetSystemMetrics(SM_CXSCREEN);
    int screenH = GetSystemMetrics(SM_CYSCREEN);
    if (screenW <= 0) screenW = 1920;
    if (screenH <= 0) screenH = 1080;

    if (ws.workerW) {
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT);
        SetWindowLongPtrW(g_hwnd, GWL_STYLE, WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN | WS_CLIPSIBLINGS);
        SetParent(g_hwnd, ws.workerW);
        SetWindowPos(g_hwnd, HWND_BOTTOM, 0, 0, screenW, screenH, SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        g_isWallpaper = true;
        return true;
    }

    if (ws.shellView) {
        HWND parent = GetParent(ws.shellView);
        if (!parent) parent = hProgman;
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT);
        SetWindowLongPtrW(g_hwnd, GWL_STYLE, WS_CHILD | WS_VISIBLE | WS_CLIPCHILDREN | WS_CLIPSIBLINGS);
        SetParent(g_hwnd, parent);
        SetWindowPos(g_hwnd, ws.shellView, 0, 0, screenW, screenH, SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        g_isWallpaper = true;
        return true;
    }

    return false;
}

static void DetachFromWallpaper() {
    if (!g_isWallpaper) return;
    ShowWindow(g_hwnd, SW_HIDE);
    SetParent(g_hwnd, nullptr);
    g_isWallpaper = false;
    HWND hProgman = FindWindowW(L"Progman", nullptr);
    if (hProgman) InvalidateRect(hProgman, nullptr, TRUE);
}

// ---------------------------------------------------------------------------
// WASAPI Loopback Audio Reactive Thread (System Playback Only - Zero Mic)
// ---------------------------------------------------------------------------
static void InitHannWindow() {
    if (g_hannInit) return;
    for (int i = 0; i < FFT_N; i++) {
        g_hann[i] = 0.5f * (1.0f - FastCos(6.28318530f * (float)i / (float)(FFT_N - 1)));
    }
    g_hannInit = true;
}

static void RunFft512AndExtract16Bands() {
    InitHannWindow();
    for (int i = 0; i < FFT_N; i++) {
        g_fftRe[i] = g_ring[(g_ringPos + i) & (FFT_N - 1)] * g_hann[i];
        g_fftIm[i] = 0.0f;
    }

    // Bit-reversal permutation
    int j = 0;
    for (int i = 1; i < FFT_N; i++) {
        int bit = FFT_N >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) {
            float tr = g_fftRe[i]; g_fftRe[i] = g_fftRe[j]; g_fftRe[j] = tr;
            float ti = g_fftIm[i]; g_fftIm[i] = g_fftIm[j]; g_fftIm[j] = ti;
        }
    }

    // In-place Radix-2 Cooley-Tukey FFT
    for (int len = 2; len <= FFT_N; len <<= 1) {
        float ang = -6.28318530f / (float)len;
        float wLenRe = FastCos(ang);
        float wLenIm = FastSin(ang);
        int half = len >> 1;
        for (int i = 0; i < FFT_N; i += len) {
            float wRe = 1.0f;
            float wIm = 0.0f;
            for (int k = 0; k < half; k++) {
                float uRe = g_fftRe[i + k];
                float uIm = g_fftIm[i + k];
                float vRe = g_fftRe[i + k + half] * wRe - g_fftIm[i + k + half] * wIm;
                float vIm = g_fftRe[i + k + half] * wIm + g_fftIm[i + k + half] * wRe;
                g_fftRe[i + k] = uRe + vRe;
                g_fftIm[i + k] = uIm + vIm;
                g_fftRe[i + k + half] = uRe - vRe;
                g_fftIm[i + k + half] = uIm - vIm;
                float nextRe = wRe * wLenRe - wIm * wLenIm;
                wIm = wRe * wLenIm + wIm * wLenRe;
                wRe = nextRe;
            }
        }
    }

    static const int bStart[FFT_BANDS] = { 1, 2, 3, 4, 6, 8, 11, 14, 19, 25, 33, 44, 59, 79, 105, 139 };
    static const int bEnd[FFT_BANDS]   = { 1, 2, 3, 5, 7, 10, 13, 18, 24, 32, 43, 58, 78, 104, 138, 180 };

    for (int b = 0; b < FFT_BANDS; b++) {
        float sum = 0.0f;
        int cnt = 0;
        for (int k = bStart[b]; k <= bEnd[b]; k++) {
            float mag = FastSqrt(g_fftRe[k] * g_fftRe[k] + g_fftIm[k] * g_fftIm[k]);
            sum += mag;
            cnt++;
        }
        float avg = cnt > 0 ? (sum / (float)cnt) : 0.0f;
        float tilt = 1.0f + (float)b * 0.24f;
        float norm = FastSqrt(avg * (10.0f / (float)FFT_N) * tilt);
        int val = (int)(norm * 255.0f);
        if (val < 0) val = 0;
        if (val > 255) val = 255;
        InterlockedExchange(&g_fftBands[b], val);
    }
}

static void DecayFftBands() {
    for (int b = 0; b < FFT_BANDS; b++) {
        LONG prev = g_fftBands[b];
        InterlockedExchange(&g_fftBands[b], prev > 24 ? prev - 24 : 0);
    }
}

static DWORD WINAPI AudioLoopbackThreadProc(LPVOID) {
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);

    while (!g_audioStop) {
        IMMDeviceEnumerator* pEnum = nullptr;
        IMMDevice* pDev = nullptr;
        IAudioClient* pClient = nullptr;
        IAudioCaptureClient* pCap = nullptr;
        WAVEFORMATEX* pwfx = nullptr;

        HRESULT hr = CoCreateInstance(CLSID_MMDeviceEnumerator_Min, nullptr, CLSCTX_ALL, IID_IMMDeviceEnumerator_Min, (void**)&pEnum);
        if (SUCCEEDED(hr) && pEnum) hr = pEnum->GetDefaultAudioEndpoint(eRender, eConsole, &pDev);
        if (SUCCEEDED(hr) && pDev) hr = pDev->Activate(IID_IAudioClient_Min, CLSCTX_ALL, nullptr, (void**)&pClient);
        if (SUCCEEDED(hr) && pClient) hr = pClient->GetMixFormat(&pwfx);

        if (SUCCEEDED(hr) && pwfx) {
            bool isFloat = (pwfx->wFormatTag == WAVE_FORMAT_IEEE_FLOAT) ||
                (pwfx->wFormatTag == WAVE_FORMAT_EXTENSIBLE &&
                 GuidEq(((WAVEFORMATEXTENSIBLE*)pwfx)->SubFormat, KSDATAFORMAT_SUBTYPE_IEEE_FLOAT_Min));
            bool isPcm16 = (pwfx->wFormatTag == WAVE_FORMAT_PCM && pwfx->wBitsPerSample == 16) ||
                (pwfx->wFormatTag == WAVE_FORMAT_EXTENSIBLE && pwfx->wBitsPerSample == 16 &&
                 GuidEq(((WAVEFORMATEXTENSIBLE*)pwfx)->SubFormat, KSDATAFORMAT_SUBTYPE_PCM_Min));

            hr = pClient->Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 800000, 0, pwfx, nullptr);
            if (SUCCEEDED(hr)) hr = pClient->GetService(IID_IAudioCaptureClient_Min, (void**)&pCap);
            if (SUCCEEDED(hr) && pCap) hr = pClient->Start();

            if (SUCCEEDED(hr)) {
                int ch = pwfx->nChannels > 0 ? pwfx->nChannels : 2;
                while (!g_audioStop) {
                    Sleep(28);
                    UINT32 pktSize = 0;
                    bool hadAudio = false;
                    bool devErr = false;

                    while (!g_audioStop) {
                        if (FAILED(pCap->GetNextPacketSize(&pktSize))) { devErr = true; break; }
                        if (pktSize == 0) break;

                        BYTE* pData = nullptr;
                        UINT32 numFrames = 0;
                        DWORD flags = 0;
                        if (FAILED(pCap->GetBuffer(&pData, &numFrames, &flags, nullptr, nullptr))) { devErr = true; break; }

                        if (pData && !(flags & AUDCLNT_BUFFERFLAGS_SILENT) && numFrames > 0) {
                            if (isFloat) {
                                const float* f = (const float*)pData;
                                for (UINT32 i = 0; i < numFrames; i++) {
                                    float s = f[i * ch];
                                    if (ch > 1) s = 0.5f * (s + f[i * ch + 1]);
                                    if (AbsF(s) > 0.0005f) hadAudio = true;
                                    g_ring[g_ringPos] = s;
                                    g_ringPos = (g_ringPos + 1) & (FFT_N - 1);
                                }
                            } else if (isPcm16) {
                                const int16_t* pcm = (const int16_t*)pData;
                                for (UINT32 i = 0; i < numFrames; i++) {
                                    float s = (float)pcm[i * ch] / 32768.0f;
                                    if (ch > 1) s = 0.5f * (s + (float)pcm[i * ch + 1] / 32768.0f);
                                    if (AbsF(s) > 0.0005f) hadAudio = true;
                                    g_ring[g_ringPos] = s;
                                    g_ringPos = (g_ringPos + 1) & (FFT_N - 1);
                                }
                            }
                        }
                        pCap->ReleaseBuffer(numFrames);
                    }

                    if (devErr) break;
                    if (hadAudio) {
                        RunFft512AndExtract16Bands();
                    } else {
                        DecayFftBands();
                    }
                }
                pClient->Stop();
            }
            CoTaskMemFree(pwfx);
        }

        if (pCap) pCap->Release();
        if (pClient) pClient->Release();
        if (pDev) pDev->Release();
        if (pEnum) pEnum->Release();

        if (!g_audioStop) Sleep(400);
    }

    CoUninitialize();
    return 0;
}

static void PushAudioFft() {
    if (!g_web) return;
    int b[FFT_BANDS];
    bool nonZero = false;
    for (int i = 0; i < FFT_BANDS; i++) {
        b[i] = (int)g_fftBands[i];
        if (b[i] > 0) nonZero = true;
    }
    if (!nonZero && !g_lastFftNonZero) return;
    g_lastFftNonZero = nonZero;

    wchar_t msg[160];
    wsprintfW(msg,
        L"{\"event\":\"fft\",\"b\":[%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d]}",
        b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7],
        b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]);
    g_web->PostWebMessageAsString(msg);
}

static bool SetAudioReactiveEnabled(bool enabled) {
    if (g_audioThread) {
        InterlockedExchange(&g_audioStop, 1);
        WaitForSingleObject(g_audioThread, 700);
        CloseHandle(g_audioThread);
        g_audioThread = nullptr;
    }

    g_audioReactive = enabled;
    for (int i = 0; i < FFT_BANDS; i++) InterlockedExchange(&g_fftBands[i], 0);
    for (int i = 0; i < FFT_N; i++) g_ring[i] = 0.0f;

    if (enabled) {
        InterlockedExchange(&g_audioStop, 0);
        g_audioThread = CreateThread(nullptr, 0, AudioLoopbackThreadProc, nullptr, 0, nullptr);
        if (g_audioThread && g_hwnd) {
            SetTimer(g_hwnd, TIMER_AUDIO, 33, nullptr);
        } else {
            g_audioReactive = false;
        }
    } else {
        if (g_hwnd) KillTimer(g_hwnd, TIMER_AUDIO);
        g_lastFftNonZero = true;
        PushAudioFft();
    }
    return g_audioReactive;
}

// ---------------------------------------------------------------------------
// Win32 System Stats & Autostart (Integer-only math)
// ---------------------------------------------------------------------------
static uint64_t FtToU64(const FILETIME& ft) {
    return ((uint64_t)ft.dwHighDateTime << 32) | (uint64_t)ft.dwLowDateTime;
}

static void SampleSystemStats(int& outCpuPct, int& outMemPct, int& outUsedGb10, int& outTotalGb10) {
    outCpuPct = 0;
    FILETIME idleFt{}, kernelFt{}, userFt{};
    if (GetSystemTimes(&idleFt, &kernelFt, &userFt)) {
        uint64_t idle = FtToU64(idleFt), kernel = FtToU64(kernelFt), user = FtToU64(userFt);
        if (g_cpuInit) {
            uint64_t dIdle = idle >= g_prevIdle ? idle - g_prevIdle : 0;
            uint64_t dKern = kernel >= g_prevKernel ? kernel - g_prevKernel : 0;
            uint64_t dUser = user >= g_prevUser ? user - g_prevUser : 0;
            uint64_t total = dKern + dUser;
            if (total > 0) {
                uint64_t busy = total >= dIdle ? total - dIdle : 0;
                uint64_t pct = (busy * 100ULL + (total >> 1)) / total;
                if (pct > 100ULL) pct = 100ULL;
                outCpuPct = (int)pct;
            }
        }
        g_prevIdle = idle; g_prevKernel = kernel; g_prevUser = user;
        g_cpuInit = true;
    }

    outMemPct = 0; outUsedGb10 = 0; outTotalGb10 = 0;
    MEMORYSTATUSEX mem{ sizeof(mem) };
    if (GlobalMemoryStatusEx(&mem)) {
        outMemPct = (int)mem.dwMemoryLoad;
        outTotalGb10 = (int)((mem.ullTotalPhys * 10ULL + (1ULL << 29)) >> 30);
        uint64_t usedPhys = mem.ullTotalPhys >= mem.ullAvailPhys ? (mem.ullTotalPhys - mem.ullAvailPhys) : 0;
        outUsedGb10 = (int)((usedPhys * 10ULL + (1ULL << 29)) >> 30);
    }
}

static bool IsAutostartEnabled() {
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, RUN_SUBKEY, 0, KEY_READ, &hKey) != ERROR_SUCCESS) return false;
    LONG st = RegQueryValueExW(hKey, RUN_VALNAME, nullptr, nullptr, nullptr, nullptr);
    RegCloseKey(hKey);
    return st == ERROR_SUCCESS;
}

static bool SetAutostartEnabled(bool enabled) {
    HKEY hKey = nullptr;
    if (RegCreateKeyW(HKEY_CURRENT_USER, RUN_SUBKEY, &hKey) != ERROR_SUCCESS) return false;
    LONG res = ERROR_SUCCESS;
    if (enabled) {
        wchar_t exe[MAX_PATH] = {};
        GetModuleFileNameW(nullptr, exe, MAX_PATH);
        wchar_t cmd[MAX_PATH + 4] = {};
        wsprintfW(cmd, L"\"%s\"", exe);
        res = RegSetValueExW(hKey, RUN_VALNAME, 0, REG_SZ, (const BYTE*)cmd, (DWORD)((lstrlenW(cmd) + 1) * sizeof(wchar_t)));
    } else {
        res = RegDeleteValueW(hKey, RUN_VALNAME);
        if (res == ERROR_FILE_NOT_FOUND) res = ERROR_SUCCESS;
    }
    RegCloseKey(hKey);
    return res == ERROR_SUCCESS ? enabled : false;
}

static bool IsRectOnScreen(int x, int y, int w, int h) {
    if (w < 120 || h < 80) return false;
    RECT rc{ x, y, x + w, y + h };
    HMONITOR hMon = MonitorFromRect(&rc, MONITOR_DEFAULTTONULL);
    if (!hMon) return false;
    MONITORINFO mi{ sizeof(mi) };
    if (!GetMonitorInfoW(hMon, &mi)) return false;
    // Keep at least part of the top area reachable on a current work area
    return rc.right > mi.rcWork.left + 40 && rc.left < mi.rcWork.right - 40 &&
           rc.bottom > mi.rcWork.top + 40 && rc.top < mi.rcWork.bottom - 40;
}

static void CaptureCurrentWindowRect() {
    if (!g_hwnd || !IsWindowVisible(g_hwnd) || IsIconic(g_hwnd) || IsZoomed(g_hwnd)) return;
    RECT rc{};
    if (!GetWindowRect(g_hwnd, &rc)) return;
    int w = rc.right - rc.left;
    int h = rc.bottom - rc.top;
    if (g_winMode == WIN_FLOATING && w >= 120 && h >= 80) {
        g_savedState.floatX = rc.left;
        g_savedState.floatY = rc.top;
        g_savedState.flags |= 8u;
    } else if (g_winMode == WIN_NORMAL && w >= 320 && h >= 240) {
        g_savedState.normX = rc.left;
        g_savedState.normY = rc.top;
        g_savedState.normW = w;
        g_savedState.normH = h;
        g_savedState.flags |= 16u;
    }
}

static void SavePersistedState() {
    if (!g_stateReady || g_launchMode == MODE_SCREENSAVER) return;
    g_savedState.magic = 0x31414355u;
    if (g_winMode != WIN_FULLSCREEN) {
        g_savedState.mode = (uint8_t)g_winMode;
    }
    g_savedState.flags = (uint8_t)((g_savedState.flags & ~7u) |
        (g_alwaysOnTop ? 1u : 0u) |
        (g_clickThrough ? 2u : 0u) |
        (g_audioReactive ? 4u : 0u));
    HKEY hKey = nullptr;
    if (RegCreateKeyW(HKEY_CURRENT_USER, STATE_SUBKEY, &hKey) == ERROR_SUCCESS) {
        RegSetValueExW(hKey, STATE_VALNAME, 0, REG_BINARY, (const BYTE*)&g_savedState, sizeof(g_savedState));
        RegCloseKey(hKey);
        g_hasSavedState = true;
    }
}

static void LoadPersistedState() {
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, STATE_SUBKEY, 0, KEY_READ, &hKey) != ERROR_SUCCESS) return;
    PersistedState tmp{};
    DWORD cb = sizeof(tmp);
    DWORD type = 0;
    LONG st = RegQueryValueExW(hKey, STATE_VALNAME, nullptr, &type, (LPBYTE)&tmp, &cb);
    RegCloseKey(hKey);
    if (st == ERROR_SUCCESS && type == REG_BINARY && cb == sizeof(tmp) &&
        tmp.magic == 0x31414355u && tmp.mode <= WIN_WALLPAPER && tmp.mode != WIN_FULLSCREEN) {
        g_savedState = tmp;
        g_hasSavedState = true;
    }
}

// ---------------------------------------------------------------------------
// Window Mode, Click-Through, Eco Pause, Boss Key & System Tray
// ---------------------------------------------------------------------------
static int ScaleDpi(int val, UINT dpi) {
    return (int)(((int64_t)val * (int64_t)dpi + 48) / 96);
}

static void SyncWebViewBounds() {
    if (!g_ctrl || !g_hwnd) return;
    RECT rc{};
    GetClientRect(g_hwnd, &rc);
    int w = rc.right - rc.left;
    int h = rc.bottom - rc.top;
    if (w != g_lastBoundsW || h != g_lastBoundsH) {
        g_lastBoundsW = w;
        g_lastBoundsH = h;
        g_ctrl->put_Bounds(rc);
    }
    g_ctrl->NotifyParentWindowPositionChanged();
}

static __forceinline void SetHostPaused(bool paused) {
    if (g_hostPaused == paused) return;
    g_hostPaused = paused;
    if (g_web) {
        wchar_t js[64];
        wsprintfW(js, L"window.__setHostPaused&&__setHostPaused(%d);", paused ? 1 : 0);
        g_web->ExecuteScript(js, nullptr);
    }
}

static void CheckEcoPause() {
    if (!g_hwnd) return;
    bool hidden = !IsWindowVisible(g_hwnd);
    if (!hidden && g_winMode == WIN_TASKBAR) {
        if ((GetWindowLongPtrW(g_hwnd, GWL_EXSTYLE) & WS_EX_TOPMOST) == 0) {
            SetWindowPos(g_hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOREDRAW);
        }
    }
    bool busyFullscreen = false;
    if (!hidden && (g_winMode == WIN_TASKBAR || g_winMode == WIN_WALLPAPER)) {
        QUERY_USER_NOTIFICATION_STATE quns = QUNS_ACCEPTS_NOTIFICATIONS;
        if (SUCCEEDED(SHQueryUserNotificationState(&quns))) {
            if (quns == QUNS_BUSY || quns == QUNS_RUNNING_D3D_FULL_SCREEN || quns == QUNS_PRESENTATION_MODE) {
                busyFullscreen = true;
            }
        }
    }
    SetHostPaused(hidden || busyFullscreen);
}

static void NotifyUiDesktopState() {
    if (!g_web) return;
    wchar_t js[224] = {};
    wsprintfW(js,
        L"window.__syncDesktopState&&window.__syncDesktopState({mode:'%s',alwaysOnTop:%s,clickThrough:%s,audioReactive:%s});",
        WIN_MODE_NAMES[g_winMode],
        g_alwaysOnTop ? L"true" : L"false",
        g_clickThrough ? L"true" : L"false",
        g_audioReactive ? L"true" : L"false");
    g_web->ExecuteScript(js, nullptr);
}

static void SetClickThrough(bool enabled) {
    g_clickThrough = enabled;
    bool isTaskbar = (g_winMode == WIN_TASKBAR);
    bool isWallpaper = (g_winMode == WIN_WALLPAPER);
    LONG_PTR ex = GetWindowLongPtrW(g_hwnd, GWL_EXSTYLE);
    if (enabled) {
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED | WS_EX_TRANSPARENT);
        SetLayeredWindowAttributes(g_hwnd, 0, 255, LWA_ALPHA);
        if (isTaskbar) SetDwmTransparentFrame(g_hwnd, true);
    } else if (!isWallpaper) {
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, ex & ~(WS_EX_TRANSPARENT | WS_EX_LAYERED));
        if (isTaskbar) SetDwmTransparentFrame(g_hwnd, true);
    }
    SetWindowPos(g_hwnd, nullptr, 0, 0, 0, 0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
    SavePersistedState();
    NotifyUiDesktopState();
}

static void SetAlwaysOnTop(bool enabled) {
    g_alwaysOnTop = enabled;
    if (!g_isWallpaper) {
        SetWindowPos(g_hwnd, enabled ? HWND_TOPMOST : HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    }
    SavePersistedState();
    NotifyUiDesktopState();
}

static void PollTaskbarCursor() {
    if (!g_web || !g_hwnd || g_hostPaused || !IsWindowVisible(g_hwnd) || g_winMode != WIN_TASKBAR) {
        return;
    }
    POINT pt{};
    if (!GetCursorPos(&pt)) return;
    RECT rc{};
    if (!GetWindowRect(g_hwnd, &rc)) return;
    bool lDown = (GetAsyncKeyState(VK_LBUTTON) & 0x8000) != 0;

    if (pt.x >= rc.left && pt.x < rc.right && pt.y >= rc.top && pt.y < rc.bottom) {
        UINT dpi = GetDpiForWindow(g_hwnd);
        if (!dpi) dpi = 96;
        int cx = ((pt.x - rc.left) * 96) / (int)dpi;
        int cy = ((pt.y - rc.top) * 96) / (int)dpi;
        bool justClicked = lDown && !g_prevLBtnDown;
        g_prevLBtnDown = lDown;

        int clickCode = 0;
        if (justClicked) {
            DWORD now = GetTickCount();
            if (g_lastClickTick != 0 && (now - g_lastClickTick) <= 360) {
                clickCode = 2;
                g_lastClickTick = 0;
            } else {
                clickCode = 1;
                g_lastClickTick = now;
            }
        }

        int dx = cx - g_lastCurX; if (dx < 0) dx = -dx;
        int dy = cy - g_lastCurY; if (dy < 0) dy = -dy;
        if (!g_cursorInside || clickCode != 0 || dx >= 2 || dy >= 2) {
            wchar_t msg[96];
            wsprintfW(msg, L"{\"event\":\"cursor\",\"x\":%d,\"y\":%d,\"c\":%d}", cx, cy, clickCode);
            g_web->PostWebMessageAsString(msg);
            g_cursorInside = true;
            g_lastCurX = cx;
            g_lastCurY = cy;
        }
    } else {
        g_prevLBtnDown = lDown;
        if (g_cursorInside) {
            g_cursorInside = false;
            g_lastCurX = -9999;
            g_lastCurY = -9999;
            g_web->PostWebMessageAsString(L"{\"event\":\"cursor\",\"x\":-1,\"y\":-1,\"c\":0}");
        }
    }
}

static void ApplyWindowMode(const wchar_t* mode) {
    bool wantTaskbar = (lstrcmpW(mode, L"taskbar") == 0);
    bool wantWallpaper = (lstrcmpW(mode, L"wallpaper") == 0);

    if (g_stateReady) CaptureCurrentWindowRect();

    if (IsIconic(g_hwnd) || IsZoomed(g_hwnd)) {
        ShowWindow(g_hwnd, SW_RESTORE);
    }
    if (!wantWallpaper) {
        DetachFromWallpaper();
    }
    bool wasTaskbar = (g_winMode == WIN_TASKBAR);
    if (!wantTaskbar) {
        KillTimer(g_hwnd, TIMER_CURSOR);
        g_cursorInside = false;
        g_lastCurX = -9999;
        g_lastCurY = -9999;
        if (wasTaskbar) ShowWindow(g_hwnd, SW_HIDE);
        SetDwmTransparentFrame(g_hwnd, false);
        SetWebViewTransparentBg(false);
    }

    if (wantTaskbar) {
        g_winMode = WIN_TASKBAR;
        g_clickThrough = true;
        g_alwaysOnTop = true;
        MONITORINFO mi{ sizeof(mi) };
        GetMonitorInfoW(MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTOPRIMARY), &mi);
        UINT dpi = GetDpiForWindow(g_hwnd);
        int stripH = ScaleDpi(130, dpi);
        int wPx = mi.rcWork.right - mi.rcWork.left;
        int x = mi.rcWork.left;
        int y = mi.rcWork.bottom - stripH;

        // Hide WebView2 & host first so Win11 DWM drops the old WS_OVERLAPPEDWINDOW border/GDI surface cleanly
        if (g_ctrl) g_ctrl->put_IsVisible(FALSE);
        ShowWindow(g_hwnd, SW_HIDE);
        SetWindowLongPtrW(g_hwnd, GWL_STYLE, WS_POPUP | WS_CLIPCHILDREN | WS_CLIPSIBLINGS);
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE);
        SetLayeredWindowAttributes(g_hwnd, 0, 255, LWA_ALPHA);
        SetDwmTransparentFrame(g_hwnd, true);
        SetWebViewTransparentBg(true);
        g_needEraseBg = true;
        SetWindowPos(g_hwnd, HWND_TOPMOST, x, y, wPx, stripH, SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        ShowWindow(g_hwnd, SW_SHOWNOACTIVATE);
        RedrawWindow(g_hwnd, nullptr, nullptr, RDW_ERASE | RDW_INVALIDATE | RDW_UPDATENOW | RDW_FRAME);
        g_lastBoundsW = -1;
        if (g_ctrl) {
            SyncWebViewBounds();
            g_ctrl->put_IsVisible(TRUE);
        }
        g_prevLBtnDown = (GetAsyncKeyState(VK_LBUTTON) & 0x8000) != 0;
        SetTimer(g_hwnd, TIMER_CURSOR, 33, nullptr);
    } else if (wantWallpaper) {
        g_winMode = WIN_WALLPAPER;
        g_clickThrough = true;
        g_alwaysOnTop = false;
        if (!AttachToDesktopWallpaper()) {
            // Safe fallback if explorer shell unavailable
            ApplyWindowMode(L"normal");
            return;
        }
    } else if (lstrcmpW(mode, L"fullscreen") == 0) {
        g_winMode = WIN_FULLSCREEN;
        g_clickThrough = false;
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, WS_EX_APPWINDOW);
        MONITORINFO mi{ sizeof(mi) };
        GetMonitorInfoW(MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTONEAREST), &mi);
        SetWindowLongPtrW(g_hwnd, GWL_STYLE, WS_POPUP | WS_VISIBLE | WS_CLIPCHILDREN | WS_CLIPSIBLINGS);
        SetWindowPos(g_hwnd, g_alwaysOnTop ? HWND_TOPMOST : HWND_NOTOPMOST,
            mi.rcMonitor.left, mi.rcMonitor.top,
            mi.rcMonitor.right - mi.rcMonitor.left,
            mi.rcMonitor.bottom - mi.rcMonitor.top,
            SWP_FRAMECHANGED | SWP_SHOWWINDOW);
    } else if (lstrcmpW(mode, L"floating") == 0) {
        g_winMode = WIN_FLOATING;
        g_clickThrough = false;
        g_alwaysOnTop = true;
        MONITORINFO mi{ sizeof(mi) };
        GetMonitorInfoW(MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTONEAREST), &mi);
        UINT dpi = GetDpiForWindow(g_hwnd);
        int wPx = ScaleDpi(460, dpi);
        int hPx = ScaleDpi(280, dpi);
        int margin = ScaleDpi(24, dpi);
        int x = mi.rcWork.right - wPx - margin;
        int y = mi.rcWork.bottom - hPx - margin;
        if ((g_savedState.flags & 8u) && IsRectOnScreen(g_savedState.floatX, g_savedState.floatY, wPx, hPx)) {
            x = g_savedState.floatX;
            y = g_savedState.floatY;
        }
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, WS_EX_TOOLWINDOW);
        SetWindowLongPtrW(g_hwnd, GWL_STYLE, WS_POPUP | WS_VISIBLE | WS_CLIPCHILDREN | WS_CLIPSIBLINGS);
        SetWindowPos(g_hwnd, HWND_TOPMOST, x, y, wPx, hPx, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
    } else {
        g_winMode = WIN_NORMAL;
        g_clickThrough = false;
        g_alwaysOnTop = false;
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, WS_EX_APPWINDOW);
        UINT dpi = GetDpiForWindow(g_hwnd);
        int wPx = ScaleDpi(1200, dpi);
        int hPx = ScaleDpi(750, dpi);
        MONITORINFO mi{ sizeof(mi) };
        GetMonitorInfoW(MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTONEAREST), &mi);
        int x = (mi.rcWork.left + mi.rcWork.right - wPx) / 2;
        int y = (mi.rcWork.top + mi.rcWork.bottom - hPx) / 2;
        if ((g_savedState.flags & 16u) && IsRectOnScreen(g_savedState.normX, g_savedState.normY, g_savedState.normW, g_savedState.normH)) {
            x = g_savedState.normX;
            y = g_savedState.normY;
            wPx = g_savedState.normW;
            hPx = g_savedState.normH;
        }
        SetWindowLongPtrW(g_hwnd, GWL_STYLE, WS_OVERLAPPEDWINDOW | WS_VISIBLE | WS_CLIPCHILDREN | WS_CLIPSIBLINGS);
        SetWindowPos(g_hwnd, HWND_NOTOPMOST, x, y, wPx, hPx, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
    }

    SyncWebViewBounds();
    if (!wantTaskbar && !wantWallpaper) {
        SetForegroundWindow(g_hwnd);
        if (g_ctrl) g_ctrl->MoveFocus(0);
    }
    CheckEcoPause();
    SavePersistedState();
    NotifyUiDesktopState();
}

static void ToggleVisibleBossKey() {
    if (!g_hwnd) return;
    if (IsIconic(g_hwnd)) {
        ShowWindow(g_hwnd, g_winMode == WIN_TASKBAR ? SW_SHOWNOACTIVATE : SW_RESTORE);
        if (g_winMode == WIN_TASKBAR) {
            SetWindowPos(g_hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }
    } else if (IsWindowVisible(g_hwnd)) {
        ShowWindow(g_hwnd, SW_HIDE);
    } else {
        ShowWindow(g_hwnd, SW_SHOWNA);
        if (g_winMode == WIN_TASKBAR) {
            SetWindowPos(g_hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }
    }
    CheckEcoPause();
}

static __forceinline void RemoveTray() {
    if (!g_trayAdded || !g_hwnd) return;
    g_trayAdded = false;
    NOTIFYICONDATAW nid{};
    nid.cbSize = sizeof(nid);
    nid.hWnd = g_hwnd;
    nid.uID = 1;
    Shell_NotifyIconW(NIM_DELETE, &nid);
}

static void InitTray() {
    if (g_trayAdded) RemoveTray();
    NOTIFYICONDATAW nid{};
    nid.cbSize = sizeof(nid);
    nid.hWnd = g_hwnd;
    nid.uID = 1;
    nid.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
    nid.uCallbackMessage = WM_TRAY_ICON;
    nid.hIcon = g_icon;
    lstrcpynW(nid.szTip, L"\u8D5B\u535A\u9C7C\u7F38 Ultra \u00B7 Ctrl+Alt+H \u9690\u85CF/\u663E\u793A", ARRAYSIZE(nid.szTip));
    if (Shell_NotifyIconW(NIM_ADD, &nid)) g_trayAdded = true;
}

static void ShowTrayMenu() {
    HMENU menu = CreatePopupMenu();
    if (!menu) return;
    AppendMenuW(menu, MF_STRING, ID_TRAY_SHOW, L"\u663E\u793A / \u9690\u85CF\u9C7C\u7F38 (Ctrl+Alt+H)");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING | (g_winMode == WIN_TASKBAR ? MF_CHECKED : 0), ID_TRAY_TASKBAR, L"\u4EFB\u52A1\u680F\u900F\u660E\u9C7C\u7F38 (\u96F6\u6253\u6270)");
    AppendMenuW(menu, MF_STRING | (g_winMode == WIN_WALLPAPER ? MF_CHECKED : 0), ID_TRAY_WALLPAPER, L"\u8BBE\u4E3A\u684C\u9762\u52A8\u6001\u58C1\u7EB8");
    AppendMenuW(menu, MF_STRING | (g_winMode == WIN_FULLSCREEN ? MF_CHECKED : 0), ID_TRAY_FULLSCREEN, L"\u5168\u5C4F\u5C4F\u4FDD\u6A21\u5F0F");
    AppendMenuW(menu, MF_STRING | (g_winMode == WIN_FLOATING ? MF_CHECKED : 0), ID_TRAY_FLOATING, L"\u684C\u9762\u60AC\u6D6E\u5C0F\u7A97 (460\u00D7280)");
    AppendMenuW(menu, MF_STRING | (g_winMode == WIN_NORMAL ? MF_CHECKED : 0), ID_TRAY_NORMAL, L"\u6B63\u5E38\u7A97\u53E3\u6A21\u5F0F");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING | (g_audioReactive ? MF_CHECKED : 0), ID_TRAY_AUDIO_REACTIVE, L"\u542C\u6B4C\u8F7B\u5F8B\u52A8 (\u672C\u673A\u97F3\u9891)");
    AppendMenuW(menu, MF_STRING | (g_clickThrough ? MF_CHECKED : 0), ID_TRAY_CLICK_THROUGH, L"\u9F20\u6807\u7A7F\u900F (\u4E0D\u6321\u529E\u516C)");
    AppendMenuW(menu, MF_STRING | (g_alwaysOnTop ? MF_CHECKED : 0), ID_TRAY_ALWAYS_ON_TOP, L"\u7A97\u53E3\u59CB\u7EC8\u7F6E\u9876");
    AppendMenuW(menu, MF_STRING, ID_TRAY_SETTINGS, L"\u6253\u5F00\u5B9A\u5236\u9762\u677F");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING, ID_TRAY_EXIT, L"\u9000\u51FA\u8D5B\u535A\u9C7C\u7F38");

    POINT pt{};
    GetCursorPos(&pt);
    SetForegroundWindow(g_hwnd);
    TrackPopupMenu(menu, TPM_RIGHTBUTTON | TPM_BOTTOMALIGN, pt.x, pt.y, 0, g_hwnd, nullptr);
    PostMessageW(g_hwnd, WM_NULL, 0, 0);
    DestroyMenu(menu);
}

// ---------------------------------------------------------------------------
// Minimal JSON helpers for WebView2 IPC messages (CRT-free & Shlwapi-free)
// ---------------------------------------------------------------------------
static const wchar_t* FindJsonVal(const wchar_t* json, const wchar_t* key, bool expectQuote) {
    wchar_t pat[64];
    wsprintfW(pat, expectQuote ? L"\"%s\":\"" : L"\"%s\":", key);
    const wchar_t* p = StrStrW_Min(json, pat);
    if (!p) return nullptr;
    p += lstrlenW(pat);
    if (!expectQuote) while (*p == L' ' || *p == L'\t') p++;
    return p;
}

static int ParseJsonInt(const wchar_t* json, const wchar_t* key, int defVal) {
    const wchar_t* p = FindJsonVal(json, key, false);
    return p ? StrToIntW_Min(p) : defVal;
}

static bool ParseJsonBool(const wchar_t* json, const wchar_t* key, bool defVal) {
    const wchar_t* p = FindJsonVal(json, key, false);
    if (!p) return defVal;
    if (StrCmpNW_Min(p, L"true", 4) == 0) return true;
    if (StrCmpNW_Min(p, L"false", 5) == 0) return false;
    return defVal;
}

static bool ParseJsonString(const wchar_t* json, const wchar_t* key, wchar_t* out, int outCap) {
    const wchar_t* p = FindJsonVal(json, key, true);
    if (!p) return false;
    int i = 0;
    while (*p && *p != L'"' && i + 1 < outCap) out[i++] = *p++;
    out[i] = 0;
    return true;
}

static void HandleWebMessage(const wchar_t* json) {
    if (!json || !g_web) return;
    int id = ParseJsonInt(json, L"id", 0);
    wchar_t cmd[64] = {};
    if (!ParseJsonString(json, L"cmd", cmd, 64)) return;

    wchar_t reply[256] = {};
    if (lstrcmpW(cmd, L"get_system_stats") == 0) {
        int cpu = 0, memPct = 0, u10 = 0, t10 = 0;
        SampleSystemStats(cpu, memPct, u10, t10);
        wsprintfW(reply, L"{\"id\":%d,\"result\":{\"cpu\":%d,\"memPercent\":%d,\"memUsedGb\":%d.%d,\"memTotalGb\":%d.%d}}",
            id, cpu, memPct, u10 / 10, u10 % 10, t10 / 10, t10 % 10);
    } else if (lstrcmpW(cmd, L"set_window_mode") == 0) {
        wchar_t mode[32] = L"normal";
        ParseJsonString(json, L"mode", mode, 32);
        ApplyWindowMode(mode);
        wsprintfW(reply, L"{\"id\":%d,\"result\":null}", id);
    } else if (lstrcmpW(cmd, L"set_click_through") == 0) {
        SetClickThrough(ParseJsonBool(json, L"enabled", false));
        wsprintfW(reply, L"{\"id\":%d,\"result\":null}", id);
    } else if (lstrcmpW(cmd, L"set_always_on_top") == 0) {
        SetAlwaysOnTop(ParseJsonBool(json, L"enabled", false));
        wsprintfW(reply, L"{\"id\":%d,\"result\":null}", id);
    } else if (lstrcmpW(cmd, L"get_autostart") == 0) {
        bool on = IsAutostartEnabled();
        wsprintfW(reply, L"{\"id\":%d,\"result\":%s}", id, on ? L"true" : L"false");
    } else if (lstrcmpW(cmd, L"set_autostart") == 0) {
        bool ok = SetAutostartEnabled(ParseJsonBool(json, L"enabled", false));
        wsprintfW(reply, L"{\"id\":%d,\"result\":%s}", id, ok ? L"true" : L"false");
    } else if (lstrcmpW(cmd, L"set_audio_reactive") == 0) {
        bool ok = SetAudioReactiveEnabled(ParseJsonBool(json, L"enabled", false));
        SavePersistedState();
        wsprintfW(reply, L"{\"id\":%d,\"result\":%s}", id, ok ? L"true" : L"false");
    } else if (lstrcmpW(cmd, L"toggle_visible") == 0) {
        ToggleVisibleBossKey();
        wsprintfW(reply, L"{\"id\":%d,\"result\":null}", id);
    } else if (lstrcmpW(cmd, L"start_drag") == 0) {
        wsprintfW(reply, L"{\"id\":%d,\"result\":null}", id);
        g_web->PostWebMessageAsString(reply);
        PostMessageW(g_hwnd, WM_APP_START_DRAG, 0, 0);
        return;
    } else if (lstrcmpW(cmd, L"get_desktop_state") == 0) {
        wsprintfW(reply, L"{\"id\":%d,\"result\":{\"mode\":\"%s\",\"alwaysOnTop\":%s,\"clickThrough\":%s,\"audioReactive\":%s,\"saved\":%s}}",
            id, WIN_MODE_NAMES[g_winMode], g_alwaysOnTop ? L"true" : L"false", g_clickThrough ? L"true" : L"false",
            g_audioReactive ? L"true" : L"false", g_hasSavedState ? L"true" : L"false");
    } else if (lstrcmpW(cmd, L"exit_app") == 0) {
        DestroyWindow(g_hwnd);
        return;
    } else {
        wsprintfW(reply, L"{\"id\":%d,\"result\":null}", id);
    }

    g_web->PostWebMessageAsString(reply);
}

// ---------------------------------------------------------------------------
// Minimal COM Handler Implementations (No ATL/WIL/uuid.lib bloat)
// ---------------------------------------------------------------------------
template <typename TBase, const GUID* TIID>
struct ComBase : public TBase {
    LONG ref_ = 1;
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (GuidEq(riid, IID_IUnknown_Min) || GuidEq(riid, *TIID)) {
            *ppv = static_cast<TBase*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&ref_); }
    ULONG STDMETHODCALLTYPE Release() override {
        ULONG r = InterlockedDecrement(&ref_);
        if (r == 0) delete this;
        return r;
    }
};

struct WebMsgHandler : ComBase<ICoreWebView2WebMessageHandler_Min, &IID_ICoreWebView2WebMessageHandler_Min> {
    HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2_Min*, ICoreWebView2WebMessageReceivedEventArgs_Min* args) override {
        LPWSTR msg = nullptr;
        if (args && SUCCEEDED(args->TryGetWebMessageAsString(&msg)) && msg) {
            HandleWebMessage(msg);
            CoTaskMemFree(msg);
        }
        return S_OK;
    }
};

struct WebResourceHandler : ComBase<ICoreWebView2WebResourceHandler_Min, &IID_ICoreWebView2WebResourceHandler_Min> {
    HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2_Min*, ICoreWebView2WebResourceRequestedEventArgs_Min* args) override {
        if (!g_env || !args || !g_htmlBytes) return S_OK;
        HGLOBAL hMem = GlobalAlloc(GMEM_MOVEABLE, g_htmlSize);
        if (!hMem) return E_OUTOFMEMORY;
        void* dst = GlobalLock(hMem);
        if (dst) { memcpy(dst, g_htmlBytes, g_htmlSize); GlobalUnlock(hMem); }
        IStream* stream = nullptr;
        if (FAILED(CreateStreamOnHGlobal(hMem, TRUE, &stream)) || !stream) {
            GlobalFree(hMem);
            return E_OUTOFMEMORY;
        }
        IUnknown* resp = nullptr;
        if (SUCCEEDED(g_env->CreateWebResourceResponse(stream, 200, L"OK", L"Content-Type: text/html; charset=utf-8", &resp)) && resp) {
            args->put_Response(resp);
            resp->Release();
        }
        stream->Release();
        return S_OK;
    }
};

struct CtrlCreatedHandler : ComBase<ICoreWebView2CreateCtrlHandler_Min, &IID_ICoreWebView2CreateCtrlHandler_Min> {
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT res, ICoreWebView2Controller_Min* ctrl) override {
        if (FAILED(res) || !ctrl) return res;
        g_ctrl = ctrl;
        g_ctrl->AddRef();

        SetWebViewTransparentBg(g_winMode == WIN_TASKBAR);
        SyncWebViewBounds();
        g_ctrl->put_IsVisible(TRUE);
        if (!g_isWallpaper && g_winMode != WIN_TASKBAR) {
            g_ctrl->MoveFocus(0);
        }

        if (SUCCEEDED(g_ctrl->get_CoreWebView2(&g_web)) && g_web) {
            ICoreWebView2Settings_Min* settings = nullptr;
            if (SUCCEEDED(g_web->get_Settings(&settings)) && settings) {
                settings->put_AreDefaultContextMenusEnabled(FALSE);
                settings->put_IsStatusBarEnabled(FALSE);
                settings->put_IsZoomControlEnabled(FALSE);
                settings->put_AreDevToolsEnabled(FALSE);
                settings->Release();
            }

            INT64 tok = 0;
            auto* resH = new WebResourceHandler();
            g_web->AddWebResourceRequestedFilter(L"https://app.cyberaquarium.local/index.html*", 1);
            g_web->add_WebResourceRequested(resH, &tok);
            resH->Release();

            auto* msgH = new WebMsgHandler();
            g_web->add_WebMessageReceived(msgH, &tok);
            msgH->Release();

            const wchar_t* url = L"https://app.cyberaquarium.local/index.html";
            if (g_launchMode == MODE_SCREENSAVER) url = L"https://app.cyberaquarium.local/index.html?mode=screensaver";
            else if (g_launchMode == MODE_CONFIG) url = L"https://app.cyberaquarium.local/index.html?mode=config";
            g_web->Navigate(url);
        }
        return S_OK;
    }
};

struct EnvCreatedHandler : ComBase<ICoreWebView2CreateEnvHandler_Min, &IID_ICoreWebView2CreateEnvHandler_Min> {
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT res, ICoreWebView2Environment_Min* env) override {
        if (FAILED(res) || !env) return res;
        g_env = env;
        g_env->AddRef();
        auto* ctrlH = new CtrlCreatedHandler();
        env->CreateCoreWebView2Controller(g_hwnd, ctrlH);
        ctrlH->Release();
        return S_OK;
    }
};

// ---------------------------------------------------------------------------
// CLI, Window Proc & Entrypoint
// ---------------------------------------------------------------------------
static LaunchMode ParseArgs(LPCWSTR fullCmdLine) {
    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(fullCmdLine, &argc);
    LaunchMode m = MODE_NORMAL;
    if (argv) {
        for (int i = 1; i < argc; i++) {
            wchar_t b[64] = {};
            lstrcpynW(b, argv[i], 64);
            CharLowerW(b);
            if (StrCmpNW_Min(b, L"/p", 2) == 0 || StrCmpNW_Min(b, L"-p", 2) == 0) {
                LocalFree(argv);
                ExitProcess(0);
            }
            if (lstrcmpW(b, L"/s") == 0 || lstrcmpW(b, L"-s") == 0 || lstrcmpW(b, L"--screensaver") == 0) m = MODE_SCREENSAVER;
            else if (StrCmpNW_Min(b, L"/c", 2) == 0 || StrCmpNW_Min(b, L"-c", 2) == 0) m = MODE_CONFIG;
        }
        LocalFree(argv);
    }
    return m;
}

static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    if (g_wmTaskbarCreated && msg == g_wmTaskbarCreated) {
        InitTray();
        if (g_winMode == WIN_WALLPAPER) ApplyWindowMode(L"wallpaper");
        return 0;
    }

    switch (msg) {
    case WM_SYSCOMMAND:
        if ((wParam & 0xFFF0) == SC_MINIMIZE && g_winMode == WIN_TASKBAR) {
            return 0;
        }
        break;
    case WM_NCHITTEST:
        if (g_clickThrough || g_winMode == WIN_TASKBAR || g_winMode == WIN_WALLPAPER) {
            return HTTRANSPARENT;
        }
        break;
    case WM_ERASEBKGND: {
        if (!g_ctrl || g_needEraseBg || g_winMode == WIN_TASKBAR) {
            RECT rc{};
            GetClientRect(hwnd, &rc);
            if (g_winMode == WIN_TASKBAR) {
                FillRect((HDC)wParam, &rc, (HBRUSH)GetStockObject(BLACK_BRUSH));
            } else if (g_bgBrush) {
                FillRect((HDC)wParam, &rc, g_bgBrush);
            }
            if (g_ctrl) g_needEraseBg = false;
        }
        return 1;
    }
    case WM_PAINT: {
        PAINTSTRUCT ps{};
        HDC hdc = BeginPaint(hwnd, &ps);
        if (g_winMode == WIN_TASKBAR) {
            FillRect(hdc, &ps.rcPaint, (HBRUSH)GetStockObject(BLACK_BRUSH));
        }
        EndPaint(hwnd, &ps);
        return 0;
    }
    case WM_SIZE:
        if (g_ctrl && wParam != SIZE_MINIMIZED) SyncWebViewBounds();
        return 0;
    case WM_MOVE:
    case WM_MOVING:
        if (g_ctrl) g_ctrl->NotifyParentWindowPositionChanged();
        return 0;
    case WM_EXITSIZEMOVE:
        CaptureCurrentWindowRect();
        SavePersistedState();
        return 0;
    case WM_ACTIVATE:
        if (LOWORD(wParam) != WA_INACTIVE && g_ctrl && !g_isWallpaper && g_winMode != WIN_TASKBAR) {
            g_ctrl->MoveFocus(0);
        }
        return 0;
    case WM_DPICHANGED: {
        RECT* prc = (RECT*)lParam;
        if (prc && !g_isWallpaper) {
            SetWindowPos(hwnd, nullptr, prc->left, prc->top,
                prc->right - prc->left, prc->bottom - prc->top,
                SWP_NOZORDER | SWP_NOACTIVATE);
            SyncWebViewBounds();
        }
        return 0;
    }
    case WM_APP_START_DRAG: {
        POINT pt{};
        GetCursorPos(&pt);
        ReleaseCapture();
        SendMessageW(hwnd, WM_NCLBUTTONDOWN, HTCAPTION, MAKELPARAM(pt.x, pt.y));
        return 0;
    }
    case WM_APP_WAKE_EXISTING: {
        if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) {
            ShowWindow(hwnd, g_winMode == WIN_TASKBAR ? SW_SHOWNOACTIVATE : SW_RESTORE);
            if (g_winMode == WIN_TASKBAR) {
                SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            }
        }
        if (!g_isWallpaper && g_winMode != WIN_TASKBAR) {
            SetForegroundWindow(hwnd);
        }
        CheckEcoPause();
        return 0;
    }
    case WM_TIMER:
        if (wParam == TIMER_ECO) {
            CheckEcoPause();
        } else if (wParam == TIMER_AUDIO && g_audioReactive) {
            PushAudioFft();
        } else if (wParam == TIMER_CURSOR) {
            PollTaskbarCursor();
        }
        return 0;
    case WM_HOTKEY:
        if (wParam == HOTKEY_BOSS) ToggleVisibleBossKey();
        return 0;
    case WM_TRAY_ICON:
        if (lParam == WM_LBUTTONUP) {
            ToggleVisibleBossKey();
        } else if (lParam == WM_RBUTTONUP) {
            ShowTrayMenu();
        }
        return 0;
    case WM_COMMAND:
        switch (LOWORD(wParam)) {
        case ID_TRAY_SHOW:
            ToggleVisibleBossKey();
            break;
        case ID_TRAY_TASKBAR: ApplyWindowMode(L"taskbar"); break;
        case ID_TRAY_WALLPAPER: ApplyWindowMode(L"wallpaper"); break;
        case ID_TRAY_FULLSCREEN: ApplyWindowMode(L"fullscreen"); break;
        case ID_TRAY_FLOATING: ApplyWindowMode(L"floating"); break;
        case ID_TRAY_NORMAL: ApplyWindowMode(L"normal"); break;
        case ID_TRAY_AUDIO_REACTIVE:
            SetAudioReactiveEnabled(!g_audioReactive);
            SavePersistedState();
            NotifyUiDesktopState();
            break;
        case ID_TRAY_CLICK_THROUGH: SetClickThrough(!g_clickThrough); break;
        case ID_TRAY_ALWAYS_ON_TOP: SetAlwaysOnTop(!g_alwaysOnTop); break;
        case ID_TRAY_SETTINGS:
            if (g_winMode == WIN_TASKBAR || g_winMode == WIN_WALLPAPER) {
                ApplyWindowMode(L"normal");
            }
            SetClickThrough(false);
            ShowWindow(hwnd, SW_RESTORE);
            SetForegroundWindow(hwnd);
            CheckEcoPause();
            if (g_web) g_web->ExecuteScript(L"window.__openCyberDrawer && window.__openCyberDrawer();", nullptr);
            break;
        case ID_TRAY_EXIT:
            DestroyWindow(hwnd);
            break;
        }
        return 0;
    case WM_ENDSESSION:
        if (wParam) {
            CaptureCurrentWindowRect();
            SavePersistedState();
            g_stateReady = false;
            SetAudioReactiveEnabled(false);
            DetachFromWallpaper();
            RemoveTray();
        }
        return 0;
    case WM_DESTROY:
        CaptureCurrentWindowRect();
        SavePersistedState();
        g_stateReady = false;
        KillTimer(hwnd, TIMER_ECO);
        KillTimer(hwnd, TIMER_AUDIO);
        KillTimer(hwnd, TIMER_CURSOR);
        UnregisterHotKey(hwnd, HOTKEY_BOSS);
        SetAudioReactiveEnabled(false);
        DetachFromWallpaper();
        RemoveTray();
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
}

static int RunApp(HINSTANCE hInst, LPWSTR fullCmdLine) {
    g_winMode = WIN_NORMAL;
    g_lastCurX = g_lastCurY = -9999;
    g_lastBoundsW = g_lastBoundsH = -1;
    g_needEraseBg = true;
    g_launchMode = ParseArgs(fullCmdLine);
    g_singleMutex = CreateMutexW(nullptr, FALSE, L"Local\\CyberAquariumUltraSingleInstance");
    if (g_singleMutex && GetLastError() == ERROR_ALREADY_EXISTS) {
        HWND existing = FindWindowW(L"CyberAquariumUltraWnd", nullptr);
        if (existing) PostMessageW(existing, WM_APP_WAKE_EXISTING, 0, 0);
        CloseHandle(g_singleMutex);
        g_singleMutex = nullptr;
        return 0;
    }
    OleInitialize(nullptr);

    if (!LoadEmbeddedHtml()) {
        OleUninitialize();
        return 1;
    }

    g_wmTaskbarCreated = RegisterWindowMessageW(L"TaskbarCreated");
    g_icon = LoadIconW(hInst, MAKEINTRESOURCEW(101));
    g_bgBrush = CreateSolidBrush(RGB(3, 10, 20));

    WNDCLASSEXW wc{ sizeof(wc) };
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInst;
    wc.hIcon = g_icon;
    wc.hIconSm = g_icon;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.hbrBackground = nullptr;
    wc.lpszClassName = L"CyberAquariumUltraWnd";
    RegisterClassExW(&wc);

    g_hwnd = CreateWindowExW(
        0,
        L"CyberAquariumUltraWnd",
        L"\u8D5B\u535A\u9C7C\u7F38 \u00B7 Cyber Aquarium Ultra",
        WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN | WS_CLIPSIBLINGS,
        CW_USEDEFAULT, CW_USEDEFAULT, 1200, 750,
        nullptr, nullptr, hInst, nullptr
    );

    InitTray();
    RegisterHotKey(g_hwnd, HOTKEY_BOSS, MOD_CONTROL | MOD_ALT, 'H');
    SetTimer(g_hwnd, TIMER_ECO, 1500, nullptr);

    LoadPersistedState();
    if (g_launchMode == MODE_SCREENSAVER) {
        g_alwaysOnTop = true;
        ApplyWindowMode(L"fullscreen");
    } else if (g_launchMode == MODE_CONFIG) {
        ApplyWindowMode(L"normal");
    } else if (g_hasSavedState) {
        bool savedTop = (g_savedState.flags & 1u) != 0;
        bool savedClick = (g_savedState.flags & 2u) != 0;
        bool savedAudio = (g_savedState.flags & 4u) != 0;
        ApplyWindowMode(WIN_MODE_NAMES[g_savedState.mode]);
        if (g_winMode == WIN_FLOATING) {
            if (!savedTop) SetAlwaysOnTop(false);
            if (savedClick) SetClickThrough(true);
        } else if (g_winMode == WIN_NORMAL) {
            if (savedTop) SetAlwaysOnTop(true);
        }
        if (savedAudio) SetAudioReactiveEnabled(true);
    } else {
        ApplyWindowMode(L"normal");
    }
    g_stateReady = true;
    UpdateWindow(g_hwnd);

    SetEnvironmentVariableW(L"WEBVIEW2_DEFAULT_BACKGROUND_COLOR", L"0x00000000");

    wchar_t localApp[MAX_PATH] = {};
    GetEnvironmentVariableW(L"LOCALAPPDATA", localApp, MAX_PATH);
    wchar_t userDataDir[MAX_PATH] = {};
    wsprintfW(userDataDir, L"%s\\CyberAquarium\\EBWebView", localApp[0] ? localApp : L".");

    auto* envH = new EnvCreatedHandler();
    HRESULT hr = CreateWebView2EnvironmentDirect(userDataDir, envH);
    envH->Release();
    if (FAILED(hr)) {
        MessageBoxW(g_hwnd, L"\u672A\u68C0\u6D4B\u5230 Microsoft Edge WebView2 \u8FD0\u884C\u65F6\uFF0C\u8BF7\u5B89\u88C5\u540E\u91CD\u8BD5\u3002", L"\u8D5B\u535A\u9C7C\u7F38", MB_ICONERROR);
        DestroyWindow(g_hwnd);
    }

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    RemoveTray();
    if (g_singleMutex) {
        CloseHandle(g_singleMutex);
        g_singleMutex = nullptr;
    }
    if (g_web) g_web->Release();
    if (g_ctrl) { g_ctrl->Close(); g_ctrl->Release(); }
    if (g_env) g_env->Release();
    if (g_htmlBytes) HeapFree(GetProcessHeap(), 0, g_htmlBytes);
    if (g_bgBrush) DeleteObject(g_bgBrush);
    OleUninitialize();
    return 0;
}

extern "C" void WINAPI WinMainCRTStartup() {
    ExitProcess((UINT)RunApp(GetModuleHandleW(nullptr), GetCommandLineW()));
}
