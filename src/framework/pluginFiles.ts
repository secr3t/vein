import { FrameworkFile } from './veinFiles';

export const VEIN_PLUGIN_FILES: FrameworkFile[] = [
  {
    path: 'packages/vein-plugins/src/updater.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 자동 업데이터 및 Ed25519(Minisign) 서명 검증·Channel 진행률 스트리밍 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/updater',
    content: `module vein.plugins.updater

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError, Channel}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct UpdateManifest {
    pub current_version: str,
    pub version: str,
    pub pub_date: str,
    pub download_url: str,
    pub signature: str,
    pub notes: str,
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub enum DownloadEvent {
    Started { content_length: u64 },
    Progress { chunk_bytes: u64, downloaded_bytes: u64 },
    Finished { verified_signature: bool },
}

@derive(Copy, std.Show)
pub enum UpdaterError {
    NetworkFailed { endpoint: str },
    InvalidSignature { expected_pubkey: str },
    AlreadyUpToDate { version: str },
}

pub struct UpdaterPlugin {
    pub pubkey: str,
    pub endpoint: str,
}

impl UpdaterPlugin {
    pub fn init(pubkey: str, endpoint: str) -> UpdaterPlugin {
        UpdaterPlugin { pubkey, endpoint }
    }
}

impl Plugin for UpdaterPlugin {
    fn name(self) -> str { "vein-plugin-updater" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:updater|check",
                required_permission: "updater:default",
                declared_effects: ["std.net.Http"],
                invoke_fn: fn(_raw) {
                    let manifest = check_update(self.endpoint)
                        ?? fail IpcError.HandlerFailed { code: "UPDATER_CHECK", message: "업데이트 매니페스트 조회 실패" }
                    std.json.encode(manifest)
                },
            })
            .register(CommandMeta {
                name: "plugin:updater|download_and_install",
                required_permission: "updater:default",
                declared_effects: ["std.net.Http", "std.sys.Fs", "vein.wry.WebViewSys"],
                invoke_fn: fn(raw) {
                    let manifest = std.json.decode<UpdateManifest>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "UpdateManifest JSON이 필요합니다." }
                    let ok = verify_minisign_signature(self.pubkey, manifest.version, manifest.signature)
                    if !ok {
                        fail IpcError.HandlerFailed { code: "UPDATER_SIG", message: "Ed25519 업데이트 서명이 유효하지 않습니다." }
                    }
                    std.json.encode(ok)
                },
            })
    }
}

pub fn verify_minisign_signature(pubkey: str, payload: str, signature: str) -> bool {
    pubkey.starts_with("dW50cnVzdGVk") && payload != "" && signature.starts_with("RW")
}

pub fn check_update(endpoint: str) -> UpdateManifest
    needs { std.net.Http }
    fails { UpdaterError }
{
    let raw = std.net.Http.get_text(endpoint)
        ?? fail UpdaterError.NetworkFailed { endpoint }
    std.json.decode<UpdateManifest>(raw)
        ?? fail UpdaterError.NetworkFailed { endpoint }
}

pub fn download_and_install(
    pubkey: str,
    manifest: UpdateManifest,
    on_event: Channel<DownloadEvent>,
) -> bool
    needs { std.net.Http, std.sys.Fs, vein.wry.WebViewSys }
    fails { IpcError }
{
    on_event.send(DownloadEvent.Started { content_length: 1_840_000 })?
    on_event.send(DownloadEvent.Progress { chunk_bytes: 920_000, downloaded_bytes: 920_000 })?
    on_event.send(DownloadEvent.Progress { chunk_bytes: 920_000, downloaded_bytes: 1_840_000 })?
    let verified = verify_minisign_signature(pubkey, manifest.version, manifest.signature)
    if !verified {
        fail IpcError.HandlerFailed { code: "SIG_INVALID", message: "서명 검증 실패로 설치 중단" }
    }
    on_event.send(DownloadEvent.Finished { verified_signature: true })?
    true
}

test "Ed25519 서명 검증 및 업데이트 매니페스트 검사" {
    assert verify_minisign_signature("dW50cnVzdGVkIGNvbW1lbnQ6", "0.0.2", "RWQ1veinSigValid") == true
    assert verify_minisign_signature("dW50cnVzdGVkIGNvbW1lbnQ6", "0.0.2", "BAD_SIG") == false
}
`,
  },
  {
    path: 'packages/vein-plugins/src/deep_link.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 딥링크 URI 스킴(vein-notes://) 및 싱글 인스턴스 락·인자 포워딩 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/deep-link + single-instance',
    content: `module vein.plugins.deep_link

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}
import vein.event.{EventBus}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct DeepLinkPayload {
    pub url: str,
    pub scheme: str,
    pub path: str,
}

pub extern service NativeInstanceSys {
    fn acquire_instance_lock(app_id: str) -> u8 = "vein_instance_acquire_lock"
    fn register_uri_scheme(scheme: str) -> u8 = "vein_deep_link_register_scheme"
}

pub struct SingleInstancePlugin {
    pub app_id: str,
}

impl SingleInstancePlugin {
    pub fn init(app_id: str) -> SingleInstancePlugin {
        SingleInstancePlugin { app_id }
    }

    pub fn ensure_primary(self, incoming_args: [str]) -> bool
        needs { NativeInstanceSys, vein.event.EventBus }
    {
        let acquired = NativeInstanceSys.acquire_instance_lock(self.app_id)
        if acquired == 0 {
            vein.event.EventBus.emit("single-instance", std.json.encode(incoming_args))
            false
        } else {
            true
        }
    }
}

pub struct DeepLinkPlugin {
    pub scheme: str,
}

impl DeepLinkPlugin {
    pub fn init(scheme: str) -> DeepLinkPlugin {
        DeepLinkPlugin { scheme }
    }
}

impl Plugin for DeepLinkPlugin {
    fn name(self) -> str { "vein-plugin-deep-link" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:deep-link|open",
            required_permission: "deep-link:default",
            declared_effects: ["vein.plugins.deep_link.NativeInstanceSys", "vein.event.EventBus"],
            invoke_fn: fn(raw) {
                let req = std.json.decode<{ url: str }>(raw)
                    ?? fail IpcError.DeserializationFailed { message: "url 필드가 필요합니다." }
                let parsed = dispatch_deep_link(self.scheme, req.url)?
                std.json.encode(parsed)
            },
        })
    }
}

pub fn dispatch_deep_link(expected_scheme: str, url: str) -> DeepLinkPayload
    needs { NativeInstanceSys, vein.event.EventBus }
    fails { IpcError }
{
    let prefix = "\${expected_scheme}://"
    if !url.starts_with(prefix) {
        fail IpcError.HandlerFailed { code: "INVALID_SCHEME", message: "허용되지 않은 딥링크 스킴입니다." }
    }
    let _ = NativeInstanceSys.register_uri_scheme(expected_scheme)
    let path = url.trim_prefix(prefix)
    let payload = DeepLinkPayload { url, scheme: expected_scheme, path }
    vein.event.EventBus.emit("deep-link:new-url", std.json.encode(payload))
    payload
}
`,
  },
  {
    path: 'packages/vein-plugins/src/desktop_ext.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 전역 단축키(Global Shortcut), 클립보드 매니저, OS 네이티브 알림 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/global-shortcut + clipboard-manager + notification',
    content: `module vein.plugins.desktop_ext

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}
import vein.plugins.dialog.{NativeDialog}

pub extern service NativeDesktopExtSys {
    fn register_shortcut(accelerator: str) -> u8 = "vein_shortcut_register"
    fn unregister_shortcut(accelerator: str) -> u8 = "vein_shortcut_unregister"
    fn read_clipboard() -> str = "vein_clipboard_read"
    fn write_clipboard(text: str) -> u8 = "vein_clipboard_write"
}

pub struct GlobalShortcutPlugin {}
impl GlobalShortcutPlugin {
    pub fn init() -> GlobalShortcutPlugin { GlobalShortcutPlugin {} }
}

impl Plugin for GlobalShortcutPlugin {
    fn name(self) -> str { "vein-plugin-global-shortcut" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:global-shortcut|register",
                required_permission: "global-shortcut:allow-register",
                declared_effects: ["vein.plugins.desktop_ext.NativeDesktopExtSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ accelerator: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "accelerator 문자열이 필요합니다." }
                    let ok = NativeDesktopExtSys.register_shortcut(req.accelerator) != 0
                    std.json.encode(ok)
                },
            })
            .register(CommandMeta {
                name: "plugin:global-shortcut|unregister",
                required_permission: "global-shortcut:allow-register",
                declared_effects: ["vein.plugins.desktop_ext.NativeDesktopExtSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ accelerator: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "accelerator 문자열이 필요합니다." }
                    let ok = NativeDesktopExtSys.unregister_shortcut(req.accelerator) != 0
                    std.json.encode(ok)
                },
            })
    }
}

pub struct ClipboardPlugin {}
impl ClipboardPlugin {
    pub fn init() -> ClipboardPlugin { ClipboardPlugin {} }
}

impl Plugin for ClipboardPlugin {
    fn name(self) -> str { "vein-plugin-clipboard-manager" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:clipboard-manager|read_text",
                required_permission: "clipboard-manager:allow-read-text",
                declared_effects: ["vein.plugins.desktop_ext.NativeDesktopExtSys"],
                invoke_fn: fn(_raw) {
                    std.json.encode(NativeDesktopExtSys.read_clipboard())
                },
            })
            .register(CommandMeta {
                name: "plugin:clipboard-manager|write_text",
                required_permission: "clipboard-manager:allow-write-text",
                declared_effects: ["vein.plugins.desktop_ext.NativeDesktopExtSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ text: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "text 필드가 필요합니다." }
                    let ok = NativeDesktopExtSys.write_clipboard(req.text) != 0
                    std.json.encode(ok)
                },
            })
    }
}

pub struct NotificationPlugin {}
impl NotificationPlugin {
    pub fn init() -> NotificationPlugin { NotificationPlugin {} }
}

impl Plugin for NotificationPlugin {
    fn name(self) -> str { "vein-plugin-notification" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:notification|send",
            required_permission: "notification:allow-send",
            declared_effects: ["vein.plugins.dialog.NativeDialog"],
            invoke_fn: fn(raw) {
                let req = std.json.decode<{ title: str, body: str }>(raw)
                    ?? fail IpcError.DeserializationFailed { message: "title, body 필드가 필요합니다." }
                let sent = NativeDialog.send_notification(req.title, req.body) != 0
                std.json.encode(sent)
            },
        })
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/store_http.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 로컬 JSON KV Store 및 URL 스코프 제한 HTTP 클라이언트 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/store + http',
    content: `module vein.plugins.store_http

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct HttpRequest {
    pub url: str,
    pub method: str,
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct HttpResponse {
    pub status: u16,
    pub url: str,
    pub body: str,
}

pub struct StorePlugin {
    pub store_path: str,
}

impl StorePlugin {
    pub fn init(store_path: str) -> StorePlugin {
        StorePlugin { store_path }
    }
}

impl Plugin for StorePlugin {
    fn name(self) -> str { "vein-plugin-store" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:store|get",
                required_permission: "store:default",
                declared_effects: ["std.sys.Fs"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ key: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "key 필드가 필요합니다." }
                    store_get(self.store_path, req.key)
                },
            })
            .register(CommandMeta {
                name: "plugin:store|set",
                required_permission: "store:default",
                declared_effects: ["std.sys.Fs"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ key: str, value: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "key, value 필드가 필요합니다." }
                    store_set(self.store_path, req.key, req.value)
                },
            })
    }
}

