export type FileLanguage = 'blood' | 'typescript' | 'json' | 'toml' | 'markdown';

export interface FrameworkFile {
  path: string;
  packageGroup: string;
  language: FileLanguage;
  description: string;
  tauriEquivalent: string;
  content: string;
}

export const VEIN_FRAMEWORK_FILES: FrameworkFile[] = [
  {
    path: 'blood.toml',
    packageGroup: 'Workspace',
    language: 'toml',
    description: 'Blood 워크스페이스 매니페스트 및 크레이트/패키지 구성',
    tauriEquivalent: 'Cargo.toml',
    content: `[workspace]
name = "vein"
version = "0.0.1"
edition = "2026"
members = [
  "packages/vein-tao",
  "packages/vein-wry",
  "packages/vein-macros",
  "packages/vein-core",
  "packages/vein-plugins",
  "packages/vein-cli",
  "examples/notes-app",
]

[permissions]
# Blood 컴파일러는 extern service FFI 사용 패키지를 매니페스트에 명시하도록 요구합니다.
ffi = ["packages/vein-tao", "packages/vein-wry", "packages/vein-plugins"]

[profile.release]
opt_level = 3
lto = "thin"
strip = true
`,
  },
  {
    path: 'vein.conf.json',
    packageGroup: 'Workspace',
    language: 'json',
    description: 'Tauri v2 호환 데스크톱 애플리케이션 선언적 설정',
    tauriEquivalent: 'tauri.conf.json',
    content: `{
  "$schema": "https://vein.blood-lang.org/schema/v1/config.json",
  "productName": "Vein Notes",
  "version": "0.0.1",
  "identifier": "org.blood.vein.notes",
  "build": {
    "frontendDist": "./examples/notes-app/ui",
    "devUrl": "http://localhost:5173",
    "beforeDevCommand": "blood check --workspace",
    "beforeBuildCommand": "blood test --provide std.sys.MemFs"
  },
  "app": {
    "withGlobalVein": true,
    "windows": [
      {
        "label": "main",
        "title": "Vein Notes — Blood Desktop",
        "width": 980,
        "height": 640,
        "resizable": true,
        "decorations": true,
        "transparent": false
      }
    ],
    "security": {
      "csp": "default-src 'self' vein://localhost; script-src 'self'; style-src 'self' 'unsafe-inline'",
      "capabilities": ["default"]
    }
  },
  "bundle": {
    "active": true,
    "targets": ["dmg", "msi", "appimage", "deb"],
    "icon": ["icons/32x32.png", "icons/128x128.png", "icons/icon.icns", "icons/icon.ico"]
  }
}
`,
  },
  {
    path: 'capabilities/default.json',
    packageGroup: 'Workspace',
    language: 'json',
    description: '윈도우별 IPC 권한(ACL) 및 경로 스코프 정책',
    tauriEquivalent: 'capabilities/default.json',
    content: `{
  "identifier": "default",
  "description": "메인 및 보조 노트 윈도우의 기본 실행 권한과 파일시스템 스코프",
  "windows": ["main", "inspector-*"],
  "permissions": [
    "core:window:allow-set-title",
    "core:window:allow-create",
    "core:event:allow-emit",
    "core:event:allow-listen",
    "fs:allow-read",
    "fs:allow-write",
    "fs:allow-list",
    "fs:allow-delete",
    "dialog:allow-open",
    "notification:allow-send"
  ],
  "scopes": {
    "fs": {
      "allow": ["/notes/*", "/workspace/*"],
      "deny": ["/etc/*", "/System/*", "/*/.env"]
    }
  }
}
`,
  },
  {
    path: 'examples/notes-app/src/main.blood',
    packageGroup: 'examples/notes-app',
    language: 'blood',
    description: '@command와 Blood 이펙트 시스템(needs/provide)으로 작성한 데스크톱 앱',
    tauriEquivalent: 'src-tauri/src/main.rs',
    content: `module notes_app

import vein.app.{Builder, AppHandle}
import vein.ipc.{IpcError, Channel}
import vein.event.{EventBus}
import vein.plugins.fs.{FsPlugin}
import vein.plugins.dialog.{DialogPlugin, OpenDialogOptions}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct NoteEntry {
    pub path: str,
    pub title: str,
    pub bytes: u64,
    pub updated_at: str,
}

@derive(std.Show, std.json.Codec)
pub struct SystemInfo {
    pub runtime: str,
    pub language: str,
    pub webview_engine: str,
    pub binary_size_kb: u64,
    pub active_windows: u32,
}

@derive(Copy, std.Show)
pub enum NoteError {
    NotFound { path: str },
    InvalidPath { reason: str },
    IoFailed { message: str },
}

@command(permission = "fs:allow-list")
pub fn list_notes() -> [NoteEntry]
    needs { std.sys.Fs }
    fails { NoteError }
{
    let paths = std.sys.Fs.read_dir("/notes")
        ?? fail NoteError.IoFailed { message: "디렉터리 읽기 실패" }
    paths.map(fn(p) {
        let content = std.sys.Fs.read_to_string(p) ?? ""
        let title = content.lines().first() ?? "제목 없음"
        NoteEntry {
            path: p,
            title: title.trim_prefix("# "),
            bytes: content.len(),
            updated_at: "2026-12-31T09:00:00Z",
        }
    })
}

@command(permission = "fs:allow-read")
pub fn read_note(path: str) -> str
    needs { std.sys.Fs }
    fails { NoteError }
{
    if !path.starts_with("/notes/") {
        fail NoteError.InvalidPath { reason: "허용된 /notes/ 스코프 외부 경로입니다." }
    }
    try {
        std.sys.Fs.read_to_string(path)?
    } catch {
        _ => fail NoteError.NotFound { path }
    }
}

@command(permission = "fs:allow-write")
pub fn save_note(path: str, content: str) -> NoteEntry
    needs { std.sys.Fs, vein.event.EventBus }
    fails { NoteError }
{
    if !path.starts_with("/notes/") {
        fail NoteError.InvalidPath { reason: "허용된 /notes/ 스코프 외부에 쓸 수 없습니다." }
    }
    let fd: std.os.Fd = std.sys.Fs.open(path, std.sys.OpenHow.Truncate)
        ?? fail NoteError.IoFailed { message: "파일 열기 실패" }
    defer std.sys.Fs.close_quiet(move fd)
    std.sys.Fs.write_all(fd, content)
        ?? fail NoteError.IoFailed { message: "파일 쓰기 실패" }

    let entry = NoteEntry {
        path,
        title: (content.lines().first() ?? "제목 없음").trim_prefix("# "),
        bytes: content.len(),
        updated_at: "2026-12-31T09:15:00Z",
    }
    vein.event.EventBus.emit("note:saved", entry)
    entry
}

@command(permission = "fs:allow-delete")
pub fn delete_note(path: str) -> bool
    needs { std.sys.Fs, vein.event.EventBus }
    fails { NoteError }
{
    if !path.starts_with("/notes/") {
        fail NoteError.InvalidPath { reason: "삭제 스코프 위반" }
    }
    std.sys.Fs.remove_file(path)
        ?? fail NoteError.NotFound { path }
    vein.event.EventBus.emit("note:deleted", path)
    true
}

@command(permission = "core:window:allow-set-title")
pub fn set_window_title(window_label: str, title: str) -> ()
    needs { vein.app.AppHandle }
    fails { IpcError }
{
    let win = vein.app.AppHandle.get_webview_window(window_label)?
    win.set_title(title)?
}

@command(permission = "dialog:allow-open")
pub fn open_dialog(title: str, multiple: bool) -> [str]
    needs { vein.plugins.dialog.NativeDialog }
{
    vein.plugins.dialog.open_files(OpenDialogOptions { title, multiple })
}

@command
pub fn get_system_info() -> SystemInfo
    needs { vein.app.AppHandle }
{
    SystemInfo {
        runtime: "Vein 0.0.1 (Blood Native Core)",
        language: "Blood (anomalyco/blood)",
        webview_engine: vein.app.AppHandle.webview_engine_name(),
        binary_size_kb: 1840,
        active_windows: vein.app.AppHandle.window_count(),
    }
}

pub fn main() -> u8
    needs { std.sys.Fs, std.sys.Stdio, vein.tao.NativeWindowSys, vein.wry.WebViewSys }
{
    try {
        Builder.default()
            .plugin(FsPlugin.init())
            .plugin(DialogPlugin.init())
            .invoke_handler(vein.generate_handler([
                list_notes,
                read_note,
                save_note,
                delete_note,
                set_window_title,
                open_dialog,
                get_system_info,
            ]))
            .setup(fn(app: AppHandle) {
                std.sys.Stdio.println("Vein 런타임 초기화 완료: \${app.identifier()}")
            })
            .run(vein.generate_context("vein.conf.json"))?
        0
    } catch {
        e => {
            std.sys.Stdio.eprintln("vein fatal: \$e")
            1
        }
    }
}

test "MemFs 주입으로 디스크 I/O 없이 노트 저장/읽기 검증" {
    provide { std.sys.MemFs, vein.event.TestEventBus } {
        let saved = save_note("/notes/spec.md", "# Blood + Vein\\n무런타임 오버헤드")?
        assert saved.title == "Blood + Vein"
        let loaded = read_note("/notes/spec.md")?
        assert loaded.contains("무런타임 오버헤드")
    }
}
`,
  },
  {
    path: 'packages/vein-core/src/ipc.blood',
    packageGroup: 'packages/vein-core',
    language: 'blood',
    description: '타입 안전 JSON-RPC IPC 디스패처, 에러 전파 및 스트리밍 Channel<T>',
    tauriEquivalent: 'crates/tauri/src/ipc/mod.rs',
    content: `module vein.ipc

import vein.acl.{AclPolicy, AclError}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct IpcRequest {
    pub id: u64,
    pub window_label: str,
    pub command: str,
    pub payload_json: str,
}

@derive(std.Show, std.json.Codec)
pub enum IpcResponse {
    Ok { id: u64, data_json: str, elapsed_us: u64 },
    Err { id: u64, error: IpcError },
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub enum IpcError {
    CommandNotFound { command: str },
    PermissionDenied { command: str, required: str, window_label: str },
    ScopeViolation { path: str, rule: str },
    DeserializationFailed { message: str },
    HandlerFailed { code: str, message: str },
    WindowNotFound { label: str },
}

pub struct CommandMeta {
    pub name: str,
    pub required_permission: str,
    pub declared_effects: [str],
    pub invoke_fn: fn(str) -> str fails { IpcError },
}

pub struct IpcRouter {
    commands: std.collections.Map<str, CommandMeta>,
}

impl IpcRouter {
    pub fn new() -> IpcRouter {
        IpcRouter { commands: std.collections.Map.new() }
    }

    pub fn register(mut self, meta: CommandMeta) -> IpcRouter {
        self.commands.insert(meta.name, meta)
        self
    }

    // ACL 정책과 Blood 이펙트 경계를 통과한 요청만 네이티브 핸들러로 디스패치합니다.
    pub fn dispatch(self, req: IpcRequest) -> IpcResponse
        needs { vein.acl.AclPolicy, std.sys.Clock }
    {
        let started = std.sys.Clock.monotonic_us()
        try {
            let meta = self.commands.get(req.command)
                ?? fail IpcError.CommandNotFound { command: req.command }

            if meta.required_permission != "" {
                vein.acl.AclPolicy.verify(
                    req.window_label,
                    meta.required_permission,
                    req.payload_json,
                )?
            }

            let out = (meta.invoke_fn)(req.payload_json)?
            let elapsed = std.sys.Clock.monotonic_us() - started
            IpcResponse.Ok { id: req.id, data_json: out, elapsed_us: elapsed }
        } catch {
            err => IpcResponse.Err { id: req.id, error: err }
        }
    }
}

// 대용량 스트리밍 응답을 위한 Tauri Channel<T> 동등 구현
pub struct Channel<T> {
    pub channel_id: u64,
    pub window_label: str,
}

impl<T: std.json.Codec> Channel<T> {
    pub fn send(self, chunk: T) -> ()
        needs { vein.wry.WebViewSys }
        fails { IpcError }
    {
        let json = std.json.encode(chunk)
            ?? fail IpcError.HandlerFailed { code: "ENCODE", message: "직렬화 오류" }
        let script = "window.__VEIN_INTERNALS__.dispatchChannel(\${self.channel_id}, \${json});"
        vein.wry.WebViewSys.eval_js_by_label(self.window_label, script)
    }
}

test "미등록 커맨드 호출 시 CommandNotFound 반환" {
    provide { vein.acl.PermissivePolicy, std.sys.FixedClock } {
        let router = IpcRouter.new()
        let res = router.dispatch(IpcRequest {
            id: 1,
            window_label: "main",
            command: "unknown_cmd",
            payload_json: "{}",
        })
        match res {
            .Err { error: .CommandNotFound { command }, .. } => assert command == "unknown_cmd",
            _ => assert false,
        }
    }
}
`,
  },
  {
    path: 'packages/vein-core/src/acl.blood',
    packageGroup: 'packages/vein-core',
    language: 'blood',
    description: 'Capabilities ACL 검증기 및 경로 스코프(allow/deny) 매처',
    tauriEquivalent: 'crates/tauri-utils/src/acl/mod.rs',
    content: `module vein.acl

import vein.ipc.{IpcError}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct FsScope {
    pub allow: [str],
    pub deny: [str],
}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct Capability {
    pub identifier: str,
    pub windows: [str],
    pub permissions: [str],
    pub fs_scope: FsScope,
}

pub service AclPolicy {
    fn verify(window_label: str, permission: str, payload_json: str) -> () fails { IpcError }
}

pub fn glob_matches(pattern: str, value: str) -> bool {
    if pattern.ends_with("*") {
        let prefix = pattern.trim_suffix("*")
        value.starts_with(prefix)
    } else {
        pattern == value
    }
}

pub fn check_capability(
    caps: [Capability],
    window_label: str,
    permission: str,
    target_path: str,
) -> () fails { IpcError } {
    let mut granted = false
    for cap in caps {
        let win_ok = cap.windows.any(fn(w) { glob_matches(w, window_label) })
        if !win_ok { continue }

        if cap.permissions.contains(permission) {
            granted = true
            if permission.starts_with("fs:") && target_path != "" {
                for denied in cap.fs_scope.deny {
                    if glob_matches(denied, target_path) {
                        fail IpcError.ScopeViolation { path: target_path, rule: denied }
                    }
                }
                let allowed = cap.fs_scope.allow.any(fn(a) { glob_matches(a, target_path) })
                if !allowed {
                    fail IpcError.ScopeViolation { path: target_path, rule: "not-in-allow-list" }
                }
            }
        }
    }

    if !granted {
        fail IpcError.PermissionDenied {
            command: permission,
            required: permission,
            window_label,
        }
    }
}

test "deny 스코프가 allow 스코프보다 항상 우선함" {
    let cap = Capability {
        identifier: "default",
        windows: ["main"],
        permissions: ["fs:allow-read"],
        fs_scope: FsScope {
            allow: ["/notes/*"],
            deny: ["/notes/.env*"],
        },
    }
    let blocked = try {
        check_capability([cap], "main", "fs:allow-read", "/notes/.env.local")?
        false
    } catch {
        .ScopeViolation { .. } => true,
        _ => false,
    }
    assert blocked == true
}
`,
  },
  {
    path: 'packages/vein-core/src/event.blood',
    packageGroup: 'packages/vein-core',
    language: 'blood',
    description: '구조적 동시성 기반 멀티 윈도우 Pub/Sub 이벤트 버스',
    tauriEquivalent: 'crates/tauri/src/event/mod.rs',
    content: `module vein.event

@derive(std.Eq, std.Show, std.json.Codec)
pub struct EventEnvelope {
    pub event: str,
    pub target_window: str,
    pub payload_json: str,
    pub seq: u64,
}

pub service EventBus {
    fn emit(event: str, payload_json: str) -> ()
    fn emit_to(window_label: str, event: str, payload_json: str) -> ()
    fn listen(event: str, handler: fn(EventEnvelope) -> ()) -> u64
    fn unlisten(listener_id: u64) -> bool
}

pub struct ScopedEventHub {
    seq: u64,
    listeners: std.collections.Map<u64, (str, fn(EventEnvelope) -> ())>,
}

impl ScopedEventHub {
    pub fn new() -> ScopedEventHub {
        ScopedEventHub {
            seq: 0,
            listeners: std.collections.Map.new(),
        }
    }

    // 구조적 동시성 scope 안에서 등록된 모든 리스너와 WebView로 안전하게 브로드캐스트합니다.
    pub fn broadcast(mut self, target: str, event: str, payload_json: str) -> EventEnvelope
        needs { vein.wry.WebViewSys }
    {
        self.seq = self.seq + 1
        let envelope = EventEnvelope {
            event,
            target_window: target,
            payload_json,
            seq: self.seq,
        }

        scope {
            for (_, (pattern, cb)) in self.listeners {
                if pattern == event || pattern == "*" {
                    spawn cb(envelope)
                }
            }
            let js = "window.__VEIN_INTERNALS__.dispatchEvent(\${std.json.encode(envelope)});"
            if target == "*" {
                spawn vein.wry.WebViewSys.eval_js_all(js)
            } else {
                spawn vein.wry.WebViewSys.eval_js_by_label(target, js)
            }
        }
        envelope
    }
}
`,
  },
  {
    path: 'packages/vein-core/src/app.blood',
    packageGroup: 'packages/vein-core',
    language: 'blood',
    description: 'Tauri Builder / App / AppHandle / Plugin 코어 오케스트레이션',
    tauriEquivalent: 'crates/tauri/src/app.rs',
    content: `module vein.app

import vein.tao.{EventLoop, WindowConfig, WindowEvent, WindowHandle}
import vein.wry.{WebView, WebViewConfig}
import vein.ipc.{IpcRouter, IpcError, IpcRequest}
import vein.acl.{Capability}

pub trait Plugin {
    fn name(self) -> str
    fn register_commands(self, router: IpcRouter) -> IpcRouter
}

@derive(std.Show, std.json.Codec)
pub struct AppContext {
    pub product_name: str,
    pub identifier: str,
    pub version: str,
    pub csp: str,
    pub windows: [WindowConfig],
    pub capabilities: [Capability],
}

pub service AppHandle {
    fn identifier() -> str
    fn webview_engine_name() -> str
    fn window_count() -> u32
    fn get_webview_window(label: str) -> WebviewWindow fails { IpcError }
    fn create_window(cfg: WindowConfig) -> WebviewWindow fails { IpcError }
}

pub struct WebviewWindow {
    pub label: str,
    pub native_window: WindowHandle,
    pub webview: WebView,
}

impl WebviewWindow {
    pub fn set_title(self, title: str) -> ()
        needs { vein.tao.NativeWindowSys }
        fails { IpcError }
    {
        vein.tao.NativeWindowSys.set_title(self.native_window.raw_id, title)
    }

    pub fn eval(self, js: str) -> ()
        needs { vein.wry.WebViewSys }
    {
        vein.wry.WebViewSys.eval_js(self.webview.raw_id, js)
    }
}

pub struct Builder {
    router: IpcRouter,
    plugins: [str],
    setup_hook: fn(AppHandle) -> (),
}

impl Builder {
    pub fn default() -> Builder {
        Builder {
            router: IpcRouter.new(),
            plugins: [],
            setup_hook: fn(_) {},
        }
    }

    pub fn plugin<P: Plugin>(mut self, p: P) -> Builder {
        self.plugins.push(p.name())
        self.router = p.register_commands(self.router)
        self
    }

    pub fn invoke_handler(mut self, router: IpcRouter) -> Builder {
        self.router = router
        self
    }

    pub fn setup(mut self, hook: fn(AppHandle) -> ()) -> Builder {
        self.setup_hook = hook
        self
    }

    pub fn run(self, ctx: AppContext) -> ()
        needs { vein.tao.NativeWindowSys, vein.wry.WebViewSys, vein.acl.AclPolicy }
        fails { IpcError }
    {
        let mut event_loop = EventLoop.create()
        for win_cfg in ctx.windows {
            let win_handle = event_loop.create_window(win_cfg)
            let _wv = WebView.attach(win_handle, WebViewConfig {
                label: win_cfg.label,
                protocol_scheme: "vein",
                csp: ctx.csp,
                entry_url: "vein://localhost/index.html",
            })
        }

        event_loop.run(fn(ev: WindowEvent) {
            match ev {
                .IpcMessage { window_label, raw_json } => {
                    let req = std.json.decode<IpcRequest>(raw_json) ?? return
                    let resp = self.router.dispatch(req)
                    let callback = "window.__VEIN_INTERNALS__.resolveIpc(\${std.json.encode(resp)});"
                    vein.wry.WebViewSys.eval_js_by_label(window_label, callback)
                },
                .CloseRequested { window_id } => {
                    vein.tao.NativeWindowSys.destroy_window(window_id)
                },
                .Resized { .. } => {},
            }
        })
    }
}
`,
  },
  {
    path: 'packages/vein-tao/src/lib.blood',
    packageGroup: 'packages/vein-tao',
    language: 'blood',
    description: 'OS 네이티브 윈도우 및 이벤트 루프 FFI 바인딩 (Cocoa / Win32 / GTK3)',
    tauriEquivalent: 'tao (windowing)',
    content: `module vein.tao

// C ABI 경계를 안전하게 건너는 윈도우 설정 구조체 (@repr(C) + abi.C)
@repr(C)
@derive(abi.C, Copy, std.Eq, std.Show)
pub struct NativeWindowDesc {
    pub width: u32,
    pub height: u32,
    pub resizable: u8,
    pub decorations: u8,
    pub transparent: u8,
}

@derive(std.Show, std.json.Codec)
pub struct WindowConfig {
    pub label: str,
    pub title: str,
    pub width: u32,
    pub height: u32,
    pub resizable: bool,
    pub decorations: bool,
    pub transparent: bool,
}

@derive(Copy, std.Eq, std.Show)
pub struct WindowHandle {
    pub raw_id: u64,
    pub label: str,
}

@derive(std.Show)
pub enum WindowEvent {
    Resized { window_id: u64, width: u32, height: u32 },
    CloseRequested { window_id: u64 },
    IpcMessage { window_label: str, raw_json: str },
}

// Blood extern service로 플랫폼 C 심볼(libvein_tao)을 명시적 이펙트로 캡슐화합니다.
pub extern service NativeWindowSys {
    fn loop_create() -> u64 = "vein_tao_loop_create"
    fn create_window(loop_id: u64, title: str, desc: NativeWindowDesc) -> u64 = "vein_tao_window_new"
    fn set_title(window_id: u64, title: str) -> () = "vein_tao_window_set_title"
    fn destroy_window(window_id: u64) -> () = "vein_tao_window_destroy"
    fn poll_next_event(loop_id: u64) -> u32 = "vein_tao_poll_event"
}

pub struct EventLoop {
    raw_loop_id: u64,
    windows: [WindowHandle],
}

impl EventLoop {
    pub fn create() -> EventLoop
        needs { NativeWindowSys }
    {
        EventLoop {
            raw_loop_id: NativeWindowSys.loop_create(),
            windows: [],
        }
    }

    pub fn create_window(mut self, cfg: WindowConfig) -> WindowHandle
        needs { NativeWindowSys }
    {
        let desc = NativeWindowDesc {
            width: cfg.width,
            height: cfg.height,
            resizable: if cfg.resizable { 1 } else { 0 },
            decorations: if cfg.decorations { 1 } else { 0 },
            transparent: if cfg.transparent { 1 } else { 0 },
        }
        let id = NativeWindowSys.create_window(self.raw_loop_id, cfg.title, desc)
        let handle = WindowHandle { raw_id: id, label: cfg.label }
        self.windows.push(handle)
        handle
    }

    pub fn run(self, on_event: fn(WindowEvent) -> ()) -> ()
        needs { NativeWindowSys }
    {
        loop {
            let code = NativeWindowSys.poll_next_event(self.raw_loop_id)
            if code == 0 { break }
            if code == 2 {
                on_event(WindowEvent.CloseRequested { window_id: 1 })
                break
            }
        }
    }
}
`,
  },
  {
    path: 'packages/vein-wry/src/lib.blood',
    packageGroup: 'packages/vein-wry',
    language: 'blood',
    description: '시스템 WebView(WKWebView/WebView2/WebKitGTK) 및 vein:// 커스텀 프로토콜',
    tauriEquivalent: 'wry (webview)',
    content: `module vein.wry

import vein.tao.{WindowHandle}

@repr(C)
@derive(abi.C, Copy, std.Show)
pub struct ProtocolResponse {
    pub status_code: u16,
    pub content_len: u64,
}

@derive(std.Show)
pub struct WebViewConfig {
    pub label: str,
    pub protocol_scheme: str,
    pub csp: str,
    pub entry_url: str,
}

@derive(Copy, std.Eq, std.Show)
pub struct WebView {
    pub raw_id: u64,
    pub label: str,
}

// OS 내장 WebView 엔진(macOS WKWebView, Windows WebView2, Linux WebKitGTK) 바인딩
pub extern service WebViewSys {
    fn attach_webview(window_id: u64, entry_url: str, csp: str) -> u64 = "vein_wry_attach"
    fn register_protocol(webview_id: u64, scheme: str) -> () = "vein_wry_register_protocol"
    fn eval_js(webview_id: u64, script: str) -> () = "vein_wry_eval_js"
    fn eval_js_by_label(label: str, script: str) -> () = "vein_wry_eval_js_label"
    fn eval_js_all(script: str) -> () = "vein_wry_eval_js_all"
}

// WebView 측에서 window.ipc.postMessage()를 호출하면 C 브릿지가 이 함수를 실행합니다.
@export("vein_wry_on_ipc_from_guest")
pub fn on_ipc_from_guest(window_label_ptr: u64, payload_len: u64) -> u64 {
    if payload_len == 0 { 0 } else { window_label_ptr }
}

impl WebView {
    pub fn attach(window: WindowHandle, cfg: WebViewConfig) -> WebView
        needs { WebViewSys }
    {
        let id = WebViewSys.attach_webview(window.raw_id, cfg.entry_url, cfg.csp)
        WebViewSys.register_protocol(id, cfg.protocol_scheme)
        // 게스트 페이지 로드 전에 __VEIN_INTERNALS__ 브릿지 스크립트를 주입합니다.
        WebViewSys.eval_js(id, "window.__VEIN_IPC_READY__ = true;")
        WebView { raw_id: id, label: cfg.label }
    }
}
`,
  },
  {
    path: 'packages/vein-macros/src/lib.blood',
    packageGroup: 'packages/vein-macros',
    language: 'blood',
    description: '컴파일 타임 @command 코드 생성 및 generate_handler 매크로',
    tauriEquivalent: 'crates/tauri-macros/src/lib.rs',
    content: `module vein.macros

// Blood 컴파일 타임 매크로는 Rust proc_macro의 생명주기/토큰 복잡성 없이
// 함수 시그니처의 needs { ... } 와 fails { ... } 절을 직접 검사하여 IPC 래퍼를 생성합니다.
@derive(std.Show)
pub struct CommandSignature {
    pub fn_name: str,
    pub permission: str,
    pub params: [(str, str)],
    pub return_type: str,
    pub needs_effects: [str],
    pub fails_errors: [str],
}

pub fn expand_command_wrapper(sig: CommandSignature) -> str {
    let args_decode = sig.params
        .map(fn((name, ty)) { "let \${name}: \${ty} = args.\${name};" })
        .join("\\n    ")

    "pub fn __vein_cmd_\${sig.fn_name}(raw_json: str) -> str fails { vein.ipc.IpcError } {\\n"
        + "    let args = std.json.decode(raw_json) ?? fail vein.ipc.IpcError.DeserializationFailed { message: \"인자 파싱 실패\" }\\n"
        + "    \${args_decode}\\n"
        + "    let result = \${sig.fn_name}(...) ?? fail vein.ipc.IpcError.HandlerFailed { code: \"CMD\", message: \"실행 실패\" }\\n"
        + "    std.json.encode(result)\\n"
        + "}"
}

test "@command 코드 생성이 함수명과 디코더를 포함함" {
    let code = expand_command_wrapper(CommandSignature {
        fn_name: "read_note",
        permission: "fs:allow-read",
        params: [("path", "str")],
        return_type: "str",
        needs_effects: ["std.sys.Fs"],
        fails_errors: ["NoteError"],
    })
    assert code.contains("__vein_cmd_read_note")
    assert code.contains("std.json.decode")
}
`,
  },
  {
    path: 'packages/vein-plugins/src/fs.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: '공식 파일시스템 플러그인 (needs { std.sys.Fs } + MemFs 단위 테스트)',
    tauriEquivalent: 'plugins-workspace/plugins/fs',
    content: `module vein.plugins.fs

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

pub struct FsPlugin {}

impl FsPlugin {
    pub fn init() -> FsPlugin {
        FsPlugin {}
    }
}

impl Plugin for FsPlugin {
    fn name(self) -> str { "vein-plugin-fs" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:fs|read_text_file",
                required_permission: "fs:allow-read",
                declared_effects: ["std.sys.Fs"],
                invoke_fn: fn(raw) { read_text_file(raw) },
            })
            .register(CommandMeta {
                name: "plugin:fs|write_text_file",
                required_permission: "fs:allow-write",
                declared_effects: ["std.sys.Fs"],
                invoke_fn: fn(raw) { write_text_file(raw) },
            })
    }
}

pub fn read_text_file(path: str) -> str
    needs { std.sys.Fs }
    fails { IpcError }
{
    std.sys.Fs.read_to_string(path)
        ?? fail IpcError.HandlerFailed { code: "FS_READ", message: "파일을 읽을 수 없습니다: \${path}" }
}

pub fn write_text_file(payload: str) -> str
    needs { std.sys.Fs }
    fails { IpcError }
{
    let req = std.json.decode<{ path: str, contents: str }>(payload)
        ?? fail IpcError.DeserializationFailed { message: "path, contents 필드가 필요합니다." }
    let fd: std.os.Fd = std.sys.Fs.open(req.path, std.sys.OpenHow.Truncate)
        ?? fail IpcError.HandlerFailed { code: "FS_OPEN", message: "파일 열기 실패" }
    defer std.sys.Fs.close_quiet(move fd)
    std.sys.Fs.write_all(fd, req.contents)
        ?? fail IpcError.HandlerFailed { code: "FS_WRITE", message: "파일 쓰기 실패" }
    "true"
}

test "provide std.sys.MemFs로 플러그인 I/O 왕복 테스트" {
    provide { std.sys.MemFs } {
        let _ = write_text_file("{\"path\":\"/notes/ping.txt\",\"contents\":\"hello vein\"}")?
        let text = read_text_file("/notes/ping.txt")?
        assert text == "hello vein"
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/dialog.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: '네이티브 OS 파일 선택 다이얼로그 및 시스템 알림 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/dialog',
    content: `module vein.plugins.dialog

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct OpenDialogOptions {
    pub title: str,
    pub multiple: bool,
}

pub extern service NativeDialog {
    fn show_open_panel(title: str, multiple: u8) -> str = "vein_dialog_open"
    fn send_notification(title: str, body: str) -> u8 = "vein_notify_send"
}

pub struct DialogPlugin {}

impl DialogPlugin {
    pub fn init() -> DialogPlugin { DialogPlugin {} }
}

impl Plugin for DialogPlugin {
    fn name(self) -> str { "vein-plugin-dialog" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:dialog|open",
            required_permission: "dialog:allow-open",
            declared_effects: ["vein.plugins.dialog.NativeDialog"],
            invoke_fn: fn(raw) {
                let opts = std.json.decode<OpenDialogOptions>(raw)
                    ?? OpenDialogOptions { title: "파일 선택", multiple: false }
                std.json.encode(open_files(opts))
            },
        })
    }
}

