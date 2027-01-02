import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Plus, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { AnalysisReport } from '../engine/bloodAnalyzer';
import { auditVeinSecurity } from '../engine/securityAuditor';

interface ArchitectureViewProps {
  fileContents: Record<string, string>;
  report: AnalysisReport;
  onOpenFile: (path: string) => void;
  onTogglePermission: (permission: string) => void;
  onAddFsScope: (kind: 'allow' | 'deny', pattern: string) => void;
  onRemoveFsScope: (kind: 'allow' | 'deny', pattern: string) => void;
  onRemediateSecurity: () => void;
}

const PARITY_ROWS: Array<{
  subsystem: string;
  tauriRust: string;
  veinBlood: string;
  benefit: string;
  filePath: string;
}> = [
  {
    subsystem: '네이티브 윈도우 · 이벤트 루프',
    tauriRust: 'tao (winit 포크)',
    veinBlood: 'vein-tao · extern service NativeWindowSys',
    benefit: '@repr(C) + abi.C 구조체로 FFI 경계를 명시적 이펙트로 격리',
    filePath: 'packages/vein-tao/src/lib.blood',
  },
  {
    subsystem: '시스템 WebView 엔진',
    tauriRust: 'wry (WKWebView / WebView2 / WebKitGTK)',
    veinBlood: 'vein-wry · extern service WebViewSys + @export',
    benefit: 'vein:// 커스텀 프로토콜과 양방향 IPC C 콜백을 제로 런타임 비용으로 연결',
    filePath: 'packages/vein-wry/src/lib.blood',
  },
  {
    subsystem: 'IPC 커맨드 매크로',
    tauriRust: '#[tauri::command] proc_macro',
    veinBlood: '@command(permission = "...") + @derive(std.json.Codec)',
    benefit: '생명주기(\'a) 주석 없이 needs/fails 시그니처를 컴파일 타임에 직접 검증',
    filePath: 'packages/vein-macros/src/lib.blood',
  },
  {
    subsystem: '상태 관리 · 의존성 주입',
    tauriRust: 'tauri::State<T> (런타임 TypeMap)',
    veinBlood: 'Blood 이펙트 시스템 (needs { ... } / provide { ... })',
    benefit: '누락된 의존성을 런타임 패닉 대신 컴파일 타임에 차단하고 MemFs로 단위 테스트',
    filePath: 'examples/notes-app/src/main.blood',
  },
  {
    subsystem: '권한 · ACL 보안 모델',
    tauriRust: 'tauri-utils ACL + capabilities/*.json',
    veinBlood: 'vein.acl · Capability + blood.toml [permissions].ffi',
    benefit: '런타임 윈도우/경로 스코프 ACL과 컴파일 타임 FFI 매니페스트 이중 방어',
    filePath: 'packages/vein-core/src/acl.blood',
  },
  {
    subsystem: '멀티 윈도우 이벤트 버스',
    tauriRust: 'tauri::Emitter / Listener (tokio 채널)',
    veinBlood: 'vein.event · ScopedEventHub (scope / spawn)',
    benefit: 'Blood 구조적 동시성으로 윈도우 종료 시 백그라운드 누수 원천 차단',
    filePath: 'packages/vein-core/src/event.blood',
  },
  {
    subsystem: '프런트엔드 게스트 SDK',
    tauriRust: '@tauri-apps/api (invoke / emit / listen)',
    veinBlood: '@vein-apps/api (동일 시그니처 TypeScript SDK)',
    benefit: '기존 Tauri React/Vue/Svelte 프런트엔드 코드를 그대로 이식 가능',
    filePath: 'packages/vein-api-js/index.ts',
  },
  {
    subsystem: 'OS 네이티브 C ABI 브릿지',
    tauriRust: 'objc2 / windows-rs / webkit2gtk-rs 크레이트',
    veinBlood: 'native/include/vein_abi.h (40개 심볼) + macOS(.m)·Windows(.cpp)·Linux(.c)',
    benefit: '단일 C ABI 헤더와 CMake로 3개 OS 네이티브 WebView·생체인증·패스키·NFC·바코드·메뉴를 정적 링크',
    filePath: 'native/include/vein_abi.h',
  },
  {
    subsystem: '시스템 트레이 · 네이티브 메뉴',
    tauriRust: 'tauri::tray::TrayIconBuilder / tauri::menu',
    veinBlood: 'vein-tao/src/tray.blood · NativeTraySys',
    benefit: 'NSStatusItem / Shell_NotifyIcon / AppIndicator를 단일 FFI 인터페이스로 통합',
    filePath: 'packages/vein-tao/src/tray.blood',
  },
  {
    subsystem: '스트리밍 Channel<T> · Raw IPC',
    tauriRust: 'tauri::ipc::Channel<T> / Response::Raw',
    veinBlood: 'vein-core/src/ipc.blood · Channel<T> + IpcBody.RawBytes',
    benefit: '대용량 바이너리 및 단계별 진행률을 JSON 직렬화 오버헤드 없이 스트리밍',
    filePath: 'packages/vein-core/src/ipc.blood',
  },
  {
    subsystem: '모바일 타깃 (iOS / Android)',
    tauriRust: 'tauri::mobile_entry_point + capabilities/mobile.json',
    veinBlood: 'vein-core/src/mobile.blood · @mobile_entry + mobile.json',
    benefit: '플랫폼별 capability 격리로 모바일에서 데스크톱 전용 트레이·멀티윈도우 권한 자동 차단',
    filePath: 'packages/vein-core/src/mobile.blood',
  },
  {
    subsystem: '자동 업데이터 · 서명 검증',
    tauriRust: 'tauri-plugin-updater (Minisign Ed25519)',
    veinBlood: 'vein-plugins/src/updater.blood · Channel<DownloadEvent>',
    benefit: 'Ed25519 서명 검증과 스트리밍 다운로드 진행률을 Blood fails 타입으로 강제',
    filePath: 'packages/vein-plugins/src/updater.blood',
  },
  {
    subsystem: '딥링크 · 싱글 인스턴스',
    tauriRust: 'tauri-plugin-deep-link + single-instance',
    veinBlood: 'vein-plugins/src/deep_link.blood · NativeInstanceSys',
    benefit: 'OS 뮤텍스/flock 락과 vein-notes:// URI 이벤트를 EventBus로 단일 인스턴스 전달',
    filePath: 'packages/vein-plugins/src/deep_link.blood',
  },
  {
    subsystem: '단축키 · 클립보드 · 알림',
    tauriRust: 'global-shortcut + clipboard-manager + notification',
    veinBlood: 'vein-plugins/src/desktop_ext.blood · NativeDesktopExtSys',
    benefit: '40개 C ABI 심볼로 macOS·Windows·Linux 전역 단축키(등록/해제)와 클립보드를 일관 제어',
    filePath: 'packages/vein-plugins/src/desktop_ext.blood',
  },
  {
    subsystem: 'KV Store · 스코프 HTTP',
    tauriRust: 'tauri-plugin-store + tauri-plugin-http',
    veinBlood: 'vein-plugins/src/store_http.blood · scopes.http ACL',
    benefit: 'MemFs 기반 결정론적 스토어 테스트와 HTTP URL allow/deny(SSRF 차단) 동시 적용',
    filePath: 'packages/vein-plugins/src/store_http.blood',
  },
  {
    subsystem: '사이드카 · Opener · OS/Process',
    tauriRust: 'plugin-shell(externalBin) + opener + os + process',
    veinBlood: 'vein-plugins/src/shell_os.blood · scopes.shell ACL',
    benefit: '타깃 트리플 접미사 사이드카(vein-worker-<triple>) 화이트리스트 실행과 시스템 URL/폴더 열기 통합',
    filePath: 'packages/vein-plugins/src/shell_os.blood',
  },
  {
    subsystem: 'SQL 로컬 DB · 이펙트 경계',
    tauriRust: 'tauri-plugin-sql (sqlx SQLite / Postgres)',
    veinBlood: 'vein-plugins/src/sql.blood · needs { std.db.Sql } + scopes.sql',
    benefit: '파라미터 바인딩 검증과 std.db.MemSql 주입으로 실제 DB 파일 없이 SQL 커맨드 단위 테스트',
    filePath: 'packages/vein-plugins/src/sql.blood',
  },
  {
    subsystem: 'Stronghold 볼트 · OS 키체인',
    tauriRust: 'tauri-plugin-stronghold + keyring',
    veinBlood: 'vein-plugins/src/stronghold.blood · NativeKeychainSys',
    benefit: 'macOS Security.framework · Windows CredWriteW · Linux Secret 키체인과 암호화 볼트 직결',
    filePath: 'packages/vein-plugins/src/stronghold.blood',
  },
  {
    subsystem: '구조적 로깅 · 윈도우 상태 복원',
    tauriRust: 'tauri-plugin-log + tauri-plugin-window-state',
    veinBlood: 'vein-plugins/src/log_window_state.blood',
    benefit: '레벨별 로그 회전(/logs/vein.log)과 멀티 윈도우 좌표·크기 영속 복원을 MemFs로 통합 검증',
    filePath: 'packages/vein-plugins/src/log_window_state.blood',
  },
  {
    subsystem: '시스템 자동 실행 · FS 워처',
    tauriRust: 'tauri-plugin-autostart + plugin-fs::watch',
    veinBlood: 'vein-plugins/src/autostart_watch.blood · NativeAutostartSys',
    benefit: 'LaunchAgents / HKCU\\Run / XDG .desktop 자동 실행과 ResourceTable(rid) 파일 감시 통합',
    filePath: 'packages/vein-plugins/src/autostart_watch.blood',
  },
  {
    subsystem: 'IPC Isolation · 프로토타입 보호',
    tauriRust: 'tauri::Pattern::Isolation (AES-GCM) + freezePrototype',
    veinBlood: 'vein.conf.json · SecurityPattern.Isolation',
    benefit: '샌드박스 Isolation iframe AES-GCM 서명 검증과 Object.prototype 동결로 XSS 권한 상승 차단',
    filePath: 'packages/vein-core/src/ipc.blood',
  },
  {
    subsystem: 'ResourceTable 핸들 수명주기',
    tauriRust: 'tauri::ResourceTable + plugin:resources|close',
    veinBlood: 'vein-core/src/resource.blood · ResourceTable',
    benefit: '네이티브 메뉴·워처·스트림 포인터 노출 없이 정수 ResourceId(rid)로 안전한 해제 보장',
    filePath: 'packages/vein-core/src/resource.blood',
  },
  {
    subsystem: 'Multiwebview 자식 뷰 분할',
    tauriRust: 'tauri::Window::add_child + capabilities webviews',
    veinBlood: 'vein-core/src/app.blood · vein_wry_attach_child',
    benefit: '단일 OS 윈도우 내부에 다중 WebView를 분할 배치하고 webviews 라벨 단위로 ACL 권한 격리',
    filePath: 'packages/vein-core/src/app.blood',
  },
  {
    subsystem: '모바일 Swift / Kotlin 브릿지',
    tauriRust: 'Tauri.swift (iOS) + TauriActivity.kt (Android)',
    veinBlood: 'native/ios/VeinMobileBridge.swift + android/VeinMobileBridge.kt',
    benefit: 'iOS WKWebView @_cdecl 및 Android JNI libvein_app.so로 모바일 런타임 직접 연결',
    filePath: 'native/ios/VeinMobileBridge.swift',
  },
  {
    subsystem: '생체인증 · 위치 · 햅틱 피드백',
    tauriRust: 'plugin-biometric + plugin-geolocation + plugin-haptics',
    veinBlood: 'vein-plugins/src/{biometric,geolocation_haptics}.blood',
    benefit: 'Touch ID(LocalAuthentication)·Windows Hello·BiometricPrompt와 CoreLocation·햅틱을 이펙트로 캡슐화',
    filePath: 'packages/vein-plugins/src/biometric.blood',
  },
  {
    subsystem: '실시간 WebSocket · 대용량 Upload',
    tauriRust: 'tauri-plugin-websocket + tauri-plugin-upload',
    veinBlood: 'vein-plugins/src/websocket_upload.blood · scopes.websocket',
    benefit: 'wss:// TLS 스코프 강제 ResourceTable 소켓과 HTTP+FS 이중 ACL 검증 스트리밍 업로드/다운로드',
    filePath: 'packages/vein-plugins/src/websocket_upload.blood',
  },
  {
    subsystem: '트레이 창 배치 · 커스텀 URI 프로토콜',
    tauriRust: 'plugin-positioner + Builder::register_uri_scheme_protocol',
    veinBlood: 'vein-plugins/src/positioner_protocol.blood · vein-media://',
    benefit: 'TrayCenter 등 9개 데스크톱 프리셋 창 배치와 경로 탈출 차단 커스텀 URI 스킴 핸들러 내장',
    filePath: 'packages/vein-plugins/src/positioner_protocol.blood',
  },
  {
    subsystem: '강타입 TS 바인딩 · 이관 · 서명/공증',
    tauriRust: 'tauri-specta + cargo tauri migrate / signer + Apple Notary',
    veinBlood: 'bindings.gen.ts + vein-cli (migrate / bindings / signer / init)',
    benefit: '다중 파일 ZIP/폴더 이관, 전후 비교 Diff, @command 강타입 TS 클라이언트 자동 생성, Ed25519·공증 통합',
    filePath: 'examples/notes-app/ui/bindings.gen.ts',
  },
  {
    subsystem: '영속 스코프 · 안전 파일 Opener',
    tauriRust: 'tauri-plugin-persisted-scope + plugin-opener::open_path',
    veinBlood: 'vein-plugins/src/persisted_opener.blood',
    benefit: '다이얼로그 승인 경로를 영속화하되 capabilities deny 규칙이 항상 우선 적용되어 민감 경로 접근 원천 차단',
    filePath: 'packages/vein-plugins/src/persisted_opener.blood',
  },
  {
    subsystem: '모바일 바코드 스캐너 · NFC 리더',
    tauriRust: 'tauri-plugin-barcode-scanner + tauri-plugin-nfc',
    veinBlood: 'vein-plugins/src/barcode_nfc.blood · NativeBarcodeNfcSys',
    benefit: 'AVCaptureMetadataOutput / MLKit 바코드 및 CoreNFC / Android NfcAdapter NDEF 태그를 단일 이펙트로 추상화',
    filePath: 'packages/vein-plugins/src/barcode_nfc.blood',
  },
  {
    subsystem: '선언형 CLI 인자 파서 · Localhost 서버',
    tauriRust: 'tauri-plugin-cli + tauri-plugin-localhost',
    veinBlood: 'vein-plugins/src/cli_localhost.blood',
    benefit: 'vein.conf.json 선언형 서브커맨드/플래그 매칭과 1024 미만 특권 포트를 거부하는 127.0.0.1 루프백 에셋 서버',
    filePath: 'packages/vein-plugins/src/cli_localhost.blood',
  },
  {
    subsystem: 'FIDO2 WebAuthn 하드웨어 패스키',
    tauriRust: 'ASAuthorizationController / WebAuthNAuthenticatorMakeCredential',
    veinBlood: 'vein-plugins/src/webauthn.blood · NativeWebAuthnSys',
    benefit: 'Secure Enclave · Windows Hello FIDO2 · libfido2 · CredentialManager 하드웨어 패스키 등록·서명을 C ABI로 직결',
    filePath: 'packages/vein-plugins/src/webauthn.blood',
  },
  {
    subsystem: '배포 인스톨러 · 모바일 생성기 · ACL 스키마',
    tauriRust: 'tauri-bundler (DMG/NSIS/WiX/latest.json) + cargo tauri ios/android init',
    veinBlood: 'vein package + vein permissions (latest.json · XcodeGen · Gradle · permissions.toml)',
    benefit: '정적 자동 업데이트 피드, 모바일 네이티브 프로젝트 및 커스텀 플러그인 ACL TOML/JSON Schema 원클릭 생성',
    filePath: 'packages/vein-cli/src/main.blood',
  },
];