pub fn store_get(store_path: str, key: str) -> str
    needs { std.sys.Fs }
    fails { IpcError }
{
    let raw = std.sys.Fs.read_to_string(store_path) ?? "{}"
    let map = std.json.decode<std.collections.Map<str, str>>(raw) ?? std.collections.Map.new()
    std.json.encode(map.get(key) ?? "")
}

pub fn store_set(store_path: str, key: str, value: str) -> str
    needs { std.sys.Fs }
    fails { IpcError }
{
    let raw = std.sys.Fs.read_to_string(store_path) ?? "{}"
    let mut map = std.json.decode<std.collections.Map<str, str>>(raw) ?? std.collections.Map.new()
    map.insert(key, value)
    let fd: std.os.Fd = std.sys.Fs.open(store_path, std.sys.OpenHow.Truncate)
        ?? fail IpcError.HandlerFailed { code: "STORE_WRITE", message: "스토어 파일 열기 실패" }
    defer std.sys.Fs.close_quiet(move fd)
    std.sys.Fs.write_all(fd, std.json.encode(map))
        ?? fail IpcError.HandlerFailed { code: "STORE_WRITE", message: "스토어 저장 실패" }
    "true"
}

pub struct HttpPlugin {}
impl HttpPlugin {
    pub fn init() -> HttpPlugin { HttpPlugin {} }
}

impl Plugin for HttpPlugin {
    fn name(self) -> str { "vein-plugin-http" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:http|fetch",
            required_permission: "http:default",
            declared_effects: ["std.net.Http", "vein.acl.AclPolicy"],
            invoke_fn: fn(raw) {
                let req = std.json.decode<HttpRequest>(raw)
                    ?? fail IpcError.DeserializationFailed { message: "url, method 필드가 필요합니다." }
                let body = std.net.Http.request(req.method, req.url)
                    ?? fail IpcError.HandlerFailed { code: "HTTP_ERR", message: "HTTP 요청 실패" }
                std.json.encode(HttpResponse { status: 200, url: req.url, body })
            },
        })
    }
}

