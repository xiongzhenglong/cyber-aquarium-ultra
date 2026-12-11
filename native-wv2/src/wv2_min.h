#pragma once
#include <windows.h>
#include <unknwn.h>
#include <objidl.h>

// Minimal COM interface definitions matching Microsoft.Web.WebView2 ABI (x64)

struct COREWEBVIEW2_COLOR {
    BYTE A;
    BYTE R;
    BYTE G;
    BYTE B;
};

static const GUID IID_ICoreWebView2Controller2_Min =
    { 0xc979903e, 0xd4ca, 0x4228, { 0x92, 0xeb, 0x47, 0xee, 0x3f, 0xa9, 0x6e, 0xab } };
static const GUID IID_ICoreWebView2CreateEnvHandler_Min =
    { 0x4e8a3389, 0xc9d8, 0x4bd2, { 0xb6, 0xb5, 0x12, 0x4f, 0xee, 0x6c, 0xc1, 0x4d } };
static const GUID IID_ICoreWebView2CreateCtrlHandler_Min =
    { 0x6c4819f3, 0xc9b7, 0x4260, { 0x81, 0x27, 0xc9, 0xf5, 0xbd, 0xe7, 0xf6, 0x8c } };
static const GUID IID_ICoreWebView2WebMessageHandler_Min =
    { 0x57213f19, 0x00e6, 0x49fa, { 0x8e, 0x07, 0x89, 0x8e, 0xa0, 0x1e, 0xcb, 0xd2 } };
static const GUID IID_ICoreWebView2WebResourceHandler_Min =
    { 0xab00b74c, 0x15f1, 0x4646, { 0x80, 0xe8, 0xe7, 0x63, 0x41, 0xd2, 0x5d, 0x71 } };

