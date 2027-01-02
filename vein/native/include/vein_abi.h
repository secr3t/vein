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
void     vein_tao_window_set_position(uint64_t window_id, int32_t x, int32_t y);
void     vein_tao_window_destroy(uint64_t window_id);
uint32_t vein_tao_poll_event(uint64_t loop_id);

// vein-wry (System WebView, Multiwebview & Custom URI Protocol vein://)
uint64_t vein_wry_attach(uint64_t window_id, const char* entry_url, const char* csp);
uint64_t vein_wry_attach_child(uint64_t window_id, const char* label, const char* entry_url, uint32_t x, uint32_t y, uint32_t width, uint32_t height);
void     vein_wry_add_init_script(uint64_t webview_id, const char* script, uint8_t all_frames);
void     vein_wry_register_protocol(uint64_t webview_id, const char* scheme);
void     vein_wry_eval_js(uint64_t webview_id, const char* script);
void     vein_wry_eval_js_label(const char* label, const char* script);
void     vein_wry_eval_js_all(const char* script);

// vein-tao :: Tray & Dynamic Native Menu (Tauri v2 TrayIcon / Menu / Submenu / CheckMenuItem)
uint64_t vein_tray_create(const char* id, const char* tooltip);
void     vein_tray_set_menu_json(uint64_t tray_id, const char* menu_json);
void     vein_tray_destroy(uint64_t tray_id);
uint64_t vein_menu_create(const char* menu_id);
uint8_t  vein_menu_append_item(uint64_t menu_id, const char* item_id, const char* label, uint8_t checked);

// vein-plugins :: Dialog, Notification & Opener
const char* vein_dialog_open(const char* title, uint8_t multiple);
uint8_t     vein_notify_send(const char* title, const char* body);
uint8_t     vein_opener_open(const char* target);

// vein-plugins :: Single Instance & Deep Link
uint8_t vein_instance_acquire_lock(const char* app_id);
uint8_t vein_deep_link_register_scheme(const char* scheme);

// vein-plugins :: Global Shortcut & Clipboard Manager
uint8_t     vein_shortcut_register(const char* accelerator);
uint8_t     vein_shortcut_unregister(const char* accelerator);
const char* vein_clipboard_read(void);
uint8_t     vein_clipboard_write(const char* text);

// vein-plugins :: Stronghold OS Keychain & Autostart (v0.0.2)
uint8_t     vein_keychain_set(const char* service, const char* account, const char* secret);
const char* vein_keychain_get(const char* service, const char* account);
uint8_t     vein_autostart_set(const char* app_name, const char* exec_path, uint8_t enabled);
uint8_t     vein_autostart_is_enabled(const char* app_name);

// vein-plugins :: Biometric (Touch ID / Windows Hello) & Geolocation / Haptics (v0.1.0)
uint8_t     vein_biometric_status(void);
uint8_t     vein_biometric_authenticate(const char* reason);
const char* vein_geo_current_position(void);
uint8_t     vein_haptics_trigger(const char* pattern);

// vein-plugins :: Barcode Scanner, NFC NDEF & FIDO2 WebAuthn Passkeys (v0.2.0)
const char* vein_barcode_scan(const char* formats_csv);
const char* vein_nfc_scan_ndef(void);
uint8_t     vein_nfc_write_ndef(const char* uri_record);
const char* vein_webauthn_register(const char* rp_id, const char* user_name, const char* challenge);
const char* vein_webauthn_assert(const char* rp_id, const char* challenge);

#ifdef __cplusplus
}
#endif

#endif // VEIN_ABI_H