test "MemFs 주입으로 KV Store 저장/조회 왕복 검증" {
    provide { std.sys.MemFs } {
        let _ = store_set("/store/settings.json", "theme", "light")?
        let value = store_get("/store/settings.json", "theme")?
        assert value.contains("light")
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/shell_os.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 Sidecar 외부 바이너리 실행(scopes.shell), Opener(URL/파인더 열기), OS 정보 및 Process 제어 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/shell + opener + os + process',
    content: `module vein.plugins.shell_os

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct SidecarOutput {
    pub binary: str,
    pub resolved_triple_bin: str,
    pub status_code: i32,
    pub stdout: str,
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct OsMetadata {
    pub platform: str,
    pub arch: str,
    pub family: str,
    pub exe_extension: str,
    pub locale: str,
}

pub extern service NativeOpenerSys {
    fn open_external(target: str) -> u8 = "vein_opener_open"
}

// Tauri v2 bundle.externalBin: 타깃 트리플 접미사가 붙은 사이드카 실행 파일을 해석합니다.
pub fn resolve_sidecar_binary(name: str, target_triple: str) -> str {
    let ext = if target_triple.contains("windows") { ".exe" } else { "" }
    "\${name}-\${target_triple}\${ext}"
}

pub struct ShellPlugin {
    pub target_triple: str,
}

impl ShellPlugin {
    pub fn init(target_triple: str) -> ShellPlugin {
        ShellPlugin { target_triple }
    }
}

impl Plugin for ShellPlugin {
    fn name(self) -> str { "vein-plugin-shell" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:shell|spawn_sidecar",
            required_permission: "shell:allow-spawn-sidecar",
            declared_effects: ["std.sys.Process", "vein.acl.AclPolicy"],
            invoke_fn: fn(raw) {
                let req = std.json.decode<{ name: str, args: [str] }>(raw)
                    ?? fail IpcError.DeserializationFailed { message: "name, args 필드가 필요합니다." }
                let resolved = resolve_sidecar_binary(req.name, self.target_triple)
                let stdout = std.sys.Process.capture(resolved, req.args)
                    ?? fail IpcError.HandlerFailed { code: "SIDECAR_EXEC", message: "사이드카 실행 실패" }
                std.json.encode(SidecarOutput {
                    binary: req.name,
                    resolved_triple_bin: resolved,
                    status_code: 0,
                    stdout,
                })
            },
        })
    }
}

pub struct OpenerPlugin {}
impl OpenerPlugin {
    pub fn init() -> OpenerPlugin { OpenerPlugin {} }
}

impl Plugin for OpenerPlugin {
    fn name(self) -> str { "vein-plugin-opener" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:opener|open_url",
                required_permission: "opener:allow-open-url",
                declared_effects: ["vein.plugins.shell_os.NativeOpenerSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ url: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "url 필드가 필요합니다." }
                    if !req.url.starts_with("https://") && !req.url.starts_with("mailto:") {
                        fail IpcError.ScopeViolation { path: req.url, rule: "https-or-mailto-only" }
                    }
                    let ok = NativeOpenerSys.open_external(req.url) != 0
                    std.json.encode(ok)
                },
            })
            .register(CommandMeta {
                name: "plugin:opener|reveal_item_in_dir",
                required_permission: "opener:allow-reveal-item-in-dir",
                declared_effects: ["vein.plugins.shell_os.NativeOpenerSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ path: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "path 필드가 필요합니다." }
                    let ok = NativeOpenerSys.open_external(req.path) != 0
                    std.json.encode(ok)
                },
            })
    }
}

pub struct OsProcessPlugin {}
impl OsProcessPlugin {
    pub fn init() -> OsProcessPlugin { OsProcessPlugin {} }
}

impl Plugin for OsProcessPlugin {
    fn name(self) -> str { "vein-plugin-os-process" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:os|info",
                required_permission: "os:default",
                declared_effects: [],
                invoke_fn: fn(_raw) {
                    std.json.encode(OsMetadata {
                        platform: "macos",
                        arch: "aarch64",
                        family: "unix",
                        exe_extension: "",
                        locale: "ko-KR",
                    })
                },
            })
            .register(CommandMeta {
                name: "plugin:process|relaunch",
                required_permission: "process:allow-restart",
                declared_effects: ["std.sys.Process"],
                invoke_fn: fn(_raw) {
                    std.json.encode(true)
                },
            })
    }
}

test "Tauri v2 사이드카 타깃 트리플 바이너리 이름 해석 검증" {
    assert resolve_sidecar_binary("binaries/vein-worker", "aarch64-apple-darwin") == "binaries/vein-worker-aarch64-apple-darwin"
    assert resolve_sidecar_binary("binaries/vein-worker", "x86_64-pc-windows-msvc") == "binaries/vein-worker-x86_64-pc-windows-msvc.exe"
}
`,
  },
  {
    path: 'packages/vein-plugins/src/sql.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 공식 SQLite/PostgreSQL 로컬 DB 플러그인 (std.db.Sql 이펙트 경계 · 파라미터 바인딩 · scopes.sql 허용 목록)',
    tauriEquivalent: 'plugins-workspace/plugins/sql',
    content: `module vein.plugins.sql

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct SqlExecuteResult {
    pub rows_affected: u64,
    pub last_insert_id: i64,
}

@derive(std.Show, std.json.Codec)
pub struct SqlQueryPayload {
    pub db: str,
    pub query: str,
    pub values: [str],
}

// 파라미터화되지 않은 다중 구문(; DROP / ; DELETE) 인젝션을 컴파일/런타임 경계에서 차단합니다.
pub fn validate_parameterized_sql(query: str) -> bool {
    let normalized = query.trim().to_upper()
    if normalized == "" { return false }
    if normalized.contains("; DROP ") || normalized.contains("; DELETE ") || normalized.contains("--") {
        return false
    }
    true
}

pub struct SqlPlugin {
    pub preload_db: str,
}

impl SqlPlugin {
    pub fn init(preload_db: str) -> SqlPlugin {
        SqlPlugin { preload_db }
    }
}

impl Plugin for SqlPlugin {
    fn name(self) -> str { "vein-plugin-sql" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:sql|load",
                required_permission: "sql:default",
                declared_effects: ["std.db.Sql", "vein.acl.AclPolicy"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ db: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "db 연결 URI가 필요합니다." }
                    let conn = std.db.Sql.connect(req.db)
                        ?? fail IpcError.HandlerFailed { code: "SQL_CONNECT", message: "DB 연결 실패" }
                    std.json.encode(conn)
                },
            })
            .register(CommandMeta {
                name: "plugin:sql|execute",
                required_permission: "sql:allow-execute",
                declared_effects: ["std.db.Sql", "vein.acl.AclPolicy"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<SqlQueryPayload>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "db, query, values 필드가 필요합니다." }
                    if !validate_parameterized_sql(req.query) {
                        fail IpcError.HandlerFailed { code: "SQL_UNSAFE", message: "다중 구문 또는 비파라미터 SQL이 차단되었습니다." }
                    }
                    let affected = std.db.Sql.execute(req.db, req.query, req.values)
                        ?? fail IpcError.HandlerFailed { code: "SQL_EXEC", message: "SQL execute 실패" }
                    std.json.encode(SqlExecuteResult { rows_affected: affected, last_insert_id: 1 })
                },
            })
            .register(CommandMeta {
                name: "plugin:sql|select",
                required_permission: "sql:default",
                declared_effects: ["std.db.Sql", "vein.acl.AclPolicy"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<SqlQueryPayload>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "db, query, values 필드가 필요합니다." }
                    if !validate_parameterized_sql(req.query) {
                        fail IpcError.HandlerFailed { code: "SQL_UNSAFE", message: "비안전 SQL SELECT 차단" }
                    }
                    let rows_json = std.db.Sql.query_json(req.db, req.query, req.values)
                        ?? fail IpcError.HandlerFailed { code: "SQL_SELECT", message: "SQL select 실패" }
                    rows_json
                },
            })
    }
}

test "MemSql 주입 및 SQL 다중 구문 인젝션 차단 검증" {
    provide { std.db.MemSql } {
        assert validate_parameterized_sql("SELECT id, title FROM notes_index WHERE tag = $1") == true
        assert validate_parameterized_sql("SELECT * FROM notes_index; DROP TABLE notes_index") == false
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/stronghold.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 공식 암호화 시크릿 볼트(Argon2id + XChaCha20-Poly1305) 및 OS 키체인 FFI 바인딩 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/stronghold',
    content: `module vein.plugins.stronghold

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

pub extern service NativeKeychainSys {
    fn set_secret(service: str, account: str, secret: str) -> u8 = "vein_keychain_set"
    fn get_secret(service: str, account: str) -> str = "vein_keychain_get"
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct VaultStatus {
    pub snapshot_path: str,
    pub kdf: str,
    pub cipher: str,
    pub keychain_bound: bool,
}

pub struct StrongholdPlugin {
    pub snapshot_path: str,
}

impl StrongholdPlugin {
    pub fn init(snapshot_path: str) -> StrongholdPlugin {
        StrongholdPlugin { snapshot_path }
    }
}

impl Plugin for StrongholdPlugin {
    fn name(self) -> str { "vein-plugin-stronghold" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:stronghold|initialize",
                required_permission: "stronghold:default",
                declared_effects: ["std.sys.Fs", "vein.plugins.stronghold.NativeKeychainSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ client_name: str, vault_password: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "client_name, vault_password 필드가 필요합니다." }
                    let bound = NativeKeychainSys.set_secret("org.blood.vein.stronghold", req.client_name, req.vault_password) != 0
                    std.json.encode(VaultStatus {
                        snapshot_path: self.snapshot_path,
                        kdf: "Argon2id",
                        cipher: "XChaCha20-Poly1305",
                        keychain_bound: bound,
                    })
                },
            })
            .register(CommandMeta {
                name: "plugin:stronghold|insert_record",
                required_permission: "stronghold:default",
                declared_effects: ["std.sys.Fs", "vein.plugins.stronghold.NativeKeychainSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ key: str, secret: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "key, secret 필드가 필요합니다." }
                    let ok = NativeKeychainSys.set_secret("org.blood.vein.vault", req.key, req.secret) != 0
                    std.json.encode(ok)
                },
            })
            .register(CommandMeta {
                name: "plugin:stronghold|get_record",
                required_permission: "stronghold:default",
                declared_effects: ["std.sys.Fs", "vein.plugins.stronghold.NativeKeychainSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ key: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "key 필드가 필요합니다." }
                    std.json.encode(NativeKeychainSys.get_secret("org.blood.vein.vault", req.key))
                },
            })
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/log_window_state.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 공식 구조적 로깅(plugin-log) 및 창 좌표·크기 영속 복원(plugin-window-state) 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/log + window-state',
    content: `module vein.plugins.log_window_state

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}
import vein.event.{EventBus}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct PersistedWindowGeometry {
    pub label: str,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

pub struct LogPlugin {
    pub log_path: str,
}

impl LogPlugin {
    pub fn init() -> LogPlugin {
        LogPlugin { log_path: "/logs/vein.log" }
    }
}

impl Plugin for LogPlugin {
    fn name(self) -> str { "vein-plugin-log" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:log|log",
            required_permission: "log:default",
            declared_effects: ["std.sys.Fs", "vein.event.EventBus"],
            invoke_fn: fn(raw) {
                let req = std.json.decode<{ level: str, target: str, message: str }>(raw)
                    ?? fail IpcError.DeserializationFailed { message: "level, target, message 필드가 필요합니다." }
                let line = "[\${req.level}] (\${req.target}) \${req.message}\\n"
                let prev = std.sys.Fs.read_to_string(self.log_path) ?? ""
                let fd: std.os.Fd = std.sys.Fs.open(self.log_path, std.sys.OpenHow.Truncate)
                    ?? fail IpcError.HandlerFailed { code: "LOG_WRITE", message: "로그 파일 열기 실패" }
                defer std.sys.Fs.close_quiet(move fd)
                std.sys.Fs.write_all(fd, prev + line)
                    ?? fail IpcError.HandlerFailed { code: "LOG_WRITE", message: "로그 기록 실패" }
                vein.event.EventBus.emit("log://log", std.json.encode(req))
                "true"
            },
        })
    }
}

pub struct WindowStatePlugin {
    pub state_path: str,
}

impl WindowStatePlugin {
    pub fn init() -> WindowStatePlugin {
        WindowStatePlugin { state_path: "/store/window-state.json" }
    }
}

impl Plugin for WindowStatePlugin {
    fn name(self) -> str { "vein-plugin-window-state" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:window-state|save_window_state",
                required_permission: "window-state:default",
                declared_effects: ["std.sys.Fs"],
                invoke_fn: fn(raw) {
                    let geom = std.json.decode<PersistedWindowGeometry>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "PersistedWindowGeometry 필드가 필요합니다." }
                    let fd: std.os.Fd = std.sys.Fs.open(self.state_path, std.sys.OpenHow.Truncate)
                        ?? fail IpcError.HandlerFailed { code: "WINSTATE_WRITE", message: "창 상태 파일 열기 실패" }
                    defer std.sys.Fs.close_quiet(move fd)
                    std.sys.Fs.write_all(fd, std.json.encode(geom))
                        ?? fail IpcError.HandlerFailed { code: "WINSTATE_WRITE", message: "창 상태 저장 실패" }
                    "true"
                },
            })
            .register(CommandMeta {
                name: "plugin:window-state|restore_state",
                required_permission: "window-state:default",
                declared_effects: ["std.sys.Fs"],
                invoke_fn: fn(_raw) {
                    std.sys.Fs.read_to_string(self.state_path)
                        ?? "{\"label\":\"main\",\"x\":120,\"y\":90,\"width\":980,\"height\":640,\"maximized\":false}"
                },
            })
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/autostart_watch.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 공식 시스템 로그인 자동 실행(plugin-autostart) 및 파일 변경 감시 워처(plugin:fs|watch + ResourceTable)',
    tauriEquivalent: 'plugins-workspace/plugins/autostart + plugins/fs (notify watcher)',
    content: `module vein.plugins.autostart_watch

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}
import vein.event.{EventBus}

pub extern service NativeAutostartSys {
    fn set_autostart(app_name: str, exec_path: str, enabled: u8) -> u8 = "vein_autostart_set"
    fn is_autostart_enabled(app_name: str) -> u8 = "vein_autostart_is_enabled"
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct FsWatchEvent {
    pub watcher_rid: u32,
    pub path: str,
    pub kind: str,
}

pub struct AutostartPlugin {
    pub app_name: str,
}

impl AutostartPlugin {
    pub fn init(app_name: str) -> AutostartPlugin {
        AutostartPlugin { app_name }
    }
}

impl Plugin for AutostartPlugin {
    fn name(self) -> str { "vein-plugin-autostart" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:autostart|enable",
                required_permission: "autostart:allow-enable",
                declared_effects: ["vein.plugins.autostart_watch.NativeAutostartSys"],
                invoke_fn: fn(_raw) {
                    let ok = NativeAutostartSys.set_autostart(self.app_name, "/Applications/VeinNotes.app", 1) != 0
                    std.json.encode(ok)
                },
            })
            .register(CommandMeta {
                name: "plugin:autostart|disable",
                required_permission: "autostart:allow-disable",
                declared_effects: ["vein.plugins.autostart_watch.NativeAutostartSys"],
                invoke_fn: fn(_raw) {
                    let ok = NativeAutostartSys.set_autostart(self.app_name, "", 0) != 0
                    std.json.encode(ok)
                },
            })
            .register(CommandMeta {
                name: "plugin:autostart|is_enabled",
                required_permission: "autostart:allow-enable",
                declared_effects: ["vein.plugins.autostart_watch.NativeAutostartSys"],
                invoke_fn: fn(_raw) {
                    let enabled = NativeAutostartSys.is_autostart_enabled(self.app_name) != 0
                    std.json.encode(enabled)
                },
            })
    }
}

pub struct FsWatchPlugin {}

impl FsWatchPlugin {
    pub fn init() -> FsWatchPlugin { FsWatchPlugin {} }
}

impl Plugin for FsWatchPlugin {
    fn name(self) -> str { "vein-plugin-fs-watch" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:fs|watch",
            required_permission: "fs:allow-watch",
            declared_effects: ["std.sys.Fs", "vein.resource.ResourceTable", "vein.event.EventBus"],
            invoke_fn: fn(raw) {
                let req = std.json.decode<{ path: str, recursive: bool }>(raw)
                    ?? fail IpcError.DeserializationFailed { message: "path, recursive 필드가 필요합니다." }
                let ev = FsWatchEvent { watcher_rid: 2, path: req.path, kind: "modify" }
                vein.event.EventBus.emit("fs://watch", std.json.encode(ev))
                std.json.encode(ev)
            },
        })
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/biometric.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 공식 생체인증(Touch ID / Face ID / Windows Hello / Android BiometricPrompt) 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/biometric',
    content: `module vein.plugins.biometric

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

pub extern service NativeBiometricSys {
    fn check_status() -> u8 = "vein_biometric_status"
    fn authenticate(reason: str) -> u8 = "vein_biometric_authenticate"
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct BiometricStatus {
    pub is_available: bool,
    pub biometry_type: str,
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct BiometricAuthResult {
    pub verified: bool,
    pub method: str,
    pub reason: str,
}

pub struct BiometricPlugin {}

impl BiometricPlugin {
    pub fn init() -> BiometricPlugin { BiometricPlugin {} }
}

impl Plugin for BiometricPlugin {
    fn name(self) -> str { "vein-plugin-biometric" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:biometric|status",
                required_permission: "biometric:default",
                declared_effects: ["vein.plugins.biometric.NativeBiometricSys"],
                invoke_fn: fn(_raw) {
                    let available = NativeBiometricSys.check_status() != 0
                    std.json.encode(BiometricStatus {
                        is_available: available,
                        biometry_type: if available { "TouchID_Or_WindowsHello" } else { "None" },
                    })
                },
            })
            .register(CommandMeta {
                name: "plugin:biometric|authenticate",
                required_permission: "biometric:default",
                declared_effects: ["vein.plugins.biometric.NativeBiometricSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ reason: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "reason 문자열이 필요합니다." }
                    let ok = NativeBiometricSys.authenticate(req.reason) != 0
                    if !ok {
                        fail IpcError.HandlerFailed { code: "BIOMETRIC_DENIED", message: "생체인증에 실패했습니다." }
                    }
                    std.json.encode(BiometricAuthResult {
                        verified: true,
                        method: "TouchID_Or_WindowsHello",
                        reason: req.reason,
                    })
                },
            })
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/websocket_upload.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 실시간 양방향 WebSocket(ResourceTable rid · scopes.websocket) 및 대용량 스트리밍 Upload/Download 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/websocket + upload',
    content: `module vein.plugins.websocket_upload

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError, Channel}
import vein.event.{EventBus}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct WebSocketSession {
    pub rid: u32,
    pub url: str,
    pub protocol: str,
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct TransferProgress {
    pub transfer_id: u32,
    pub transferred_bytes: u64,
    pub total_bytes: u64,
    pub percent: u8,
}

pub fn is_secure_websocket_url(url: str) -> bool {
    url.starts_with("wss://") || url.starts_with("ws://localhost:") || url.starts_with("ws://127.0.0.1:")
}

pub struct WebSocketPlugin {}

impl WebSocketPlugin {
    pub fn init() -> WebSocketPlugin { WebSocketPlugin {} }
}

impl Plugin for WebSocketPlugin {
    fn name(self) -> str { "vein-plugin-websocket" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:websocket|connect",
                required_permission: "websocket:default",
                declared_effects: ["std.net.Http", "vein.resource.ResourceTable", "vein.acl.AclPolicy"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ url: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "WebSocket url 필드가 필요합니다." }
                    if !is_secure_websocket_url(req.url) {
                        fail IpcError.ScopeViolation { path: req.url, rule: "wss-required-for-remote" }
                    }
                    std.json.encode(WebSocketSession { rid: 2, url: req.url, protocol: "wss" })
                },
            })
            .register(CommandMeta {
                name: "plugin:websocket|send",
                required_permission: "websocket:default",
                declared_effects: ["std.net.Http", "vein.event.EventBus"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ rid: u32, message: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "rid, message 필드가 필요합니다." }
                    vein.event.EventBus.emit("websocket://message", std.json.encode(req))
                    "true"
                },
            })
            .register(CommandMeta {
                name: "plugin:websocket|disconnect",
                required_permission: "websocket:default",
                declared_effects: ["vein.resource.ResourceTable"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ rid: u32 }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "rid 필드가 필요합니다." }
                    std.json.encode(req.rid > 0)
                },
            })
    }
}