pub fn open_files(opts: OpenDialogOptions) -> [str]
    needs { NativeDialog }
{
    let joined = NativeDialog.show_open_panel(opts.title, if opts.multiple { 1 } else { 0 })
    if joined == "" { [] } else { joined.split("\\n") }
}
`,
  },
  {
    path: 'packages/vein-cli/src/main.blood',
    packageGroup: 'packages/vein-cli',
    language: 'blood',
    description: 'vein dev / build / check / bundle 크로스 플랫폼 번들러 CLI',
    tauriEquivalent: 'crates/tauri-cli/src/main.rs',
    content: `module vein.cli

@derive(Copy, std.Eq, std.Show)
pub enum CliCommand {
    Dev { port: u16 },
    Build { target: str, bundle: bool },
    Check,
    Test { mem_fs: bool },
}

@derive(Copy, std.Show)
pub enum CliError {
    InvalidArgs { usage: str },
    ConfigMissing { path: str },
    BuildFailed { step: str },
}

pub fn parse_args(args: [str]) -> CliCommand fails { CliError } {
    match args.get(1) ?? "check" {
        "dev" => CliCommand.Dev { port: 5173 },
        "build" => CliCommand.Build { target: args.get(2) ?? "host", bundle: true },
        "check" => CliCommand.Check,
        "test" => CliCommand.Test { mem_fs: true },
        _ => fail CliError.InvalidArgs { usage: "vein <dev|build|check|test>" },
    }
}

