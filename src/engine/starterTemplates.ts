import { CapabilityConfig, VeinAppConfig } from './bloodAnalyzer';
import { syncWorkspaceBindings } from './tsBindingsGenerator';

export type StarterTemplateId =
  | 'minimal-desktop'
  | 'local-first-vault-sql'
  | 'realtime-ws-sidecar'
  | 'mobile-biometric-geo';

export interface VeinStarterTemplate {
  id: StarterTemplateId;
  title: string;
  subtitle: string;
  targetAudience: string;
  cliCommand: string;
  includedPlugins: string[];
  defaultProjectName: string;
  defaultIdentifier: string;
}

export const VEIN_STARTER_TEMPLATES: VeinStarterTemplate[] = [
  {
    id: 'minimal-desktop',
    title: 'Minimal Blood Desktop',
    subtitle: '최소 권한 코어 데스크톱 앱',
    targetAudience: '가벼운 유틸리티 · 단일 바이너리 CLI/GUI 도구',
    cliCommand: 'vein init my-app --template minimal-desktop',
    includedPlugins: ['core:window', 'core:event', 'plugin-os', 'plugin-dialog'],
    defaultProjectName: 'vein-minimal-app',
    defaultIdentifier: 'dev.blood.vein.minimal',
  },
  {
    id: 'local-first-vault-sql',
    title: 'Local-First SQL + Stronghold Vault',
    subtitle: 'SQLite + 암호화 볼트 + 생체인증 풀스택',
    targetAudience: '오프라인 우선 생산성 앱 · 개인 지식베이스 · 보안 노트',
    cliCommand: 'vein init vault-notes --template local-first-vault-sql',
    includedPlugins: [
      'plugin-sql',
      'plugin-stronghold',
      'plugin-biometric',
      'plugin-fs',
      'plugin-positioner',
      'vein-media://',
    ],
    defaultProjectName: 'vein-vault-notes',
    defaultIdentifier: 'dev.blood.vein.notes',
  },
  {
    id: 'realtime-ws-sidecar',
    title: 'Realtime WebSocket + Sidecar Worker',
    subtitle: 'TLS WebSocket + 대용량 전송 + 외부 바이너리 파이프라인',
    targetAudience: 'AI/미디어 로컬 워커 · 실시간 텔레메트리 데스크톱 클라이언트',
    cliCommand: 'vein init stream-studio --template realtime-ws-sidecar',
    includedPlugins: [
      'plugin-websocket',
      'plugin-upload',
      'plugin-http',
      'plugin-shell (sidecar)',
      'Channel<T> 스트림',
    ],
    defaultProjectName: 'vein-stream-studio',
    defaultIdentifier: 'dev.blood.vein.stream',
  },
  {
    id: 'mobile-biometric-geo',
    title: 'Cross-Platform Mobile + Biometric, Passkey & NFC',
    subtitle: 'iOS Swift / Android Kotlin + Touch ID · 패스키 · QR/NFC · 위치',
    targetAudience: '모바일·데스크톱 단일 코드베이스 현장/핀테크 앱',
    cliCommand: 'vein init field-companion --template mobile-biometric-geo',
    includedPlugins: [
      '@mobile_entry',
      'plugin-biometric',
      'plugin-webauthn',
      'plugin-barcode-scanner',
      'plugin-nfc',
      'plugin-geolocation',
      'plugin-haptics',
    ],
    defaultProjectName: 'vein-field-companion',
    defaultIdentifier: 'dev.blood.vein.mobile',
  },
];

function buildMinimalMainBlood(productName: string): string {
  return `module app.minimal_desktop

import vein.{Builder, Context}
import vein.app.{AppHandle}
import vein.state.{State}
import vein.plugins.os_info.{OsPlugin}
import vein.plugins.dialog.{DialogPlugin}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct AppGreeting {
    pub app_name: str,
    pub message: str,
    pub invocation_count: u64,
}

pub struct CounterState {
    pub count: u64,
}

@command
pub fn get_system_info() -> str / pure {
    "${productName} v0.2.0 (Minimal Blood Desktop · Tauri v2 Core)"
}

@command(permission = "app:allow-greet")
pub fn greet_user(name: str, state: State<CounterState>) -> AppGreeting
    needs { vein.state.StateStore }
{
    let current = state.get()
    let next_count = current.count + 1
    state.set(CounterState { count: next_count })
    AppGreeting {
        app_name: "${productName}",
        message: "안녕하세요, \${name}님! Blood 대수적 이펙트 런타임이 준비되었습니다.",
        invocation_count: next_count,
    }
}

pub fn run_app() -> i32
    needs {
        vein.app.AppHandle,
        vein.state.StateStore,
        vein.window.NativeWindowSys
    }
{
    Builder.default()
        .plugin(OsPlugin.init())
        .plugin(DialogPlugin.init())
        .manage(CounterState { count: 0 })
        .invoke_handler(vein.generate_handler([
            get_system_info,
            greet_user,
        ]))
        .run(Context.from_config("vein.conf.json"))
}

pub fn main() -> i32 {
    run_app()
}
`;
}