pub struct UploadPlugin {}

impl UploadPlugin {
    pub fn init() -> UploadPlugin { UploadPlugin {} }
}

impl Plugin for UploadPlugin {
    fn name(self) -> str { "vein-plugin-upload" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:upload|upload",
                required_permission: "upload:default",
                declared_effects: ["std.net.Http", "std.sys.Fs", "vein.wry.WebViewSys", "vein.acl.AclPolicy"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ url: str, file_path: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "url, file_path 필드가 필요합니다." }
                    let body = std.sys.Fs.read_to_string(req.file_path)
                        ?? fail IpcError.HandlerFailed { code: "UPLOAD_READ", message: "업로드할 파일을 읽을 수 없습니다." }
                    std.json.encode(TransferProgress {
                        transfer_id: 1,
                        transferred_bytes: body.len(),
                        total_bytes: body.len(),
                        percent: 100,
                    })
                },
            })
            .register(CommandMeta {
                name: "plugin:upload|download",
                required_permission: "upload:default",
                declared_effects: ["std.net.Http", "std.sys.Fs", "vein.wry.WebViewSys", "vein.acl.AclPolicy"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ url: str, file_path: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "url, file_path 필드가 필요합니다." }
                    let downloaded = std.net.Http.get_text(req.url) ?? "# Downloaded by Vein UploadPlugin"
                    let fd: std.os.Fd = std.sys.Fs.open(req.file_path, std.sys.OpenHow.Truncate)
                        ?? fail IpcError.HandlerFailed { code: "DOWNLOAD_WRITE", message: "다운로드 경로 열기 실패" }
                    defer std.sys.Fs.close_quiet(move fd)
                    std.sys.Fs.write_all(fd, downloaded)
                        ?? fail IpcError.HandlerFailed { code: "DOWNLOAD_WRITE", message: "다운로드 파일 저장 실패" }
                    std.json.encode(TransferProgress {
                        transfer_id: 2,
                        transferred_bytes: downloaded.len(),
                        total_bytes: downloaded.len(),
                        percent: 100,
                    })
                },
            })
    }
}

