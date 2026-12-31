#ifndef VEIN_ABI_H
#define VEIN_ABI_H

#include <stdint.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

// Blood packages/vein-tao/src/lib.blood :: NativeWindowDesc 와 동일한 메모리 레이아웃
typedef struct VeinNativeWindowDesc {
    uint32_t width;
    uint32_t height;
    uint8_t resizable;
    uint8_t decorations;
    uint8_t transparent;
} VeinNativeWindowDesc;

// Blood @export("vein_wry_on_ipc_from_guest") 콜백 심볼
extern uint64_t vein_wry_on_ipc_from_guest(uint64_t window_label_ptr, uint64_t payload_len);

// vein-tao (Window & Event Loop)
uint64_t vein_tao_loop_create(void);
uint64_t vein_tao_window_new(uint64_t loop_id, const char* title, VeinNativeWindowDesc desc);
void     vein_tao_window_set_title(uint64_t window_id, const char* title);
void     vein_tao_window_destroy(uint64_t window_id);
uint32_t vein_tao_poll_event(uint64_t loop_id);

// vein-wry (System WebView & Custom URI Protocol vein://)
uint64_t vein_wry_attach(uint64_t window_id, const char* entry_url, const char* csp);
void     vein_wry_register_protocol(uint64_t webview_id, const char* scheme);
void     vein_wry_eval_js(uint64_t webview_id, const char* script);
void     vein_wry_eval_js_label(const char* label, const char* script);
void     vein_wry_eval_js_all(const char* script);

// vein-tao :: Tray & Native Menu (Tauri v2 TrayIcon / Menu)
uint64_t vein_tray_create(const char* id, const char* tooltip);
void     vein_tray_set_menu_json(uint64_t tray_id, const char* menu_json);
void     vein_tray_destroy(uint64_t tray_id);

// vein-plugins :: Dialog & Notification
const char* vein_dialog_open(const char* title, uint8_t multiple);
uint8_t     vein_notify_send(const char* title, const char* body);

// vein-plugins :: Single Instance & Deep Link
uint8_t vein_instance_acquire_lock(const char* app_id);
uint8_t vein_deep_link_register_scheme(const char* scheme);

// vein-plugins :: Global Shortcut & Clipboard Manager
uint8_t     vein_shortcut_register(const char* accelerator);
uint8_t     vein_shortcut_unregister(const char* accelerator);
const char* vein_clipboard_read(void);
uint8_t     vein_clipboard_write(const char* text);

#ifdef __cplusplus
}
#endif

#endif // VEIN_ABI_H