function buildRealtimeWsSidecarMainBlood(productName: string): string {
  return `module app.stream_studio

import vein.{Builder, Context}
import vein.ipc.{Channel}
import vein.state.{State}
import vein.plugins.websocket_upload.{WebSocketPlugin, UploadPlugin}
import vein.plugins.store_http.{StorePlugin, HttpPlugin}
import vein.plugins.shell.{ShellPlugin}
import vein.plugins.fs.{FsPlugin}
import vein.plugins.log_window_state.{LogPlugin}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct WorkerFrame {
    pub seq: u32,
    pub stage: str,
    pub throughput_mbps: u32,
}

pub struct StreamSessionState {
    pub active_url: str,
    pub frames_processed: u64,
}

@command
pub fn get_system_info() -> str / pure {
    "${productName} v0.2.0 (WebSocket + Upload + Sidecar Stream)"
}

@command(permission = "app:allow-stream-pipeline")
pub fn stream_worker_pipeline(endpoint: str, on_frame: Channel<WorkerFrame>, state: State<StreamSessionState>) -> u32
    needs { vein.state.StateStore, vein.event.EventBus }
{
    state.set(StreamSessionState { active_url: endpoint, frames_processed: 3 })
    on_frame.send(WorkerFrame { seq: 1, stage: "ws_handshake_verified", throughput_mbps: 140 })
    on_frame.send(WorkerFrame { seq: 2, stage: "sidecar_chunk_encoded", throughput_mbps: 312 })
    on_frame.send(WorkerFrame { seq: 3, stage: "upload_completed", throughput_mbps: 428 })
    vein.event.EventBus.emit("pipeline://completed", endpoint)
    3
}

pub fn run_app() -> i32
    needs {
        std.sys.Fs,
        std.net.Http,
        std.sys.Process,
        vein.app.AppHandle,
        vein.state.StateStore,
        vein.event.EventBus
    }
{
    Builder.default()
        .plugin(WebSocketPlugin.init())
        .plugin(UploadPlugin.init())
        .plugin(StorePlugin.init("stream-settings.json"))
        .plugin(HttpPlugin.init())
        .plugin(FsPlugin.init())
        .plugin(ShellPlugin.init())
        .plugin(LogPlugin.init())
        .manage(StreamSessionState { active_url: "wss://echo.vein.dev/ws", frames_processed: 0 })
        .invoke_handler(vein.generate_handler([
            get_system_info,
            stream_worker_pipeline,
        ]))
        .run(Context.from_config("vein.conf.json"))
}

pub fn main() -> i32 {
    run_app()
}
`;
}