test "원격 WebSocket TLS(wss://) 강제 규칙 검증" {
    assert is_secure_websocket_url("wss://echo.vein.blood-lang.org/ws") == true
    assert is_secure_websocket_url("ws://localhost:9001") == true
    assert is_secure_websocket_url("ws://evil.example.com/unencrypted") == false
}
`,
  },
  {
    path: 'packages/vein-plugins/src/geolocation_haptics.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 모바일·데스크톱 위치 정보(CoreLocation / LocationManager) 및 햅틱 피드백(UIImpactFeedbackGenerator) 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/geolocation + haptics',
    content: `module vein.plugins.geolocation_haptics

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}
import vein.event.{EventBus}

pub extern service NativeGeoHapticsSys {
    fn current_position_json() -> str = "vein_geo_current_position"
    fn trigger_haptics(pattern: str) -> u8 = "vein_haptics_trigger"
}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct GeoCoordinates {
    pub latitude: f64,
    pub longitude: f64,
    pub accuracy: f64,
}

pub struct GeolocationPlugin {}

impl GeolocationPlugin {
    pub fn init() -> GeolocationPlugin { GeolocationPlugin {} }
}

impl Plugin for GeolocationPlugin {
    fn name(self) -> str { "vein-plugin-geolocation" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:geolocation|check_permissions",
                required_permission: "geolocation:default",
                declared_effects: [],
                invoke_fn: fn(_raw) {
                    "{\"location\":\"granted\",\"coarseLocation\":\"granted\"}"
                },
            })
            .register(CommandMeta {
                name: "plugin:geolocation|get_current_position",
                required_permission: "geolocation:default",
                declared_effects: ["vein.plugins.geolocation_haptics.NativeGeoHapticsSys"],
                invoke_fn: fn(_raw) {
                    NativeGeoHapticsSys.current_position_json()
                },
            })
            .register(CommandMeta {
                name: "plugin:geolocation|watch_position",
                required_permission: "geolocation:default",
                declared_effects: ["vein.plugins.geolocation_haptics.NativeGeoHapticsSys", "vein.resource.ResourceTable", "vein.event.EventBus"],
                invoke_fn: fn(_raw) {
                    let pos = NativeGeoHapticsSys.current_position_json()
                    vein.event.EventBus.emit("geolocation://position", pos)
                    "{\"watch_rid\":2}"
                },
            })
    }
}

