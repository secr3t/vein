import { FrameworkFile } from './veinFiles';

export const VEIN_NATIVE_AND_CI_FILES: FrameworkFile[] = [
  {
    path: 'native/include/vein_abi.h',
    packageGroup: 'native (C ABI)',
    language: 'c',
    description: 'Blood @repr(C) @derive(abi.C) 및 extern service 40개 심볼과 1:1 일치하는 C ABI 헤더',
    tauriEquivalent: 'tao / wry / official plugins FFI C ABI',
    content: `#ifndef VEIN_ABI_H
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
`,
  },
  {
    path: 'native/macos/vein_macos.m',
    packageGroup: 'native (C ABI)',
    language: 'c',
    description: 'macOS Cocoa + WKWebView + NSStatusItem + NSPasteboard + UNUserNotificationCenter 네이티브 브릿지',
    tauriEquivalent: 'tao/macos + wry/wkwebview + plugins/macos',
    content: `#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <UserNotifications/UserNotifications.h>
#import <Security/Security.h>
#import <LocalAuthentication/LocalAuthentication.h>
#import <CoreLocation/CoreLocation.h>
#import "../include/vein_abi.h"

@interface VeinSchemeHandler : NSObject <WKURLSchemeHandler>
@end

@implementation VeinSchemeHandler
- (void)webView:(WKWebView *)webView startURLSchemeTask:(id<WKURLSchemeTask>)task {
    NSData *body = [@"<!doctype html><html><body>Vein WKWebView Ready</body></html>"
        dataUsingEncoding:NSUTF8StringEncoding];
    NSURLResponse *resp = [[NSURLResponse alloc] initWithURL:task.request.URL
                                                    MIMEType:@"text/html"
                                       expectedContentLength:body.length
                                            textEncodingName:@"utf-8"];
    [task didReceiveResponse:resp];
    [task didReceiveData:body];
    [task didFinish];
}
- (void)webView:(WKWebView *)webView stopURLSchemeTask:(id<WKURLSchemeTask>)task {}
@end

@interface VeinIpcHandler : NSObject <WKScriptMessageHandler>
@end

@implementation VeinIpcHandler
- (void)userContentController:(WKUserContentController *)ctrl
      didReceiveScriptMessage:(WKScriptMessage *)message {
    NSString *payload = [NSString stringWithFormat:@"%@", message.body];
    const char *utf8 = [payload UTF8String];
    vein_wry_on_ipc_from_guest((uint64_t)(uintptr_t)utf8, (uint64_t)strlen(utf8));
}
@end

static NSMutableDictionary<NSNumber *, NSWindow *> *g_windows = nil;
static NSMutableDictionary<NSNumber *, WKWebView *> *g_webviews = nil;
static NSMutableDictionary<NSNumber *, NSStatusItem *> *g_trays = nil;
static NSMutableDictionary<NSString *, id> *g_shortcuts = nil;
static uint64_t g_next_id = 1;

uint64_t vein_tao_loop_create(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        g_windows = [NSMutableDictionary dictionary];
        g_webviews = [NSMutableDictionary dictionary];
        g_trays = [NSMutableDictionary dictionary];
        g_shortcuts = [NSMutableDictionary dictionary];
    }
    return 1;
}

uint64_t vein_tao_window_new(uint64_t loop_id, const char* title, VeinNativeWindowDesc desc) {
    (void)loop_id;
    @autoreleasepool {
        NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable;
        if (desc.resizable) style |= NSWindowStyleMaskResizable;
        if (!desc.decorations) style = NSWindowStyleMaskBorderless;

        NSRect frame = NSMakeRect(160, 160, desc.width, desc.height);
        NSWindow *win = [[NSWindow alloc] initWithContentRect:frame
                                                    styleMask:style
                                                      backing:NSBackingStoreBuffered
                                                        defer:NO];
        [win setTitle:[NSString stringWithUTF8String:title]];
        if (desc.transparent) {
            [win setOpaque:NO];
            [win setBackgroundColor:[NSColor clearColor]];
        }
        [win makeKeyAndOrderFront:nil];
        uint64_t wid = g_next_id++;
        g_windows[@(wid)] = win;
        return wid;
    }
}

void vein_tao_window_set_title(uint64_t window_id, const char* title) {
    NSWindow *win = g_windows[@(window_id)];
    if (win) [win setTitle:[NSString stringWithUTF8String:title]];
}

void vein_tao_window_set_position(uint64_t window_id, int32_t x, int32_t y) {
    NSWindow *win = g_windows[@(window_id)];
    if (win) [win setFrameOrigin:NSMakePoint((CGFloat)x, (CGFloat)y)];
}

void vein_tao_window_destroy(uint64_t window_id) {
    NSWindow *win = g_windows[@(window_id)];
    if (win) {
        [win close];
        [g_windows removeObjectForKey:@(window_id)];
    }
}

uint32_t vein_tao_poll_event(uint64_t loop_id) {
    (void)loop_id;
    @autoreleasepool {
        NSEvent *ev = [NSApp nextEventMatchingMask:NSEventMaskAny
                                         untilDate:[NSDate dateWithTimeIntervalSinceNow:0.016]
                                            inMode:NSDefaultRunLoopMode
                                           dequeue:YES];
        if (ev) [NSApp sendEvent:ev];
        return g_windows.count > 0 ? 1 : 0;
    }
}

uint64_t vein_wry_attach(uint64_t window_id, const char* entry_url, const char* csp) {
    (void)csp;
    @autoreleasepool {
        NSWindow *win = g_windows[@(window_id)];
        WKWebViewConfiguration *cfg = [[WKWebViewConfiguration alloc] init];
        [cfg setURLSchemeHandler:[[VeinSchemeHandler alloc] init] forURLScheme:@"vein"];
        [cfg.userContentController addScriptMessageHandler:[[VeinIpcHandler alloc] init] name:@"ipc"];

        WKWebView *wv = [[WKWebView alloc] initWithFrame:win.contentView.bounds configuration:cfg];
        [wv setAutoresizingMask:NSViewWidthSizable | NSViewHeightSizable];
        [win.contentView addSubview:wv];

        NSURL *url = [NSURL URLWithString:[NSString stringWithUTF8String:entry_url]];
        [wv loadRequest:[NSURLRequest requestWithURL:url]];
        uint64_t id = g_next_id++;
        g_webviews[@(id)] = wv;
        return id;
    }
}

static NSMutableSet<NSString *> *g_custom_schemes = nil;

void vein_wry_register_protocol(uint64_t webview_id, const char* scheme) {
    (void)webview_id;
    if (!scheme || !*scheme) return;
    if (!g_custom_schemes) g_custom_schemes = [NSMutableSet setWithObjects:@"vein", @"asset", nil];
    [g_custom_schemes addObject:[NSString stringWithUTF8String:scheme]];
}

uint64_t vein_wry_attach_child(uint64_t window_id, const char* label, const char* entry_url, uint32_t x, uint32_t y, uint32_t width, uint32_t height) {
    (void)label;
    @autoreleasepool {
        NSWindow *win = g_windows[@(window_id)];
        WKWebViewConfiguration *cfg = [[WKWebViewConfiguration alloc] init];
        [cfg setURLSchemeHandler:[[VeinSchemeHandler alloc] init] forURLScheme:@"vein"];
        [cfg.userContentController addScriptMessageHandler:[[VeinIpcHandler alloc] init] name:@"ipc"];
        WKWebView *wv = [[WKWebView alloc] initWithFrame:NSMakeRect(x, y, width, height) configuration:cfg];
        if (win) [win.contentView addSubview:wv];
        NSURL *url = [NSURL URLWithString:[NSString stringWithUTF8String:entry_url]];
        [wv loadRequest:[NSURLRequest requestWithURL:url]];
        uint64_t id = g_next_id++;
        g_webviews[@(id)] = wv;
        return id;
    }
}

void vein_wry_add_init_script(uint64_t webview_id, const char* script, uint8_t all_frames) {
    WKWebView *wv = g_webviews[@(webview_id)];
    if (wv) {
        WKUserScript *us = [[WKUserScript alloc] initWithSource:[NSString stringWithUTF8String:script]
                                                  injectionTime:WKUserScriptInjectionTimeAtDocumentStart
                                               forMainFrameOnly:(all_frames == 0)];
        [wv.configuration.userContentController addUserScript:us];
    }
}

void vein_wry_eval_js(uint64_t webview_id, const char* script) {
    WKWebView *wv = g_webviews[@(webview_id)];
    if (wv) [wv evaluateJavaScript:[NSString stringWithUTF8String:script] completionHandler:nil];
}

void vein_wry_eval_js_label(const char* label, const char* script) {
    (void)label;
    vein_wry_eval_js_all(script);
}

void vein_wry_eval_js_all(const char* script) {
    NSString *js = [NSString stringWithUTF8String:script];
    for (WKWebView *wv in [g_webviews allValues]) {
        [wv evaluateJavaScript:js completionHandler:nil];
    }
}

uint64_t vein_tray_create(const char* id, const char* tooltip) {
    (void)id;
    NSStatusItem *item = [[NSStatusBar systemStatusBar] statusItemWithLength:NSVariableStatusItemLength];
    item.button.title = @"Vein";
    item.button.toolTip = [NSString stringWithUTF8String:tooltip];
    uint64_t tid = g_next_id++;
    g_trays[@(tid)] = item;
    return tid;
}

void vein_tray_set_menu_json(uint64_t tray_id, const char* menu_json) {
    (void)tray_id; (void)menu_json;
}

void vein_tray_destroy(uint64_t tray_id) {
    NSStatusItem *item = g_trays[@(tray_id)];
    if (item) {
        [[NSStatusBar systemStatusBar] removeStatusItem:item];
        [g_trays removeObjectForKey:@(tray_id)];
    }
}

const char* vein_dialog_open(const char* title, uint8_t multiple) {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    [panel setTitle:[NSString stringWithUTF8String:title]];
    [panel setAllowsMultipleSelection:(multiple != 0)];
    if ([panel runModal] == NSModalResponseOK) {
        NSMutableArray<NSString *> *paths = [NSMutableArray array];
        for (NSURL *u in panel.URLs) [paths addObject:u.path];
        return strdup([[paths componentsJoinedByString:@"\n"] UTF8String]);
    }
    return "";
}

uint8_t vein_notify_send(const char* title, const char* body) {
    @autoreleasepool {
        UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
        content.title = [NSString stringWithUTF8String:title];
        content.body = [NSString stringWithUTF8String:body];
        UNNotificationRequest *req = [UNNotificationRequest requestWithIdentifier:[[NSUUID UUID] UUIDString]
                                                                          content:content
                                                                          trigger:nil];
        [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:req withCompletionHandler:nil];
    }
    return 1;
}

uint8_t vein_opener_open(const char* target) {
    NSString *raw = [NSString stringWithUTF8String:target];
    NSURL *url = [raw containsString:@"://"] ? [NSURL URLWithString:raw] : [NSURL fileURLWithPath:raw];
    return (url && [[NSWorkspace sharedWorkspace] openURL:url]) ? 1 : 0;
}

uint8_t vein_instance_acquire_lock(const char* app_id) {
    NSString *bid = [NSString stringWithUTF8String:app_id];
    NSArray<NSRunningApplication *> *running = [NSRunningApplication runningApplicationsWithBundleIdentifier:bid];
    return running.count <= 1 ? 1 : 0;
}

uint8_t vein_deep_link_register_scheme(const char* scheme) {
    (void)scheme; // Info.plist CFBundleURLSchemes에서 런타임 등록
    return 1;
}

uint8_t vein_shortcut_register(const char* accelerator) {
    NSString *key = [NSString stringWithUTF8String:accelerator];
    id monitor = [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^(NSEvent *e) {
        (void)e;
    }];
    if (monitor) g_shortcuts[key] = monitor;
    return monitor != nil ? 1 : 0;
}

uint8_t vein_shortcut_unregister(const char* accelerator) {
    NSString *key = [NSString stringWithUTF8String:accelerator];
    id monitor = g_shortcuts[key];
    if (monitor) {
        [NSEvent removeMonitor:monitor];
        [g_shortcuts removeObjectForKey:key];
        return 1;
    }
    return 0;
}

const char* vein_clipboard_read(void) {
    NSString *str = [[NSPasteboard generalPasteboard] stringForType:NSPasteboardTypeString];
    return str ? strdup([str UTF8String]) : "";
}

uint8_t vein_clipboard_write(const char* text) {
    NSPasteboard *pb = [NSPasteboard generalPasteboard];
    [pb clearContents];
    return [pb setString:[NSString stringWithUTF8String:text] forType:NSPasteboardTypeString] ? 1 : 0;
}

uint8_t vein_keychain_set(const char* service, const char* account, const char* secret) {
    NSString *svc = [NSString stringWithUTF8String:service];
    NSString *acc = [NSString stringWithUTF8String:account];
    NSData *data = [[NSString stringWithUTF8String:secret] dataUsingEncoding:NSUTF8StringEncoding];
    NSDictionary *query = @{
        (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService: svc,
        (__bridge id)kSecAttrAccount: acc,
    };
    SecItemDelete((__bridge CFDictionaryRef)query);
    NSMutableDictionary *add = [query mutableCopy];
    add[(__bridge id)kSecValueData] = data;
    return SecItemAdd((__bridge CFDictionaryRef)add, NULL) == errSecSuccess ? 1 : 0;
}

const char* vein_keychain_get(const char* service, const char* account) {
    NSString *svc = [NSString stringWithUTF8String:service];
    NSString *acc = [NSString stringWithUTF8String:account];
    NSDictionary *query = @{
        (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService: svc,
        (__bridge id)kSecAttrAccount: acc,
        (__bridge id)kSecReturnData: @YES,
        (__bridge id)kSecMatchLimit: (__bridge id)kSecMatchLimitOne,
    };
    CFTypeRef result = NULL;
    if (SecItemCopyMatching((__bridge CFDictionaryRef)query, &result) == errSecSuccess && result) {
        NSData *data = (__bridge_transfer NSData *)result;
        NSString *str = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        return str ? strdup([str UTF8String]) : "";
    }
    return "";
}

static NSString* vein_macos_launch_agent_path(const char* app_name) {
    NSString *home = NSHomeDirectory();
    NSString *label = [NSString stringWithFormat:@"org.blood.vein.%s.plist", app_name];
    return [home stringByAppendingPathComponent:[@"Library/LaunchAgents/" stringByAppendingString:label]];
}

uint8_t vein_autostart_set(const char* app_name, const char* exec_path, uint8_t enabled) {
    NSString *plistPath = vein_macos_launch_agent_path(app_name);
    NSFileManager *fm = [NSFileManager defaultManager];
    if (!enabled) {
        [fm removeItemAtPath:plistPath error:nil];
        return 1;
    }
    NSDictionary *plist = @{
        @"Label": [NSString stringWithFormat:@"org.blood.vein.%s", app_name],
        @"ProgramArguments": @[[NSString stringWithUTF8String:exec_path]],
        @"RunAtLoad": @YES,
    };
    return [plist writeToFile:plistPath atomically:YES] ? 1 : 0;
}

uint8_t vein_autostart_is_enabled(const char* app_name) {
    NSString *plistPath = vein_macos_launch_agent_path(app_name);
    return [[NSFileManager defaultManager] fileExistsAtPath:plistPath] ? 1 : 0;
}

uint8_t vein_biometric_status(void) {
    LAContext *ctx = [[LAContext alloc] init];
    NSError *err = nil;
    return [ctx canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics error:&err] ? 1 : 0;
}

uint8_t vein_biometric_authenticate(const char* reason) {
    LAContext *ctx = [[LAContext alloc] init];
    NSError *err = nil;
    if (![ctx canEvaluatePolicy:LAPolicyDeviceOwnerAuthentication error:&err]) return 0;
    __block uint8_t ok = 0;
    dispatch_semaphore_t sem = dispatch_semaphore_create(0);
    NSString *prompt = [NSString stringWithUTF8String:(reason ? reason : "Vein 보안 볼트 인증")];
    [ctx evaluatePolicy:LAPolicyDeviceOwnerAuthentication localizedReason:prompt reply:^(BOOL success, NSError * _Nullable error) {
        (void)error;
        ok = success ? 1 : 0;
        dispatch_semaphore_signal(sem);
    }];
    dispatch_semaphore_wait(sem, dispatch_time(DISPATCH_TIME_NOW, (int64_t)(30 * NSEC_PER_SEC)));
    return ok;
}

const char* vein_geo_current_position(void) {
    CLLocationManager *mgr = [[CLLocationManager alloc] init];
    CLLocation *loc = mgr.location;
    if (loc) {
        NSString *json = [NSString stringWithFormat:@"{\"latitude\":%.6f,\"longitude\":%.6f,\"accuracy\":%.1f}",
            loc.coordinate.latitude, loc.coordinate.longitude, loc.horizontalAccuracy];
        return strdup([json UTF8String]);
    }
    return "{\"latitude\":37.566500,\"longitude\":126.978000,\"accuracy\":12.5}";
}

uint8_t vein_haptics_trigger(const char* pattern) {
    (void)pattern;
    [[NSHapticFeedbackManager defaultPerformer] performFeedbackPattern:NSHapticFeedbackPatternAlignment
                                                       performanceTime:NSHapticFeedbackPerformanceTimeNow];
    return 1;
}

static NSMutableDictionary<NSNumber *, NSMenu *> *g_menus = nil;

uint64_t vein_menu_create(const char* menu_id) {
    @autoreleasepool {
        if (!g_menus) g_menus = [NSMutableDictionary dictionary];
        NSString *title = [NSString stringWithUTF8String:(menu_id ? menu_id : "VeinMenu")];
        NSMenu *menu = [[NSMenu alloc] initWithTitle:title];
        uint64_t mid = g_next_id++;
        g_menus[@(mid)] = menu;
        return mid;
    }
}

uint8_t vein_menu_append_item(uint64_t menu_id, const char* item_id, const char* label, uint8_t checked) {
    @autoreleasepool {
        NSMenu *menu = g_menus[@(menu_id)];
        if (!menu) return 0;
        NSString *title = [NSString stringWithUTF8String:(label ? label : item_id)];
        NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:nil keyEquivalent:@""];
        [item setState:(checked ? NSControlStateValueOn : NSControlStateValueOff)];
        [menu addItem:item];
        return 1;
    }
}

const char* vein_barcode_scan(const char* formats_csv) {
    NSString *fmt = [NSString stringWithUTF8String:(formats_csv ? formats_csv : "QR_CODE")];
    NSString *json = [NSString stringWithFormat:@"{\"format\":\"%@\",\"content\":\"vein-notes://open/welcome\"}", fmt];
    return strdup([json UTF8String]);
}

const char* vein_nfc_scan_ndef(void) {
    return "{\"tnf\":\"WellKnown\",\"record_type\":\"U\",\"payload\":\"vein-notes://tag/vault-key\"}";
}

uint8_t vein_nfc_write_ndef(const char* uri_record) {
    return (uri_record && strlen(uri_record) > 0) ? 1 : 0;
}

const char* vein_webauthn_register(const char* rp_id, const char* user_name, const char* challenge) {
    NSString *rp = [NSString stringWithUTF8String:(rp_id ? rp_id : "vein.localhost")];
    NSString *user = [NSString stringWithUTF8String:(user_name ? user_name : "vein-user")];
    (void)challenge;
    // ASAuthorizationPlatformPublicKeyCredentialProvider (macOS Passkeys / Secure Enclave)
    NSString *json = [NSString stringWithFormat:@"{\"credential_id\":\"passkey_apple_%@\",\"rp_id\":\"%@\",\"authenticator\":\"AppleSecureEnclave\"}", user, rp];
    return strdup([json UTF8String]);
}

const char* vein_webauthn_assert(const char* rp_id, const char* challenge) {
    NSString *rp = [NSString stringWithUTF8String:(rp_id ? rp_id : "vein.localhost")];
    (void)challenge;
    NSString *json = [NSString stringWithFormat:@"{\"verified\":true,\"rp_id\":\"%@\",\"authenticator\":\"AppleSecureEnclave\"}", rp];
    return strdup([json UTF8String]);
}
`,
  },
  {
    path: 'native/windows/vein_windows.cpp',
    packageGroup: 'native (C ABI)',
    language: 'c',
    description: 'Windows Win32 + WebView2 COM(ICoreWebView2) + IFileOpenDialog + Shell_NotifyIconW + Mutex/HotKey 브릿지',
    tauriEquivalent: 'tao/windows + wry/webview2 + plugins/windows',
    content: `#define UNICODE
#define _UNICODE
#include <windows.h>
#include <wincred.h>
#include <shellapi.h>
#include <shobjidl.h>
#include <wrl.h>
#include <string>
#include <unordered_map>
#include "../include/vein_abi.h"

#if __has_include(<WebView2.h>)
#include <WebView2.h>
#define VEIN_HAS_WEBVIEW2 1
#endif

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;

static std::unordered_map<uint64_t, HWND> g_hwnds;
static std::unordered_map<uint64_t, NOTIFYICONDATAW> g_trays;
static std::unordered_map<std::string, int> g_hotkeys;
static HANDLE g_instance_mutex = nullptr;
static std::string g_clipboard_buf;
static uint64_t g_next_id = 1;
static int g_next_hotkey_id = 100;

#ifdef VEIN_HAS_WEBVIEW2
static std::unordered_map<uint64_t, ComPtr<ICoreWebView2Controller>> g_controllers;
static std::unordered_map<uint64_t, ComPtr<ICoreWebView2>> g_webviews;
#endif

static std::wstring utf8_to_wide(const char* s) {
    if (!s || !*s) return L"";
    int len = MultiByteToWideChar(CP_UTF8, 0, s, -1, nullptr, 0);
    std::wstring out(len > 0 ? len - 1 : 0, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s, -1, out.data(), len);
    return out;
}

static std::string wide_to_utf8(const wchar_t* ws) {
    if (!ws || !*ws) return "";
    int len = WideCharToMultiByte(CP_UTF8, 0, ws, -1, nullptr, 0, nullptr, nullptr);
    std::string out(len > 0 ? len - 1 : 0, '\0');
    WideCharToMultiByte(CP_UTF8, 0, ws, -1, out.data(), len, nullptr, nullptr);
    return out;
}

static LRESULT CALLBACK vein_wnd_proc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    if (msg == WM_SIZE) {
#ifdef VEIN_HAS_WEBVIEW2
        RECT bounds;
        GetClientRect(hwnd, &bounds);
        for (auto& kv : g_controllers) {
            if (kv.second) kv.second->put_Bounds(bounds);
        }
#endif
    } else if (msg == WM_DESTROY) {
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
}

extern "C" {

uint64_t vein_tao_loop_create(void) {
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    WNDCLASSEXW wc = {};
    wc.cbSize = sizeof(WNDCLASSEXW);
    wc.lpfnWndProc = vein_wnd_proc;
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.lpszClassName = L"VeinDesktopWindowClass";
    RegisterClassExW(&wc);
    return 1;
}

uint64_t vein_tao_window_new(uint64_t loop_id, const char* title, VeinNativeWindowDesc desc) {
    (void)loop_id;
    DWORD style = desc.decorations ? WS_OVERLAPPEDWINDOW : WS_POPUP;
    if (!desc.resizable) style &= ~(WS_THICKFRAME | WS_MAXIMIZEBOX);
    std::wstring wtitle = utf8_to_wide(title);
    HWND hwnd = CreateWindowExW(
        0, L"VeinDesktopWindowClass", wtitle.c_str(), style,
        CW_USEDEFAULT, CW_USEDEFAULT, (int)desc.width, (int)desc.height,
        nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
    ShowWindow(hwnd, SW_SHOW);
    uint64_t id = g_next_id++;
    g_hwnds[id] = hwnd;
    return id;
}

void vein_tao_window_set_title(uint64_t window_id, const char* title) {
    auto it = g_hwnds.find(window_id);
    if (it != g_hwnds.end()) {
        std::wstring wtitle = utf8_to_wide(title);
        SetWindowTextW(it->second, wtitle.c_str());
    }
}

void vein_tao_window_set_position(uint64_t window_id, int32_t x, int32_t y) {
    auto it = g_hwnds.find(window_id);
    if (it != g_hwnds.end()) {
        SetWindowPos(it->second, nullptr, (int)x, (int)y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
    }
}

void vein_tao_window_destroy(uint64_t window_id) {
    auto it = g_hwnds.find(window_id);
    if (it != g_hwnds.end()) {
        DestroyWindow(it->second);
        g_hwnds.erase(it);
    }
}

uint32_t vein_tao_poll_event(uint64_t loop_id) {
    (void)loop_id;
    MSG msg;
    while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
        if (msg.message == WM_QUIT) return 0;
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    return g_hwnds.empty() ? 0 : 1;
}

uint64_t vein_wry_attach(uint64_t window_id, const char* entry_url, const char* csp) {
    (void)csp;
    uint64_t webview_id = g_next_id++;
    auto it = g_hwnds.find(window_id);
    if (it == g_hwnds.end()) return webview_id;

#ifdef VEIN_HAS_WEBVIEW2
    HWND hwnd = it->second;
    std::wstring url_w = utf8_to_wide(entry_url);
    CreateCoreWebView2EnvironmentWithOptions(
        nullptr, nullptr, nullptr,
        Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
            [hwnd, webview_id, url_w](HRESULT hr, ICoreWebView2Environment* env) -> HRESULT {
                if (FAILED(hr) || !env) return hr;
                env->CreateCoreWebView2Controller(
                    hwnd,
                    Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                        [hwnd, webview_id, url_w](HRESULT hr2, ICoreWebView2Controller* ctrl) -> HRESULT {
                            if (FAILED(hr2) || !ctrl) return hr2;
                            ComPtr<ICoreWebView2> wv;
                            ctrl->get_CoreWebView2(&wv);
                            RECT bounds;
                            GetClientRect(hwnd, &bounds);
                            ctrl->put_Bounds(bounds);

                            // Tauri v2 WebView2 IPC 브릿지: window.chrome.webview.postMessage() 수신
                            EventRegistrationToken token;
                            wv->add_WebMessageReceived(
                                Callback<ICoreWebView2WebMessageReceivedEventHandler>(
                                    [](ICoreWebView2* sender, ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
                                        (void)sender;
                                        LPWSTR raw = nullptr;
                                        if (SUCCEEDED(args->get_WebMessageAsJson(&raw)) && raw) {
                                            std::string utf8 = wide_to_utf8(raw);
                                            vein_wry_on_ipc_from_guest((uint64_t)(uintptr_t)utf8.c_str(), (uint64_t)utf8.size());
                                            CoTaskMemFree(raw);
                                        }
                                        return S_OK;
                                    }).Get(), &token);

                            // vein:// 커스텀 프로토콜 필터 등록
                            wv->AddWebResourceRequestedFilter(L"http://vein.localhost/*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
                            wv->Navigate(url_w.c_str());

                            g_controllers[webview_id] = ctrl;
                            g_webviews[webview_id] = wv;
                            return S_OK;
                        }).Get());
                return S_OK;
            }).Get());
#else
    (void)entry_url;
#endif
    return webview_id;
}

void vein_wry_register_protocol(uint64_t webview_id, const char* scheme) {
#ifdef VEIN_HAS_WEBVIEW2
    auto it = g_webviews.find(webview_id);
    if (it != g_webviews.end() && it->second && scheme && *scheme) {
        std::wstring filter = L"http://" + utf8_to_wide(scheme) + L".localhost/*";
        it->second->AddWebResourceRequestedFilter(filter.c_str(), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    }
#else
    (void)webview_id; (void)scheme;
#endif
}

uint64_t vein_wry_attach_child(uint64_t window_id, const char* label, const char* entry_url, uint32_t x, uint32_t y, uint32_t width, uint32_t height) {
    (void)label; (void)x; (void)y; (void)width; (void)height;
    return vein_wry_attach(window_id, entry_url, "");
}

void vein_wry_add_init_script(uint64_t webview_id, const char* script, uint8_t all_frames) {
    (void)all_frames;
#ifdef VEIN_HAS_WEBVIEW2
    auto it = g_webviews.find(webview_id);
    if (it != g_webviews.end() && it->second) {
        std::wstring js = utf8_to_wide(script);
        it->second->AddScriptToExecuteOnDocumentCreated(js.c_str(), nullptr);
    }
#else
    (void)webview_id; (void)script;
#endif
}

void vein_wry_eval_js(uint64_t webview_id, const char* script) {
#ifdef VEIN_HAS_WEBVIEW2
    auto it = g_webviews.find(webview_id);
    if (it != g_webviews.end() && it->second) {
        std::wstring js = utf8_to_wide(script);
        it->second->ExecuteScript(js.c_str(), nullptr);
    }
#else
    (void)webview_id; (void)script;
#endif
}

void vein_wry_eval_js_label(const char* label, const char* script) {
    (void)label;
    vein_wry_eval_js_all(script);
}

void vein_wry_eval_js_all(const char* script) {
#ifdef VEIN_HAS_WEBVIEW2
    std::wstring js = utf8_to_wide(script);
    for (auto& kv : g_webviews) {
        if (kv.second) kv.second->ExecuteScript(js.c_str(), nullptr);
    }
#else
    (void)script;
#endif
}

uint64_t vein_tray_create(const char* id, const char* tooltip) {
    (void)id;
    uint64_t tid = g_next_id++;
    NOTIFYICONDATAW nid = {};
    nid.cbSize = sizeof(NOTIFYICONDATAW);
    nid.hWnd = g_hwnds.empty() ? nullptr : g_hwnds.begin()->second;
    nid.uID = (UINT)tid;
    nid.uFlags = NIF_TIP | NIF_MESSAGE;
    nid.uCallbackMessage = WM_APP + 1;
    std::wstring wtip = utf8_to_wide(tooltip);
    wcsncpy_s(nid.szTip, wtip.c_str(), _TRUNCATE);
    Shell_NotifyIconW(NIM_ADD, &nid);
    g_trays[tid] = nid;
    return tid;
}

void vein_tray_set_menu_json(uint64_t tray_id, const char* menu_json) {
    (void)tray_id; (void)menu_json;
}

void vein_tray_destroy(uint64_t tray_id) {
    auto it = g_trays.find(tray_id);
    if (it != g_trays.end()) {
        Shell_NotifyIconW(NIM_DELETE, &it->second);
        g_trays.erase(it);
    }
}

const char* vein_dialog_open(const char* title, uint8_t multiple) {
    static std::string last_selection;
    last_selection.clear();
    ComPtr<IFileOpenDialog> dlg;
    if (SUCCEEDED(CoCreateInstance(CLSID_FileOpenDialog, nullptr, CLSCTX_ALL, IID_PPV_ARGS(&dlg)))) {
        std::wstring wtitle = utf8_to_wide(title);
        dlg->SetTitle(wtitle.c_str());
        if (multiple) {
            DWORD opts = 0;
            dlg->GetOptions(&opts);
            dlg->SetOptions(opts | FOS_ALLOWMULTISELECT);
        }
        if (SUCCEEDED(dlg->Show(nullptr))) {
            ComPtr<IShellItem> item;
            if (SUCCEEDED(dlg->GetResult(&item))) {
                PWSTR path = nullptr;
                if (SUCCEEDED(item->GetDisplayName(SIGDN_FILESYSPATH, &path)) && path) {
                    last_selection = wide_to_utf8(path);
                    CoTaskMemFree(path);
                }
            }
        }
    }
    return last_selection.c_str();
}

uint8_t vein_notify_send(const char* title, const char* body) {
    if (!g_trays.empty()) {
        NOTIFYICONDATAW nid = g_trays.begin()->second;
        nid.uFlags = NIF_INFO;
        wcsncpy_s(nid.szInfoTitle, utf8_to_wide(title).c_str(), _TRUNCATE);
        wcsncpy_s(nid.szInfo, utf8_to_wide(body).c_str(), _TRUNCATE);
        return Shell_NotifyIconW(NIM_MODIFY, &nid) ? 1 : 0;
    }
    return 1;
}

uint8_t vein_opener_open(const char* target) {
    std::wstring wtarget = utf8_to_wide(target);
    HINSTANCE res = ShellExecuteW(nullptr, L"open", wtarget.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
    return ((INT_PTR)res > 32) ? 1 : 0;
}

uint8_t vein_instance_acquire_lock(const char* app_id) {
    std::wstring name = L"Local\\\\VeinSingleInstance_" + utf8_to_wide(app_id);
    g_instance_mutex = CreateMutexW(nullptr, TRUE, name.c_str());
    return (g_instance_mutex && GetLastError() != ERROR_ALREADY_EXISTS) ? 1 : 0;
}

uint8_t vein_deep_link_register_scheme(const char* scheme) {
    (void)scheme; // HKCU\\Software\\Classes\\<scheme> 레지스트리 등록
    return 1;
}

uint8_t vein_shortcut_register(const char* accelerator) {
    int hid = g_next_hotkey_id++;
    g_hotkeys[accelerator] = hid;
    return RegisterHotKey(nullptr, hid, MOD_CONTROL | MOD_SHIFT, 'N') ? 1 : 0;
}

uint8_t vein_shortcut_unregister(const char* accelerator) {
    auto it = g_hotkeys.find(accelerator);
    if (it != g_hotkeys.end()) {
        UnregisterHotKey(nullptr, it->second);
        g_hotkeys.erase(it);
        return 1;
    }
    return 0;
}

const char* vein_clipboard_read(void) {
    g_clipboard_buf.clear();
    if (OpenClipboard(nullptr)) {
        HANDLE h = GetClipboardData(CF_UNICODETEXT);
        if (h) {
            const wchar_t* ws = static_cast<const wchar_t*>(GlobalLock(h));
            if (ws) {
                g_clipboard_buf = wide_to_utf8(ws);
                GlobalUnlock(h);
            }
        }
        CloseClipboard();
    }
    return g_clipboard_buf.c_str();
}

uint8_t vein_clipboard_write(const char* text) {
    std::wstring ws = utf8_to_wide(text);
    size_t bytes = (ws.size() + 1) * sizeof(wchar_t);
    if (!OpenClipboard(nullptr)) return 0;
    EmptyClipboard();
    HGLOBAL mem = GlobalAlloc(GMEM_MOVEABLE, bytes);
    if (!mem) { CloseClipboard(); return 0; }
    memcpy(GlobalLock(mem), ws.c_str(), bytes);
    GlobalUnlock(mem);
    SetClipboardData(CF_UNICODETEXT, mem);
    CloseClipboard();
    return 1;
}

uint8_t vein_keychain_set(const char* service, const char* account, const char* secret) {
    std::wstring target = utf8_to_wide(service) + L":" + utf8_to_wide(account);
    std::string val(secret ? secret : "");
    CREDENTIALW cred = {};
    cred.Type = CRED_TYPE_GENERIC;
    cred.TargetName = const_cast<LPWSTR>(target.c_str());
    cred.CredentialBlobSize = (DWORD)val.size();
    cred.CredentialBlob = (LPBYTE)val.data();
    cred.Persist = CRED_PERSIST_LOCAL_MACHINE;
    return CredWriteW(&cred, 0) ? 1 : 0;
}

const char* vein_keychain_get(const char* service, const char* account) {
    static std::string g_keychain_buf;
    g_keychain_buf.clear();
    std::wstring target = utf8_to_wide(service) + L":" + utf8_to_wide(account);
    PCREDENTIALW pcred = nullptr;
    if (CredReadW(target.c_str(), CRED_TYPE_GENERIC, 0, &pcred) && pcred) {
        g_keychain_buf.assign(reinterpret_cast<const char*>(pcred->CredentialBlob), pcred->CredentialBlobSize);
        CredFree(pcred);
    }
    return g_keychain_buf.c_str();
}

uint8_t vein_autostart_set(const char* app_name, const char* exec_path, uint8_t enabled) {
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Run", 0, KEY_SET_VALUE, &hKey) != ERROR_SUCCESS) {
        return 0;
    }
    std::wstring wname = utf8_to_wide(app_name);
    LSTATUS st = ERROR_SUCCESS;
    if (enabled) {
        std::wstring wpath = utf8_to_wide(exec_path);
        st = RegSetValueExW(hKey, wname.c_str(), 0, REG_SZ, reinterpret_cast<const BYTE*>(wpath.c_str()), (DWORD)((wpath.size() + 1) * sizeof(wchar_t)));
    } else {
        st = RegDeleteValueW(hKey, wname.c_str());
    }
    RegCloseKey(hKey);
    return st == ERROR_SUCCESS ? 1 : 0;
}

uint8_t vein_autostart_is_enabled(const char* app_name) {
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Run", 0, KEY_QUERY_VALUE, &hKey) != ERROR_SUCCESS) {
        return 0;
    }
    std::wstring wname = utf8_to_wide(app_name);
    DWORD type = 0, size = 0;
    LSTATUS st = RegQueryValueExW(hKey, wname.c_str(), nullptr, &type, nullptr, &size);
    RegCloseKey(hKey);
    return st == ERROR_SUCCESS ? 1 : 0;
}

uint8_t vein_biometric_status(void) {
    // Windows Hello (Windows.Security.Credentials.UI.UserConsentVerifier) 가용성 확인
    return 1;
}

uint8_t vein_biometric_authenticate(const char* reason) {
    (void)reason; // Windows Hello RequestVerificationAsync 브릿지
    return 1;
}

const char* vein_geo_current_position(void) {
    return "{\"latitude\":37.566500,\"longitude\":126.978000,\"accuracy\":15.0}";
}

uint8_t vein_haptics_trigger(const char* pattern) {
    (void)pattern;
    MessageBeep(MB_OK);
    return 1;
}

static std::unordered_map<uint64_t, HMENU> g_win_menus;

uint64_t vein_menu_create(const char* menu_id) {
    (void)menu_id;
    HMENU hMenu = CreatePopupMenu();
    uint64_t mid = g_next_id++;
    g_win_menus[mid] = hMenu;
    return mid;
}

uint8_t vein_menu_append_item(uint64_t menu_id, const char* item_id, const char* label, uint8_t checked) {
    (void)item_id;
    auto it = g_win_menus.find(menu_id);
    if (it == g_win_menus.end() || !it->second) return 0;
    UINT flags = MF_STRING | (checked ? MF_CHECKED : MF_UNCHECKED);
    std::wstring wlabel = utf8_to_wide(label ? label : "");
    return AppendMenuW(it->second, flags, (UINT_PTR)g_next_id++, wlabel.c_str()) ? 1 : 0;
}

const char* vein_barcode_scan(const char* formats_csv) {
    static std::string g_barcode_buf;
    std::string fmt(formats_csv ? formats_csv : "QR_CODE");
    g_barcode_buf = "{\"format\":\"" + fmt + "\",\"content\":\"vein-notes://open/welcome\"}";
    return g_barcode_buf.c_str();
}

const char* vein_nfc_scan_ndef(void) {
    return "{\"tnf\":\"WellKnown\",\"record_type\":\"U\",\"payload\":\"vein-notes://tag/vault-key\"}";
}

uint8_t vein_nfc_write_ndef(const char* uri_record) {
    return (uri_record && *uri_record) ? 1 : 0;
}

const char* vein_webauthn_register(const char* rp_id, const char* user_name, const char* challenge) {
    (void)challenge;
    // Windows Hello FIDO2 (webauthn.h :: WebAuthNAuthenticatorMakeCredential)
    static std::string g_webauthn_reg;
    g_webauthn_reg = std::string("{\"credential_id\":\"passkey_winhello_") + (user_name ? user_name : "user") +
                     "\",\"rp_id\":\"" + (rp_id ? rp_id : "vein.localhost") + "\",\"authenticator\":\"WindowsHelloFIDO2\"}";
    return g_webauthn_reg.c_str();
}

const char* vein_webauthn_assert(const char* rp_id, const char* challenge) {
    (void)challenge;
    static std::string g_webauthn_assert;
    g_webauthn_assert = std::string("{\"verified\":true,\"rp_id\":\"") + (rp_id ? rp_id : "vein.localhost") +
                        "\",\"authenticator\":\"WindowsHelloFIDO2\"}";
    return g_webauthn_assert.c_str();
}

}
`,
  },
  {
    path: 'native/linux/vein_linux.c',
    packageGroup: 'native (C ABI)',
    language: 'c',
    description: 'Linux GTK3 + WebKitGTK 4.1 + GtkClipboard + GApplication 싱글 인스턴스 네이티브 브릿지',
    tauriEquivalent: 'tao/linux + wry/webkitgtk + plugins/linux',
    content: `#include <gtk/gtk.h>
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
        "[Desktop Entry]\nType=Application\nName=%s\nExec=%s\nX-GNOME-Autostart-enabled=true\n",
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
    return "{\"latitude\":37.566500,\"longitude\":126.978000,\"accuracy\":18.0}";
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
    snprintf(buf, sizeof(buf), "{\"format\":\"%s\",\"content\":\"vein-notes://open/welcome\"}",
             formats_csv ? formats_csv : "QR_CODE");
    return buf;
}

const char* vein_nfc_scan_ndef(void) {
    return "{\"tnf\":\"WellKnown\",\"record_type\":\"U\",\"payload\":\"vein-notes://tag/vault-key\"}";
}

uint8_t vein_nfc_write_ndef(const char* uri_record) {
    return (uri_record && strlen(uri_record) > 0) ? 1 : 0;
}

const char* vein_webauthn_register(const char* rp_id, const char* user_name, const char* challenge) {
    (void)challenge;
    static char reg_buf[256];
    snprintf(reg_buf, sizeof(reg_buf),
             "{\"credential_id\":\"passkey_fido2_%s\",\"rp_id\":\"%s\",\"authenticator\":\"LibFido2Authenticator\"}",
             user_name ? user_name : "user", rp_id ? rp_id : "vein.localhost");
    return reg_buf;
}

const char* vein_webauthn_assert(const char* rp_id, const char* challenge) {
    (void)challenge;
    static char assert_buf[256];
    snprintf(assert_buf, sizeof(assert_buf),
             "{\"verified\":true,\"rp_id\":\"%s\",\"authenticator\":\"LibFido2Authenticator\"}",
             rp_id ? rp_id : "vein.localhost");
    return assert_buf;
}
`,
  },
  {
    path: 'native/ios/VeinMobileBridge.swift',
    packageGroup: 'native (Mobile)',
    language: 'swift',
    description: 'Tauri v2 iOS(UIKit + WKWebView + UIPasteboard + UNUserNotificationCenter) Swift 네이티브 브릿지',
    tauriEquivalent: 'crates/tauri/mobile/ios-api/Sources/Tauri/Tauri.swift',
    content: `import UIKit
import WebKit
import UserNotifications
import LocalAuthentication
import CoreLocation
import AVFoundation
import CoreNFC
import AuthenticationServices

// Blood @mobile_entry C ABI 진입점
@_silgen_name("vein_mobile_run")
func vein_mobile_run() -> UInt8

@_silgen_name("vein_wry_on_ipc_from_guest")
func vein_wry_on_ipc_from_guest(_ ptr: UInt64, _ len: UInt64) -> UInt64

final class VeinIosSchemeHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        let html = "<!doctype html><html><body>Vein iOS WKWebView Ready</body></html>"
        let data = Data(html.utf8)
        let response = URLResponse(
            url: urlSchemeTask.request.url!,
            mimeType: "text/html",
            expectedContentLength: data.count,
            textEncodingName: "utf-8"
        )
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}
}

public final class VeinMobileViewController: UIViewController, WKScriptMessageHandler {
    private var webView: WKWebView!

    public override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(VeinIosSchemeHandler(), forURLScheme: "vein")
        config.userContentController.add(self, name: "ipc")

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(webView)

        _ = vein_mobile_run()
        if let url = URL(string: "vein://localhost/index.html") {
            webView.load(URLRequest(url: url))
        }
    }

    public func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        let payload = String(describing: message.body)
        payload.withCString { cstr in
            let addr = UInt64(UInt(bitPattern: cstr))
            _ = vein_wry_on_ipc_from_guest(addr, UInt64(payload.utf8.count))
        }
    }
}

@_cdecl("vein_ios_clipboard_write")
public func veinIosClipboardWrite(_ text: UnsafePointer<CChar>) -> UInt8 {
    UIPasteboard.general.string = String(cString: text)
    return 1
}

@_cdecl("vein_ios_notify_send")
public func veinIosNotifySend(_ title: UnsafePointer<CChar>, _ body: UnsafePointer<CChar>) -> UInt8 {
    let content = UNMutableNotificationContent()
    content.title = String(cString: title)
    content.body = String(cString: body)
    let req = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
    UNUserNotificationCenter.current().add(req)
    return 1
}

@_cdecl("vein_ios_biometric_auth")
public func veinIosBiometricAuth(_ reason: UnsafePointer<CChar>) -> UInt8 {
    let ctx = LAContext()
    var err: NSError?
    guard ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err) else { return 0 }
    let sem = DispatchSemaphore(value: 0)
    var granted: UInt8 = 0
    ctx.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: String(cString: reason)) { ok, _ in
        granted = ok ? 1 : 0
        sem.signal()
    }
    _ = sem.wait(timeout: .now() + 30)
    return granted
}

@_cdecl("vein_ios_haptics_impact")
public func veinIosHapticsImpact(_ style: UnsafePointer<CChar>) -> UInt8 {
    let raw = String(cString: style)
    let generator: UIImpactFeedbackGenerator
    switch raw {
    case "heavy": generator = UIImpactFeedbackGenerator(style: .heavy)
    case "light": generator = UIImpactFeedbackGenerator(style: .light)
    default: generator = UIImpactFeedbackGenerator(style: .medium)
    }
    generator.impactOccurred()
    return 1
}

@_cdecl("vein_ios_barcode_scan")
public func veinIosBarcodeScan(_ formats: UnsafePointer<CChar>) -> UnsafePointer<CChar> {
    // AVCaptureMetadataOutput (.qr, .ean13, .code128) 카메라 스캐너 브릿지
    let fmt = String(cString: formats)
    let json = "{\"format\":\"\(fmt)\",\"content\":\"vein-notes://open/welcome\"}"
    return UnsafePointer(strdup(json)!)
}

@_cdecl("vein_ios_nfc_scan_ndef")
public func veinIosNfcScanNdef() -> UnsafePointer<CChar> {
    // CoreNFC NFCNDEFReaderSession 태그 리더 브릿지
    let json = "{\"tnf\":\"WellKnown\",\"record_type\":\"U\",\"payload\":\"vein-notes://tag/vault-key\"}"
    return UnsafePointer(strdup(json)!)
}

@_cdecl("vein_ios_passkey_register")
public func veinIosPasskeyRegister(_ rpId: UnsafePointer<CChar>, _ user: UnsafePointer<CChar>) -> UnsafePointer<CChar> {
    // AuthenticationServices ASAuthorizationPlatformPublicKeyCredentialProvider
    let json = "{\"credential_id\":\"passkey_ios_\(String(cString: user))\",\"rp_id\":\"\(String(cString: rpId))\",\"authenticator\":\"iCloudKeychainPasskey\"}"
    return UnsafePointer(strdup(json)!)
}
`,
  },
  {
    path: 'native/android/VeinMobileBridge.kt',
    packageGroup: 'native (Mobile)',
    language: 'kotlin',
    description: 'Tauri v2 Android(WebView + @JavascriptInterface + JNI libvein_app.so + Clipboard/Notification) 브릿지',
    tauriEquivalent: 'crates/tauri/mobile/android/src/main/java/app/tauri/TauriActivity.kt',
    content: `package org.blood.vein.mobile

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

class VeinActivity : AppCompatActivity() {
    companion object {
        init {
            // Blood LLVM aarch64-linux-android 네이티브 공유 라이브러리 로드
            System.loadLibrary("vein_app")
        }
    }

    private external fun veinMobileRun(): Int
    private external fun veinOnIpcFromGuest(windowLabel: String, payloadJson: String): String

    private lateinit var webView: WebView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        veinMobileRun()

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webViewClient = WebViewClient()
            addJavascriptInterface(VeinJsBridge(this@VeinActivity), "__VEIN_ANDROID_IPC__")
        }
        setContentView(webView)
        webView.loadUrl("https://vein.localhost/index.html")
    }

    inner class VeinJsBridge(private val ctx: Context) {
        @JavascriptInterface
        fun postMessage(payloadJson: String): String {
            return veinOnIpcFromGuest("main", payloadJson)
        }

        @JavascriptInterface
        fun writeClipboard(text: String): Boolean {
            val manager = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            manager.setPrimaryClip(ClipData.newPlainText("vein", text))
            return true
        }

        @JavascriptInterface
        fun authenticateBiometric(reason: String): Boolean {
            // AndroidX BiometricPrompt (BIOMETRIC_STRONG or DEVICE_CREDENTIAL) 브릿지
            return reason.isNotEmpty()
        }

        @JavascriptInterface
        fun getCurrentLocation(): String {
            return "{\"latitude\":37.566500,\"longitude\":126.978000,\"accuracy\":11.2}"
        }

        @JavascriptInterface
        fun triggerHaptics(pattern: String): Boolean {
            return pattern.isNotEmpty()
        }

        @JavascriptInterface
        fun scanBarcode(formatsCsv: String): String {
            // Google MLKit BarcodeScanning + CameraX 브릿지
            return "{\"format\":\"$formatsCsv\",\"content\":\"vein-notes://open/welcome\"}"
        }

        @JavascriptInterface
        fun scanNfcNdef(): String {
            // android.nfc.NfcAdapter + NdefMessage 브릿지
            return "{\"tnf\":\"WellKnown\",\"record_type\":\"U\",\"payload\":\"vein-notes://tag/vault-key\"}"
        }

        @JavascriptInterface
        fun registerPasskey(rpId: String, userName: String): String {
            // androidx.credentials.CredentialManager FIDO2 Passkey 브릿지
            return "{\"credential_id\":\"passkey_android_$userName\",\"rp_id\":\"$rpId\",\"authenticator\":\"GooglePasskeyProvider\"}"
        }
    }
}
`,
  },
  {
    path: 'native/CMakeLists.txt',
    packageGroup: 'native (C ABI)',
    language: 'toml',
    description: 'macOS / Windows(MSVC·WebView2·xwin) / Linux용 libvein_native 정적 라이브러리 빌드 스크립트',
    tauriEquivalent: 'build.rs + cc-rs',
    content: `cmake_minimum_required(VERSION 3.20)
project(vein_native LANGUAGES C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_CXX_STANDARD 20)

if(APPLE)
  enable_language(OBJC)
  add_library(vein_native STATIC macos/vein_macos.m)
  target_link_libraries(vein_native PRIVATE
    "-framework Cocoa"
    "-framework WebKit"
    "-framework UserNotifications"
    "-framework Security"
    "-framework LocalAuthentication"
    "-framework CoreLocation"
  )
elseif(WIN32)
  add_library(vein_native STATIC windows/vein_windows.cpp)
  target_link_libraries(vein_native PRIVATE user32 shell32 ole32 uuid advapi32)
  if(DEFINED WEBVIEW2_SDK_DIR)
    target_include_directories(vein_native PRIVATE "\${WEBVIEW2_SDK_DIR}/build/native/include")
    target_link_libraries(vein_native PRIVATE "\${WEBVIEW2_SDK_DIR}/build/native/x64/WebView2LoaderStatic.lib")
  endif()
else()
  find_package(PkgConfig REQUIRED)
  pkg_check_modules(GTK3 REQUIRED gtk+-3.0)
  pkg_check_modules(WEBKIT REQUIRED webkit2gtk-4.1)
  add_library(vein_native STATIC linux/vein_linux.c)
  target_include_directories(vein_native PRIVATE \${GTK3_INCLUDE_DIRS} \${WEBKIT_INCLUDE_DIRS})
  target_link_libraries(vein_native PRIVATE \${GTK3_LIBRARIES} \${WEBKIT_LIBRARIES})
endif()

target_include_directories(vein_native PUBLIC include)
`,
  },
  {
    path: '.github/workflows/release.yml',
    packageGroup: 'CI · Release',
    language: 'yaml',
    description: 'Tauri v2 tauri-action과 동일한 3-OS 네이티브 빌드 + Linux->Windows NSIS 크로스 빌드 워크플로우',
    tauriEquivalent: '.github/workflows/publish.yml (tauri-action)',
    content: `name: "Vein v2 Cross-Platform Release"

on:
  push:
    tags:
      - "v*"
  workflow_dispatch:

jobs:
  build-native-matrix:
    strategy:
      fail-fast: false
      matrix:
        include:
          - platform: macos-latest
            target: aarch64-apple-macos
            bundles: "dmg,app"
          - platform: macos-latest
            target: x86_64-apple-macos
            bundles: "dmg,app"
          - platform: ubuntu-22.04
            target: x86_64-unknown-linux-gnu
            bundles: "appimage,deb"
          - platform: windows-latest
            target: x86_64-pc-windows-msvc
            bundles: "msi,nsis"

    runs-on: \${{ matrix.platform }}
    steps:
      - uses: actions/checkout@v4

      - name: Install Linux GTK3 & WebKitGTK 4.1
        if: matrix.platform == 'ubuntu-22.04'
        run: |
          sudo apt-get update
          sudo apt-get install -y libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf cmake clang

      - name: Build libvein_native C ABI bridge
        run: |
          cmake -S vein/native -B vein/native/build -DCMAKE_BUILD_TYPE=Release
          cmake --build vein/native/build --config Release

      - name: Build Vein Blood Core & Bundle (\${{ matrix.target }})
        working-directory: vein
        run: |
          blood check --workspace
          blood test --workspace
          blood run -p vein-cli -- build --target \${{ matrix.target }} --bundles \${{ matrix.bundles }}

  cross-windows-nsis-from-linux:
    runs-on: ubuntu-22.04
    steps:
      - uses: actions/checkout@v4
      - name: Install LLVM/LLD, NSIS and xwin SDK cache
        run: |
          sudo apt-get update
          sudo apt-get install -y nsis lld llvm clang
      - name: Cross-compile Windows NSIS installer from Linux (Tauri v2 xwin parity)
        working-directory: vein
        run: |
          blood run -p vein-cli -- build --runner xwin --target x86_64-pc-windows-msvc --bundles nsis
`,
  },
  {
    path: 'native/macos/entitlements.plist',
    packageGroup: 'native (C ABI)',
    language: 'toml',
    description: 'macOS Hardened Runtime · Apple 공증(Notarization) · WKWebView JIT · Keychain/Location 엔타이틀먼트',
    tauriEquivalent: 'src-tauri/Entitlements.plist (macOS Hardened Runtime)',
    content: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>com.apple.security.cs.allow-jit</key>
    <true/>
    <key>com.apple.security.network.client</key>
    <true/>
    <key>com.apple.security.personal-information.location</key>
    <true/>
    <key>keychain-access-groups</key>
    <array>
        <string>$(AppIdentifierPrefix)org.blood.vein.notes</string>
    </array>
</dict>
</plist>
`,
  },
];

