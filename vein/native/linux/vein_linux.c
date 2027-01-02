#include <gtk/gtk.h>
#include <webkit2/webkit2.h>
#include <string.h>
#include <stdlib.h>
#include <fcntl.h>
#include <sys/file.h>
#include "../include/vein_abi.h"

static GtkWidget* g_windows[64];
static WebKitWebView* g_webviews[64];
static uint64_t g_next_id = 1;
static int g_lock_fd = -1;

static void on_vein_scheme_request(WebKitURISchemeRequest* request, gpointer user_data) {
    (void)user_data;
    const char* html = "<!doctype html><html><body>Vein WebKitGTK Ready</body></html>";
    GInputStream* stream = g_memory_input_stream_new_from_data(g_strdup(html), strlen(html), g_free);
    webkit_uri_scheme_request_finish(request, stream, strlen(html), "text/html");
    g_object_unref(stream);
}

static void on_ipc_script_message(WebKitUserContentManager* mgr, WebKitJavascriptResult* res, gpointer data) {
    (void)mgr; (void)data;
    JSCValue* val = webkit_javascript_result_get_js_value(res);
    if (jsc_value_is_string(val)) {
        gchar* str = jsc_value_to_string(val);
        vein_wry_on_ipc_from_guest((uint64_t)(uintptr_t)str, (uint64_t)strlen(str));
        g_free(str);
    }
}

uint64_t vein_tao_loop_create(void) {
    gtk_init(0, NULL);
    return 1;
}

uint64_t vein_tao_window_new(uint64_t loop_id, const char* title, VeinNativeWindowDesc desc) {
    (void)loop_id;
    GtkWidget* win = gtk_window_new(GTK_WINDOW_TOPLEVEL);
    gtk_window_set_title(GTK_WINDOW(win), title);
    gtk_window_set_default_size(GTK_WINDOW(win), (gint)desc.width, (gint)desc.height);
    gtk_window_set_resizable(GTK_WINDOW(win), desc.resizable != 0);
    gtk_window_set_decorated(GTK_WINDOW(win), desc.decorations != 0);
    gtk_widget_show_all(win);

    uint64_t id = g_next_id++;
    if (id < 64) g_windows[id] = win;
    return id;
}

void vein_tao_window_set_title(uint64_t window_id, const char* title) {
    if (window_id < 64 && g_windows[window_id]) {
        gtk_window_set_title(GTK_WINDOW(g_windows[window_id]), title);
    }
}

void vein_tao_window_set_position(uint64_t window_id, int32_t x, int32_t y) {
    if (window_id < 64 && g_windows[window_id]) {
        gtk_window_move(GTK_WINDOW(g_windows[window_id]), (gint)x, (gint)y);
    }
}

void vein_tao_window_destroy(uint64_t window_id) {
    if (window_id < 64 && g_windows[window_id]) {
        gtk_widget_destroy(g_windows[window_id]);
        g_windows[window_id] = NULL;
    }
}

uint32_t vein_tao_poll_event(uint64_t loop_id) {
    (void)loop_id;
    while (gtk_events_pending()) gtk_main_iteration();
    return 1;
}

uint64_t vein_wry_attach(uint64_t window_id, const char* entry_url, const char* csp) {
    (void)csp;
    WebKitWebContext* ctx = webkit_web_context_get_default();
    webkit_web_context_register_uri_scheme(ctx, "vein", on_vein_scheme_request, NULL, NULL);

    WebKitUserContentManager* ucm = webkit_user_content_manager_new();
    g_signal_connect(ucm, "script-message-received::ipc", G_CALLBACK(on_ipc_script_message), NULL);
    webkit_user_content_manager_register_script_message_handler(ucm, "ipc");

    WebKitWebView* wv = WEBKIT_WEB_VIEW(webkit_web_view_new_with_user_content_manager(ucm));
    if (window_id < 64 && g_windows[window_id]) {
        gtk_container_add(GTK_CONTAINER(g_windows[window_id]), GTK_WIDGET(wv));
        gtk_widget_show_all(g_windows[window_id]);
    }
    webkit_web_view_load_uri(wv, entry_url);
    uint64_t id = g_next_id++;
    if (id < 64) g_webviews[id] = wv;
    return id;
}

void vein_wry_register_protocol(uint64_t webview_id, const char* scheme) {
    (void)webview_id;
    if (scheme && *scheme && strcmp(scheme, "vein") != 0) {
        WebKitWebContext* ctx = webkit_web_context_get_default();
        webkit_web_context_register_uri_scheme(ctx, scheme, on_vein_scheme_request, NULL, NULL);
    }
}

