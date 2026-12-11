#include "wv2_min.h"
#include <shellapi.h>
#include <shlwapi.h>
#include <compressapi.h>
#include <stdint.h>

// ---------------------------------------------------------------------------
// Minimal CRT-Free Runtime Glue (/NODEFAULTLIB)
// ---------------------------------------------------------------------------
#pragma optimize("", off)
extern "C" void* __cdecl memset(void* dst, int val, size_t count) {
    unsigned char* p = (unsigned char*)dst;
    while (count--) *p++ = (unsigned char)val;
    return dst;
}

extern "C" void* __cdecl memcpy(void* dst, const void* src, size_t count) {
    unsigned char* d = (unsigned char*)dst;
    const unsigned char* s = (const unsigned char*)src;
    while (count--) *d++ = *s++;
    return dst;
}
#pragma optimize("", on)

extern "C" int __cdecl _purecall() { return 0; }
extern "C" int _fltused = 0;

void* __cdecl operator new(size_t n) {
    return HeapAlloc(GetProcessHeap(), HEAP_ZERO_MEMORY, n ? n : 1);
}

void __cdecl operator delete(void* p) noexcept {
    if (p) HeapFree(GetProcessHeap(), 0, p);
}

void __cdecl operator delete(void* p, size_t) noexcept {
    if (p) HeapFree(GetProcessHeap(), 0, p);
}

static const GUID IID_IUnknown_Min =
    { 0x00000000, 0x0000, 0x0000, { 0xC0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46 } };

static bool GuidEq(REFGUID a, REFGUID b) {
    const DWORD* pa = (const DWORD*)&a;
    const DWORD* pb = (const DWORD*)&b;
    return pa[0] == pb[0] && pa[1] == pb[1] && pa[2] == pb[2] && pa[3] == pb[3];
}

// ---------------------------------------------------------------------------
// App State & Constants
// ---------------------------------------------------------------------------
#define WM_TRAY_ICON (WM_APP + 10)

enum TrayCmdId {
    ID_TRAY_SHOW = 2001,
    ID_TRAY_FULLSCREEN,
    ID_TRAY_FLOATING,
    ID_TRAY_NORMAL,
    ID_TRAY_CLICK_THROUGH,
    ID_TRAY_ALWAYS_ON_TOP,
    ID_TRAY_SETTINGS,
    ID_TRAY_EXIT
};

enum LaunchMode {
    MODE_NORMAL = 0,
    MODE_SCREENSAVER = 1,
    MODE_CONFIG = 2
};

static HWND g_hwnd = nullptr;
static HICON g_icon = nullptr;
static HMODULE g_wv2Dll = nullptr;
static LaunchMode g_launchMode = MODE_NORMAL;
static const wchar_t* g_winMode = L"normal";
static bool g_clickThrough = false;
static bool g_alwaysOnTop = false;

static ICoreWebView2Environment_Min* g_env = nullptr;
static ICoreWebView2Controller_Min* g_ctrl = nullptr;
static ICoreWebView2_Min* g_web = nullptr;

static BYTE* g_htmlBytes = nullptr;
static ULONG g_htmlSize = 0;

static uint64_t g_prevIdle = 0;
static uint64_t g_prevKernel = 0;
static uint64_t g_prevUser = 0;
static bool g_cpuInit = false;

static const wchar_t* RUN_SUBKEY = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
static const wchar_t* RUN_VALNAME = L"CyberAquariumUltra";