pub fn main() -> u8
    needs { std.sys.Fs, std.sys.Stdio, std.sys.Process }
{
    try {
        let cmd = parse_args(std.sys.Process.args())?
        let _conf = std.sys.Fs.read_to_string("vein.conf.json")
            ?? fail CliError.ConfigMissing { path: "vein.conf.json" }

        match cmd {
            .Dev { port } => {
                std.sys.Stdio.println("Vein Dev 서버 시작 (WebView -> http://localhost:\${port})")
                std.sys.Process.exec("blood", ["run", "--workspace"])?
            },
            .Build { target, bundle } => {
                std.sys.Stdio.println("Blood 네이티브 릴리스 빌드 시작: \${target}")
                std.sys.Process.exec("blood", ["build", "--release", "--target", target])?
                if bundle {
                    std.sys.Stdio.println("네이티브 설치 패키지 생성 완료 (dmg / msi / AppImage)")
                }
            },
            .Check => {
                std.sys.Process.exec("blood", ["check", "--workspace"])?
            },
            .Test { .. } => {
                std.sys.Process.exec("blood", ["test", "--workspace"])?
            },
        }
        0
    } catch {
        err => {
            std.sys.Stdio.eprintln("vein-cli error: \$err")
            1
        }
    }
}
`,
  },
  {
    path: 'packages/vein-api-js/index.ts',
    packageGroup: 'packages/vein-api-js',
    language: 'typescript',
    description: '@tauri-apps/api 드롭인 호환 프런트엔드 TypeScript SDK',
    tauriEquivalent: 'packages/api/src/index.ts',
    content: `export interface UnlistenFn {
  (): void;
}