const ARCH_LAYERS: Array<{
  step: string;
  title: string;
  subtitle: string;
  filePath: string;
}> = [
  {
    step: '01',
    title: 'Guest WebView UI',
    subtitle: '@vein-apps/api · invoke() / listen()',
    filePath: 'packages/vein-api-js/index.ts',
  },
  {
    step: '02',
    title: 'vein-wry Bridge',
    subtitle: 'vein://localhost · @export C 콜백',
    filePath: 'packages/vein-wry/src/lib.blood',
  },
  {
    step: '03',
    title: 'vein-core ACL & Router',
    subtitle: 'capabilities/default.json · fails { IpcError }',
    filePath: 'packages/vein-core/src/ipc.blood',
  },
  {
    step: '04',
    title: 'Blood Effect Boundary',
    subtitle: 'needs { std.sys.Fs, std.db.Sql, NativeWindowSys }',
    filePath: 'packages/vein-tao/src/lib.blood',
  },
];

export function ArchitectureView({
  fileContents,
  report,
  onOpenFile,
  onTogglePermission,
  onAddFsScope,
  onRemoveFsScope,
  onRemediateSecurity,
}: ArchitectureViewProps) {
  const [newScopeKind, setNewScopeKind] = useState<'allow' | 'deny'>('allow');
  const [newScopePattern, setNewScopePattern] = useState('');

  const audit = useMemo(
    () => auditVeinSecurity(fileContents, report),
    [fileContents, report],
  );

  const allowScopes = report.capabilityConfig?.scopes?.fs?.allow ?? [];
  const denyScopes = report.capabilityConfig?.scopes?.fs?.deny ?? [];
  const activePermissions = report.capabilityConfig?.permissions ?? [];

  const handleSubmitScope = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newScopePattern.trim();
    if (!cleaned) return;
    onAddFsScope(newScopeKind, cleaned);
    setNewScopePattern('');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          통합 보안 감사기 · ACL 권한 및 1:1 아키텍처 매트릭스
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Capabilities, CSP, Isolation(AES-GCM), 사이드카 화이트리스트, SSRF·SQL 스코프 및 Blood FFI 경계를 실시간으로 감사하고 Tauri v2 대응 계층을 검증합니다.
        </p>
      </div>

      {/* Integrated Security Auditor (vein audit) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-900">
              통합 보안 감사 리포트 (CSP · Isolation · Capabilities · Sidecar · FFI)
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-emerald-800">통과 {audit.passCount}</span>
              <span aria-hidden="true">·</span>
              <span className={audit.warnCount > 0 ? 'font-semibold text-amber-800' : ''}>
                주의 {audit.warnCount}
              </span>
              <span aria-hidden="true">·</span>
              <span className={audit.failCount > 0 ? 'font-semibold text-red-800' : ''}>
                위험 {audit.failCount}
              </span>
              <span aria-hidden="true">·</span>
              <span>총 {audit.findings.length}개 보안 경계 규칙</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!audit.allClear ? (
              <button
                type="button"
                onClick={onRemediateSecurity}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>보안 정책 자동 복원</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>모든 보안 경계 검증 완료</span>
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-2.5 px-4">규칙 ID</th>
                <th className="py-2.5 px-4">영역</th>
                <th className="py-2.5 px-4">상태</th>
                <th className="py-2.5 px-4">검증 항목 및 현재 진단</th>
                <th className="py-2.5 px-4 text-right">대상 매니페스트</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {audit.findings.map((finding) => (
                <tr key={finding.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {finding.id}
                  </td>
                  <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                    {finding.category}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {finding.status === 'pass' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        <span>통과</span>
                      </span>
                    ) : finding.status === 'warn' ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                        <span>주의</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-red-800">
                        <XCircle className="w-3.5 h-3.5 text-red-700" aria-hidden="true" />
                        <span>위험</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{finding.title}</div>
                    <div className="mt-0.5 text-slate-600">{finding.detail}</div>
                    {finding.status !== 'pass' && (
                      <div className="mt-0.5 text-red-800 font-medium">
                        권장 조치: {finding.recommendation}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenFile(finding.filePath)}
                      className="font-mono font-semibold text-red-700 hover:text-red-900 hover:underline cursor-pointer"
                    >
                      {finding.filePath}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4-Stage Pipeline Flow */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="text-base font-semibold text-slate-900">
            IPC 호출 및 이펙트 경계 파이프라인
          </h2>
          <span className="text-xs text-slate-500">각 계층을 클릭하면 해당 Blood 소스 파일로 이동합니다.</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {ARCH_LAYERS.map((layer, idx) => (
            <button
              key={layer.step}
              type="button"
              onClick={() => onOpenFile(layer.filePath)}
              className="group text-left p-4 bg-slate-50 hover:bg-red-50/50 border border-slate-200 hover:border-red-300 rounded-lg transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                <span>{layer.step}</span>
                {idx < ARCH_LAYERS.length - 1 && (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-red-700 transition-colors" aria-hidden="true" />
                )}
              </div>
              <div className="mt-2 text-sm font-semibold text-slate-900 group-hover:text-red-800">
                {layer.title}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600">{layer.subtitle}</div>
              <div className="mt-3 text-xs font-medium text-red-700">소스 보기</div>
            </button>
          ))}
        </div>
      </section>

      {/* 1:1 Tauri vs Blood Parity Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">
            Tauri (Rust) vs. Vein (Blood) 1:1 기능 대응표
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">{PARITY_ROWS.length}개 핵심 계층</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">서브시스템</th>
                <th className="py-3 px-4">Tauri (Rust)</th>
                <th className="py-3 px-4">Vein (Blood)</th>
                <th className="py-3 px-4">Blood 언어 고유 이점</th>
                <th className="py-3 px-4 text-right">구현 코드</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {PARITY_ROWS.map((row) => (
                <tr key={row.subsystem} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                    {row.subsystem}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-600">{row.tauriRust}</td>
                  <td className="py-3 px-4 font-mono text-red-800 font-medium">{row.veinBlood}</td>
                  <td className="py-3 px-4 text-slate-700">{row.benefit}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenFile(row.filePath)}
                      className="text-xs font-semibold text-red-700 hover:text-red-900 hover:underline cursor-pointer"
                    >
                      코드 보기
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Capabilities & FS Scope Policy Editor */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* FS Scope Manager */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                파일시스템 경로 스코프 정책
              </h2>
              <p className="text-xs text-slate-500">
                <span className="font-mono">deny</span> 규칙은 항상 <span className="font-mono">allow</span> 규칙보다 우선합니다.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onOpenFile('capabilities/default.json')}
                className="text-xs font-semibold text-red-700 hover:underline whitespace-nowrap cursor-pointer"
              >
                default.json
              </button>
              <button
                type="button"
                onClick={() => onOpenFile('capabilities/mobile.json')}
                className="text-xs font-semibold text-slate-700 hover:text-red-700 hover:underline whitespace-nowrap cursor-pointer"
              >
                mobile.json
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmitScope} className="flex flex-wrap items-center gap-2">
            <label htmlFor="scope-kind" className="sr-only">
              스코프 유형
            </label>
            <select
              id="scope-kind"
              value={newScopeKind}
              onChange={(e) => setNewScopeKind(e.target.value as 'allow' | 'deny')}
              className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
            >
              <option value="allow">allow</option>
              <option value="deny">deny</option>
            </select>

            <label htmlFor="scope-pattern-input" className="sr-only">
              경로 패턴
            </label>
            <input
              id="scope-pattern-input"
              type="text"
              value={newScopePattern}
              onChange={(e) => setNewScopePattern(e.target.value)}
              placeholder="/tmp/* 또는 /notes/secret*"
              className="flex-1 min-w-[160px] px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700 focus:bg-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>규칙 추가</span>
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <h3 className="text-xs font-semibold text-emerald-800 mb-2">허용 경로 (allow)</h3>
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {allowScopes.map((rule) => (
                  <li
                    key={rule}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono text-slate-800"
                  >
                    <span className="truncate">{rule}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveFsScope('allow', rule)}
                      aria-label={`allow 규칙 ${rule} 삭제`}
                      className="text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-red-800 mb-2">차단 경로 (deny)</h3>
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {denyScopes.map((rule) => (
                  <li
                    key={rule}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono text-slate-800"
                  >
                    <span className="truncate">{rule}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveFsScope('deny', rule)}
                      aria-label={`deny 규칙 ${rule} 삭제`}
                      className="text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Parsed @command Effects Matrix */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                감지된 Blood @command 이펙트 표
              </h2>
              <p className="text-xs text-slate-500">
                소스 코드에서 자동 파싱된 <span className="font-mono">needs</span> / <span className="font-mono">fails</span> 시그니처입니다.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {report.commands.length}개
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">커맨드</th>
                  <th className="py-2.5 px-4">needs 이펙트</th>
                  <th className="py-2.5 px-4">ACL 상태</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.commands.map((cmd) => {
                  const hasPerm = !cmd.permission || activePermissions.includes(cmd.permission);
                  return (
                    <tr key={`${cmd.filePath}:${cmd.name}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                        {cmd.name}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">
                        {cmd.needsEffects.length > 0 ? cmd.needsEffects.join(', ') : 'pure'}
                      </td>
                      <td className="py-2.5 px-4">
                        {cmd.permission ? (
                          <button
                            type="button"
                            onClick={() => onTogglePermission(cmd.permission)}
                            className={`text-xs font-semibold cursor-pointer hover:underline ${
                              hasPerm ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {hasPerm ? `허용 (${cmd.permission})` : `차단됨 (${cmd.permission})`}
                          </button>
                        ) : (
                          <span className="text-slate-500">공개</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
