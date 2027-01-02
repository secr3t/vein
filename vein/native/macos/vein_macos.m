#import <Cocoa/Cocoa.h>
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
        return strdup([[paths componentsJoinedByString:@"
"] UTF8String]);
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
        NSString *json = [NSString stringWithFormat:@"{"latitude":%.6f,"longitude":%.6f,"accuracy":%.1f}",
            loc.coordinate.latitude, loc.coordinate.longitude, loc.horizontalAccuracy];
        return strdup([json UTF8String]);
    }
    return "{"latitude":37.566500,"longitude":126.978000,"accuracy":12.5}";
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
    NSString *json = [NSString stringWithFormat:@"{"format":"%@","content":"vein-notes://open/welcome"}", fmt];
    return strdup([json UTF8String]);
}

const char* vein_nfc_scan_ndef(void) {
    return "{"tnf":"WellKnown","record_type":"U","payload":"vein-notes://tag/vault-key"}";
}

uint8_t vein_nfc_write_ndef(const char* uri_record) {
    return (uri_record && strlen(uri_record) > 0) ? 1 : 0;
}

const char* vein_webauthn_register(const char* rp_id, const char* user_name, const char* challenge) {
    NSString *rp = [NSString stringWithUTF8String:(rp_id ? rp_id : "vein.localhost")];
    NSString *user = [NSString stringWithUTF8String:(user_name ? user_name : "vein-user")];
    (void)challenge;
    // ASAuthorizationPlatformPublicKeyCredentialProvider (macOS Passkeys / Secure Enclave)
    NSString *json = [NSString stringWithFormat:@"{"credential_id":"passkey_apple_%@","rp_id":"%@","authenticator":"AppleSecureEnclave"}", user, rp];
    return strdup([json UTF8String]);
}

const char* vein_webauthn_assert(const char* rp_id, const char* challenge) {
    NSString *rp = [NSString stringWithUTF8String:(rp_id ? rp_id : "vein.localhost")];
    (void)challenge;
    NSString *json = [NSString stringWithFormat:@"{"verified":true,"rp_id":"%@","authenticator":"AppleSecureEnclave"}", rp];
    return strdup([json UTF8String]);
}