function buildMobileBiometricGeoMainBlood(productName: string): string {
  return `module app.mobile_companion

import vein.{Builder, Context}
import vein.plugins.biometric.{BiometricPlugin, NativeBiometricSys}
import vein.plugins.geolocation_haptics.{GeolocationPlugin, HapticsPlugin, NativeGeoHapticsSys}
import vein.plugins.desktop_ext.{NotificationPlugin}
import vein.plugins.stronghold.{StrongholdPlugin}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct CheckInReceipt {
    pub verified_biometric: bool,
    pub latitude_micro: i64,
    pub longitude_micro: i64,
    pub status: str,
}

@command
pub fn get_system_info() -> str / pure {
    "${productName} v0.2.0 (Mobile & Desktop Biometric + Geolocation)"
}

@command(permission = "biometric:default")
pub fn secure_field_checkin(reason: str) -> CheckInReceipt
    needs { NativeBiometricSys, NativeGeoHapticsSys, vein.event.EventBus }
{
    let ok = NativeBiometricSys.authenticate(reason)
    let coords = NativeGeoHapticsSys.current_position(true)
    NativeGeoHapticsSys.trigger_haptics("notificationSuccess")
    vein.event.EventBus.emit("checkin://verified", reason)
    CheckInReceipt {
        verified_biometric: ok,
        latitude_micro: coords.0,
        longitude_micro: coords.1,
        status: if ok { "verified" } else { "denied" },
    }
}

@mobile_entry
pub fn run_app() -> i32
    needs {
        NativeBiometricSys,
        NativeGeoHapticsSys,
        vein.app.AppHandle,
        vein.event.EventBus
    }
{
    Builder.default()
        .plugin(BiometricPlugin.init())
        .plugin(GeolocationPlugin.init())
        .plugin(HapticsPlugin.init())
        .plugin(NotificationPlugin.init())
        .plugin(StrongholdPlugin.init(".vein-mobile.hold"))
        .invoke_handler(vein.generate_handler([
            get_system_info,
            secure_field_checkin,
        ]))
        .run(Context.from_config("vein.conf.json"))
}

pub fn main() -> i32 {
    run_app()
}
`;
}

export function applyStarterTemplate(
  defaultWorkspaceFiles: Record<string, string>,
  templateId: StarterTemplateId,
  customProjectName?: string,
  customIdentifier?: string,
): { nextFiles: Record<string, string>; template: VeinStarterTemplate; logs: string[] } {
  const template =
    VEIN_STARTER_TEMPLATES.find((t) => t.id === templateId) ?? VEIN_STARTER_TEMPLATES[1];
  const productName = (customProjectName ?? '').trim() || template.defaultProjectName;
  const identifier = (customIdentifier ?? '').trim() || template.defaultIdentifier;

  // Start cleanly from the canonical v0.2.0 framework files so switching templates never leaves stale extra files
  let nextFiles: Record<string, string> = { ...defaultWorkspaceFiles };

  // Update vein.conf.json productName & identifier
  try {
    const conf = JSON.parse(nextFiles['vein.conf.json']) as VeinAppConfig & Record<string, unknown>;
    conf.productName = productName;
    conf.identifier = identifier;
    if (conf.app?.windows?.[0]) {
      conf.app.windows[0].title = `${productName} — Vein v0.2.0`;
    }
    nextFiles['vein.conf.json'] = JSON.stringify(conf, null, 2) + '\n';
  } catch {
    // Keep default config
  }

  // Update capabilities & main.blood per template while preserving 8/8 security audit pass
  try {
    const cap = JSON.parse(nextFiles['capabilities/default.json']) as CapabilityConfig;
    if (templateId === 'minimal-desktop') {
      nextFiles['examples/notes-app/src/main.blood'] = buildMinimalMainBlood(productName);
      cap.permissions = [
        'core:window:default',
        'core:window:allow-set-title',
        'core:event:default',
        'os:default',
        'dialog:allow-open',
        'app:allow-greet',
      ];
    } else if (templateId === 'realtime-ws-sidecar') {
      nextFiles['examples/notes-app/src/main.blood'] = buildRealtimeWsSidecarMainBlood(productName);
      if (!cap.permissions.includes('app:allow-stream-pipeline')) {
        cap.permissions = [...cap.permissions, 'app:allow-stream-pipeline'];
      }
    } else if (templateId === 'mobile-biometric-geo') {
      nextFiles['examples/notes-app/src/main.blood'] = buildMobileBiometricGeoMainBlood(productName);
    }
    nextFiles['capabilities/default.json'] = JSON.stringify(cap, null, 2) + '\n';
  } catch {
    // Keep default capability file
  }

  // Auto-regenerate strongly typed TypeScript bindings for the chosen starter template
  nextFiles = syncWorkspaceBindings(nextFiles);

  return {
    nextFiles,
    template,
    logs: [
      `$ vein init ${productName} --template ${template.id} --identifier ${identifier}`,
      `  + vein.conf.json: productName="${productName}", identifier="${identifier}"`,
      `  + examples/notes-app/src/main.blood: ${template.title} 엔트리포인트 구성`,
      '  + examples/notes-app/ui/bindings.gen.ts: @command / struct 타입 안전 TS 클라이언트 자동 생성',
      `OK: '${template.title}' 스타터 템플릿이 워크스페이스에 적용되었습니다.`,
    ],
  };
}