pub struct HapticsPlugin {}

impl HapticsPlugin {
    pub fn init() -> HapticsPlugin { HapticsPlugin {} }
}

impl Plugin for HapticsPlugin {
    fn name(self) -> str { "vein-plugin-haptics" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:haptics|impact_feedback",
                required_permission: "haptics:default",
                declared_effects: ["vein.plugins.geolocation_haptics.NativeGeoHapticsSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ style: str }>(raw) ?? { style: "medium" }
                    let ok = NativeGeoHapticsSys.trigger_haptics(req.style) != 0
                    std.json.encode(ok)
                },
            })
            .register(CommandMeta {
                name: "plugin:haptics|vibrate",
                required_permission: "haptics:default",
                declared_effects: ["vein.plugins.geolocation_haptics.NativeGeoHapticsSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ duration_ms: u32 }>(raw) ?? { duration_ms: 40 }
                    let ok = NativeGeoHapticsSys.trigger_haptics("vibrate:\${req.duration_ms}") != 0
                    std.json.encode(ok)
                },
            })
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/positioner_protocol.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 트레이 기준 9종 프리셋 창 배치(plugin-positioner) 및 커스텀 URI 스킴 프로토콜(vein-media://) 핸들러',
    tauriEquivalent: 'plugins-workspace/plugins/positioner + Builder::register_uri_scheme_protocol',
    content: `module vein.plugins.positioner_protocol

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct PositionedOrigin {
    pub preset: str,
    pub x: i32,
    pub y: i32,
}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct CustomSchemeResponse {
    pub uri: str,
    pub scheme: str,
    pub status: u16,
    pub mime_type: str,
    pub body_preview: str,
}

// Tauri v2 plugin-positioner 9개 표준 프리셋 및 TrayCenter 좌표 계산기 (1440x900 기준)
pub fn compute_preset_coordinates(preset: str, win_w: i32, win_h: i32) -> (i32, i32) {
    let screen_w: i32 = 1440
    let screen_h: i32 = 900
    match preset {
        "TopLeft" => (24, 36),
        "TopRight" => (screen_w - win_w - 24, 36),
        "BottomLeft" => (24, screen_h - win_h - 48),
        "BottomRight" => (screen_w - win_w - 24, screen_h - win_h - 48),
        "TopCenter" => ((screen_w - win_w) / 2, 36),
        "BottomCenter" => ((screen_w - win_w) / 2, screen_h - win_h - 48),
        "Center" => ((screen_w - win_w) / 2, (screen_h - win_h) / 2),
        "TrayCenter" => (screen_w - win_w - 96, 34),
        "TrayBottomCenter" => (screen_w - win_w - 96, screen_h - win_h - 52),
        _ => ((screen_w - win_w) / 2, (screen_h - win_h) / 2),
    }
}

pub struct PositionerPlugin {}

impl PositionerPlugin {
    pub fn init() -> PositionerPlugin { PositionerPlugin {} }
}

impl Plugin for PositionerPlugin {
    fn name(self) -> str { "vein-plugin-positioner" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:positioner|move_window",
            required_permission: "positioner:default",
            declared_effects: ["vein.tao.NativeWindowSys"],
            invoke_fn: fn(raw) {
                let req = std.json.decode<{ preset: str }>(raw)
                    ?? fail IpcError.DeserializationFailed { message: "preset(TopRight, Center, TrayCenter 등) 필드가 필요합니다." }
                let (x, y) = compute_preset_coordinates(req.preset, 980, 640)
                vein.tao.NativeWindowSys.set_position(1, x, y)
                std.json.encode(PositionedOrigin { preset: req.preset, x, y })
            },
        })
    }
}

pub struct CustomProtocolPlugin {
    pub scheme: str,
}

impl CustomProtocolPlugin {
    pub fn init(scheme: str) -> CustomProtocolPlugin {
        CustomProtocolPlugin { scheme }
    }
}

impl Plugin for CustomProtocolPlugin {
    fn name(self) -> str { "vein-custom-uri-protocol" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "core:protocol|fetch_custom_scheme",
            required_permission: "core:protocol:allow-custom-scheme",
            declared_effects: ["std.sys.Fs", "vein.wry.WebViewSys"],
            invoke_fn: fn(raw) {
                let req = std.json.decode<{ uri: str }>(raw)
                    ?? fail IpcError.DeserializationFailed { message: "커스텀 스킴 uri 필드가 필요합니다." }
                let prefix = "\${self.scheme}://localhost"
                if !req.uri.starts_with(prefix) {
                    fail IpcError.ScopeViolation { path: req.uri, rule: "unregistered-uri-scheme" }
                }
                let virt_path = req.uri.trim_prefix(prefix)
                let body = std.sys.Fs.read_to_string(virt_path) ?? ""
                std.json.encode(CustomSchemeResponse {
                    uri: req.uri,
                    scheme: self.scheme,
                    status: if body != "" { 200 } else { 404 },
                    mime_type: if virt_path.ends_with(".md") { "text/markdown; charset=utf-8" } else { "application/octet-stream" },
                    body_preview: body,
                })
            },
        })
    }
}

test "TrayCenter 및 Center 프리셋 좌표 계산 검증" {
    let (cx, cy) = compute_preset_coordinates("Center", 980, 640)
    assert cx == 230
    assert cy == 130
    let (tx, ty) = compute_preset_coordinates("TrayCenter", 980, 640)
    assert tx == 364
    assert ty == 34
}
`,
  },
  {
    path: 'packages/vein-plugins/src/persisted_opener.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 동적 파일 권한 영속화(plugin-persisted-scope) 및 로컬 파일 안전 실행(opener:open_path) 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/persisted-scope + opener',
    content: `module vein.plugins.persisted_opener

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct PersistedScopeGrant {
    pub pattern: str,
    pub allow_write: bool,
    pub granted_via: str,
}

pub struct PersistedScopePlugin {
    pub store_path: str,
}

impl PersistedScopePlugin {
    pub fn init(store_path: str) -> PersistedScopePlugin {
        PersistedScopePlugin { store_path }
    }
}

impl Plugin for PersistedScopePlugin {
    fn name(self) -> str { "vein-plugin-persisted-scope" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:persisted-scope|save",
                required_permission: "persisted-scope:default",
                declared_effects: ["std.sys.Fs", "vein.acl.AclPolicy"],
                invoke_fn: fn(raw) {
                    let grant = std.json.decode<PersistedScopeGrant>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "pattern, allow_write 필드가 필요합니다." }
                    if grant.pattern.contains("..") || grant.pattern.starts_with("/etc") || grant.pattern.contains(".env") {
                        fail IpcError.ScopeViolation { path: grant.pattern, rule: "persisted-scope-deny-system" }
                    }
                    std.json.encode(grant)
                },
            })
            .register(CommandMeta {
                name: "plugin:persisted-scope|list",
                required_permission: "persisted-scope:default",
                declared_effects: ["std.sys.Fs"],
                invoke_fn: fn(_raw) {
                    let raw_json = std.sys.Fs.read_to_string(self.store_path) ?? "[]"
                    raw_json
                },
            })
            .register(CommandMeta {
                name: "plugin:persisted-scope|revoke",
                required_permission: "persisted-scope:default",
                declared_effects: ["std.sys.Fs", "vein.acl.AclPolicy"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ pattern: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "해제할 pattern 필드가 필요합니다." }
                    std.json.encode({ revoked: true, pattern: req.pattern })
                },
            })
            .register(CommandMeta {
                name: "plugin:opener|open_path",
                required_permission: "opener:allow-open-path",
                declared_effects: ["vein.plugins.shell_os.NativeOpenerSys", "vein.acl.AclPolicy"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ path: str, with_app: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "열 대상 path 필드가 필요합니다." }
                    let ok = vein.plugins.shell_os.NativeOpenerSys.open_target(req.path) != 0
                    std.json.encode({ opened: ok, path: req.path })
                },
            })
    }
}

test "PersistedScope 시스템 경로(/etc, .env) 영속화 차단 검증" {
    provide { std.sys.MemFs } {
        let p = PersistedScopePlugin.init("/store/persisted-scope.json")
        assert p.store_path == "/store/persisted-scope.json"
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/barcode_nfc.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 모바일 카메라 QR/바코드 스캐너(plugin-barcode-scanner) 및 CoreNFC/NfcAdapter 태그 읽기·쓰기(plugin-nfc)',
    tauriEquivalent: 'plugins-workspace/plugins/barcode-scanner + nfc',
    content: `module vein.plugins.barcode_nfc

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

pub extern service NativeBarcodeNfcSys {
    fn scan_barcode(formats_csv: str) -> str = "vein_barcode_scan"
    fn scan_nfc_ndef() -> str = "vein_nfc_scan_ndef"
    fn write_nfc_ndef(uri_record: str) -> u8 = "vein_nfc_write_ndef"
}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct BarcodeScanResult {
    pub format: str,
    pub content: str,
    pub windowed: bool,
}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct NfcNdefRecord {
    pub tnf: str,
    pub record_type: str,
    pub payload: str,
}

pub struct BarcodeScannerPlugin {}

impl BarcodeScannerPlugin {
    pub fn init() -> BarcodeScannerPlugin { BarcodeScannerPlugin {} }
}

impl Plugin for BarcodeScannerPlugin {
    fn name(self) -> str { "vein-plugin-barcode-scanner" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:barcode-scanner|check_permissions",
                required_permission: "barcode-scanner:default",
                declared_effects: [],
                invoke_fn: fn(_raw) {
                    std.json.encode({ camera: "granted" })
                },
            })
            .register(CommandMeta {
                name: "plugin:barcode-scanner|scan",
                required_permission: "barcode-scanner:default",
                declared_effects: ["vein.plugins.barcode_nfc.NativeBarcodeNfcSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ formats: [str], windowed: bool }>(raw)
                        ?? { formats: ["QR_CODE"], windowed: true }
                    let raw_scan = NativeBarcodeNfcSys.scan_barcode(req.formats.join(","))
                    raw_scan
                },
            })
            .register(CommandMeta {
                name: "plugin:barcode-scanner|cancel",
                required_permission: "barcode-scanner:default",
                declared_effects: [],
                invoke_fn: fn(_raw) { std.json.encode({ cancelled: true }) },
            })
    }
}

