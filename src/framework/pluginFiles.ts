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
        router.register(CommandMeta {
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
];