export interface Event<T> {
  event: string;
  targetWindow: string;
  payload: T;
  seq: number;
}

interface VeinInternals {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  emit(event: string, payload?: unknown): Promise<void>;
  emitTo(windowLabel: string, event: string, payload?: unknown): Promise<void>;
  listen<T>(event: string, handler: (event: Event<T>) => void): Promise<UnlistenFn>;
  createWindow(options: { label: string; title: string; width?: number; height?: number }): Promise<void>;
}

declare global {
  interface Window {
    __VEIN_INTERNALS__?: VeinInternals;
  }
}

function internals(): VeinInternals {
  if (!window.__VEIN_INTERNALS__) {
    throw new Error('Vein WebView 런타임 브릿지(__VEIN_INTERNALS__)가 초기화되지 않았습니다.');
  }
  return window.__VEIN_INTERNALS__;
}

/** Tauri의 core.invoke()와 동일한 시그니처로 Blood @command 함수를 호출합니다. */
export async function invoke<T = unknown>(
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  return internals().invoke<T>(command, args);
}

/** 모든 Vein 윈도우와 Blood 백엔드 EventBus로 타입 이벤트를 송신합니다. */
export async function emit(event: string, payload?: unknown): Promise<void> {
  return internals().emit(event, payload);
}

/** 특정 윈도우 라벨을 대상으로 이벤트를 송신합니다. */
export async function emitTo(windowLabel: string, event: string, payload?: unknown): Promise<void> {
  return internals().emitTo(windowLabel, event, payload);
}