// ---------------------------------------------------------------------------
// Native Windows cabinet.dll LZMS Decompression
// ---------------------------------------------------------------------------
static bool LoadDecompressedHtml() {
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
    if (!out) {
        CloseDecompressor(hDec);
        return false;
    }

    SIZE_T finalLen = 0;
    BOOL ok = Decompress(hDec, raw + 4, (SIZE_T)(rawSize - 4), out, origLen, &finalLen);
    CloseDecompressor(hDec);
    if (!ok || finalLen != origLen) {
        HeapFree(GetProcessHeap(), 0, out);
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

static bool ParseVer4(const wchar_t* s, uint32_t out[4]) {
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

static bool TryRegEbWebView(HKEY rootKey, const wchar_t* subKey, wchar_t* outPath) {
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(rootKey, subKey, 0, KEY_READ, &hKey) != ERROR_SUCCESS) return false;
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

    if (!s_dllPath[0]) {
        TryRegEbWebView(HKEY_LOCAL_MACHINE, L"SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\ClientState\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}", s_dllPath);
    }
    if (!s_dllPath[0]) {
        TryRegEbWebView(HKEY_CURRENT_USER, L"SOFTWARE\\Microsoft\\EdgeUpdate\\ClientState\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}", s_dllPath);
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

// ---------------------------------------------------------------------------
// Window Mode, Click-Through & System Tray
// ---------------------------------------------------------------------------
static int ScaleDpi(int val, UINT dpi) {
    return (int)(((int64_t)val * (int64_t)dpi + 48) / 96);
}

static void SyncWebViewBounds() {
    if (!g_ctrl || !g_hwnd) return;
    RECT rc{};
    GetClientRect(g_hwnd, &rc);
    g_ctrl->put_Bounds(rc);
    g_ctrl->NotifyParentWindowPositionChanged();
}

static void NotifyUiDesktopState() {
    if (!g_web) return;
    wchar_t js[192] = {};
    wsprintfW(js,
        L"window.__syncDesktopState&&window.__syncDesktopState({mode:'%s',alwaysOnTop:%s,clickThrough:%s});",
        g_winMode,
        g_alwaysOnTop ? L"true" : L"false",
        g_clickThrough ? L"true" : L"false");
    g_web->ExecuteScript(js, nullptr);
}

static void SetClickThrough(bool enabled) {
    g_clickThrough = enabled;
    LONG_PTR ex = GetWindowLongPtrW(g_hwnd, GWL_EXSTYLE);
    if (enabled) {
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED | WS_EX_TRANSPARENT);
        SetLayeredWindowAttributes(g_hwnd, 0, 255, LWA_ALPHA);
    } else {
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, ex & ~(WS_EX_TRANSPARENT | WS_EX_LAYERED));
    }
    NotifyUiDesktopState();
}

static void SetAlwaysOnTop(bool enabled) {
    g_alwaysOnTop = enabled;
    SetWindowPos(g_hwnd, enabled ? HWND_TOPMOST : HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
    NotifyUiDesktopState();
}

static void ApplyWindowMode(const wchar_t* mode) {
    if (lstrcmpW(mode, L"fullscreen") == 0) {
        g_winMode = L"fullscreen";
        g_clickThrough = false;
        LONG_PTR ex = GetWindowLongPtrW(g_hwnd, GWL_EXSTYLE);
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, ex & ~(WS_EX_TRANSPARENT | WS_EX_LAYERED));
        MONITORINFO mi{ sizeof(mi) };
        GetMonitorInfoW(MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTONEAREST), &mi);
        SetWindowLongPtrW(g_hwnd, GWL_STYLE, WS_POPUP | WS_VISIBLE);
        SetWindowPos(g_hwnd, g_alwaysOnTop ? HWND_TOPMOST : HWND_NOTOPMOST,
            mi.rcMonitor.left, mi.rcMonitor.top,
            mi.rcMonitor.right - mi.rcMonitor.left,
            mi.rcMonitor.bottom - mi.rcMonitor.top,
            SWP_FRAMECHANGED | SWP_SHOWWINDOW);
    } else if (lstrcmpW(mode, L"floating") == 0) {
        g_winMode = L"floating";
        g_alwaysOnTop = true;
        MONITORINFO mi{ sizeof(mi) };
        GetMonitorInfoW(MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTONEAREST), &mi);
        UINT dpi = GetDpiForWindow(g_hwnd);
        int wPx = ScaleDpi(460, dpi);
        int hPx = ScaleDpi(280, dpi);
        int margin = ScaleDpi(24, dpi);
        int x = mi.rcWork.right - wPx - margin;
        int y = mi.rcWork.bottom - hPx - margin;
        SetWindowLongPtrW(g_hwnd, GWL_STYLE, WS_POPUP | WS_VISIBLE);
        SetWindowPos(g_hwnd, HWND_TOPMOST, x, y, wPx, hPx, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
    } else {
        g_winMode = L"normal";
        g_clickThrough = false;
        g_alwaysOnTop = false;
        LONG_PTR ex = GetWindowLongPtrW(g_hwnd, GWL_EXSTYLE);
        SetWindowLongPtrW(g_hwnd, GWL_EXSTYLE, ex & ~(WS_EX_TRANSPARENT | WS_EX_LAYERED));
        UINT dpi = GetDpiForWindow(g_hwnd);
        int wPx = ScaleDpi(1200, dpi);
        int hPx = ScaleDpi(750, dpi);
        MONITORINFO mi{ sizeof(mi) };
        GetMonitorInfoW(MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTONEAREST), &mi);
        int x = (mi.rcWork.left + mi.rcWork.right - wPx) / 2;
        int y = (mi.rcWork.top + mi.rcWork.bottom - hPx) / 2;
        SetWindowLongPtrW(g_hwnd, GWL_STYLE, WS_OVERLAPPEDWINDOW | WS_VISIBLE);
        SetWindowPos(g_hwnd, HWND_NOTOPMOST, x, y, wPx, hPx, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
    }
    SyncWebViewBounds();
    SetForegroundWindow(g_hwnd);
    if (g_ctrl) g_ctrl->MoveFocus(0);
    NotifyUiDesktopState();
}

static void InitTray() {
    NOTIFYICONDATAW nid{};
    nid.cbSize = sizeof(nid);
    nid.hWnd = g_hwnd;
    nid.uID = 1;
    nid.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
    nid.uCallbackMessage = WM_TRAY_ICON;
    nid.hIcon = g_icon;
    lstrcpynW(nid.szTip, L"\u8D5B\u535A\u9C7C\u7F38 \u00B7 Cyber Aquarium", ARRAYSIZE(nid.szTip));
    Shell_NotifyIconW(NIM_ADD, &nid);
}

static void RemoveTray() {
    NOTIFYICONDATAW nid{};
    nid.cbSize = sizeof(nid);
    nid.hWnd = g_hwnd;
    nid.uID = 1;
    Shell_NotifyIconW(NIM_DELETE, &nid);
}

static void ShowTrayMenu() {
    HMENU menu = CreatePopupMenu();
    if (!menu) return;
    AppendMenuW(menu, MF_STRING, ID_TRAY_SHOW, L"\u663E\u793A / \u805A\u7126\u9C7C\u7F38");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
    AppendMenuW(menu, MF_STRING, ID_TRAY_FULLSCREEN, L"\u5168\u5C4F\u5C4F\u4FDD\u6A21\u5F0F");
    AppendMenuW(menu, MF_STRING, ID_TRAY_FLOATING, L"\u684C\u9762\u60AC\u6D6E\u5C0F\u7A97 (460\u00D7280)");
    AppendMenuW(menu, MF_STRING, ID_TRAY_NORMAL, L"\u6B63\u5E38\u7A97\u53E3\u6A21\u5F0F");
    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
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
// Minimal JSON helpers for WebView2 IPC messages (CRT-free via Shlwapi)
// ---------------------------------------------------------------------------
static int ParseJsonInt(const wchar_t* json, const wchar_t* key, int defVal) {
    wchar_t pat[64];
    wsprintfW(pat, L"\"%s\":", key);
    const wchar_t* p = StrStrW(json, pat);
    if (!p) return defVal;
    p += lstrlenW(pat);
    while (*p == L' ' || *p == L'\t') p++;
    return StrToIntW(p);
}

static bool ParseJsonBool(const wchar_t* json, const wchar_t* key, bool defVal) {
    wchar_t pat[64];
    wsprintfW(pat, L"\"%s\":", key);
    const wchar_t* p = StrStrW(json, pat);
    if (!p) return defVal;
    p += lstrlenW(pat);
    while (*p == L' ' || *p == L'\t') p++;
    if (StrCmpNW(p, L"true", 4) == 0) return true;
    if (StrCmpNW(p, L"false", 5) == 0) return false;
    return defVal;
}

static bool ParseJsonString(const wchar_t* json, const wchar_t* key, wchar_t* out, int outCap) {
    wchar_t pat[64];
    wsprintfW(pat, L"\"%s\":\"", key);
    const wchar_t* p = StrStrW(json, pat);
    if (!p) return false;
    p += lstrlenW(pat);
    int i = 0;
    while (*p && *p != L'"' && i + 1 < outCap) {
        out[i++] = *p++;
    }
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
    } else if (lstrcmpW(cmd, L"start_drag") == 0) {
        wsprintfW(reply, L"{\"id\":%d,\"result\":null}", id);
        g_web->PostWebMessageAsString(reply);
        ReleaseCapture();
        PostMessageW(g_hwnd, WM_NCLBUTTONDOWN, HTCAPTION, 0);
        return;
    } else if (lstrcmpW(cmd, L"get_desktop_state") == 0) {
        wsprintfW(reply, L"{\"id\":%d,\"result\":{\"mode\":\"%s\",\"alwaysOnTop\":%s,\"clickThrough\":%s}}",
            id, g_winMode, g_alwaysOnTop ? L"true" : L"false", g_clickThrough ? L"true" : L"false");
    } else if (lstrcmpW(cmd, L"exit_app") == 0) {
        PostQuitMessage(0);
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
        IStream* stream = SHCreateMemStream(g_htmlBytes, g_htmlSize);
        if (!stream) return E_OUTOFMEMORY;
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

        ICoreWebView2Controller2_Min* ctrl2 = nullptr;
        if (SUCCEEDED(g_ctrl->QueryInterface(IID_ICoreWebView2Controller2_Min, (void**)&ctrl2)) && ctrl2) {
            ctrl2->put_DefaultBackgroundColor({ 255, 3, 10, 20 });
            ctrl2->Release();
        }

        SyncWebViewBounds();
        g_ctrl->put_IsVisible(TRUE);
        g_ctrl->MoveFocus(0);

        if (SUCCEEDED(g_ctrl->get_CoreWebView2(&g_web)) && g_web) {
            ICoreWebView2Settings_Min* settings = nullptr;
            if (SUCCEEDED(g_web->get_Settings(&settings)) && settings) {
                settings->put_AreDefaultContextMenusEnabled(FALSE);
                settings->put_IsStatusBarEnabled(FALSE);
                settings->put_IsZoomControlEnabled(FALSE);
                settings->put_AreDevToolsEnabled(FALSE);
                settings->Release();
            }

            const wchar_t* shimJs =
                L"(() => {"
                L"let seq=1; const p=new Map();"
                L"window.chrome.webview.addEventListener('message',e=>{"
                L"const m=typeof e.data==='string'?JSON.parse(e.data):e.data;"
                L"const d=p.get(m.id); if(d){p.delete(m.id); d.resolve(m.result);}"
                L"});"
                L"window.__TAURI__={core:{invoke(cmd,args={}){"
                L"return new Promise(resolve=>{"
                L"const id=seq++; p.set(id,{resolve});"
                L"window.chrome.webview.postMessage(JSON.stringify({id,cmd,...args}));"
                L"});}}};"
                L"})();";
            g_web->AddScriptToExecuteOnDocumentCreated(shimJs, nullptr);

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
            if (StrCmpNW(b, L"/p", 2) == 0 || StrCmpNW(b, L"-p", 2) == 0) {
                LocalFree(argv);
                ExitProcess(0);
            }
            if (lstrcmpW(b, L"/s") == 0 || lstrcmpW(b, L"-s") == 0 || lstrcmpW(b, L"--screensaver") == 0) m = MODE_SCREENSAVER;
            else if (StrCmpNW(b, L"/c", 2) == 0 || StrCmpNW(b, L"-c", 2) == 0) m = MODE_CONFIG;
        }
        LocalFree(argv);
    }
    return m;
}

static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
    case WM_SIZE:
        if (g_ctrl && wParam != SIZE_MINIMIZED) SyncWebViewBounds();
        return 0;
    case WM_MOVE:
    case WM_MOVING:
        if (g_ctrl) g_ctrl->NotifyParentWindowPositionChanged();
        return 0;
    case WM_ACTIVATE:
        if (LOWORD(wParam) != WA_INACTIVE && g_ctrl) g_ctrl->MoveFocus(0);
        return 0;
    case WM_DPICHANGED: {
        RECT* prc = (RECT*)lParam;
        if (prc) {
            SetWindowPos(hwnd, nullptr, prc->left, prc->top,
                prc->right - prc->left, prc->bottom - prc->top,
                SWP_NOZORDER | SWP_NOACTIVATE);
            SyncWebViewBounds();
        }
        return 0;
    }
    case WM_TRAY_ICON:
        if (lParam == WM_LBUTTONUP) {
            ShowWindow(hwnd, SW_RESTORE);
            SetForegroundWindow(hwnd);
        } else if (lParam == WM_RBUTTONUP) {
            ShowTrayMenu();
        }
        return 0;
    case WM_COMMAND:
        switch (LOWORD(wParam)) {
        case ID_TRAY_SHOW:
            ShowWindow(hwnd, SW_RESTORE);
            SetForegroundWindow(hwnd);
            break;
        case ID_TRAY_FULLSCREEN: ApplyWindowMode(L"fullscreen"); break;
        case ID_TRAY_FLOATING: ApplyWindowMode(L"floating"); break;
        case ID_TRAY_NORMAL: ApplyWindowMode(L"normal"); break;
        case ID_TRAY_CLICK_THROUGH: SetClickThrough(!g_clickThrough); break;
        case ID_TRAY_ALWAYS_ON_TOP: SetAlwaysOnTop(!g_alwaysOnTop); break;
        case ID_TRAY_SETTINGS:
            SetClickThrough(false);
            ShowWindow(hwnd, SW_RESTORE);
            SetForegroundWindow(hwnd);
            if (g_web) g_web->ExecuteScript(L"window.__openCyberDrawer && window.__openCyberDrawer();", nullptr);
            break;
        case ID_TRAY_EXIT: PostQuitMessage(0); break;
        }
        return 0;
    case WM_DESTROY:
        RemoveTray();
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
}