struct ICoreWebView2Settings_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE get_IsScriptEnabled(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_IsScriptEnabled(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_IsWebMessageEnabled(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_IsWebMessageEnabled(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_AreDefaultScriptDialogsEnabled(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_AreDefaultScriptDialogsEnabled(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_IsStatusBarEnabled(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_IsStatusBarEnabled(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_AreDevToolsEnabled(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_AreDevToolsEnabled(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_AreDefaultContextMenusEnabled(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_AreDefaultContextMenusEnabled(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_AreHostObjectsAllowed(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_AreHostObjectsAllowed(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_IsZoomControlEnabled(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_IsZoomControlEnabled(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_IsBuiltInErrorPageEnabled(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_IsBuiltInErrorPageEnabled(BOOL) = 0;
};

struct ICoreWebView2WebMessageReceivedEventArgs_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE get_Source(LPWSTR*) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_WebMessageAsJson(LPWSTR*) = 0;
    virtual HRESULT STDMETHODCALLTYPE TryGetWebMessageAsString(LPWSTR*) = 0;
};

struct ICoreWebView2WebResourceRequestedEventArgs_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE get_Request(IUnknown**) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_Response(IUnknown**) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_Response(IUnknown*) = 0;
    virtual HRESULT STDMETHODCALLTYPE GetDeferral(IUnknown**) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_ResourceContext(int*) = 0;
};

struct ICoreWebView2_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE get_Settings(ICoreWebView2Settings_Min**) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_Source(LPWSTR*) = 0;
    virtual HRESULT STDMETHODCALLTYPE Navigate(LPCWSTR) = 0;
    virtual HRESULT STDMETHODCALLTYPE NavigateToString(LPCWSTR) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_NavigationStarting(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_NavigationStarting(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_ContentLoading(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_ContentLoading(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_SourceChanged(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_SourceChanged(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_HistoryChanged(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_HistoryChanged(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_NavigationCompleted(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_NavigationCompleted(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_FrameNavigationStarting(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_FrameNavigationStarting(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_FrameNavigationCompleted(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_FrameNavigationCompleted(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_ScriptDialogOpening(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_ScriptDialogOpening(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_PermissionRequested(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_PermissionRequested(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_ProcessFailed(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_ProcessFailed(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE AddScriptToExecuteOnDocumentCreated(LPCWSTR, IUnknown*) = 0;
    virtual HRESULT STDMETHODCALLTYPE RemoveScriptToExecuteOnDocumentCreated(LPCWSTR) = 0;
    virtual HRESULT STDMETHODCALLTYPE ExecuteScript(LPCWSTR, IUnknown*) = 0;
    virtual HRESULT STDMETHODCALLTYPE CapturePreview(int, IStream*, IUnknown*) = 0;
    virtual HRESULT STDMETHODCALLTYPE Reload() = 0;
    virtual HRESULT STDMETHODCALLTYPE PostWebMessageAsJson(LPCWSTR) = 0;
    virtual HRESULT STDMETHODCALLTYPE PostWebMessageAsString(LPCWSTR) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_WebMessageReceived(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_WebMessageReceived(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE CallDevToolsProtocolMethod(LPCWSTR, LPCWSTR, IUnknown*) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_BrowserProcessId(UINT32*) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_CanGoBack(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_CanGoForward(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE GoBack() = 0;
    virtual HRESULT STDMETHODCALLTYPE GoForward() = 0;
    virtual HRESULT STDMETHODCALLTYPE GetDevToolsProtocolEventReceiver(LPCWSTR, IUnknown**) = 0;
    virtual HRESULT STDMETHODCALLTYPE Stop() = 0;
    virtual HRESULT STDMETHODCALLTYPE add_NewWindowRequested(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_NewWindowRequested(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_DocumentTitleChanged(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_DocumentTitleChanged(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_DocumentTitle(LPWSTR*) = 0;
    virtual HRESULT STDMETHODCALLTYPE AddHostObjectToScript(LPCWSTR, void*) = 0;
    virtual HRESULT STDMETHODCALLTYPE RemoveHostObjectFromScript(LPCWSTR) = 0;
    virtual HRESULT STDMETHODCALLTYPE OpenDevToolsWindow() = 0;
    virtual HRESULT STDMETHODCALLTYPE add_ContainsFullScreenElementChanged(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_ContainsFullScreenElementChanged(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_ContainsFullScreenElement(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_WebResourceRequested(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_WebResourceRequested(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE AddWebResourceRequestedFilter(LPCWSTR, int) = 0;
    virtual HRESULT STDMETHODCALLTYPE RemoveWebResourceRequestedFilter(LPCWSTR, int) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_WindowCloseRequested(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_WindowCloseRequested(INT64) = 0;
};

struct ICoreWebView2Controller_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE get_IsVisible(BOOL*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_IsVisible(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_Bounds(RECT*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_Bounds(RECT) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_ZoomFactor(double*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_ZoomFactor(double) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_ZoomFactorChanged(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_ZoomFactorChanged(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE SetBoundsAndZoomFactor(RECT, double) = 0;
    virtual HRESULT STDMETHODCALLTYPE MoveFocus(int) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_MoveFocusRequested(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_MoveFocusRequested(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_GotFocus(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_GotFocus(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_LostFocus(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_LostFocus(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_AcceleratorKeyPressed(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_AcceleratorKeyPressed(INT64) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_ParentWindow(HWND*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_ParentWindow(HWND) = 0;
    virtual HRESULT STDMETHODCALLTYPE NotifyParentWindowPositionChanged() = 0;
    virtual HRESULT STDMETHODCALLTYPE Close() = 0;
    virtual HRESULT STDMETHODCALLTYPE get_CoreWebView2(ICoreWebView2_Min**) = 0;
};

struct ICoreWebView2Controller2_Min : public ICoreWebView2Controller_Min {
    virtual HRESULT STDMETHODCALLTYPE get_DefaultBackgroundColor(COREWEBVIEW2_COLOR*) = 0;
    virtual HRESULT STDMETHODCALLTYPE put_DefaultBackgroundColor(COREWEBVIEW2_COLOR) = 0;
};

struct ICoreWebView2Environment_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE CreateCoreWebView2Controller(HWND, IUnknown*) = 0;
    virtual HRESULT STDMETHODCALLTYPE CreateWebResourceResponse(IStream*, int, LPCWSTR, LPCWSTR, IUnknown**) = 0;
    virtual HRESULT STDMETHODCALLTYPE get_BrowserVersionString(LPWSTR*) = 0;
    virtual HRESULT STDMETHODCALLTYPE add_NewBrowserVersionAvailable(IUnknown*, INT64*) = 0;
    virtual HRESULT STDMETHODCALLTYPE remove_NewBrowserVersionAvailable(INT64) = 0;
};

struct ICoreWebView2CreateEnvHandler_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE Invoke(HRESULT, ICoreWebView2Environment_Min*) = 0;
};

struct ICoreWebView2CreateCtrlHandler_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE Invoke(HRESULT, ICoreWebView2Controller_Min*) = 0;
};

struct ICoreWebView2WebMessageHandler_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2_Min*, ICoreWebView2WebMessageReceivedEventArgs_Min*) = 0;
};

struct ICoreWebView2WebResourceHandler_Min : public IUnknown {
    virtual HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2_Min*, ICoreWebView2WebResourceRequestedEventArgs_Min*) = 0;
};

typedef HRESULT (STDAPICALLTYPE* PFN_CreateWebViewEnvironmentWithOptionsInternal)(
    bool checkRunning,
    int runtimeType,
    LPCWSTR userDataFolder,
    IUnknown* environmentOptions,
    ICoreWebView2CreateEnvHandler_Min* environmentCreatedHandler
);