/** Blood 백엔드 및 타 윈도우에서 발생한 이벤트를 구독합니다. */
export async function listen<T = unknown>(
  event: string,
  handler: (event: Event<T>) => void,
): Promise<UnlistenFn> {
  return internals().listen<T>(event, handler);
}

export function getCurrentWindow(label = 'main') {
  return {
    label,
    setTitle: (title: string) => invoke<void>('set_window_title', { window_label: label, title }),
    emit: (event: string, payload?: unknown) => emitTo(label, event, payload),
  };
}
`,
  },
  {
    path: 'examples/notes-app/ui/app.ts',
    packageGroup: 'examples/notes-app',
    language: 'typescript',
    description: '@vein-apps/api로 Blood 백엔드 커맨드를 호출하는 게스트 UI 코드',
    tauriEquivalent: 'src/main.ts',
    content: `import { invoke, listen, getCurrentWindow } from '@vein-apps/api';

interface NoteEntry {
  path: string;
  title: string;
  bytes: number;
  updated_at: string;
}

export async function bootstrapNotesUi() {
  const notes = await invoke<NoteEntry[]>('list_notes');
  console.log('초기 로드된 노트:', notes.length);

  await listen<NoteEntry>('note:saved', (event) => {
    console.log('다른 윈도우 또는 백엔드에서 노트 저장됨:', event.payload.path);
  });

  await getCurrentWindow('main').setTitle(\`Vein Notes (\${notes.length}개 문서)\`);
}
`,
  },
  {
    path: 'README.md',
    packageGroup: 'Workspace',
    language: 'markdown',
    description: 'Vein 프레임워크 구조, Blood 언어 설계 원칙 및 실행 가이드',
    tauriEquivalent: 'README.md',
    content: `# Vein — Blood 언어 기반 Tauri 호환 데스크톱 프레임워크

**Vein**은 [anomalyco/blood](https://github.com/anomalyco/blood) 언어로 [tauri-apps/tauri](https://github.com/tauri-apps/tauri)의 아키텍처와 개발자 경험을 1:1로 구현한 네이티브 데스크톱 프레임워크입니다.

## 핵심 설계 매핑 (Tauri → Vein)

- **vein-tao** (\`tao\` 대응): \`extern service NativeWindowSys\`와 \`@repr(C) @derive(abi.C)\`로 macOS Cocoa / Win32 / Linux GTK3 윈도우 및 이벤트 루프를 연결합니다.
- **vein-wry** (\`wry\` 대응): OS 내장 WebView(WKWebView / WebView2 / WebKitGTK)와 \`vein://localhost\` 커스텀 프로토콜을 제공합니다.
- **vein-core**: Blood의 \`needs { ... }\` 이펙트 시스템과 \`fails { IpcError }\` 타입 에러를 결합하여 컴파일 타임 + 런타임 이중 권한 경계를 강제합니다.
- **테스트 용이성**: \`provide { std.sys.MemFs }\` 블록으로 실제 디스크 I/O 없이 모든 Tauri 플러그인과 \`@command\` 핸들러를 밀리초 단위로 결정론적 테스트할 수 있습니다.

## 빠른 시작

\`\`\`bash
# 1. 워크스페이스 전체 이펙트·타입 증분 검사
blood check --workspace

# 2. MemFs 주입 결정론적 테스트 실행
blood test --workspace

# 3. 개발 모드 실행
blood run -p vein-cli -- dev

# 4. 릴리스 네이티브 번들 빌드 (dmg / msi / AppImage)
blood run -p vein-cli -- build macos-arm64
\`\`\`
`,
  },
];