static int RunApp(HINSTANCE hInst, LPWSTR fullCmdLine) {
    g_launchMode = ParseArgs(fullCmdLine);
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);

    if (!LoadDecompressedHtml()) {
        CoUninitialize();
        return 1;
    }

    g_icon = LoadIconW(hInst, MAKEINTRESOURCEW(101));
    HBRUSH bgBrush = CreateSolidBrush(RGB(3, 10, 20));

    WNDCLASSEXW wc{ sizeof(wc) };
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInst;
    wc.hIcon = g_icon;
    wc.hIconSm = g_icon;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.hbrBackground = bgBrush;
    wc.lpszClassName = L"CyberAquariumUltraWnd";
    RegisterClassExW(&wc);

    g_hwnd = CreateWindowExW(
        0,
        L"CyberAquariumUltraWnd",
        L"\u8D5B\u535A\u9C7C\u7F38 \u00B7 Cyber Aquarium",
        WS_OVERLAPPEDWINDOW,
        CW_USEDEFAULT, CW_USEDEFAULT, 1200, 750,
        nullptr, nullptr, hInst, nullptr
    );

    InitTray();

    if (g_launchMode == MODE_SCREENSAVER) {
        g_alwaysOnTop = true;
        ApplyWindowMode(L"fullscreen");
    } else {
        MONITORINFO mi{ sizeof(mi) };
        GetMonitorInfoW(MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTONEAREST), &mi);
        UINT dpi = GetDpiForWindow(g_hwnd);
        int wPx = ScaleDpi(1200, dpi);
        int hPx = ScaleDpi(750, dpi);
        SetWindowPos(g_hwnd, nullptr,
            (mi.rcWork.left + mi.rcWork.right - wPx) / 2,
            (mi.rcWork.top + mi.rcWork.bottom - hPx) / 2,
            wPx, hPx, SWP_NOZORDER);
        ShowWindow(g_hwnd, SW_SHOWNORMAL);
    }
    UpdateWindow(g_hwnd);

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

    if (g_web) g_web->Release();
    if (g_ctrl) { g_ctrl->Close(); g_ctrl->Release(); }
    if (g_env) g_env->Release();
    if (g_htmlBytes) HeapFree(GetProcessHeap(), 0, g_htmlBytes);
    DeleteObject(bgBrush);
    CoUninitialize();
    return 0;
}

extern "C" void WINAPI WinMainCRTStartup() {
    ExitProcess((UINT)RunApp(GetModuleHandleW(nullptr), GetCommandLineW()));
}