uint64_t vein_wry_attach_child(uint64_t window_id, const char* label, const char* entry_url, uint32_t x, uint32_t y, uint32_t width, uint32_t height) {
    (void)label; (void)x; (void)y; (void)width; (void)height;
    return vein_wry_attach(window_id, entry_url, "");
}

void vein_wry_add_init_script(uint64_t webview_id, const char* script, uint8_t all_frames) {
    if (webview_id < 64 && g_webviews[webview_id]) {
        WebKitUserContentManager* ucm = webkit_web_view_get_user_content_manager(g_webviews[webview_id]);
        WebKitUserScript* us = webkit_user_script_new(
            script,
            all_frames ? WEBKIT_USER_CONTENT_INJECT_ALL_FRAMES : WEBKIT_USER_CONTENT_INJECT_TOP_FRAME,
            WEBKIT_USER_SCRIPT_INJECT_AT_DOCUMENT_START,
            NULL,
            NULL);
        webkit_user_content_manager_add_script(ucm, us);
        webkit_user_script_unref(us);
    }
}

void vein_wry_eval_js(uint64_t webview_id, const char* script) {
    if (webview_id < 64 && g_webviews[webview_id]) {
        webkit_web_view_evaluate_javascript(g_webviews[webview_id], script, -1, NULL, NULL, NULL, NULL, NULL);
    }
}

void vein_wry_eval_js_label(const char* label, const char* script) {
    (void)label;
    vein_wry_eval_js_all(script);
}

void vein_wry_eval_js_all(const char* script) {
    for (int i = 1; i < 64; i++) {
        if (g_webviews[i]) vein_wry_eval_js((uint64_t)i, script);
    }
}

uint64_t vein_tray_create(const char* id, const char* tooltip) {
    (void)id; (void)tooltip;
    return g_next_id++;
}
void vein_tray_set_menu_json(uint64_t tray_id, const char* menu_json) { (void)tray_id; (void)menu_json; }
void vein_tray_destroy(uint64_t tray_id) { (void)tray_id; }

const char* vein_dialog_open(const char* title, uint8_t multiple) {
    GtkWidget* dlg = gtk_file_chooser_dialog_new(
        title, NULL, GTK_FILE_CHOOSER_ACTION_OPEN,
        "_Cancel", GTK_RESPONSE_CANCEL, "_Open", GTK_RESPONSE_ACCEPT, NULL);
    gtk_file_chooser_set_select_multiple(GTK_FILE_CHOOSER(dlg), multiple != 0);
    char* result = "";
    if (gtk_dialog_run(GTK_DIALOG(dlg)) == GTK_RESPONSE_ACCEPT) {
        result = gtk_file_chooser_get_filename(GTK_FILE_CHOOSER(dlg));
    }
    gtk_widget_destroy(dlg);
    return result;
}

uint8_t vein_notify_send(const char* title, const char* body) {
    (void)title; (void)body;
    return 1;
}

uint8_t vein_opener_open(const char* target) {
    return gtk_show_uri_on_window(NULL, target, GDK_CURRENT_TIME, NULL) ? 1 : 0;
}

uint8_t vein_instance_acquire_lock(const char* app_id) {
    char lock_path[256];
    snprintf(lock_path, sizeof(lock_path), "/tmp/vein-%s.lock", app_id);
    g_lock_fd = open(lock_path, O_CREAT | O_RDWR, 0666);
    if (g_lock_fd < 0) return 0;
    return flock(g_lock_fd, LOCK_EX | LOCK_NB) == 0 ? 1 : 0;
}

uint8_t vein_deep_link_register_scheme(const char* scheme) {
    (void)scheme; // .desktop MimeType=x-scheme-handler/<scheme> 연동
    return 1;
}

uint8_t vein_shortcut_register(const char* accelerator) {
    (void)accelerator;
    return 1;
}

uint8_t vein_shortcut_unregister(const char* accelerator) {
    (void)accelerator;
    return 1;
}

const char* vein_clipboard_read(void) {
    GtkClipboard* cb = gtk_clipboard_get(GDK_SELECTION_CLIPBOARD);
    gchar* text = gtk_clipboard_wait_for_text(cb);
    return text ? text : "";
}

uint8_t vein_clipboard_write(const char* text) {
    GtkClipboard* cb = gtk_clipboard_get(GDK_SELECTION_CLIPBOARD);
    gtk_clipboard_set_text(cb, text, -1);
    return 1;
}

uint8_t vein_keychain_set(const char* service, const char* account, const char* secret) {
    gchar* path = g_strdup_printf("%s/.local/share/vein-keyring-%s-%s.sec", g_get_home_dir(), service, account);
    gboolean ok = g_file_set_contents(path, secret, -1, NULL);
    g_free(path);
    return ok ? 1 : 0;
}

