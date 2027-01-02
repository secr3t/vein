import { useMemo, useState } from 'react';
import {
  FilePlus2,
  FolderOpen,
  Monitor,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { AnalysisReport } from '../engine/bloodAnalyzer';
import {
  createIsolationEnvelope,
  INITIAL_MEM_FS,
  InvokeOptions,
  RuntimeState,
  WebViewEngine,
} from '../engine/veinRuntime';

interface RuntimeViewProps {
  runtime: RuntimeState;
  report: AnalysisReport;
  onChangeEngine: (engine: WebViewEngine) => void;
  onInvoke: (
    windowLabel: string,
    command: string,
    args: Record<string, unknown>,
    options?: InvokeOptions,
  ) => { ok: boolean; data?: unknown; error?: { code: string; message: string } };
  onCreateWindow: () => { ok: boolean; error?: string };
  onCloseWindow: (label: string) => void;
  onResetRuntime: () => void;
  onTogglePermission: (
    permission: string,
    targetFile?: 'capabilities/default.json' | 'capabilities/mobile.json',
  ) => void;
}

const ENGINES: Array<{ id: WebViewEngine; shortLabel: string }> = [
  { id: 'WKWebView (macOS)', shortLabel: 'macOS' },
  { id: 'WebView2 (Windows)', shortLabel: 'Windows' },
  { id: 'WebKitGTK (Linux)', shortLabel: 'Linux' },
  { id: 'WKWebView (iOS)', shortLabel: 'iOS' },
  { id: 'Android WebView', shortLabel: 'Android' },
];

const MANAGED_PERMISSIONS: Array<{ id: string; label: string; scopeNote: string }> = [
  { id: 'fs:allow-list', label: 'fs:allow-list', scopeNote: '/notes/* 목록 조회' },
  { id: 'fs:allow-read', label: 'fs:allow-read', scopeNote: '스코프 내 파일 읽기' },
  { id: 'fs:allow-write', label: 'fs:allow-write', scopeNote: '스코프 내 파일 쓰기' },
  { id: 'fs:allow-delete', label: 'fs:allow-delete', scopeNote: '스코프 내 파일 삭제' },
  { id: 'fs:allow-watch', label: 'fs:allow-watch', scopeNote: '파일 변경 감시 워처(ResourceTable rid)' },
  { id: 'sql:default', label: 'sql:default', scopeNote: '로컬 SQLite DB 연결 및 SELECT 조회' },
  { id: 'sql:allow-execute', label: 'sql:allow-execute', scopeNote: '파라미터 바인딩 SQL INSERT/UPDATE 실행' },
  { id: 'stronghold:default', label: 'stronghold:default', scopeNote: 'Stronghold 암호화 볼트 + OS 키체인' },
  { id: 'log:default', label: 'log:default', scopeNote: '구조적 로그 기록(/logs/vein.log)' },
  { id: 'window-state:default', label: 'window-state:default', scopeNote: '창 위치·크기 저장/복원 (데스크톱 전용)' },
  { id: 'autostart:allow-enable', label: 'autostart:allow-enable', scopeNote: 'OS 로그인 시 자동 실행 등록 (데스크톱 전용)' },
  { id: 'autostart:allow-disable', label: 'autostart:allow-disable', scopeNote: 'OS 로그인 시 자동 실행 해제 (데스크톱 전용)' },
  { id: 'core:channel:allow-stream', label: 'core:channel:allow-stream', scopeNote: 'Channel<T> 스트리밍 전송' },
  { id: 'core:tray:allow-action', label: 'core:tray:allow-action', scopeNote: '시스템 트레이 메뉴 (데스크톱 전용)' },
  { id: 'core:window:allow-set-title', label: 'core:window:allow-set-title', scopeNote: '윈도우 제목 변경' },
  { id: 'core:window:allow-create', label: 'core:window:allow-create', scopeNote: '보조 윈도우 생성 (데스크톱 전용)' },
  { id: 'core:webview:allow-create-webview', label: 'core:webview:allow-create-webview', scopeNote: 'Multiwebview 자식 뷰 생성 (데스크톱 전용)' },
  { id: 'core:resources:allow-close', label: 'core:resources:allow-close', scopeNote: 'ResourceTable(rid) 핸들 할당·해제' },
  { id: 'dialog:allow-open', label: 'dialog:allow-open', scopeNote: '네이티브 파일 선택창' },
  { id: 'notification:allow-send', label: 'notification:allow-send', scopeNote: 'OS 네이티브 알림 발송' },
  { id: 'updater:default', label: 'updater:default', scopeNote: '자동 업데이터 및 Ed25519 서명 검증' },
  { id: 'deep-link:default', label: 'deep-link:default', scopeNote: '딥링크 URI(vein-notes://) 처리' },
  { id: 'global-shortcut:allow-register', label: 'global-shortcut:allow-register', scopeNote: '전역 단축키 등록·해제 (데스크톱 전용)' },
  { id: 'clipboard-manager:allow-read-text', label: 'clipboard-manager:allow-read-text', scopeNote: '클립보드 텍스트 읽기' },
  { id: 'clipboard-manager:allow-write-text', label: 'clipboard-manager:allow-write-text', scopeNote: '클립보드 텍스트 쓰기' },
  { id: 'store:default', label: 'store:default', scopeNote: '로컬 KV Store(/store/settings.json)' },
  { id: 'http:default', label: 'http:default', scopeNote: 'URL 스코프 제한 HTTP 클라이언트' },
  { id: 'shell:allow-spawn-sidecar', label: 'shell:allow-spawn-sidecar', scopeNote: 'externalBin 사이드카 실행 (데스크톱 전용)' },
  { id: 'opener:allow-open-url', label: 'opener:allow-open-url', scopeNote: '시스템 기본 브라우저/메일러 열기' },
  { id: 'opener:allow-reveal-item-in-dir', label: 'opener:allow-reveal-item-in-dir', scopeNote: 'Finder / Explorer 폴더 위치 열기' },
  { id: 'os:default', label: 'os:default', scopeNote: '타깃 OS / 아키텍처 메타데이터 조회' },
  { id: 'process:allow-restart', label: 'process:allow-restart', scopeNote: '프로세스 재시작 요청 (데스크톱 전용)' },
  { id: 'biometric:default', label: 'biometric:default', scopeNote: 'Touch ID / Face ID / Windows Hello 생체인증' },
  { id: 'websocket:default', label: 'websocket:default', scopeNote: 'TLS(wss://) 스코프 제한 실시간 WebSocket' },
  { id: 'upload:default', label: 'upload:default', scopeNote: 'HTTP + FS 이중 스코프 대용량 업로드/다운로드' },
  { id: 'geolocation:default', label: 'geolocation:default', scopeNote: 'CoreLocation / LocationManager 현재 좌표 조회' },
  { id: 'haptics:default', label: 'haptics:default', scopeNote: '모바일·트랙패드 햅틱 피드백 호출' },
  { id: 'positioner:default', label: 'positioner:default', scopeNote: 'TrayCenter 등 9개 프리셋 창 배치 (데스크톱 전용)' },
  { id: 'core:protocol:allow-custom-scheme', label: 'core:protocol:allow-custom-scheme', scopeNote: 'vein-media:// 커스텀 URI 프로토콜 응답' },
  { id: 'core:event:allow-emit', label: 'core:event:allow-emit', scopeNote: '멀티 윈도우 이벤트 송신 (emit / emit_to)' },
  { id: 'core:menu:allow-new', label: 'core:menu:allow-new', scopeNote: '동적 네이티브 메뉴 빌더 (데스크톱 전용)' },
  { id: 'persisted-scope:default', label: 'persisted-scope:default', scopeNote: '다이얼로그 승인 경로 영속화(/store/persisted-scope.json)' },
  { id: 'opener:allow-open-path', label: 'opener:allow-open-path', scopeNote: 'FS 스코프 검증 로컬 파일 안전 실행' },
  { id: 'barcode-scanner:default', label: 'barcode-scanner:default', scopeNote: 'QR / EAN-13 카메라 바코드 스캐너' },
  { id: 'nfc:default', label: 'nfc:default', scopeNote: 'CoreNFC / Android NfcAdapter NDEF 읽기·쓰기' },
  { id: 'cli:default', label: 'cli:default', scopeNote: 'vein.conf.json 선언형 CLI 인자·서브커맨드 파서 (데스크톱 전용)' },
  { id: 'localhost:default', label: 'localhost:default', scopeNote: '127.0.0.1 로컬 에셋 루프백 서버 (데스크톱 전용)' },
  { id: 'webauthn:default', label: 'webauthn:default', scopeNote: 'FIDO2 / WebAuthn 하드웨어 패스키 등록·서명' },
];

export function RuntimeView({
  runtime,
  report,
  onChangeEngine,
  onInvoke,
  onCreateWindow,
  onCloseWindow,
  onResetRuntime,
  onTogglePermission,
}: RuntimeViewProps) {
  const notePaths = useMemo(
    () => Object.keys(runtime.memFs).filter((p) => p.startsWith('/notes/')).sort(),
    [runtime.memFs],
  );

  const [selectedNotePath, setSelectedNotePath] = useState<string>(notePaths[0] ?? '/notes/welcome.md');
  const [draftPath, setDraftPath] = useState<string>(notePaths[0] ?? '/notes/welcome.md');
  const [draftContent, setDraftContent] = useState<string>(
    runtime.memFs[notePaths[0] ?? '/notes/welcome.md'] ?? '',
  );
  const [webviewBanner, setWebviewBanner] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);

  const [inspectorTab, setInspectorTab] = useState<'trace' | 'memfs' | 'acl'>('trace');
  const [selectedTraceId, setSelectedTraceId] = useState<number | null>(null);

  const availableCommands = useMemo(() => {
    const names = new Set<string>([
      'list_notes',
      'read_note',
      'save_note',
      'delete_note',
      'stream_export_notes',
      'trigger_tray_action',
      'get_system_info',
      'set_window_title',
      'open_dialog',
      'core:webview|create_child',
      'core:resources|alloc',
      'plugin:resources|close',
      'plugin:updater|check',
      'plugin:updater|download_and_install',
      'plugin:deep-link|open',
      'plugin:global-shortcut|register',
      'plugin:global-shortcut|unregister',
      'plugin:clipboard-manager|read_text',
      'plugin:clipboard-manager|write_text',
      'plugin:notification|send',
      'plugin:store|get',
      'plugin:store|set',
      'plugin:http|fetch',
      'plugin:shell|spawn_sidecar',
      'plugin:opener|open_url',
      'plugin:opener|reveal_item_in_dir',
      'plugin:os|info',
      'plugin:process|relaunch',
      'plugin:sql|load',
      'plugin:sql|execute',
      'plugin:sql|select',
      'plugin:stronghold|initialize',
      'plugin:stronghold|insert_record',
      'plugin:stronghold|get_record',
      'plugin:log|log',
      'plugin:window-state|save_window_state',
      'plugin:window-state|restore_state',
      'plugin:autostart|enable',
      'plugin:autostart|disable',
      'plugin:autostart|is_enabled',
      'plugin:fs|watch',
      'plugin:biometric|status',
      'plugin:biometric|authenticate',
      'plugin:websocket|connect',
      'plugin:websocket|send',
      'plugin:websocket|disconnect',
      'plugin:upload|upload',
      'plugin:upload|download',
      'plugin:geolocation|check_permissions',
      'plugin:geolocation|get_current_position',
      'plugin:geolocation|watch_position',
      'plugin:haptics|vibrate',
      'plugin:haptics|impact_feedback',
      'plugin:positioner|move_window',
      'core:protocol|fetch_custom_scheme',
      'core:channel|create',
      'core:channel|send',
      'core:event|emit',
      'core:event|emit_to',
      'core:webview|set_bounds',
      'core:webview|reparent',
      'core:webview|close_child',
      'core:menu|new',
      'core:menu|append',
      'core:menu|popup',
      'plugin:persisted-scope|save',
      'plugin:persisted-scope|list',
      'plugin:persisted-scope|revoke',
      'plugin:opener|open_path',
      'plugin:barcode-scanner|check_permissions',
      'plugin:barcode-scanner|scan',
      'plugin:barcode-scanner|cancel',
      'plugin:nfc|is_available',
      'plugin:nfc|scan_ndef',
      'plugin:nfc|write_ndef',
      'plugin:cli|get_matches',
      'plugin:localhost|start',
      'plugin:localhost|fetch',
      'plugin:localhost|stop',
      'plugin:webauthn|register_passkey',
      'plugin:webauthn|authenticate_passkey',
      'plugin:webauthn|list_credentials',
    ]);
    for (const cmd of report.commands) {
      names.add(cmd.name);
    }
    for (const pCmd of report.pluginCommands) {
      names.add(pCmd.name);
    }
    return Array.from(names);
  }, [report.commands, report.pluginCommands]);

  const [playCommand, setPlayCommand] = useState<string>('get_system_info');
  const [playPayload, setPlayPayload] = useState<string>('{}');
  const [playWebviewLabel, setPlayWebviewLabel] = useState<string>('');
  const [playOriginUrl, setPlayOriginUrl] = useState<string>('');
  const [playIsolationToken, setPlayIsolationToken] = useState<string>('');
  const [playResult, setPlayResult] = useState<string | null>(null);

  const mainWindow = runtime.windows.find((w) => w.label === 'main') ?? runtime.windows[0];
  const secondaryWindows = runtime.windows.filter((w) => w.label !== 'main');
  const isMobileEngine =
    runtime.engine === 'WKWebView (iOS)' || runtime.engine === 'Android WebView';
  const activeCapabilityFile: 'capabilities/default.json' | 'capabilities/mobile.json' =
    isMobileEngine ? 'capabilities/mobile.json' : 'capabilities/default.json';
  const activeCapability = isMobileEngine
    ? (report.mobileCapabilityConfig ?? report.capabilityConfig)
    : report.capabilityConfig;
  const enabledPermissions = new Set(activeCapability?.permissions ?? []);

  const handleOpenNote = (path: string) => {
    const res = onInvoke('main', 'read_note', { path });
    if (res.ok && typeof res.data === 'string') {
      setSelectedNotePath(path);
      setDraftPath(path);
      setDraftContent(res.data);
      setWebviewBanner({ kind: 'ok', text: `read_note("${path}") 로드 완료` });
    } else {
      setWebviewBanner({
        kind: 'error',
        text: res.error?.message ?? '파일을 읽을 수 없습니다.',
      });
    }
  };

  const handleCreateNewDraft = () => {
    const nextIdx = notePaths.length + 1;
    const newPath = `/notes/note-${nextIdx}.md`;
    setSelectedNotePath(newPath);
    setDraftPath(newPath);
    setDraftContent(`# 새 노트 ${nextIdx}\n\nBlood + Vein IPC로 저장되는 문서입니다.`);
    setWebviewBanner({ kind: 'ok', text: `새 문서 초안(${newPath})을 작성한 뒤 저장하세요.` });
  };

  const handleSaveNote = () => {
    const trimmedPath = draftPath.trim();
    if (!trimmedPath) {
      setWebviewBanner({ kind: 'error', text: '저장할 경로를 입력하세요. (예: /notes/memo.md)' });
      return;
    }
    const res = onInvoke('main', 'save_note', { path: trimmedPath, content: draftContent });
    if (res.ok) {
      setSelectedNotePath(trimmedPath);
      setWebviewBanner({
        kind: 'ok',
        text: `save_note("${trimmedPath}") 성공 · note:saved 이벤트 브로드캐스트됨`,
      });
    } else {
      setWebviewBanner({
        kind: 'error',
        text: res.error?.message ?? '저장에 실패했습니다.',
      });
    }
  };

  const handleDeleteNote = () => {
    const res = onInvoke('main', 'delete_note', { path: draftPath });
    if (res.ok) {
      const remaining = notePaths.filter((p) => p !== draftPath);
      const next = remaining[0] ?? '';
      setSelectedNotePath(next);
      setDraftPath(next);
      setDraftContent(next ? runtime.memFs[next] ?? '' : '');
      setWebviewBanner({ kind: 'ok', text: `delete_note("${draftPath}") 삭제 완료` });
    } else {
      setWebviewBanner({
        kind: 'error',
        text: res.error?.message ?? '삭제에 실패했습니다.',
      });
    }
  };

  const handleSystemInfo = () => {
    const res = onInvoke('main', 'get_system_info', {});
    if (res.ok) {
      const info = res.data as {
        runtime: string;
        webview_engine: string;
        binary_size_kb: number;
        active_windows: number;
      };
      setWebviewBanner({
        kind: 'ok',
        text: `${info.runtime} · ${info.webview_engine} · 바이너리 ${info.binary_size_kb}KB · 활성 창 ${info.active_windows}개`,
      });
    }
  };

  const handleOpenDialog = () => {
    const res = onInvoke('main', 'open_dialog', { title: '마크다운 노트 열기', multiple: false });
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const picked = String(res.data[0]);
      setWebviewBanner({ kind: 'ok', text: `NativeDialog 선택됨: ${picked}` });
      handleOpenNote(picked);
    } else {
      setWebviewBanner({
        kind: 'error',
        text: res.error?.message ?? '다이얼로그 권한이 거부되었습니다.',
      });
    }
  };

  const handleSyncTitle = () => {
    const title = `Vein Notes (${notePaths.length}개 문서)`;
    const res = onInvoke('main', 'set_window_title', { window_label: 'main', title });
    if (res.ok) {
      setWebviewBanner({ kind: 'ok', text: `네이티브 윈도우 제목 업데이트: "${title}"` });
    } else {
      setWebviewBanner({
        kind: 'error',
        text: res.error?.message ?? '윈도우 제목 변경이 거부되었습니다.',
      });
    }
  };

  const handleSpawnWindow = () => {
    const res = onCreateWindow();
    if (res.ok) {
      setWebviewBanner({ kind: 'ok', text: '보조 WebView 윈도우가 EventLoop에 생성되었습니다.' });
    } else {
      setWebviewBanner({ kind: 'error', text: res.error ?? '윈도우 생성 권한이 없습니다.' });
    }
  };

  const handleStreamExport = () => {
    const res = onInvoke('main', 'stream_export_notes', {});
    if (res.ok) {
      const payload = res.data as {
        streamed_chunks: Array<{ percent: number; stage: string }>;
        exported_count: number;
      };
      const flow = payload.streamed_chunks.map((c) => `${c.percent}% ${c.stage}`).join(' -> ');
      setWebviewBanner({
        kind: 'ok',
        text: `Channel<ExportProgress> 스트리밍 완료 (${payload.exported_count}개 노트): ${flow}`,
      });
    } else {
      setWebviewBanner({
        kind: 'error',
        text: res.error?.message ?? 'Channel 스트리밍 권한이 거부되었습니다.',
      });
    }
  };

  const handleTrayAction = (actionId: 'new_note' | 'open_inspector') => {
    const res = onInvoke('main', 'trigger_tray_action', { action_id: actionId });
    if (res.ok) {
      if (actionId === 'new_note') {
        handleCreateNewDraft();
      } else {
        handleSpawnWindow();
      }
      setWebviewBanner({
        kind: 'ok',
        text: `시스템 트레이 메뉴 실행됨 (tray:menu -> ${actionId})`,
      });
    } else {
      setWebviewBanner({
        kind: 'error',
        text: res.error?.message ?? '시스템 트레이 권한이 거부되었습니다.',
      });
    }
  };

  const handleSelectPlayCommand = (cmd: string) => {
    setPlayCommand(cmd);
    const defaults: Record<string, string> = {
      list_notes: '{}',
      read_note: '{\n  "path": "/notes/welcome.md"\n}',
      save_note: '{\n  "path": "/notes/ipc-demo.md",\n  "content": "# IPC 직접 호출\\n생성된 문서"\n}',
      delete_note: '{\n  "path": "/notes/ipc-demo.md"\n}',
      stream_export_notes: '{}',
      trigger_tray_action: '{\n  "action_id": "new_note"\n}',
      set_window_title: '{\n  "window_label": "main",\n  "title": "Blood Native Window"\n}',
      open_dialog: '{\n  "title": "파일 선택",\n  "multiple": true\n}',
      get_system_info: '{}',
      'core:webview|create_child': '{\n  "parent": "main",\n  "label": "child-1",\n  "url": "vein://localhost/preview.html"\n}',
      'core:resources|alloc': '{\n  "type_name": "vein.menu.Submenu",\n  "label": "tray-submenu"\n}',
      'plugin:resources|close': '{\n  "rid": 1\n}',
      'plugin:updater|check': '{}',
      'plugin:updater|download_and_install': '{\n  "version": "0.0.2",\n  "signature": "RWQ1VeinEd25519VerifiedSignaturePayload"\n}',
      'plugin:deep-link|open': '{\n  "url": "vein-notes://open/welcome"\n}',
      'plugin:global-shortcut|register': '{\n  "accelerator": "CommandOrControl+Shift+K"\n}',
      'plugin:global-shortcut|unregister': '{\n  "accelerator": "CommandOrControl+Shift+K"\n}',
      'plugin:clipboard-manager|read_text': '{}',
      'plugin:clipboard-manager|write_text': '{\n  "text": "Vein Blood Tauri v2"\n}',
      'plugin:notification|send': '{\n  "title": "Vein 알림",\n  "body": "Blood 네이티브 알림 테스트"\n}',
      'plugin:store|get': '{\n  "key": "theme"\n}',
      'plugin:store|set': '{\n  "key": "theme",\n  "value": "slate"\n}',
      'plugin:http|fetch': '{\n  "url": "https://api.github.com/repos/anomalyco/blood",\n  "method": "GET"\n}',
      'plugin:shell|spawn_sidecar': '{\n  "name": "binaries/vein-worker",\n  "args": ["--index"]\n}',
      'plugin:opener|open_url': '{\n  "url": "https://github.com/anomalyco/blood"\n}',
      'plugin:opener|reveal_item_in_dir': '{\n  "path": "/notes/welcome.md"\n}',
      'plugin:os|info': '{}',
      'plugin:process|relaunch': '{}',
      'plugin:sql|load': '{\n  "db": "sqlite:notes.db"\n}',
      'plugin:sql|execute': '{\n  "db": "sqlite:notes.db",\n  "query": "INSERT INTO notes_index (path, tag) VALUES ($1, $2)",\n  "values": ["/notes/welcome.md", "v0.0.2"]\n}',
      'plugin:sql|select': '{\n  "db": "sqlite:notes.db",\n  "query": "SELECT id, path, tag FROM notes_index WHERE tag = $1",\n  "values": ["guide"]\n}',
      'plugin:stronghold|initialize': '{\n  "client_name": "vein-notes-client",\n  "vault_password": "vein-master-key-2026"\n}',
      'plugin:stronghold|insert_record': '{\n  "key": "sync_api_token",\n  "secret": "vein_secret_2026"\n}',
      'plugin:stronghold|get_record': '{\n  "key": "github_release_token"\n}',
      'plugin:log|log': '{\n  "level": "INFO",\n  "target": "notes_app::sync",\n  "message": "SQLite 인덱스 동기화 완료"\n}',
      'plugin:window-state|save_window_state': '{}',
      'plugin:window-state|restore_state': '{}',
      'plugin:autostart|enable': '{}',
      'plugin:autostart|disable': '{}',
      'plugin:autostart|is_enabled': '{}',
      'plugin:fs|watch': '{\n  "path": "/notes/welcome.md",\n  "recursive": false\n}',
      'plugin:biometric|status': '{}',
      'plugin:biometric|authenticate': '{\n  "reason": "Stronghold 암호화 볼트 잠금 해제"\n}',
      'plugin:websocket|connect': '{\n  "url": "wss://echo.vein.blood-lang.org/ws"\n}',
      'plugin:websocket|send': '{\n  "rid": 2,\n  "message": "{\\"type\\":\\"ping\\",\\"client\\":\\"vein-v0.1.0\\"}"\n}',
      'plugin:websocket|disconnect': '{\n  "rid": 2\n}',
      'plugin:upload|upload': '{\n  "url": "https://releases.vein.blood-lang.org/upload",\n  "file_path": "/notes/welcome.md"\n}',
      'plugin:upload|download': '{\n  "url": "https://releases.vein.blood-lang.org/starter.md",\n  "file_path": "/notes/downloaded.md"\n}',
      'plugin:geolocation|check_permissions': '{}',
      'plugin:geolocation|get_current_position': '{\n  "enable_high_accuracy": true\n}',
      'plugin:geolocation|watch_position': '{\n  "enable_high_accuracy": true\n}',
      'plugin:haptics|vibrate': '{\n  "duration_ms": 40\n}',
      'plugin:haptics|impact_feedback': '{\n  "style": "medium"\n}',
      'plugin:positioner|move_window': '{\n  "preset": "TrayCenter"\n}',
      'core:protocol|fetch_custom_scheme': '{\n  "uri": "vein-media://localhost/notes/welcome.md"\n}',
      'core:channel|create': '{\n  "label": "export-progress"\n}',
      'core:channel|send': '{\n  "channel_id": 2,\n  "chunk": { "percent": 50, "stage": "indexing" }\n}',
      'core:event|emit': '{\n  "event": "notes:refresh",\n  "payload": { "source": "playground" }\n}',
      'core:event|emit_to': '{\n  "target": "main",\n  "event": "notes:focus",\n  "payload": { "path": "/notes/welcome.md" }\n}',
      'core:webview|set_bounds': '{\n  "parent": "main",\n  "label": "child-1",\n  "x": 240,\n  "y": 40,\n  "width": 520,\n  "height": 420\n}',
      'core:webview|reparent': '{\n  "from_window": "main",\n  "to_window": "main",\n  "label": "child-1"\n}',
      'core:webview|close_child': '{\n  "parent": "main",\n  "label": "child-1"\n}',
      'core:menu|new': '{\n  "id": "editor-context-menu",\n  "items": ["새 노트", "SQL 인덱스 동기화"]\n}',
      'core:menu|append': '{\n  "rid": 2,\n  "item_id": "export_md",\n  "text": "Markdown 내보내기"\n}',
      'core:menu|popup': '{\n  "rid": 2,\n  "x": 180,\n  "y": 120\n}',
      'plugin:persisted-scope|save': '{\n  "pattern": "/workspace/shared/*",\n  "allow_write": true\n}',
      'plugin:persisted-scope|list': '{}',
      'plugin:persisted-scope|revoke': '{\n  "pattern": "/workspace/shared/*"\n}',
      'plugin:opener|open_path': '{\n  "path": "/notes/welcome.md",\n  "with_app": "default"\n}',
      'plugin:barcode-scanner|check_permissions': '{}',
      'plugin:barcode-scanner|scan': '{\n  "formats": ["QR_CODE", "EAN_13"],\n  "windowed": true\n}',
      'plugin:barcode-scanner|cancel': '{}',
      'plugin:nfc|is_available': '{}',
      'plugin:nfc|scan_ndef': '{\n  "keep_session_alive": false\n}',
      'plugin:nfc|write_ndef': '{\n  "uri": "vein-notes://open/welcome"\n}',
      'plugin:cli|get_matches': '{\n  "argv": ["--workspace", "/notes", "sync"]\n}',
      'plugin:localhost|start': '{\n  "port": 14230\n}',
      'plugin:localhost|fetch': '{\n  "port": 14230,\n  "path": "/notes/welcome.md"\n}',
      'plugin:localhost|stop': '{\n  "rid": 2\n}',
      'plugin:webauthn|register_passkey': '{\n  "rp_id": "vein.blood-lang.org",\n  "user_name": "dev@blood-lang.org",\n  "challenge": "vein-fido2-challenge-v020"\n}',
      'plugin:webauthn|authenticate_passkey': '{\n  "rp_id": "vein.blood-lang.org",\n  "challenge": "vein-fido2-assert-v020"\n}',
      'plugin:webauthn|list_credentials': '{}',
      sync_markdown_to_sqlite: '{\n  "path": "/notes/welcome.md",\n  "tag": "migrated"\n}',
      query_notes_by_tag: '{\n  "tag": "migrated"\n}',
    };
    let nextPayload = defaults[cmd];
    if (!nextPayload) {
      const parsedCmd = report.commands.find((c) => c.name === cmd);
      if (parsedCmd && parsedCmd.params.length > 0) {
        const sampleObj: Record<string, unknown> = {};
        for (const p of parsedCmd.params) {
          const t = p.type.trim();
          if (t.startsWith('State<') || t.startsWith('Channel<')) continue;
          if (t === 'bool') sampleObj[p.name] = true;
          else if (/^(u8|u16|u32|u64|i8|i16|i32|i64|f32|f64)$/.test(t)) sampleObj[p.name] = 1;
          else if (t.startsWith('[')) sampleObj[p.name] = [];
          else sampleObj[p.name] = `sample-${p.name}`;
        }
        nextPayload =
          Object.keys(sampleObj).length > 0 ? JSON.stringify(sampleObj, null, 2) : '{}';
      } else {
        nextPayload = '{}';
      }
    }
    setPlayPayload(nextPayload);
    if (playIsolationToken.startsWith('vein-aes-gcm:v2:')) {
      try {
        setPlayIsolationToken(
          createIsolationEnvelope(cmd, JSON.parse(nextPayload) as Record<string, unknown>),
        );
      } catch {
        setPlayIsolationToken('');
      }
    }
  };

  const handleGenerateValidIsolationToken = () => {
    try {
      const parsedArgs = JSON.parse(playPayload || '{}') as Record<string, unknown>;
      setPlayIsolationToken(createIsolationEnvelope(playCommand, parsedArgs));
    } catch {
      setPlayIsolationToken(createIsolationEnvelope(playCommand, {}));
    }
  };

  const handleRunPlayground = () => {
    try {
      const parsedArgs = JSON.parse(playPayload || '{}') as Record<string, unknown>;
      const options: InvokeOptions = {};
      if (playWebviewLabel.trim()) options.webviewLabel = playWebviewLabel.trim();
      if (playOriginUrl.trim()) options.originUrl = playOriginUrl.trim();
      if (playIsolationToken.trim()) options.isolationToken = playIsolationToken.trim();
      const res = onInvoke('main', playCommand, parsedArgs, options);
      setPlayResult(JSON.stringify(res.ok ? res.data : res.error, null, 2));
    } catch (err) {
      setPlayResult(`JSON 파싱 오류: ${(err as Error).message}`);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
      {/* Header & Runtime Engine Controls */}
      <div className="mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            실시간 Vein 데스크톱 런타임
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            게스트 WebView에서 <span className="font-mono text-slate-800">invoke()</span>를 실행하고 Blood{' '}
            <span className="font-mono text-slate-800">needs</span> 이펙트, ACL 스코프 및{' '}
            <span className="font-mono text-slate-800">std.sys.MemFs</span> 변화를 실시간으로 검증합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex flex-wrap items-center p-0.5 bg-slate-200/70 rounded-lg">
            {ENGINES.map((eng) => (
              <button
                key={eng.id}
                type="button"
                onClick={() => onChangeEngine(eng.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  runtime.engine === eng.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {eng.shortLabel}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSpawnWindow}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>새 창 열기</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onResetRuntime();
              setSelectedNotePath('/notes/welcome.md');
              setDraftPath('/notes/welcome.md');
              setDraftContent(INITIAL_MEM_FS['/notes/welcome.md'] ?? '');
              setWebviewBanner({ kind: 'ok', text: 'MemFs 및 IPC 트레이스를 초기화했습니다.' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>초기화</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_410px] gap-6 items-start">
        {/* Left Primary Stage: Native Window Simulation + Secondary Windows + IPC Playground */}
        <div className="space-y-6 min-w-0">
          {/* Primary Simulated OS Desktop Window */}
          <section
            aria-label="Vein 메인 데스크톱 윈도우"
            className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs"
          >
            {/* OS Window Chrome */}
            <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                <Monitor className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-900 truncate">
                  {mainWindow.title}
                </span>
                <span className="text-xs text-slate-500 font-mono truncate">
                  · vein://localhost · {runtime.engine}
                </span>
              </div>
              <div className="flex items-center gap-2 max-w-full overflow-hidden text-xs font-mono text-slate-500 tabular-nums">
                <span className="truncate">ACL: {activeCapabilityFile}</span>
                <span aria-hidden="true" className="shrink-0">·</span>
                <span className="shrink-0">활성 창 {runtime.windows.length}개</span>
              </div>
            </div>

            {/* Guest App Action Toolbar */}
            <div className="px-4 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCreateNewDraft}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>새 노트</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenDialog}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>대화상자 열기</span>
                </button>
                <button
                  type="button"
                  onClick={handleStreamExport}
                  className="px-3 py-1.5 text-xs font-medium text-red-800 bg-red-50/70 border border-red-200 hover:bg-red-100/70 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  Channel 스트림 내보내기
                </button>
                <button
                  type="button"
                  onClick={() => handleTrayAction('new_note')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  트레이: 새 노트
                </button>
                <button
                  type="button"
                  onClick={handleSyncTitle}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  윈도우 제목 동기화
                </button>
                <button
                  type="button"
                  onClick={handleSystemInfo}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  시스템 정보 조회
                </button>
              </div>
            </div>

            {/* Guest App Inline Status / Error Feedback */}
            {webviewBanner && (
              <div
                role="status"
                className={`px-4 py-2.5 text-xs border-b ${
                  webviewBanner.kind === 'error'
                    ? 'bg-red-50 text-red-800 border-red-200 font-medium'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {webviewBanner.kind === 'error' ? 'IPC 오류 — ' : 'IPC 응답 — '}
                <span className="font-mono">{webviewBanner.text}</span>
              </div>
            )}

            {/* Split Guest Notes App UI */}
            <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] min-h-[340px]">
              {/* Notes List */}
              <div className="border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/50">
                <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>/notes 목록</span>
                  <span className="font-mono tabular-nums text-slate-500">{notePaths.length}</span>
                </div>
                <ul className="divide-y divide-slate-100">
                  {notePaths.length === 0 ? (
                    <li className="px-3.5 py-6 text-xs text-slate-500 text-center">
                      저장된 노트가 없습니다.
                    </li>
                  ) : (
                    notePaths.map((path) => {
                      const active = path === selectedNotePath;
                      const content = runtime.memFs[path] ?? '';
                      const title = (content.split('\n')[0] ?? path).replace(/^#\s*/, '');
                      return (
                        <li key={path}>
                          <button
                            type="button"
                            onClick={() => handleOpenNote(path)}
                            className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                              active ? 'bg-white text-red-800' : 'hover:bg-white/70 text-slate-800'
                            }`}
                          >
                            <div className="text-xs font-semibold truncate">{title}</div>
                            <div className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
                              {path}
                            </div>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>

              {/* Note Editor */}
              <div className="p-4 flex flex-col gap-3 bg-white">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <label htmlFor="guest-note-path" className="text-xs font-medium text-slate-600 shrink-0">
                    파일 경로
                  </label>
                  <input
                    id="guest-note-path"
                    type="text"
                    value={draftPath}
                    onChange={(e) => setDraftPath(e.target.value)}
                    placeholder="/notes/example.md"
                    className="flex-1 px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleSaveNote}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>노트 저장</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteNote}
                      aria-label="현재 노트 삭제"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>삭제</span>
                    </button>
                  </div>
                </div>

                <label htmlFor="guest-note-body" className="sr-only">
                  노트 본문 내용
                </label>
                <textarea
                  id="guest-note-body"
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  rows={10}
                  className="w-full flex-1 p-3 text-sm leading-6 text-slate-800 bg-slate-50/60 border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-red-700 focus:bg-white resize-y"
                />
              </div>
            </div>
          </section>

          {/* Secondary Multi-Window Subscribers */}
          {secondaryWindows.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {secondaryWindows.map((win) => (
                <section
                  key={win.label}
                  aria-label={`보조 윈도우 ${win.label}`}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div className="px-3.5 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-800 truncate">
                      {win.title}{' '}
                      <span className="font-mono font-normal text-slate-500">({win.label})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCloseWindow(win.label)}
                      aria-label={`${win.label} 창 닫기`}
                      className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="p-3.5">
                    <div className="text-xs font-medium text-slate-600 mb-2">
                      EventBus 구독 로그 (listen(&quot;*&quot;))
                    </div>
                    {runtime.events.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        메인 창에서 노트를 저장하면 실시간 이벤트가 수신됩니다.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 max-h-36 overflow-y-auto font-mono text-[11px]">
                        {runtime.events.slice(0, 6).map((ev) => (
                          <li
                            key={ev.seq}
                            className="flex items-center justify-between gap-2 text-slate-700 border-b border-slate-100 pb-1"
                          >
                            <span className="font-semibold text-red-700">{ev.event}</span>
                            <span className="text-slate-400 tabular-nums">#{ev.seq} · {ev.timestamp}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* Direct IPC Invoke Playground */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  직접 IPC invoke() 호출 테스트
                </h2>
                <p className="text-xs text-slate-500">
                  워크스페이스에서 파싱된 Blood <span className="font-mono">@command</span>에 임의 JSON 인자를 전달합니다.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunPlayground}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>invoke() 실행</span>
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <div>
                  <label htmlFor="ipc-cmd-select" className="block text-xs font-medium text-slate-600 mb-1">
                    대상 @command
                  </label>
                  <select
                    id="ipc-cmd-select"
                    value={playCommand}
                    onChange={(e) => handleSelectPlayCommand(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700"
                  >
                    {availableCommands.map((cmd) => (
                      <option key={cmd} value={cmd}>
                        {cmd}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ipc-json-args" className="block text-xs font-medium text-slate-600 mb-1">
                    JSON 인자 (payload)
                  </label>
                  <textarea
                    id="ipc-json-args"
                    value={playPayload}
                    onChange={(e) => setPlayPayload(e.target.value)}
                    rows={4}
                    spellCheck={false}
                    className="w-full p-2.5 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="ipc-webview-label" className="block text-[11px] font-medium text-slate-500 mb-1">
                      WebView 라벨 (선택)
                    </label>
                    <input
                      id="ipc-webview-label"
                      type="text"
                      value={playWebviewLabel}
                      onChange={(e) => setPlayWebviewLabel(e.target.value)}
                      placeholder="main 또는 child-1"
                      className="w-full px-2.5 py-1.5 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ipc-origin-url" className="block text-[11px] font-medium text-slate-500 mb-1">
                      호출 출처 URL (remote.urls 검증)
                    </label>
                    <input
                      id="ipc-origin-url"
                      type="text"
                      value={playOriginUrl}
                      onChange={(e) => setPlayOriginUrl(e.target.value)}
                      placeholder="vein://localhost"
                      className="w-full px-2.5 py-1.5 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label htmlFor="ipc-isolation-token" className="text-[11px] font-medium text-slate-500">
                      Isolation AEAD 봉투 토큰 (선택)
                    </label>
                    <button
                      type="button"
                      onClick={handleGenerateValidIsolationToken}
                      className="text-[11px] font-semibold text-red-700 hover:underline whitespace-nowrap cursor-pointer"
                    >
                      유효 AEAD 서명 생성
                    </button>
                  </div>
                  <input
                    id="ipc-isolation-token"
                    type="text"
                    value={playIsolationToken}
                    onChange={(e) => setPlayIsolationToken(e.target.value)}
                    placeholder="비워두면 기본 신뢰 · vein-aes-gcm:v2:<nonce>:<tag>"
                    className="w-full px-2.5 py-1.5 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-col">
                <span className="block text-xs font-medium text-slate-600 mb-1">
                  반환된 IpcResponse (커스텀 Blood @command 실시간 실행 지원)
                </span>
                <pre className="flex-1 p-3 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg overflow-auto max-h-64">
                  {playResult ?? 'invoke() 실행 버튼을 눌러 응답을 확인하세요.'}
                </pre>
              </div>
            </div>
          </section>
        </div>

        {/* Right Panel: IPC Trace / MemFs / Live ACL Toggles */}
        <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-2 border-b border-slate-200 bg-slate-50/70">
            <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setInspectorTab('trace')}
                className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  inspectorTab === 'trace'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                IPC 추적 ({runtime.traces.length})
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('memfs')}
                className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  inspectorTab === 'memfs'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                MemFs ({Object.keys(runtime.memFs).length})
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('acl')}
                className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  inspectorTab === 'acl'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                실시간 권한
              </button>
            </div>
          </div>

          {inspectorTab === 'trace' && (
            <div className="max-h-[680px] overflow-y-auto">
              {runtime.traces.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  아직 기록된 IPC 호출이 없습니다. 왼쪽 데스크톱 창에서 노트를 열거나 저장해 보세요.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {runtime.traces.map((trace) => {
                    const expanded = selectedTraceId === trace.id;
                    const statusLabel =
                      trace.status === 'ok'
                        ? '허용'
                        : trace.status === 'denied'
                          ? '차단'
                          : '오류';
                    const statusClass =
                      trace.status === 'ok'
                        ? 'text-emerald-700'
                        : trace.status === 'denied'
                          ? 'text-red-700'
                          : 'text-amber-700';

                    return (
                      <li key={trace.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedTraceId(expanded ? null : trace.id)}
                          className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono font-semibold text-slate-900 truncate">
                              {trace.command}
                            </span>
                            <span className={`font-semibold shrink-0 ${statusClass}`}>
                              {statusLabel}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                            <span className="truncate">
                              needs: {trace.effects.length > 0 ? trace.effects.join(', ') : 'pure'}
                            </span>
                            <span className="shrink-0">{trace.elapsedUs}µs</span>
                          </div>
                        </button>
                        {expanded && (
                          <div className="px-4 pb-3 bg-slate-50/80 border-t border-slate-100 space-y-2 text-[11px] font-mono">
                            <div className="pt-2 text-slate-500">
                              권한: {trace.requiredPermission || '없음'} · 창: {trace.windowLabel}
                            </div>
                            <pre className="p-2 bg-white border border-slate-200 rounded overflow-x-auto text-slate-700">
                              {JSON.stringify(
                                { args: trace.requestArgs, response: trace.response },
                                null,
                                2,
                              )}
                            </pre>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {inspectorTab === 'memfs' && (
            <div className="max-h-[680px] overflow-y-auto divide-y divide-slate-100">
              <div className="px-4 py-2.5 text-xs text-slate-500 bg-slate-50/50">
                Blood <span className="font-mono text-slate-700">provide {'{ std.sys.MemFs }'}</span> 가상 파일시스템 상태
              </div>
              {Object.entries(runtime.memFs)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([path, content]) => (
                  <div key={path} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="font-semibold text-slate-900 truncate">{path}</span>
                      <span className="text-slate-500 tabular-nums shrink-0">
                        {new TextEncoder().encode(content).length} B
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2 whitespace-pre-wrap">
                      {content}
                    </p>
                  </div>
                ))}
            </div>
          )}

          {inspectorTab === 'acl' && (
            <div className="max-h-[680px] overflow-y-auto divide-y divide-slate-100">
              <div className="px-4 py-2.5 text-xs text-slate-600 bg-slate-50/50 space-y-1">
                <div>
                  토글 변경은 <span className="font-mono">{activeCapabilityFile}</span>에 즉시 반영됩니다.
                </div>
                {isMobileEngine && (
                  <div className="text-red-700 font-medium">
                    현재 모바일 엔진({runtime.engine})은 <span className="font-mono">capabilities/mobile.json</span> 샌드박스를 적용 중이며 데스크톱 전용 트레이·멀티윈도우·사이드카 권한이 기본 차단되어 있습니다.
                  </div>
                )}
              </div>
              {MANAGED_PERMISSIONS.map((perm) => {
                const enabled = enabledPermissions.has(perm.id);
                return (
                  <div
                    key={perm.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-semibold text-slate-900 truncate">
                        {perm.label}
                      </div>
                      <div className="text-[11px] text-slate-500">{perm.scopeNote}</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`${perm.label} 권한 토글`}
                      onClick={() => onTogglePermission(perm.id, activeCapabilityFile)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        enabled
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
                      }`}
                    >
                      {enabled ? '허용' : '차단'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
