#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <UserNotifications/UserNotifications.h>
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

void vein_wry_register_protocol(uint64_t webview_id, const char* scheme) {
    (void)webview_id; (void)scheme;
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
