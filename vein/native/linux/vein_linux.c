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

void vein_wry_register_protocol(uint64_t webview_id, const char* scheme) { (void)webview_id; (void)scheme; }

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
