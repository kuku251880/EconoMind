#define UNICODE
#include <windows.h>
#include <windowsx.h>
#include <commctrl.h>

static LRESULT CALLBACK preview_frame(HWND window, UINT message, WPARAM wp, LPARAM lp,
                                      UINT_PTR id, DWORD_PTR data)
{
    (void)data;
    if (message == WM_NCDESTROY)
        RemoveWindowSubclass(window, preview_frame, id);
    if (message == WM_NCHITTEST && !IsZoomed(window)) {
        RECT bounds;
        if (GetWindowRect(window, &bounds)) {
            UINT dpi = GetDpiForWindow(window);
            int edge_x = GetSystemMetricsForDpi(SM_CXSIZEFRAME, dpi);
            int edge_y = GetSystemMetricsForDpi(SM_CYSIZEFRAME, dpi);
            int x = GET_X_LPARAM(lp), y = GET_Y_LPARAM(lp);
            if (y >= bounds.top && y < bounds.top + edge_y &&
                x >= bounds.left && x < bounds.right) {
                if (x < bounds.left + edge_x) return HTTOPLEFT;
                if (x >= bounds.right - edge_x) return HTTOPRIGHT;
                return HTTOP;
            }
        }
    }
    if (message == WM_NCCALCSIZE && lp && !IsZoomed(window)) {
        RECT *client = wp ? &((NCCALCSIZE_PARAMS *)lp)->rgrc[0] : (RECT *)lp;
        LONG top = client->top;
        DefSubclassProc(window, message, wp, lp);
        // The top resize padding is painted as a white strip by the default frame.
        // Give those pixels to WebView while keeping the side and bottom sizing edges.
        client->top = top;
        return 0;
    }
    return DefSubclassProc(window, message, wp, lp);
}

__declspec(dllexport) BOOL attach_preview_frame(HWND window)
{
    return SetWindowSubclass(window, preview_frame, 1, 0);
}