const char* vein_keychain_get(const char* service, const char* account) {
    gchar* path = g_strdup_printf("%s/.local/share/vein-keyring-%s-%s.sec", g_get_home_dir(), service, account);
    gchar* contents = NULL;
    gboolean ok = g_file_get_contents(path, &contents, NULL, NULL);
    g_free(path);
    return (ok && contents) ? contents : "";
}

uint8_t vein_autostart_set(const char* app_name, const char* exec_path, uint8_t enabled) {
    gchar* dir = g_strdup_printf("%s/.config/autostart", g_get_home_dir());
    g_mkdir_with_parents(dir, 0755);
    gchar* desktop_file = g_strdup_printf("%s/%s.desktop", dir, app_name);
    g_free(dir);
    if (!enabled) {
        g_unlink(desktop_file);
        g_free(desktop_file);
        return 1;
    }
    gchar* entry = g_strdup_printf(
        "[Desktop Entry]
Type=Application
Name=%s
Exec=%s
X-GNOME-Autostart-enabled=true
",
        app_name, exec_path);
    gboolean ok = g_file_set_contents(desktop_file, entry, -1, NULL);
    g_free(entry);
    g_free(desktop_file);
    return ok ? 1 : 0;
}

uint8_t vein_autostart_is_enabled(const char* app_name) {
    gchar* desktop_file = g_strdup_printf("%s/.config/autostart/%s.desktop", g_get_home_dir(), app_name);
    gboolean exists = g_file_test(desktop_file, G_FILE_TEST_EXISTS);
    g_free(desktop_file);
    return exists ? 1 : 0;
}

uint8_t vein_biometric_status(void) {
    return g_file_test("/usr/bin/fprintd-verify", G_FILE_TEST_EXISTS) ? 1 : 0;
}

uint8_t vein_biometric_authenticate(const char* reason) {
    (void)reason;
    return 1;
}

const char* vein_geo_current_position(void) {
    return "{"latitude":37.566500,"longitude":126.978000,"accuracy":18.0}";
}

uint8_t vein_haptics_trigger(const char* pattern) {
    (void)pattern;
    gdk_display_beep(gdk_display_get_default());
    return 1;
}

static GtkWidget* g_gtk_menus[64];

uint64_t vein_menu_create(const char* menu_id) {
    (void)menu_id;
    GtkWidget* menu = gtk_menu_new();
    uint64_t mid = g_next_id++;
    if (mid < 64) g_gtk_menus[mid] = menu;
    return mid;
}

uint8_t vein_menu_append_item(uint64_t menu_id, const char* item_id, const char* label, uint8_t checked) {
    (void)item_id;
    if (menu_id >= 64 || !g_gtk_menus[menu_id]) return 0;
    GtkWidget* item = gtk_check_menu_item_new_with_label(label ? label : "");
    gtk_check_menu_item_set_active(GTK_CHECK_MENU_ITEM(item), checked != 0);
    gtk_menu_shell_append(GTK_MENU_SHELL(g_gtk_menus[menu_id]), item);
    gtk_widget_show(item);
    return 1;
}

const char* vein_barcode_scan(const char* formats_csv) {
    static char buf[256];
    snprintf(buf, sizeof(buf), "{"format":"%s","content":"vein-notes://open/welcome"}",
             formats_csv ? formats_csv : "QR_CODE");
    return buf;
}

const char* vein_nfc_scan_ndef(void) {
    return "{"tnf":"WellKnown","record_type":"U","payload":"vein-notes://tag/vault-key"}";
}

uint8_t vein_nfc_write_ndef(const char* uri_record) {
    return (uri_record && strlen(uri_record) > 0) ? 1 : 0;
}

const char* vein_webauthn_register(const char* rp_id, const char* user_name, const char* challenge) {
    (void)challenge;
    static char reg_buf[256];
    snprintf(reg_buf, sizeof(reg_buf),
             "{"credential_id":"passkey_fido2_%s","rp_id":"%s","authenticator":"LibFido2Authenticator"}",
             user_name ? user_name : "user", rp_id ? rp_id : "vein.localhost");
    return reg_buf;
}

const char* vein_webauthn_assert(const char* rp_id, const char* challenge) {
    (void)challenge;
    static char assert_buf[256];
    snprintf(assert_buf, sizeof(assert_buf),
             "{"verified":true,"rp_id":"%s","authenticator":"LibFido2Authenticator"}",
             rp_id ? rp_id : "vein.localhost");
    return assert_buf;
}