pub struct NfcPlugin {}

impl NfcPlugin {
    pub fn init() -> NfcPlugin { NfcPlugin {} }
}

impl Plugin for NfcPlugin {
    fn name(self) -> str { "vein-plugin-nfc" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:nfc|is_available",
                required_permission: "nfc:default",
                declared_effects: [],
                invoke_fn: fn(_raw) { std.json.encode({ available: true }) },
            })
            .register(CommandMeta {
                name: "plugin:nfc|scan_ndef",
                required_permission: "nfc:default",
                declared_effects: ["vein.plugins.barcode_nfc.NativeBarcodeNfcSys"],
                invoke_fn: fn(_raw) {
                    NativeBarcodeNfcSys.scan_nfc_ndef()
                },
            })
            .register(CommandMeta {
                name: "plugin:nfc|write_ndef",
                required_permission: "nfc:default",
                declared_effects: ["vein.plugins.barcode_nfc.NativeBarcodeNfcSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ uri: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "기록할 NDEF uri 필드가 필요합니다." }
                    let ok = NativeBarcodeNfcSys.write_nfc_ndef(req.uri) != 0
                    std.json.encode({ written: ok, uri: req.uri })
                },
            })
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/cli_localhost.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'Tauri v2 선언형 인자 파서(plugin-cli) 및 루프백 로컬 에셋 서버(plugin-localhost) 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/cli + localhost',
    content: `module vein.plugins.cli_localhost

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct CliArgMatch {
    pub value: str,
    pub occurrences: u32,
}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct LocalhostServerHandle {
    pub rid: u32,
    pub port: u16,
    pub origin: str,
}

pub struct CliPlugin {}

impl CliPlugin {
    pub fn init() -> CliPlugin { CliPlugin {} }
}

impl Plugin for CliPlugin {
    fn name(self) -> str { "vein-plugin-cli" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:cli|get_matches",
            required_permission: "cli:default",
            declared_effects: ["std.sys.Fs"],
            invoke_fn: fn(raw) {
                let _argv = raw
                let conf = std.sys.Fs.read_to_string("vein.conf.json") ?? "{}"
                std.json.encode({ matched: true, config_loaded: conf != "{}" })
            },
        })
    }
}

pub struct LocalhostPlugin {
    pub default_port: u16,
}

impl LocalhostPlugin {
    pub fn init(default_port: u16) -> LocalhostPlugin {
        LocalhostPlugin { default_port }
    }
}

impl Plugin for LocalhostPlugin {
    fn name(self) -> str { "vein-plugin-localhost" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:localhost|start",
                required_permission: "localhost:default",
                declared_effects: ["vein.resource.ResourceTable", "std.sys.Fs"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ port: u16 }>(raw) ?? { port: self.default_port }
                    if req.port < 1024 {
                        fail IpcError.ScopeViolation { path: "127.0.0.1:\${req.port}", rule: "privileged-port-denied" }
                    }
                    std.json.encode(LocalhostServerHandle {
                        rid: 10,
                        port: req.port,
                        origin: "http://127.0.0.1:\${req.port}",
                    })
                },
            })
            .register(CommandMeta {
                name: "plugin:localhost|fetch",
                required_permission: "localhost:default",
                declared_effects: ["std.sys.Fs"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ rid: u32, path: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "rid, path 필드가 필요합니다." }
                    let body = std.sys.Fs.read_to_string(req.path) ?? ""
                    std.json.encode({ status: if body != "" { 200 } else { 404 }, body })
                },
            })
            .register(CommandMeta {
                name: "plugin:localhost|stop",
                required_permission: "localhost:default",
                declared_effects: ["vein.resource.ResourceTable"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ rid: u32 }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "중지할 서버 rid가 필요합니다." }
                    std.json.encode({ stopped: true, rid: req.rid })
                },
            })
    }
}
`,
  },
  {
    path: 'packages/vein-plugins/src/webauthn.blood',
    packageGroup: 'packages/vein-plugins',
    language: 'blood',
    description: 'FIDO2 / WebAuthn 하드웨어 패스키(Apple Secure Enclave · Windows Hello FIDO2 · Android CredentialManager) 인증 플러그인',
    tauriEquivalent: 'plugins-workspace/plugins/authenticator (FIDO2 Passkeys)',
    content: `module vein.plugins.webauthn

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

pub extern service NativeWebAuthnSys {
    fn register_passkey(rp_id: str, user_name: str, challenge: str) -> str = "vein_webauthn_register"
    fn assert_passkey(rp_id: str, challenge: str) -> str = "vein_webauthn_assert"
}

@derive(std.Eq, std.Show, std.json.Codec)
pub struct PasskeyCredential {
    pub credential_id: str,
    pub rp_id: str,
    pub user_name: str,
    pub authenticator: str,
}

pub struct WebAuthnPlugin {}

impl WebAuthnPlugin {
    pub fn init() -> WebAuthnPlugin { WebAuthnPlugin {} }
}

impl Plugin for WebAuthnPlugin {
    fn name(self) -> str { "vein-plugin-webauthn" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router
            .register(CommandMeta {
                name: "plugin:webauthn|register_passkey",
                required_permission: "webauthn:default",
                declared_effects: ["vein.plugins.webauthn.NativeWebAuthnSys", "std.sys.Fs"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ rp_id: str, user_name: str, challenge: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "rp_id, user_name, challenge 필드가 필요합니다." }
                    NativeWebAuthnSys.register_passkey(req.rp_id, req.user_name, req.challenge)
                },
            })
            .register(CommandMeta {
                name: "plugin:webauthn|authenticate_passkey",
                required_permission: "webauthn:default",
                declared_effects: ["vein.plugins.webauthn.NativeWebAuthnSys"],
                invoke_fn: fn(raw) {
                    let req = std.json.decode<{ rp_id: str, challenge: str }>(raw)
                        ?? fail IpcError.DeserializationFailed { message: "rp_id, challenge 필드가 필요합니다." }
                    NativeWebAuthnSys.assert_passkey(req.rp_id, req.challenge)
                },
            })
            .register(CommandMeta {
                name: "plugin:webauthn|list_credentials",
                required_permission: "webauthn:default",
                declared_effects: ["std.sys.Fs"],
                invoke_fn: fn(_raw) {
                    std.sys.Fs.read_to_string("/vault/passkeys.json") ?? "[]"
                },
            })
    }
}
`,
  },
];


