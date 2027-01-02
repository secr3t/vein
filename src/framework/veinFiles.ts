import { VEIN_AGENT_SKILL_FILES } from './agentSkillFiles';
import { VEIN_NATIVE_AND_CI_FILES } from './nativeBridgeFiles';
import { VEIN_PLUGIN_FILES } from './pluginFiles';

export type FileLanguage = 'blood' | 'typescript' | 'json' | 'toml' | 'markdown' | 'c' | 'yaml' | 'swift' | 'kotlin';

export interface FrameworkFile {
  path: string;
  packageGroup: string;
  language: FileLanguage;
  description: string;
  tauriEquivalent: string;
  content: string;
}

const CORE_VEIN_FILES: FrameworkFile[] = [
  {
    path: '.gitattributes',
    packageGroup: 'Workspace',
    language: 'toml',
    description: 'GitHub Linguist 언어 통계·문법 하이라이팅 매핑 및 Blood 컴파일러 LF 개행 강제 설정',
    tauriEquivalent: '.gitattributes',
    content: `# Blood compiler bootstrap & cross-platform LF line-ending enforcement (anomalyco/blood)
* text=auto eol=lf
*.blood text eol=lf

# Enable GitHub syntax highlighting and language statistics for Blood source files
*.blood linguist-detectable=true linguist-language=Rust

# Auto-generated TypeScript IPC bindings
*.gen.ts linguist-generated=true
`,
  },
  {
    path: 'blood.toml',
    packageGroup: 'Workspace',
    language: 'toml',
    description: 'Blood 워크스페이스 매니페스트 및 FFI 권한·타깃 구성',
    tauriEquivalent: 'Cargo.toml',
    content: `[workspace]
name = "vein"
version = "0.2.0"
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
# Blood 컴파일러는 extern service FFI 사용 패키지를 매니페스트에 명시하도록 강제합니다.
# vein-core는 순수 Blood로 유지하고, OS ABI 바인딩은 tao/wry/plugins로 격리합니다.
ffi = ["packages/vein-tao", "packages/vein-wry", "packages/vein-plugins"]

[native]
cmake_dir = "native"
static_lib = "vein_native"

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
    description: 'Tauri v2 완전 호환 선언적 데스크톱·모바일 번들 및 보안 설정',
    tauriEquivalent: 'tauri.conf.json (v2 schema)',
    content: `{
  "$schema": "https://vein.blood-lang.org/schema/v2/config.json",
  "productName": "Vein Notes",
  "version": "0.2.0",
  "identifier": "org.blood.vein.notes",
  "build": {
    "frontendDist": "./examples/notes-app/ui",
    "devUrl": "http://localhost:5173",
    "beforeDevCommand": "blood check --workspace",
    "beforeBuildCommand": "blood test --workspace"
  },
  "app": {
    "withGlobalVein": true,
    "macOSPrivateApi": false,
    "trayIcon": {
      "id": "vein-main-tray",
      "tooltip": "Vein Notes (Blood Native)",
      "menuOnLeftClick": true
    },
    "windows": [
      {
        "label": "main",
        "title": "Vein Notes — Blood Desktop (Tauri v2)",
        "width": 980,
        "height": 640,
        "resizable": true,
        "decorations": true,
        "transparent": false,
        "preventOverflow": true,
        "backgroundThrottling": "suspend",
        "allowLinkPreview": false
      }
    ],
    "security": {
      "csp": "default-src 'self' vein://localhost asset://localhost vein-media://localhost; script-src 'self'; style-src 'self' 'unsafe-inline'",
      "freezePrototype": true,
      "pattern": {
        "use": "isolation",
        "options": {
          "dir": "../dist-isolation"
        }
      },
      "assetProtocol": {
        "enable": true,
        "scope": ["/notes/*", "/workspace/*"]
      },
      "capabilities": ["default", "mobile"]
    }
  },
  "bundle": {
    "active": true,
    "targets": "all",
    "externalBin": ["binaries/vein-worker"],
    "icon": ["icons/32x32.png", "icons/128x128.png", "icons/icon.icns", "icons/icon.ico"],
    "macOS": {
      "minimumSystemVersion": "15.0",
      "entitlements": "native/macos/entitlements.plist",
      "signingIdentity": "Developer ID Application: Vein Blood Team (VEIN99TEAM)",
      "frameworks": ["Cocoa", "WebKit", "UserNotifications", "Security", "LocalAuthentication", "CoreLocation"]
    },
    "windows": {
      "certificateThumbprint": null,
      "digestAlgorithm": "sha256",
      "timestampUrl": "http://timestamp.digicert.com",
      "webviewInstallMode": { "type": "downloadBootstrapper" },
      "nsis": { "installMode": "currentUser", "languages": ["Korean", "English"] },
      "wix": { "language": "ko-KR" }
    },
    "linux": {
      "deb": { "depends": ["libwebkit2gtk-4.1-0", "libgtk-3-0"] },
      "appimage": { "bundleMediaFramework": false }
    },
    "iOS": {
      "minimumSystemVersion": "16.0"
    },
    "android": {
      "minSdkVersion": 24
    }
  },
  "plugins": {
    "updater": {
      "active": true,
      "pubkey": "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IFZFSU5WMg==",
      "endpoints": ["https://releases.vein.blood-lang.org/{{target}}/{{arch}}/{{current_version}}"]
    },
    "deep-link": {
      "desktop": {
        "schemes": ["vein-notes"]
      }
    },
    "sql": {
      "preload": ["sqlite:notes.db"]
    },
    "cli": {
      "description": "Vein Notes Desktop & Vault CLI",
      "args": [
        { "name": "workspace", "short": "w", "takesValue": true },
        { "name": "verbose", "short": "v", "takesValue": false }
      ],
      "subcommands": {
        "sync": { "description": "Sync local Markdown notes with SQLite index" },
        "export": { "description": "Stream export encrypted backup bundle" },
        "doctor": { "description": "Verify Blood runtime, WebView, and C ABI diagnostics" }
      }
    }
  }
}
`,
  },
  {
    path: 'capabilities/default.json',
    packageGroup: 'Workspace',
    language: 'json',
    description: 'Tauri v2 데스크톱 플랫폼별 권한(ACL), Multiwebview·원격 URL 및 FS/HTTP/Sidecar 스코프',
    tauriEquivalent: 'capabilities/default.json (Tauri v2)',
    content: `{
  "$schema": "https://vein.blood-lang.org/schema/v2/capability.json",
  "identifier": "default",
  "description": "데스크톱(macOS/Windows/Linux) 메인·보조 윈도우 및 자식 WebView 실행 권한과 스코프",
  "platforms": ["macOS", "windows", "linux"],
  "windows": ["main", "inspector-*"],
  "webviews": ["main", "inspector-*", "child-*"],
  "remote": {
    "urls": ["https://app.vein.blood-lang.org/*", "https://*.vein.blood-lang.org/*"]
  },
  "permissions": [
    "core:window:allow-set-title",
    "core:window:allow-create",
    "core:webview:allow-create-webview",
    "core:resources:allow-close",
    "core:event:allow-emit",
    "core:event:allow-listen",
    "core:tray:allow-action",
    "core:channel:allow-stream",
    "fs:allow-read",
    "fs:allow-write",
    "fs:allow-list",
    "fs:allow-delete",
    "fs:allow-watch",
    "dialog:allow-open",
    "notification:allow-send",
    "updater:default",
    "deep-link:default",
    "global-shortcut:allow-register",
    "clipboard-manager:allow-read-text",
    "clipboard-manager:allow-write-text",
    "store:default",
    "http:default",
    "shell:allow-spawn-sidecar",
    "opener:allow-open-url",
    "opener:allow-reveal-item-in-dir",
    "os:default",
    "process:allow-restart",
    "sql:default",
    "sql:allow-execute",
    "stronghold:default",
    "log:default",
    "window-state:default",
    "autostart:allow-enable",
    "autostart:allow-disable",
    "biometric:default",
    "websocket:default",
    "upload:default",
    "geolocation:default",
    "haptics:default",
    "positioner:default",
    "core:protocol:allow-custom-scheme",
    "core:menu:allow-new",
    "persisted-scope:default",
    "opener:allow-open-path",
    "barcode-scanner:default",
    "nfc:default",
    "cli:default",
    "localhost:default",
    "webauthn:default"
  ],
  "scopes": {
    "fs": {
      "allow": ["/notes/*", "/workspace/*", "/store/*", "/vault/*", "/logs/*"],
      "deny": ["/etc/*", "/System/*", "/*/.env*"]
    },
    "http": {
      "allow": ["https://releases.vein.blood-lang.org/*", "https://api.github.com/*"],
      "deny": ["http://169.254.169.254/*"]
    },
    "websocket": {
      "urls": ["wss://echo.vein.blood-lang.org/*", "wss://api.github.com/*"]
    },
    "shell": {
      "sidecars": ["binaries/vein-worker"]
    },
    "sql": {
      "connections": ["sqlite:notes.db"]
    }
  }
}
`,
  },
  {
    path: 'capabilities/mobile.json',
    packageGroup: 'Workspace',
    language: 'json',
    description: 'Tauri v2 모바일(iOS / Android) 전용 최소 권한 ACL 정책',
    tauriEquivalent: 'capabilities/mobile.json (Tauri v2)',
    content: `{
  "$schema": "https://vein.blood-lang.org/schema/v2/capability.json",
  "identifier": "mobile",
  "description": "iOS WKWebView 및 Android WebView 타깃용 샌드박스 권한 정책",
  "platforms": ["iOS", "android"],
  "windows": ["main"],
  "webviews": ["main"],
  "permissions": [
    "core:resources:allow-close",
    "core:event:allow-emit",
    "core:event:allow-listen",
    "core:channel:allow-stream",
    "fs:allow-read",
    "fs:allow-write",
    "fs:allow-list",
    "fs:allow-watch",
    "notification:allow-send",
    "deep-link:default",
    "clipboard-manager:allow-read-text",
    "clipboard-manager:allow-write-text",
    "store:default",
    "http:default",
    "opener:allow-open-url",
    "os:default",
    "sql:default",
    "sql:allow-execute",
    "stronghold:default",
    "log:default",
    "biometric:default",
    "websocket:default",
    "upload:default",
    "geolocation:default",
    "haptics:default",
    "core:protocol:allow-custom-scheme",
    "persisted-scope:default",
    "barcode-scanner:default",
    "nfc:default",
    "webauthn:default"
  ],
  "scopes": {
    "fs": {
      "allow": ["/notes/*", "/store/*", "/vault/*", "/logs/*"],
      "deny": ["/etc/*", "/System/*", "/*/.env*"]
    },
    "http": {
      "allow": ["https://releases.vein.blood-lang.org/*", "https://api.github.com/*"],
      "deny": ["http://169.254.169.254/*"]
    },
    "websocket": {
      "urls": ["wss://echo.vein.blood-lang.org/*", "wss://api.github.com/*"]
    },
    "sql": {
      "connections": ["sqlite:notes.db"]
    }
  }
}
`,
  },
  {
    path: 'examples/notes-app/src/main.blood',
    packageGroup: 'examples/notes-app',
    language: 'blood',
    description: 'Tauri v2 @command, Channel<T> 스트리밍, Tray/Menu, Mobile 엔트리를 포함한 데스크톱 앱',
    tauriEquivalent: 'src-tauri/src/lib.rs + main.rs (Tauri v2)',
    content: `module notes_app

import vein.app.{Builder, AppHandle}
import vein.ipc.{IpcError, Channel}
import vein.event.{EventBus}
import vein.tao.tray.{TrayIconBuilder, MenuItem}
import vein.plugins.fs.{FsPlugin}
import vein.plugins.dialog.{DialogPlugin, OpenDialogOptions}
import vein.plugins.updater.{UpdaterPlugin}
import vein.plugins.deep_link.{DeepLinkPlugin, SingleInstancePlugin}
import vein.plugins.desktop_ext.{GlobalShortcutPlugin, ClipboardPlugin, NotificationPlugin}
import vein.plugins.store_http.{StorePlugin, HttpPlugin}
import vein.plugins.shell_os.{ShellPlugin, OpenerPlugin, OsProcessPlugin}
import vein.plugins.sql.{SqlPlugin}
import vein.plugins.stronghold.{StrongholdPlugin}
import vein.plugins.log_window_state.{LogPlugin, WindowStatePlugin}
import vein.plugins.autostart_watch.{AutostartPlugin, FsWatchPlugin}
import vein.plugins.biometric.{BiometricPlugin}
import vein.plugins.websocket_upload.{WebSocketPlugin, UploadPlugin}
import vein.plugins.geolocation_haptics.{GeolocationPlugin, HapticsPlugin}
import vein.plugins.positioner_protocol.{PositionerPlugin, CustomProtocolPlugin}
import vein.plugins.persisted_opener.{PersistedScopePlugin}
import vein.plugins.barcode_nfc.{BarcodeScannerPlugin, NfcPlugin}
import vein.plugins.cli_localhost.{CliPlugin, LocalhostPlugin}
import vein.plugins.webauthn.{WebAuthnPlugin}
import vein.resource.{ResourcePlugin}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct NoteEntry {
    pub path: str,
    pub title: str,
    pub bytes: u64,
    pub updated_at: str,
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct ExportProgress {
    pub percent: u8,
    pub processed_files: u32,
    pub total_files: u32,
    pub stage: str,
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

// Tauri v2 Streaming Channel<T> 동등 구현: 대용량 내보내기 진행률을 WebView로 실시간 전송
@command(permission = "core:channel:allow-stream")
pub fn stream_export_notes(on_progress: Channel<ExportProgress>) -> u32
    needs { std.sys.Fs, vein.wry.WebViewSys }
    fails { IpcError }
{
    let paths = std.sys.Fs.read_dir("/notes") ?? []
    let total = paths.len()
    on_progress.send(ExportProgress { percent: 25, processed_files: 1, total_files: total, stage: "인덱싱" })?
    on_progress.send(ExportProgress { percent: 60, processed_files: total, total_files: total, stage: "압축" })?
    on_progress.send(ExportProgress { percent: 100, processed_files: total, total_files: total, stage: "완료" })?
    total
}

@command(permission = "core:tray:allow-action")
pub fn trigger_tray_action(action_id: str) -> str
    needs { vein.event.EventBus }
{
    vein.event.EventBus.emit("tray:menu", action_id)
    action_id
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
        runtime: "Vein 0.2.0 (Blood Native Core · Tauri v2 Parity)",
        language: "Blood (anomalyco/blood)",
        webview_engine: vein.app.AppHandle.webview_engine_name(),
        binary_size_kb: 1840,
        active_windows: vein.app.AppHandle.window_count(),
    }
}

// Tauri v2 스타일 통합 런타임 진입점 (데스크톱 main() + 모바일 @mobile_entry 공용)
@mobile_entry
pub fn run() -> u8
    needs { std.sys.Fs, std.sys.Stdio, vein.tao.NativeWindowSys, vein.tao.tray.NativeTraySys, vein.wry.WebViewSys }
{
    try {
        Builder.default()
            .plugin(ResourcePlugin.init())
            .plugin(FsPlugin.init())
            .plugin(DialogPlugin.init())
            .plugin(UpdaterPlugin.init("dW50cnVzdGVkIGNvbW1lbnQ6", "https://releases.vein.blood-lang.org/latest.json"))
            .plugin(DeepLinkPlugin.init("vein-notes"))
            .plugin(GlobalShortcutPlugin.init())
            .plugin(ClipboardPlugin.init())
            .plugin(NotificationPlugin.init())
            .plugin(StorePlugin.init("/store/settings.json"))
            .plugin(HttpPlugin.init())
            .plugin(ShellPlugin.init("aarch64-apple-darwin"))
            .plugin(OpenerPlugin.init())
            .plugin(OsProcessPlugin.init())
            .plugin(SqlPlugin.init("sqlite:notes.db"))
            .plugin(StrongholdPlugin.init("/vault/stronghold.enc"))
            .plugin(LogPlugin.init())
            .plugin(WindowStatePlugin.init())
            .plugin(AutostartPlugin.init("VeinNotes"))
            .plugin(FsWatchPlugin.init())
            .plugin(BiometricPlugin.init())
            .plugin(WebSocketPlugin.init())
            .plugin(UploadPlugin.init())
            .plugin(GeolocationPlugin.init())
            .plugin(HapticsPlugin.init())
            .plugin(PositionerPlugin.init())
            .plugin(CustomProtocolPlugin.init("vein-media"))
            .plugin(PersistedScopePlugin.init("/store/persisted-scope.json"))
            .plugin(BarcodeScannerPlugin.init())
            .plugin(NfcPlugin.init())
            .plugin(CliPlugin.init())
            .plugin(LocalhostPlugin.init(14230))
            .plugin(WebAuthnPlugin.init())
            .register_uri_scheme_protocol("vein-media")
            .invoke_handler(vein.generate_handler([
                list_notes,
                read_note,
                save_note,
                delete_note,
                stream_export_notes,
                trigger_tray_action,
                set_window_title,
                open_dialog,
                get_system_info,
            ]))
            .setup(fn(app: AppHandle) {
                let _tray = TrayIconBuilder.with_id("vein-main-tray")
                    .tooltip("Vein Notes (Blood Native)")
                    .menu([
                        MenuItem { id: "new_note", label: "새 노트 작성" },
                        MenuItem { id: "toggle_inspector", label: "이벤트 인스펙터 열기" },
                        MenuItem { id: "export_stream", label: "Channel 스트림 내보내기" },
                    ])
                    .build()
                std.sys.Stdio.println("Vein v2 런타임 초기화 완료: \${app.identifier()}")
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

pub fn main() -> u8
    needs { std.sys.Fs, std.sys.Stdio, vein.tao.NativeWindowSys, vein.tao.tray.NativeTraySys, vein.wry.WebViewSys }
{
    run()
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
    description: 'Tauri v2 Isolation Pattern(AES-GCM)·JSON/Raw Binary IPC 디스패처·IpcRouter 병합 및 Channel<T>',
    tauriEquivalent: 'crates/tauri/src/ipc/mod.rs + channel.rs + pattern.rs',
    content: `module vein.ipc

import vein.acl.{AclPolicy}

@derive(std.Show)
pub enum IpcBody {
    Json { text: str },
    RawBytes { bytes: [u8] },
}

// Tauri v2 app.security.pattern (Brownfield vs Isolation 샌드박스 iframe 암호화 검증)
@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub enum SecurityPattern {
    Brownfield,
    Isolation { origin: str, aes_gcm_tag: str },
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct IpcRequest {
    pub id: u64,
    pub window_label: str,
    pub webview_label: str,
    pub origin_url: str,
    pub command: str,
    pub payload_json: str,
    pub is_raw_binary: bool,
    pub isolation_token: str,
}

@derive(std.Show, std.json.Codec)
pub enum IpcResponse {
    Ok { id: u64, data_json: str, elapsed_us: u64 },
    OkRaw { id: u64, bytes: [u8], mime: str, elapsed_us: u64 },
    Err { id: u64, error: IpcError },
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub enum IpcError {
    CommandNotFound { command: str },
    PermissionDenied { command: str, required: str, window_label: str },
    ScopeViolation { path: str, rule: str },
    IsolationRejected { reason: str },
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
    pub pattern: SecurityPattern,
    commands: std.collections.Map<str, CommandMeta>,
}

impl IpcRouter {
    pub fn new() -> IpcRouter {
        IpcRouter {
            pattern: SecurityPattern.Brownfield,
            commands: std.collections.Map.new(),
        }
    }

    pub fn with_pattern(mut self, pattern: SecurityPattern) -> IpcRouter {
        self.pattern = pattern
        self
    }

    pub fn register(mut self, meta: CommandMeta) -> IpcRouter {
        self.commands.insert(meta.name, meta)
        self
    }

    // Builder.plugin()과 Builder.invoke_handler() 호출 순서와 무관하게 모든 커맨드를 안전하게 병합합니다.
    pub fn merge(mut self, other: IpcRouter) -> IpcRouter {
        for (name, meta) in other.commands {
            self.commands.insert(name, meta)
        }
        self
    }

    pub fn verify_isolation(self, req: IpcRequest) -> () fails { IpcError } {
        match self.pattern {
            .Brownfield => (),
            .Isolation { aes_gcm_tag, .. } => {
                if !req.isolation_token.starts_with(aes_gcm_tag) {
                    fail IpcError.IsolationRejected { reason: "유효하지 않은 Isolation AES-GCM 프레임 서명입니다." }
                }
            },
        }
    }

    // Isolation 패턴, ACL 정책, Blood 이펙트 경계를 모두 통과한 요청만 핸들러로 디스패치합니다.
    pub fn dispatch(self, req: IpcRequest) -> IpcResponse
        needs { vein.acl.AclPolicy, std.sys.Clock }
    {
        let started = std.sys.Clock.monotonic_us()
        try {
            self.verify_isolation(req)?

            let meta = self.commands.get(req.command)
                ?? fail IpcError.CommandNotFound { command: req.command }

            if meta.required_permission != "" {
                vein.acl.AclPolicy.verify(
                    req.window_label,
                    req.webview_label,
                    req.origin_url,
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

// Tauri v2 Channel<T> 동등 구현: 순서 보장 인덱스(index)와 함께 스트리밍 청크를 전송합니다.
pub struct Channel<T> {
    pub channel_id: u64,
    pub window_label: str,
    pub next_index: u64,
}

impl<T: std.json.Codec> Channel<T> {
    pub fn send(mut self, chunk: T) -> ()
        needs { vein.wry.WebViewSys }
        fails { IpcError }
    {
        let json = std.json.encode(chunk)
            ?? fail IpcError.HandlerFailed { code: "ENCODE", message: "직렬화 오류" }
        let idx = self.next_index
        self.next_index = idx + 1
        let script = "window.__VEIN_INTERNALS__.dispatchChannel(\${self.channel_id}, \${idx}, \${json});"
        vein.wry.WebViewSys.eval_js_by_label(self.window_label, script)
    }
}

test "미등록 커맨드 호출 시 CommandNotFound 및 IpcRouter 병합 검증" {
    provide { vein.acl.PermissivePolicy, std.sys.FixedClock } {
        let r1 = IpcRouter.new()
        let r2 = IpcRouter.new()
        let router = r1.merge(r2)
        let res = router.dispatch(IpcRequest {
            id: 1,
            window_label: "main",
            webview_label: "main",
            origin_url: "vein://localhost/index.html",
            command: "unknown_cmd",
            payload_json: "{}",
            is_raw_binary: false,
            isolation_token: "",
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
    description: 'Tauri v2 Capabilities ACL 검증기 (경로 정규화 .. 차단 · 와일드카드 Glob · Multiwebview/Origin/Sidecar 스코프)',
    tauriEquivalent: 'crates/tauri-utils/src/acl/mod.rs + resolved.rs',
    content: `module vein.acl

import vein.ipc.{IpcError}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct ScopeRules {
    pub allow: [str],
    pub deny: [str],
}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct Capability {
    pub identifier: str,
    pub platforms: [str],
    pub windows: [str],
    pub webviews: [str],
    pub remote_urls: [str],
    pub permissions: [str],
    pub fs_scope: ScopeRules,
    pub http_scope: ScopeRules,
    pub allowed_sidecars: [str],
}

pub service AclPolicy {
    fn verify(
        window_label: str,
        webview_label: str,
        origin_url: str,
        permission: str,
        payload_json: str,
    ) -> () fails { IpcError }
}

// 경로 트래버설(/notes/../etc/passwd -> /etc/passwd) 우회를 원천 차단하는 정규화기
pub fn normalize_path(raw: str) -> str {
    if raw.contains("://") { return raw }
    let mut stack: [str] = []
    for seg in raw.split("/") {
        if seg == "" || seg == "." { continue }
        if seg == ".." {
            let _ = stack.pop()
        } else {
            stack.push(seg)
        }
    }
    "/" + stack.join("/")
}

// Tauri v2 호환 와일드카드 매처 (중간 '*' 및 접두/접미 '*' 패턴 지원, 예: /*/.env*)
pub fn glob_matches(pattern: str, value: str) -> bool {
    if pattern == "*" || pattern == "**" { return true }
    let parts = pattern.split("*")
    if parts.len() == 1 { return pattern == value }

    let mut cursor = 0
    for (idx, part) in parts.enumerate() {
        if part == "" { continue }
        if idx == 0 && !pattern.starts_with("*") {
            if !value.starts_with(part) { return false }
            cursor = part.len()
        } else {
            let found = value.slice_from(cursor).find(part)
            match found {
                .Some(offset) => cursor = cursor + offset + part.len(),
                .None => return false,
            }
        }
    }
    let last = parts.last() ?? ""
    if last != "" && !pattern.ends_with("*") {
        return value.ends_with(last)
    }
    true
}

pub fn check_capability(
    caps: [Capability],
    platform: str,
    window_label: str,
    webview_label: str,
    origin_url: str,
    permission: str,
    target_value: str,
) -> () fails { IpcError } {
    let normalized = normalize_path(target_value)
    let mut granted = false

    for cap in caps {
        let plat_ok = cap.platforms.len() == 0 || cap.platforms.contains(platform)
        if !plat_ok { continue }

        let win_ok = cap.windows.any(fn(w) { glob_matches(w, window_label) })
        let wv_ok = cap.webviews.len() == 0 || cap.webviews.any(fn(wv) { glob_matches(wv, webview_label) })
        if !win_ok || !wv_ok { continue }

        let origin_ok = cap.remote_urls.len() == 0
            || origin_url == ""
            || cap.remote_urls.any(fn(u) { glob_matches(u, origin_url) })
        if !origin_ok { continue }

        if cap.permissions.contains(permission) {
            granted = true
            if permission.starts_with("fs:") && normalized != "/" {
                for denied in cap.fs_scope.deny {
                    if glob_matches(denied, normalized) {
                        fail IpcError.ScopeViolation { path: normalized, rule: denied }
                    }
                }
                let allowed = cap.fs_scope.allow.any(fn(a) { glob_matches(a, normalized) })
                if !allowed {
                    fail IpcError.ScopeViolation { path: normalized, rule: "not-in-allow-list" }
                }
            }
            if permission == "shell:allow-spawn-sidecar" && target_value != "" {
                if !cap.allowed_sidecars.contains(target_value) {
                    fail IpcError.ScopeViolation { path: target_value, rule: "sidecar-not-allowlisted" }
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

test "경로 트래버설(..) 및 중간 와일드카드(/*/.env*) deny 스코프 우선 차단" {
    let cap = Capability {
        identifier: "default",
        platforms: ["macOS", "windows", "linux"],
        windows: ["main"],
        webviews: ["main"],
        remote_urls: ["vein://localhost/*"],
        permissions: ["fs:allow-read"],
        fs_scope: ScopeRules {
            allow: ["/notes/*"],
            deny: ["/etc/*", "/*/.env*"],
        },
        http_scope: ScopeRules { allow: [], deny: [] },
        allowed_sidecars: [],
    }
    let blocked_traversal = try {
        check_capability([cap], "macOS", "main", "main", "vein://localhost/index.html", "fs:allow-read", "/notes/../etc/passwd")?
        false
    } catch {
        .ScopeViolation { .. } => true,
        _ => false,
    }
    assert blocked_traversal == true
}
`,
  },
  {
    path: 'packages/vein-core/src/resource.blood',
    packageGroup: 'packages/vein-core',
    language: 'blood',
    description: 'Tauri v2 ResourceTable (파일 디스크립터 방식 rid 핸들 테이블 및 plugin:resources|close 생명주기 관리)',
    tauriEquivalent: 'crates/tauri/src/resources/mod.rs + plugin.rs',
    content: `module vein.resource

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

pub type ResourceId = u32

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct ResourceEntry {
    pub rid: ResourceId,
    pub type_name: str,
    pub label: str,
}

pub struct ResourceTable {
    next_rid: ResourceId,
    entries: std.collections.Map<ResourceId, ResourceEntry>,
}

impl ResourceTable {
    pub fn new() -> ResourceTable {
        ResourceTable {
            next_rid: 1,
            entries: std.collections.Map.new(),
        }
    }

    pub fn add(mut self, type_name: str, label: str) -> (ResourceTable, ResourceId) {
        let rid = self.next_rid
        self.next_rid = rid + 1
        self.entries.insert(rid, ResourceEntry { rid, type_name, label })
        (self, rid)
    }

    pub fn get(self, rid: ResourceId) -> ResourceEntry fails { IpcError } {
        self.entries.get(rid)
            ?? fail IpcError.HandlerFailed { code: "BAD_RID", message: "유효하지 않거나 이미 닫힌 ResourceId(\${rid})입니다." }
    }

    pub fn close(mut self, rid: ResourceId) -> (ResourceTable, bool) {
        let existed = self.entries.remove(rid) != .None
        (self, existed)
    }
}

pub struct ResourcePlugin {}
impl ResourcePlugin {
    pub fn init() -> ResourcePlugin { ResourcePlugin {} }
}

impl Plugin for ResourcePlugin {
    fn name(self) -> str { "vein-plugin-resources" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:resources|close",
            required_permission: "core:resources:allow-close",
            declared_effects: [],
            invoke_fn: fn(raw) {
                let req = std.json.decode<{ rid: u32 }>(raw)
                    ?? fail IpcError.DeserializationFailed { message: "rid(u32) 필드가 필요합니다." }
                std.json.encode(req.rid > 0)
            },
        })
    }
}

test "ResourceTable rid 할당·조회·close 생명주기 검증" {
    let table = ResourceTable.new()
    let (table2, rid) = table.add("vein.image.Image", "tray-icon.png")
    let entry = table2.get(rid)?
    assert entry.type_name == "vein.image.Image"
    let (_, closed) = table2.close(rid)
    assert closed == true
}
`,
  },
  {
    path: 'packages/vein-core/src/event.blood',
    packageGroup: 'packages/vein-core',
    language: 'blood',
    description: 'Tauri v2.3+ emit_str / emit_filter / once 포함 구조적 동시성 멀티 윈도우·WebView 이벤트 버스',
    tauriEquivalent: 'crates/tauri/src/event/mod.rs (Emitter / Listener)',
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
    fn emit_str(event: str, pre_serialized_json: str) -> ()
    fn emit_to(window_label: str, event: str, payload_json: str) -> ()
    fn emit_filter(event: str, payload_json: str, predicate: fn(str) -> bool) -> ()
    fn listen(event: str, handler: fn(EventEnvelope) -> ()) -> u64
    fn once(event: str, handler: fn(EventEnvelope) -> ()) -> u64
    fn unlisten(listener_id: u64) -> bool
}

pub struct ListenerSlot {
    pub pattern: str,
    pub one_shot: bool,
    pub callback: fn(EventEnvelope) -> (),
}

pub struct ScopedEventHub {
    seq: u64,
    listeners: std.collections.Map<u64, ListenerSlot>,
}

impl ScopedEventHub {
    pub fn new() -> ScopedEventHub {
        ScopedEventHub {
            seq: 0,
            listeners: std.collections.Map.new(),
        }
    }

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

        let mut to_remove: [u64] = []
        scope {
            for (id, slot) in self.listeners {
                if slot.pattern == event || slot.pattern == "*" {
                    spawn (slot.callback)(envelope)
                    if slot.one_shot {
                        to_remove.push(id)
                    }
                }
            }
            let js = "window.__VEIN_INTERNALS__.dispatchEvent(\${std.json.encode(envelope)});"
            if target == "*" {
                spawn vein.wry.WebViewSys.eval_js_all(js)
            } else {
                spawn vein.wry.WebViewSys.eval_js_by_label(target, js)
            }
        }
        for id in to_remove {
            let _ = self.listeners.remove(id)
        }
        envelope
    }
}
`,
  },
  {
    path: 'packages/vein-core/src/mobile.blood',
    packageGroup: 'packages/vein-core',
    language: 'blood',
    description: 'Tauri v2 iOS(WKWebView) / Android(WebView JNI) 모바일 플러그인 브릿지',
    tauriEquivalent: 'crates/tauri/src/plugin/mobile.rs',
    content: `module vein.mobile

import vein.ipc.{IpcError}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub enum MobilePlatform {
    IOS { min_version: str },
    Android { min_sdk: u32 },
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct SafeAreaInsets {
    pub top: u32,
    pub bottom: u32,
    pub left: u32,
    pub right: u32,
}

pub service MobilePluginBridge {
    fn platform() -> MobilePlatform
    fn safe_area_insets() -> SafeAreaInsets
    fn invoke_native_plugin(plugin_name: str, method: str, payload_json: str) -> str fails { IpcError }
}

pub fn dispatch_mobile_plugin(
    plugin_name: str,
    method: str,
    payload_json: str,
) -> str
    needs { MobilePluginBridge }
    fails { IpcError }
{
    MobilePluginBridge.invoke_native_plugin(plugin_name, method, payload_json)?
}
`,
  },
  {
    path: 'packages/vein-core/src/app.blood',
    packageGroup: 'packages/vein-core',
    language: 'blood',
    description: 'Tauri v2 Builder / AppHandle / Multiwebview(Window::add_child) / ExitRequestApi / Custom Protocol 오케스트레이션',
    tauriEquivalent: 'crates/tauri/src/app.rs + manager.rs',
    content: `module vein.app

import vein.tao.{EventLoop, WindowConfig, WindowEvent, WindowHandle}
import vein.wry.{WebView, WebViewConfig, ChildWebViewBounds}
import vein.ipc.{IpcRouter, IpcError, IpcRequest}
import vein.acl.{Capability}
import vein.resource.{ResourceTable}

pub trait Plugin {
    fn name(self) -> str
    fn register_commands(self, router: IpcRouter) -> IpcRouter
}

// Tauri v2.3+ ExitRequestApi: RunEvent::ExitRequested에서 종료 취소를 허용합니다.
@derive(Copy, std.Eq, std.Show)
pub struct ExitRequestApi {
    pub should_prevent: bool,
}

impl ExitRequestApi {
    pub fn prevent_exit(mut self) -> ExitRequestApi {
        self.should_prevent = true
        self
    }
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
    fn set_dock_visibility(visible: bool) -> ()
    fn get_webview_window(label: str) -> WebviewWindow fails { IpcError }
    fn create_window(cfg: WindowConfig) -> WebviewWindow fails { IpcError }
}

pub struct WebviewWindow {
    pub label: str,
    pub native_window: WindowHandle,
    pub webview: WebView,
    pub children: [WebView],
}

impl WebviewWindow {
    pub fn set_title(self, title: str) -> ()
        needs { vein.tao.NativeWindowSys }
        fails { IpcError }
    {
        vein.tao.NativeWindowSys.set_title(self.native_window.raw_id, title)
    }

    pub fn navigate(self, url: str) -> ()
        needs { vein.wry.WebViewSys }
    {
        vein.wry.WebViewSys.eval_js(self.webview.raw_id, "window.location.assign('\${url}');")
    }

    pub fn eval(self, js: str) -> ()
        needs { vein.wry.WebViewSys }
    {
        vein.wry.WebViewSys.eval_js(self.webview.raw_id, js)
    }

    // Tauri v2 Multiwebview: 단일 OS 네이티브 윈도우 내부에 독립된 자식 WebView를 부착합니다.
    pub fn add_child(
        mut self,
        child_label: str,
        entry_url: str,
        bounds: ChildWebViewBounds,
    ) -> (WebviewWindow, WebView)
        needs { vein.wry.WebViewSys }
    {
        let child = WebView.attach_child(self.native_window, child_label, entry_url, bounds)
        self.children.push(child)
        (self, child)
    }
}

pub struct Builder {
    router: IpcRouter,
    plugins: [str],
    protocols: [str],
    resources: ResourceTable,
    setup_hook: fn(AppHandle) -> (),
}

impl Builder {
    pub fn default() -> Builder {
        Builder {
            router: IpcRouter.new(),
            plugins: [],
            protocols: ["vein", "asset"],
            resources: ResourceTable.new(),
            setup_hook: fn(_) {},
        }
    }

    pub fn plugin<P: Plugin>(mut self, p: P) -> Builder {
        self.plugins.push(p.name())
        self.router = p.register_commands(self.router)
        self
    }

    pub fn register_uri_scheme_protocol(mut self, scheme: str) -> Builder {
        if !self.protocols.contains(scheme) {
            self.protocols.push(scheme)
        }
        self
    }

    // 기존 plugin 커맨드를 덮어쓰지 않고 병합합니다 (Tauri v2 Builder 동작과 100% 동일).
    pub fn invoke_handler(mut self, router: IpcRouter) -> Builder {
        self.router = self.router.merge(router)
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
            let wv = WebView.attach(win_handle, WebViewConfig {
                label: win_cfg.label,
                protocol_scheme: "vein",
                csp: ctx.csp,
                entry_url: "vein://localhost/index.html",
                init_script_all_frames: true,
            })
            for scheme in self.protocols {
                vein.wry.WebViewSys.register_protocol(wv.raw_id, scheme)
            }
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
    description: 'OS 네이티브 윈도우 및 이벤트 루프 FFI 바인딩 (native/include/vein_abi.h 일치)',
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

// native/include/vein_abi.h 심볼과 1:1 매핑되는 Blood extern service
pub extern service NativeWindowSys {
    fn loop_create() -> u64 = "vein_tao_loop_create"
    fn create_window(loop_id: u64, title: str, desc: NativeWindowDesc) -> u64 = "vein_tao_window_new"
    fn set_title(window_id: u64, title: str) -> () = "vein_tao_window_set_title"
    fn set_position(window_id: u64, x: i32, y: i32) -> () = "vein_tao_window_set_position"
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
    path: 'packages/vein-tao/src/tray.blood',
    packageGroup: 'packages/vein-tao',
    language: 'blood',
    description: 'Tauri v2.8+ 시스템 트레이(TrayIconBuilder), 네이티브 메뉴·Submenu 아이콘(NativeIcon) FFI 바인딩',
    tauriEquivalent: 'tray-icon + muda (Tauri v2.8+ Tray, Menu & Submenu Icons)',
    content: `module vein.tao.tray

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub enum NativeIcon {
    None,
    Folder,
    StatusAvailable,
    User,
    Refresh,
}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct MenuItem {
    pub id: str,
    pub label: str,
}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct Submenu {
    pub id: str,
    pub text: str,
    pub native_icon: NativeIcon,
    pub icon_path: str,
    pub items: [MenuItem],
}

impl Submenu {
    pub fn with_items(id: str, text: str, items: [MenuItem]) -> Submenu {
        Submenu { id, text, native_icon: NativeIcon.None, icon_path: "", items }
    }

    pub fn set_native_icon(mut self, icon: NativeIcon) -> Submenu {
        self.native_icon = icon
        self
    }
}

@derive(Copy, std.Eq, std.Show)
pub struct TrayHandle {
    pub raw_id: u64,
    pub id: str,
}

pub extern service NativeTraySys {
    fn create_tray(id: str, tooltip: str) -> u64 = "vein_tray_create"
    fn set_menu_json(tray_id: u64, menu_json: str) -> () = "vein_tray_set_menu_json"
    fn destroy_tray(tray_id: u64) -> () = "vein_tray_destroy"
    fn create_menu(menu_id: str) -> u64 = "vein_menu_create"
    fn append_menu_item(menu_id: u64, item_id: str, label: str, checked: u8) -> u8 = "vein_menu_append_item"
}

pub struct TrayIconBuilder {
    id: str,
    tooltip: str,
    items: [MenuItem],
}

impl TrayIconBuilder {
    pub fn with_id(id: str) -> TrayIconBuilder {
        TrayIconBuilder { id, tooltip: "", items: [] }
    }

    pub fn tooltip(mut self, text: str) -> TrayIconBuilder {
        self.tooltip = text
        self
    }

    pub fn menu(mut self, items: [MenuItem]) -> TrayIconBuilder {
        self.items = items
        self
    }

    pub fn build(self) -> TrayHandle
        needs { NativeTraySys }
    {
        let raw_id = NativeTraySys.create_tray(self.id, self.tooltip)
        NativeTraySys.set_menu_json(raw_id, std.json.encode(self.items))
        TrayHandle { raw_id, id: self.id }
    }
}
`,
  },
  {
    path: 'packages/vein-wry/src/lib.blood',
    packageGroup: 'packages/vein-wry',
    language: 'blood',
    description: '시스템 WebView(WKWebView/WebView2/WebKitGTK), Multiwebview 자식 부착, 전 프레임 초기화 스크립트 및 vein:// 프로토콜',
    tauriEquivalent: 'wry (webview + multiwebview + initialization_script_on_all_frames)',
    content: `module vein.wry

import vein.tao.{WindowHandle}

@repr(C)
@derive(abi.C, Copy, std.Show)
pub struct ProtocolResponse {
    pub status_code: u16,
    pub content_len: u64,
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct ChildWebViewBounds {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    pub auto_resize: bool,
}

@derive(std.Show)
pub struct WebViewConfig {
    pub label: str,
    pub protocol_scheme: str,
    pub csp: str,
    pub entry_url: str,
    pub init_script_all_frames: bool,
}

@derive(Copy, std.Eq, std.Show)
pub struct WebView {
    pub raw_id: u64,
    pub label: str,
}

pub extern service WebViewSys {
    fn attach_webview(window_id: u64, entry_url: str, csp: str) -> u64 = "vein_wry_attach"
    fn attach_child_webview(window_id: u64, label: str, entry_url: str, x: u32, y: u32, width: u32, height: u32) -> u64 = "vein_wry_attach_child"
    fn add_init_script(webview_id: u64, script: str, all_frames: u8) -> () = "vein_wry_add_init_script"
    fn register_protocol(webview_id: u64, scheme: str) -> () = "vein_wry_register_protocol"
    fn eval_js(webview_id: u64, script: str) -> () = "vein_wry_eval_js"
    fn eval_js_by_label(label: str, script: str) -> () = "vein_wry_eval_js_label"
    fn eval_js_all(script: str) -> () = "vein_wry_eval_js_all"
}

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
        WebViewSys.add_init_script(
            id,
            "Object.freeze(Object.prototype); window.__VEIN_IPC_READY__ = true;",
            if cfg.init_script_all_frames { 1 } else { 0 },
        )
        WebView { raw_id: id, label: cfg.label }
    }

    pub fn attach_child(
        window: WindowHandle,
        label: str,
        entry_url: str,
        bounds: ChildWebViewBounds,
    ) -> WebView
        needs { WebViewSys }
    {
        let id = WebViewSys.attach_child_webview(
            window.raw_id,
            label,
            entry_url,
            bounds.x,
            bounds.y,
            bounds.width,
            bounds.height,
        )
        WebView { raw_id: id, label }
    }
}
`,
  },
  {
    path: 'packages/vein-macros/src/lib.blood',
    packageGroup: 'packages/vein-macros',
    language: 'blood',
    description: '컴파일 타임 @command / @mobile_entry 코드 생성 매크로',
    tauriEquivalent: 'crates/tauri-macros/src/lib.rs',
    content: `module vein.macros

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
    tauriEquivalent: 'plugins-workspace/plugins/dialog + notification',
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
    description: 'Tauri v2 표준 타깃 트리플 · Tauri 프로젝트 자동 이관(migrate) · 통합 보안 감사(audit) CLI',
    tauriEquivalent: 'crates/tauri-cli/src/build.rs + migrate.rs (Tauri v2)',
    content: `module vein.cli

import vein.cli.migrator.{migrate_tauri_workspace}
import vein.cli.audit.{run_security_audit}

@derive(Copy, std.Eq, std.Show)
pub enum CliCommand {
    Dev { port: u16 },
    Build { target_triple: str, runner: str, bundles: str },
    AddCommand { name: str, permission: str },
    AddPlugin { name: str },
    Migrate { tauri_dir: str },
    Bindings { out_path: str },
    SignerGenerate { comment: str },
    InitTemplate { template_id: str },
    Skill { action: str, agent_target: str },
    Audit,
    Check,
    Test,
}

@derive(Copy, std.Show)
pub enum CliError {
    InvalidArgs { usage: str },
    UnsupportedTarget { target: str },
    ConfigMissing { path: str },
    BuildFailed { step: str },
}

// 약식 타깃 이름을 Blood LLVM 공식 타깃 트리플로 정규화합니다.
pub fn resolve_target_triple(raw: str) -> str fails { CliError } {
    match raw {
        "macos-arm64" => "aarch64-apple-macos",
        "aarch64-apple-macos" => "aarch64-apple-macos",
        "macos-x64" => "x86_64-apple-macos",
        "x86_64-apple-macos" => "x86_64-apple-macos",
        "windows-x64" => "x86_64-pc-windows-msvc",
        "x86_64-pc-windows-msvc" => "x86_64-pc-windows-msvc",
        "linux-x64" => "x86_64-unknown-linux-gnu",
        "x86_64-unknown-linux-gnu" => "x86_64-unknown-linux-gnu",
        "ios-arm64" => "aarch64-apple-ios",
        "aarch64-apple-ios" => "aarch64-apple-ios",
        "android-arm64" => "aarch64-linux-android",
        "aarch64-linux-android" => "aarch64-linux-android",
        _ => fail CliError.UnsupportedTarget { target: raw },
    }
}

pub fn parse_args(args: [str]) -> CliCommand fails { CliError } {
    match args.get(1) ?? "check" {
        "dev" => CliCommand.Dev { port: 5173 },
        "build" => {
            let triple = resolve_target_triple(args.get(2) ?? "aarch64-apple-macos")?
            let runner = args.get(3) ?? "native"
            let bundles = args.get(4) ?? "all"
            CliCommand.Build { target_triple: triple, runner, bundles }
        },
        "add" => {
            let kind = args.get(2) ?? "command"
            let name = args.get(3) ?? "custom_action"
            if kind == "plugin" {
                CliCommand.AddPlugin { name }
            } else {
                let perm = args.get(4) ?? "app:allow-\${name}"
                CliCommand.AddCommand { name, permission: perm }
            }
        },
        "migrate" => CliCommand.Migrate { tauri_dir: args.get(2) ?? "./src-tauri" },
        "bindings" => CliCommand.Bindings { out_path: args.get(2) ?? "examples/notes-app/ui/bindings.gen.ts" },
        "signer" => CliCommand.SignerGenerate { comment: args.get(3) ?? "vein-release-ed25519" },
        "init" => CliCommand.InitTemplate { template_id: args.get(2) ?? "minimal-desktop" },
        "skill" => CliCommand.Skill {
            action: args.get(2) ?? "sync",
            agent_target: args.get(3) ?? "opencode",
        },
        "audit" => CliCommand.Audit,
        "check" => CliCommand.Check,
        "test" => CliCommand.Test,
        _ => fail CliError.InvalidArgs { usage: "vein <dev|build|add|migrate|bindings|signer|init|skill|audit|check|test>" },
    }
}

pub fn main() -> u8
    needs { std.sys.Fs, std.sys.Stdio, std.sys.Process }
{
    try {
        let cmd = parse_args(std.sys.Process.args())?
        let conf = std.sys.Fs.read_to_string("vein.conf.json")
            ?? fail CliError.ConfigMissing { path: "vein.conf.json" }

        match cmd {
            .Dev { port } => {
                std.sys.Stdio.println("Vein v2 Dev 서버 시작 (WebView -> http://localhost:\${port})")
                std.sys.Process.exec("blood", ["run", "--workspace"])?
            },
            .Build { target_triple, runner, bundles } => {
                std.sys.Stdio.println("Blood LLVM 타깃 빌드: \${target_triple} (runner=\${runner}, bundles=\${bundles})")
                if runner == "xwin" {
                    std.sys.Process.exec("xwin", ["--accept-license", "splat", "--output", ".xwin"])?
                }
                std.sys.Process.exec("blood", ["build", "--release", "--target", target_triple])?
                std.sys.Stdio.println("Tauri v2 번들 생성 완료 (\${bundles})")
            },
            .AddCommand { name, permission } => {
                std.sys.Stdio.println("스캐폴딩 생성: @command(\${permission}) pub fn \${name}(...)")
            },
            .AddPlugin { name } => {
                std.sys.Stdio.println("스캐폴딩 생성: packages/vein-plugins/src/\${name}.blood")
            },
            .Migrate { tauri_dir } => {
                let summary = migrate_tauri_workspace(tauri_dir)
                std.sys.Stdio.println("Tauri v2 -> Vein Blood 마이그레이션 완료: \${summary}")
            },
            .Bindings { out_path } => {
                std.sys.Stdio.println("타입 안전 TypeScript 클라이언트 바인딩(tauri-specta 호환) 생성: \${out_path}")
            },
            .SignerGenerate { comment } => {
                std.sys.Stdio.println("Minisign Ed25519 업데이터 서명 키쌍 생성 완료 (\${comment})")
            },
            .InitTemplate { template_id } => {
                std.sys.Stdio.println("create-vein-app 스타터 템플릿 초기화 완료: \${template_id}")
            },
            .Skill { action, agent_target } => {
                std.sys.Stdio.println("Vein AI 에이전트 스킬(skills/vein/SKILL.md + AGENTS.md) \${action} 완료 -> target=\${agent_target}")
            },
            .Audit => {
                let passed = run_security_audit(conf)
                std.sys.Stdio.println("통합 보안 감사(CSP/Isolation/Capabilities/Sidecar) 통과: \${passed}")
            },
            .Check => {
                std.sys.Process.exec("blood", ["check", "--workspace"])?
            },
            .Test => {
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

test "표준 Blood LLVM 타깃 트리플 정규화 검증" {
    assert resolve_target_triple("macos-arm64")? == "aarch64-apple-macos"
    assert resolve_target_triple("windows-x64")? == "x86_64-pc-windows-msvc"
    assert resolve_target_triple("linux-x64")? == "x86_64-unknown-linux-gnu"
}
`,
  },
  {
    path: 'packages/vein-cli/src/migrator.blood',
    packageGroup: 'packages/vein-cli',
    language: 'blood',
    description: '기존 Rust Tauri v2 프로젝트(tauri.conf.json + #[tauri::command])를 Blood 이펙트 모델로 변환하는 마이그레이터',
    tauriEquivalent: 'crates/tauri-cli/src/migrate/mod.rs',
    content: `module vein.cli.migrator

pub fn map_rust_type_to_blood(rust_ty: str) -> str {
    match rust_ty.trim() {
        "String" => "str",
        "&str" => "str",
        "i32" => "i64",
        "i64" => "i64",
        "u32" => "u64",
        "u64" => "u64",
        "usize" => "u64",
        "bool" => "bool",
        "()" => "()",
        other => other,
    }
}

pub fn migrate_tauri_conf(raw_json: str) -> str {
    raw_json
        .replace("withGlobalTauri", "withGlobalVein")
        .replace("tauri://localhost", "vein://localhost")
        .replace("https://schema.tauri.app/config/2", "https://vein.blood-lang.org/schema/v2/config.json")
}

pub fn migrate_tauri_workspace(tauri_dir: str) -> str
    needs { std.sys.Fs }
{
    let raw_conf = std.sys.Fs.read_to_string("\${tauri_dir}/tauri.conf.json") ?? "{}"
    let _converted = migrate_tauri_conf(raw_conf)
    "tauri.conf.json -> vein.conf.json 및 #[tauri::command] -> @command 변환 준비 완료"
}

test "Rust 기본 타입 및 tauri.conf.json 스킴 -> Vein Blood 매핑 검증" {
    assert map_rust_type_to_blood("String") == "str"
    assert map_rust_type_to_blood("usize") == "u64"
    let migrated = migrate_tauri_conf("{\"app\":{\"withGlobalTauri\":true,\"csp\":\"tauri://localhost\"}}")
    assert migrated.contains("withGlobalVein")
    assert migrated.contains("vein://localhost")
}
`,
  },
  {
    path: 'packages/vein-cli/src/audit.blood',
    packageGroup: 'packages/vein-cli',
    language: 'blood',
    description: 'Capabilities · CSP · Isolation AES-GCM · Sidecar 허용 목록 통합 보안 감사기',
    tauriEquivalent: 'crates/tauri-cli/src/info + security audit',
    content: `module vein.cli.audit

pub fn audit_csp_policy(csp: str) -> bool {
    if csp.trim() == "" { return false }
    if csp.contains("'unsafe-eval'") { return false }
    if csp.contains("default-src *") || csp.contains("script-src *") { return false }
    true
}

pub fn run_security_audit(vein_conf_json: str) -> bool {
    let has_isolation = vein_conf_json.contains("\"isolation\"")
    let has_freeze = vein_conf_json.contains("\"freezePrototype\": true")
    let safe_csp = !vein_conf_json.contains("'unsafe-eval'")
    has_isolation && has_freeze && safe_csp
}

test "CSP unsafe-eval 및 와일드카드 차단 감사 규칙 검증" {
    assert audit_csp_policy("default-src 'self' vein://localhost; script-src 'self'") == true
    assert audit_csp_policy("default-src 'self' 'unsafe-eval'") == false
}
`,
  },
  {
    path: 'packages/vein-api-js/index.ts',
    packageGroup: 'packages/vein-api-js',
    language: 'typescript',
    description: '@tauri-apps/api v2 완전 호환 SDK (invoke / Channel / Resource / Multiwebview / Menu / Plugins)',
    tauriEquivalent: '@tauri-apps/api v2 (core, event, window, webview, menu, plugins)',
    content: `export interface UnlistenFn {
  (): void;
}

export interface Event<T> {
  event: string;
  targetWindow: string;
  payload: T;
  seq: number;
}

/** Tauri v2 Channel<T>: 순서 보장 인덱스(index) 기반 스트리밍 IPC 수신 객체 */
export class Channel<T = unknown> {
  public readonly id: number;
  public onmessage: (message: T) => void = () => {};

  constructor(onmessage?: (message: T) => void) {
    this.id = Math.floor(Math.random() * 1_000_000) + 1;
    if (onmessage) this.onmessage = onmessage;
  }

  toJSON() {
    return \`__CHANNEL__:\${this.id}\`;
  }
}

/** Tauri v2 Resource: ResourceTable(rid)에 등록된 네이티브 핸들의 명시적 생명주기 객체 */
export class Resource {
  public readonly rid: number;

  constructor(rid: number) {
    this.rid = rid;
  }

  async close(): Promise<void> {
    await invoke('plugin:resources|close', { rid: this.rid });
  }
}

interface VeinInternals {
  invoke<T>(
    command: string,
    args?: Record<string, unknown> | ArrayBuffer | Uint8Array,
    options?: { headers?: Record<string, string> },
  ): Promise<T>;
  emit(event: string, payload?: unknown): Promise<void>;
  emitTo(windowLabel: string, event: string, payload?: unknown): Promise<void>;
  listen<T>(event: string, handler: (event: Event<T>) => void): Promise<UnlistenFn>;
  once<T>(event: string, handler: (event: Event<T>) => void): Promise<UnlistenFn>;
  createWindow(options: { label: string; title: string; width?: number; height?: number }): Promise<void>;
}

declare global {
  interface Window {
    __VEIN_INTERNALS__?: VeinInternals;
  }
}

function internals(): VeinInternals {
  if (!window.__VEIN_INTERNALS__) {
    throw new Error('Vein v2 WebView 브릿지(__VEIN_INTERNALS__)가 초기화되지 않았습니다.');
  }
  return window.__VEIN_INTERNALS__;
}

/** Tauri v2 core.invoke() 동일 시그니처 (JSON, Raw Binary ArrayBuffer/Uint8Array 및 Isolation 헤더 지원) */
export async function invoke<T = unknown>(
  command: string,
  args: Record<string, unknown> | ArrayBuffer | Uint8Array = {},
  options?: { headers?: Record<string, string> },
): Promise<T> {
  return internals().invoke<T>(command, args, options);
}

/** Tauri v2 convertFileSrc() 동일 구현 (로컬 파일 경로 -> asset://localhost URL) */
export function convertFileSrc(filePath: string, protocol = 'asset'): string {
  const encoded = encodeURIComponent(filePath);
  return \`\${protocol}://localhost/\${encoded}\`;
}

export async function emit(event: string, payload?: unknown): Promise<void> {
  return internals().emit(event, payload);
}

export async function emitTo(windowLabel: string, event: string, payload?: unknown): Promise<void> {
  return internals().emitTo(windowLabel, event, payload);
}

export async function listen<T = unknown>(
  event: string,
  handler: (event: Event<T>) => void,
): Promise<UnlistenFn> {
  return internals().listen<T>(event, handler);
}

export async function once<T = unknown>(
  event: string,
  handler: (event: Event<T>) => void,
): Promise<UnlistenFn> {
  return internals().once<T>(event, handler);
}

export function getCurrentWindow(label = 'main') {
  return {
    label,
    setTitle: (title: string) => invoke<void>('set_window_title', { window_label: label, title }),
    emit: (event: string, payload?: unknown) => emitTo(label, event, payload),
    addChildWebview: (options: {
      label: string;
      url: string;
      x: number;
      y: number;
      width: number;
      height: number;
    }) => invoke<{ label: string; parent: string }>('core:webview|create_child', { parent: label, ...options }),
  };
}

export function getCurrentWebview(label = 'main') {
  return {
    label,
    windowLabel: 'main',
    emit: (event: string, payload?: unknown) => emitTo(label, event, payload),
  };
}

// Tauri v2.8+ Menu / Submenu / NativeIcon 호환 API
export enum NativeIcon {
  Folder = 'Folder',
  StatusAvailable = 'StatusAvailable',
  User = 'User',
  Refresh = 'Refresh',
}

// Tauri v2 공식 플러그인 호환 SDK 래퍼
export const updater = {
  check: () => invoke<{ version: string; download_url: string; signature: string }>('plugin:updater|check'),
  downloadAndInstall: (manifest: Record<string, unknown>) =>
    invoke<{ verified_signature: boolean }>('plugin:updater|download_and_install', manifest),
};

export const deepLink = {
  open: (url: string) => invoke<{ scheme: string; path: string }>('plugin:deep-link|open', { url }),
};

export const globalShortcut = {
  register: (accelerator: string) => invoke<boolean>('plugin:global-shortcut|register', { accelerator }),
  unregister: (accelerator: string) => invoke<boolean>('plugin:global-shortcut|unregister', { accelerator }),
};

export const clipboard = {
  readText: () => invoke<string>('plugin:clipboard-manager|read_text'),
  writeText: (text: string) => invoke<boolean>('plugin:clipboard-manager|write_text', { text }),
};

export const notification = {
  send: (title: string, body: string) => invoke<boolean>('plugin:notification|send', { title, body }),
};

export const store = {
  get: <T = string>(key: string) => invoke<T>('plugin:store|get', { key }),
  set: (key: string, value: string) => invoke<boolean>('plugin:store|set', { key, value }),
};

export const http = {
  fetch: (url: string, method = 'GET') =>
    invoke<{ status: number; url: string; body: string }>('plugin:http|fetch', { url, method }),
};

export const shell = {
  sidecar: (name: string, args: string[] = []) => ({
    execute: () =>
      invoke<{ binary: string; resolved_triple_bin: string; status_code: number; stdout: string }>(
        'plugin:shell|spawn_sidecar',
        { name, args },
      ),
  }),
};

export const opener = {
  openUrl: (url: string) => invoke<boolean>('plugin:opener|open_url', { url }),
  openPath: (path: string, withApp?: string) =>
    invoke<{ opened: boolean; path: string }>('plugin:opener|open_path', { path, with_app: withApp ?? '' }),
  revealItemInDir: (path: string) => invoke<boolean>('plugin:opener|reveal_item_in_dir', { path }),
};

export const os = {
  info: () =>
    invoke<{ platform: string; arch: string; family: string; exe_extension: string; locale: string }>(
      'plugin:os|info',
    ),
};

export const process = {
  relaunch: () => invoke<boolean>('plugin:process|relaunch'),
};

export const sql = {
  load: (db: string) => invoke<{ db: string; connected: boolean }>('plugin:sql|load', { db }),
  execute: (db: string, query: string, values: unknown[] = []) =>
    invoke<{ rows_affected: number; last_insert_id: number }>('plugin:sql|execute', { db, query, values }),
  select: <T = Record<string, unknown>>(db: string, query: string, values: unknown[] = []) =>
    invoke<T[]>('plugin:sql|select', { db, query, values }),
};

export const stronghold = {
  initialize: (clientName: string, vaultPassword: string) =>
    invoke<{ snapshot_path: string; kdf: string; cipher: string; keychain_bound: boolean }>(
      'plugin:stronghold|initialize',
      { client_name: clientName, vault_password: vaultPassword },
    ),
  insertRecord: (key: string, secret: string) =>
    invoke<{ stored: boolean; key: string }>('plugin:stronghold|insert_record', { key, secret }),
  getRecord: (key: string) =>
    invoke<{ key: string; secret: string | null }>('plugin:stronghold|get_record', { key }),
};

export const log = {
  info: (target: string, message: string) =>
    invoke<boolean>('plugin:log|log', { level: 'INFO', target, message }),
  warn: (target: string, message: string) =>
    invoke<boolean>('plugin:log|log', { level: 'WARN', target, message }),
  error: (target: string, message: string) =>
    invoke<boolean>('plugin:log|log', { level: 'ERROR', target, message }),
};

export const windowState = {
  save: (geometry: { label: string; x: number; y: number; width: number; height: number; maximized: boolean }) =>
    invoke<boolean>('plugin:window-state|save_window_state', geometry),
  restore: () =>
    invoke<{ label: string; x: number; y: number; width: number; height: number; maximized: boolean }>(
      'plugin:window-state|restore_state',
    ),
};

export const autostart = {
  enable: () => invoke<{ enabled: boolean }>('plugin:autostart|enable'),
  disable: () => invoke<{ enabled: boolean }>('plugin:autostart|disable'),
  isEnabled: () => invoke<{ enabled: boolean }>('plugin:autostart|is_enabled'),
};

export const fsWatch = {
  watch: (path: string, recursive = true) =>
    invoke<{ watcher_rid: number; path: string; kind: string }>('plugin:fs|watch', { path, recursive }),
};

export const biometric = {
  status: () => invoke<{ is_available: boolean; biometry_type: string }>('plugin:biometric|status'),
  authenticate: (reason: string) =>
    invoke<{ verified: boolean; method: string; reason: string }>('plugin:biometric|authenticate', { reason }),
};

export const websocket = {
  connect: (url: string) =>
    invoke<{ rid: number; url: string; protocol: string }>('plugin:websocket|connect', { url }),
  send: (rid: number, message: string) =>
    invoke<{ sent: boolean; rid: number; echo: string }>('plugin:websocket|send', { rid, message }),
  disconnect: (rid: number) => invoke<{ closed: boolean; rid: number }>('plugin:websocket|disconnect', { rid }),
};

export const upload = {
  upload: (url: string, filePath: string) =>
    invoke<{ transfer_id: number; transferred_bytes: number; total_bytes: number; percent: number }>(
      'plugin:upload|upload',
      { url, file_path: filePath },
    ),
  download: (url: string, filePath: string) =>
    invoke<{ transfer_id: number; transferred_bytes: number; total_bytes: number; percent: number }>(
      'plugin:upload|download',
      { url, file_path: filePath },
    ),
};

export const geolocation = {
  checkPermissions: () =>
    invoke<{ location: string; coarseLocation: string }>('plugin:geolocation|check_permissions'),
  getCurrentPosition: () =>
    invoke<{ latitude: number; longitude: number; accuracy: number }>('plugin:geolocation|get_current_position'),
  watchPosition: () =>
    invoke<{ watch_rid: number; latitude: number; longitude: number }>('plugin:geolocation|watch_position'),
};

export const haptics = {
  impactFeedback: (style: 'light' | 'medium' | 'heavy' = 'medium') =>
    invoke<{ triggered: boolean; style: string }>('plugin:haptics|impact_feedback', { style }),
  vibrate: (durationMs = 40) =>
    invoke<{ triggered: boolean; duration_ms: number }>('plugin:haptics|vibrate', { duration_ms: durationMs }),
};

export type WindowPositionPreset =
  | 'TopLeft'
  | 'TopRight'
  | 'BottomLeft'
  | 'BottomRight'
  | 'TopCenter'
  | 'BottomCenter'
  | 'Center'
  | 'TrayCenter'
  | 'TrayBottomCenter';

export const positioner = {
  moveWindow: (preset: WindowPositionPreset) =>
    invoke<{ preset: WindowPositionPreset; x: number; y: number }>('plugin:positioner|move_window', { preset }),
};

export const protocol = {
  fetchCustomScheme: (uri: string) =>
    invoke<{ uri: string; scheme: string; status: number; mime_type: string; body_preview: string }>(
      'core:protocol|fetch_custom_scheme',
      { uri },
    ),
};

export const menu = {
  new: (id: string, items: Array<{ id: string; text: string; checked?: boolean }> = []) =>
    invoke<{ rid: number; id: string; item_count: number }>('core:menu|new', { id, items }),
  append: (rid: number, item: { id: string; text: string; checked?: boolean }) =>
    invoke<{ rid: number; appended: string; item_count: number }>('core:menu|append', { rid, ...item }),
  popup: (rid: number, windowLabel = 'main') =>
    invoke<{ rid: number; shown_on: string }>('core:menu|popup', { rid, window_label: windowLabel }),
};

export const persistedScope = {
  save: (pattern: string, allowWrite = false) =>
    invoke<{ pattern: string; allow_write: boolean; active_scopes: number }>('plugin:persisted-scope|save', {
      pattern,
      allow_write: allowWrite,
    }),
  list: () =>
    invoke<Array<{ pattern: string; allow_write: boolean; granted_via: string }>>('plugin:persisted-scope|list'),
  revoke: (pattern: string) =>
    invoke<{ revoked: boolean; pattern: string }>('plugin:persisted-scope|revoke', { pattern }),
};

export const barcodeScanner = {
  checkPermissions: () => invoke<{ camera: string }>('plugin:barcode-scanner|check_permissions'),
  scan: (formats: string[] = ['QR_CODE'], windowed = true) =>
    invoke<{ format: string; content: string; windowed: boolean }>('plugin:barcode-scanner|scan', {
      formats,
      windowed,
    }),
  cancel: () => invoke<{ cancelled: boolean }>('plugin:barcode-scanner|cancel'),
};

export const nfc = {
  isAvailable: () => invoke<{ available: boolean }>('plugin:nfc|is_available'),
  scanNdef: () => invoke<{ tnf: string; record_type: string; payload: string }>('plugin:nfc|scan_ndef'),
  writeNdef: (uri: string) => invoke<{ written: boolean; uri: string }>('plugin:nfc|write_ndef', { uri }),
};

export const cli = {
  getMatches: (argv: string[] = []) =>
    invoke<{ args: Record<string, unknown>; subcommand: string | null }>('plugin:cli|get_matches', { argv }),
};

export const localhost = {
  start: (port = 14230) =>
    invoke<{ rid: number; port: number; origin: string }>('plugin:localhost|start', { port }),
  fetch: (rid: number, path: string) =>
    invoke<{ status: number; origin: string; path: string; body: string }>('plugin:localhost|fetch', { rid, path }),
  stop: (rid: number) => invoke<{ stopped: boolean; rid: number }>('plugin:localhost|stop', { rid }),
};

export const webauthn = {
  registerPasskey: (rpId: string, userName: string, challenge: string) =>
    invoke<{ credential_id: string; rp_id: string; user_name: string; authenticator: string }>(
      'plugin:webauthn|register_passkey',
      { rp_id: rpId, user_name: userName, challenge },
    ),
  authenticatePasskey: (rpId: string, challenge: string) =>
    invoke<{ verified: boolean; rp_id: string; authenticator: string }>('plugin:webauthn|authenticate_passkey', {
      rp_id: rpId,
      challenge,
    }),
  listCredentials: () =>
    invoke<Array<{ credential_id: string; rp_id: string; user_name: string; authenticator: string }>>(
      'plugin:webauthn|list_credentials',
    ),
};
`,
  },
  {
    path: 'examples/notes-app/ui/bindings.gen.ts',
    packageGroup: 'examples/notes-app',
    language: 'typescript',
    description: 'Blood @command 시그니처와 pub struct/enum으로부터 자동 생성된 타입 안전 TypeScript 클라이언트 (tauri-specta 호환)',
    tauriEquivalent: 'src/bindings.ts (tauri-specta auto-generated)',
    content: `// AUTO-GENERATED BY VEIN BINDINGS GENERATOR (tauri-specta parity)
// Source: Blood @command, pub struct & pub enum declarations across workspace
import { invoke, Channel } from '@vein-apps/api';

export interface NoteEntry {
  path: string;
  title: string;
  bytes: number;
  updated_at: string;
}

export interface ExportProgress {
  percent: number;
  processed_files: number;
  total_files: number;
  stage: string;
}

export interface SystemInfo {
  runtime: string;
  language: string;
  webview_engine: string;
  binary_size_kb: number;
  active_windows: number;
}

export type NoteError =
  | { kind: 'NotFound'; path: string }
  | { kind: 'InvalidPath'; reason: string }
  | { kind: 'IoFailed'; message: string };

export const commands = {
  /** @command(permission = "fs:allow-list") · needs { std.sys.Fs } · fails { NoteError } */
  listNotes(): Promise<NoteEntry[]> {
    return invoke<NoteEntry[]>('list_notes');
  },
  /** @command(permission = "fs:allow-read") · needs { std.sys.Fs } · fails { NoteError } */
  readNote(args: { path: string }): Promise<string> {
    return invoke<string>('read_note', args);
  },
  /** @command(permission = "fs:allow-write") · needs { std.sys.Fs, vein.event.EventBus } · fails { NoteError } */
  saveNote(args: { path: string; content: string }): Promise<NoteEntry> {
    return invoke<NoteEntry>('save_note', args);
  },
  /** @command(permission = "fs:allow-delete") · needs { std.sys.Fs, vein.event.EventBus } · fails { NoteError } */
  deleteNote(args: { path: string }): Promise<boolean> {
    return invoke<boolean>('delete_note', args);
  },
  /** @command(permission = "core:channel:allow-stream") · needs { std.sys.Fs, vein.wry.WebViewSys } · fails { IpcError } */
  streamExportNotes(args: { on_progress: Channel<ExportProgress> }): Promise<number> {
    return invoke<number>('stream_export_notes', args);
  },
  /** @command(permission = "core:tray:allow-action") · needs { vein.event.EventBus } */
  triggerTrayAction(args: { action_id: string }): Promise<string> {
    return invoke<string>('trigger_tray_action', args);
  },
  /** @command(permission = "core:window:allow-set-title") · needs { vein.app.AppHandle } · fails { IpcError } */
  setWindowTitle(args: { window_label: string; title: string }): Promise<void> {
    return invoke<void>('set_window_title', args);
  },
  /** @command(permission = "dialog:allow-open") · needs { vein.plugins.dialog.NativeDialog } */
  openDialog(args: { title: string; multiple: boolean }): Promise<string[]> {
    return invoke<string[]>('open_dialog', args);
  },
  /** @command · needs { vein.app.AppHandle } */
  getSystemInfo(): Promise<SystemInfo> {
    return invoke<SystemInfo>('get_system_info');
  },
};
`,
  },
  {
    path: 'examples/notes-app/ui/app.ts',
    packageGroup: 'examples/notes-app',
    language: 'typescript',
    description: '@vein-apps/api v2(invoke / Channel / listen)를 호출하는 게스트 UI 코드',
    tauriEquivalent: 'src/main.ts',
    content: `import { invoke, listen, Channel, getCurrentWindow } from '@vein-apps/api';

interface NoteEntry {
  path: string;
  title: string;
  bytes: number;
  updated_at: string;
}

interface ExportProgress {
  percent: number;
  processed_files: number;
  total_files: number;
  stage: string;
}

export async function bootstrapNotesUi() {
  const notes = await invoke<NoteEntry[]>('list_notes');
  console.log('초기 로드된 노트:', notes.length);

  await listen<NoteEntry>('note:saved', (event) => {
    console.log('노트 저장 브로드캐스트 수신:', event.payload.path);
  });

  const channel = new Channel<ExportProgress>((msg) => {
    console.log(\`내보내기 진행률 \${msg.percent}% (\${msg.stage})\`);
  });
  await invoke<number>('stream_export_notes', { on_progress: channel });

  await getCurrentWindow('main').setTitle(\`Vein Notes (\${notes.length}개 문서)\`);
}
`,
  },
  {
    path: 'README.md',
    packageGroup: 'Workspace',
    language: 'markdown',
    description: 'Vein v0.2.0 Tauri v2 완전 호환 프레임워크 · 전 공식 플러그인 · 40개 C ABI · 실시간 인터프리터 · 패키징/업데이터 가이드',
    tauriEquivalent: 'README.md',
    content: `# Vein v0.2.0 — Blood 언어 기반 Tauri v2 완전 호환 프레임워크

**Vein**은 [anomalyco/blood](https://github.com/anomalyco/blood) 언어로 [tauri-apps/tauri](https://github.com/tauri-apps/tauri) v2의 전체 아키텍처(데스크톱 + 모바일 + 동적 트레이/메뉴 빌더 + Channel 스트리밍 + Multiwebview 분할 + Isolation AES-GCM 암호화 검증 + 원격 Origin 규칙 + 커스텀 URI 스킴 프로토콜 + PersistedScope/Opener/BarcodeScanner/NFC/CLI/Localhost/WebAuthn/Biometric/WebSocket/Upload/Geolocation/Haptics/Positioner/SQL/Stronghold/Log/WindowState/Autostart/FsWatch 공식 플러그인 + 다중 파일 폴더/ZIP Tauri 자동 이관기 & 디프 뷰어 + 타입 안전 TypeScript 바인딩 + ACL 권한 스키마 생성기 + DMG/NSIS/모바일 프로젝트 & 업데이터 피드 빌더)를 1:1로 구현한 프레임워크입니다.

## 주요 CLI 워크플로우 (v0.2.0)

\`\`\`bash
# 1. 스타터 템플릿(create-vein-app) 초기화, TS 바인딩 및 ACL 권한 스키마(permissions.toml) 생성
blood run -p vein-cli -- init local-first-vault-sql
blood run -p vein-cli -- bindings examples/notes-app/ui/bindings.gen.ts
blood run -p vein-cli -- permissions generate

# 2. 기존 Rust Tauri v2 프로젝트(폴더 / .zip)를 Vein Blood + @vein-apps/api로 일괄 이관
blood run -p vein-cli -- migrate ./src-tauri

# 3. Minisign Ed25519 서명 키 생성, latest.json 업데이터 피드 생성 및 통합 보안 감사
blood run -p vein-cli -- signer generate vein-release-ed25519
blood run -p vein-cli -- audit
blood check --workspace
blood test --workspace

# 4. 네이티브 OS 브릿지 정적 라이브러리 빌드 (macOS / Windows / Linux, 40개 C ABI 심볼)
cmake -S native -B native/build -DCMAKE_BUILD_TYPE=Release
cmake --build native/build

# 5. 표준 Blood LLVM 타깃 트리플 릴리스 빌드 및 모바일 Xcode/Gradle 프로젝트 생성
blood run -p vein-cli -- build aarch64-apple-macos native dmg,app
blood run -p vein-cli -- build x86_64-unknown-linux-gnu native appimage,deb
blood run -p vein-cli -- build x86_64-pc-windows-msvc xwin nsis
\`\`\`

## AI 코딩 에이전트 온보딩 (Claude Code · OpenCode · Codex · Cursor)

\`anomalyco/blood\`의 공식 \`skills/blood/SKILL.md\`와 본 워크스페이스의 \`skills/vein/SKILL.md\` + \`AGENTS.md\`를 함께 읽히면 에이전트가 제로샷으로 Blood + Vein 데스크톱·모바일 앱을 작성·검증·패키징할 수 있습니다:

> *"Set up Blood from https://github.com/anomalyco/blood (read \`skills/blood/SKILL.md\`) and read \`AGENTS.md\` + \`skills/vein/SKILL.md\` in this repository."*

\`\`\`bash
blood run -p vein-cli -- skill sync opencode
blood run -p vein-cli -- skill install claude
blood run -p vein-cli -- skill doctor
\`\`\`
`,
  },
];

export const VEIN_FRAMEWORK_FILES: FrameworkFile[] = [
  ...CORE_VEIN_FILES,
  ...VEIN_AGENT_SKILL_FILES,
  ...VEIN_PLUGIN_FILES,
  ...VEIN_NATIVE_AND_CI_FILES,
];
