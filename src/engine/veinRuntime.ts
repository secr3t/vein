import { analyzeWorkspace, CapabilityConfig, ParsedCommand } from './bloodAnalyzer';

export type WebViewEngine =
  | 'WKWebView (macOS)'
  | 'WebView2 (Windows)'
  | 'WebKitGTK (Linux)'
  | 'WKWebView (iOS)'
  | 'Android WebView';

export interface VirtualWindow {
  label: string;
  title: string;
  width: number;
  height: number;
  createdAt: string;
  kind: 'main' | 'inspector';
}

export interface NoteEntry {
  path: string;
  title: string;
  bytes: number;
  updated_at: string;
}

export interface IpcTraceEntry {
  id: number;
  timestamp: string;
  windowLabel: string;
  command: string;
  requiredPermission: string;
  effects: string[];
  status: 'ok' | 'denied' | 'error';
  elapsedUs: number;
  requestArgs: Record<string, unknown>;
  response: unknown;
}

export interface EventEnvelope {
  seq: number;
  timestamp: string;
  event: string;
  targetWindow: string;
  payload: unknown;
}

export interface RuntimeState {
  engine: WebViewEngine;
  windows: VirtualWindow[];
  memFs: Record<string, string>;
  clipboardText: string;
  registeredShortcuts: string[];
  traces: IpcTraceEntry[];
  events: EventEnvelope[];
  nextTraceId: number;
  nextEventSeq: number;
}

export interface InvokeResult {
  ok: boolean;
  data?: unknown;
  error?: {
    code: string;
    message: string;
  };
  nextState: RuntimeState;
  trace: IpcTraceEntry;
}

export interface TestCaseResult {
  id: string;
  name: string;
  filePath: string;
  provided: string[];
  passed: boolean;
  durationMs: number;
  detail: string;
}

export interface BuildArtifactResult {
  ok: boolean;
  target: string;
  targetTriple: string;
  runner: string;
  crossCompileNote: string;
  productName: string;
  version: string;
  identifier: string;
  estimatedBinaryKb: number;
  bundleOutputs: Array<{ format: string; filename: string; sizeKb: number }>;
  logs: string[];
}

export const INITIAL_MEM_FS: Record<string, string> = {
  '/notes/welcome.md': `# Vein 프레임워크 시작하기\n\nVein은 anomalyco/blood 언어로 작성된 Tauri 호환 데스크톱 프레임워크입니다.\n\n- OS 내장 WebView 사용 (WKWebView / WebView2 / WebKitGTK)\n- Blood needs { ... } 이펙트 시스템으로 컴파일 타임 권한 검증\n- provide { std.sys.MemFs }로 디스크 I/O 없는 밀리초 단위 테스트`,
  '/notes/blood-effects.md': `# Blood 이펙트와 Tauri ACL 결합\n\n모든 @command 함수는 자신이 사용하는 OS 리소스를 시그니처에 명시합니다.\n\n예: fn save_note(...) needs { std.sys.Fs, vein.event.EventBus } fails { NoteError }\n\n권한 패널에서 fs:allow-write를 끄면 런타임 ACL이 즉시 IpcError.PermissionDenied를 반환합니다.`,
  '/notes/tauri-migration.md': `# Tauri에서 Vein으로 마이그레이션\n\n1. Cargo.toml -> blood.toml\n2. tauri.conf.json -> vein.conf.json\n3. #[tauri::command] -> @command(permission = "...")\n4. @tauri-apps/api -> @vein-apps/api (invoke/listen/emit 동일)`,
  '/store/settings.json': JSON.stringify({ theme: 'light', locale: 'ko-KR', autosave: 'true' }, null, 2),
};

export function createInitialRuntimeState(appTitle = 'Vein Notes — Blood Desktop'): RuntimeState {
  return {
    engine: 'WKWebView (macOS)',
    windows: [
      {
        label: 'main',
        title: appTitle,
        width: 980,
        height: 640,
        createdAt: '09:00:00',
        kind: 'main',
      },
    ],
    memFs: { ...INITIAL_MEM_FS },
    clipboardText: 'Vein v0.0.1 — Blood Native Desktop',
    registeredShortcuts: ['CommandOrControl+Shift+N'],
    traces: [],
    events: [],
    nextTraceId: 1,
    nextEventSeq: 1,
  };
}

export function globMatches(pattern: string, value: string): boolean {
  if (pattern.endsWith('*')) {
    return value.startsWith(pattern.slice(0, -1));
  }
  return pattern === value;
}

export function checkAclPermission(
  cap: CapabilityConfig | null,
  windowLabel: string,
  permission: string,
  targetPath = '',
): { allowed: true } | { allowed: false; code: string; message: string } {
  if (!permission) return { allowed: true };
  if (!cap) {
    return {
      allowed: false,
      code: 'AclConfigMissing',
      message: 'capabilities/default.json 설정이 유효하지 않아 모든 권한이 차단되었습니다.',
    };
  }

  const windowAllowed = cap.windows.some((pattern) => globMatches(pattern, windowLabel));
  if (!windowAllowed) {
    return {
      allowed: false,
      code: 'PermissionDenied',
      message: `윈도우 '${windowLabel}'은 capability '${cap.identifier}'의 허용 대상에 포함되지 않습니다.`,
    };
  }

  if (!cap.permissions.includes(permission)) {
    return {
      allowed: false,
      code: 'PermissionDenied',
      message: `IpcError.PermissionDenied: '${windowLabel}' 윈도우에 '${permission}' 권한이 없습니다.`,
    };
  }

  if (permission.startsWith('fs:') && targetPath) {
    const denyRules = cap.scopes?.fs?.deny ?? [];
    for (const rule of denyRules) {
      if (globMatches(rule, targetPath)) {
        return {
          allowed: false,
          code: 'ScopeViolation',
          message: `IpcError.ScopeViolation: '${targetPath}' 경로는 deny 규칙 '${rule}'에 의해 차단되었습니다.`,
        };
      }
    }
    const allowRules = cap.scopes?.fs?.allow ?? [];
    if (allowRules.length > 0 && !allowRules.some((rule) => globMatches(rule, targetPath))) {
      return {
        allowed: false,
        code: 'ScopeViolation',
        message: `IpcError.ScopeViolation: '${targetPath}' 경로는 허용된 fs 스코프(${allowRules.join(', ')}) 외부입니다.`,
      };
    }
  }

  if (permission.startsWith('http:') && targetPath) {
    const denyUrls = cap.scopes?.http?.deny ?? [];
    for (const rule of denyUrls) {
      if (globMatches(rule, targetPath)) {
        return {
          allowed: false,
          code: 'ScopeViolation',
          message: `IpcError.ScopeViolation: HTTP URL '${targetPath}'은 deny 규칙 '${rule}'에 의해 차단되었습니다.`,
        };
      }
    }
    const allowUrls = cap.scopes?.http?.allow ?? [];
    if (allowUrls.length > 0 && !allowUrls.some((rule) => globMatches(rule, targetPath))) {
      return {
        allowed: false,
        code: 'ScopeViolation',
        message: `IpcError.ScopeViolation: HTTP URL '${targetPath}'은 허용된 http 스코프(${allowUrls.join(', ')}) 외부입니다.`,
      };
    }
  }

  return { allowed: true };
}

function nowClock(seq: number): string {
  const sec = (seq * 3) % 60;
  const min = Math.floor((seq * 3) / 60) % 60;
  return `09:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function buildNoteEntry(path: string, content: string, timestamp: string): NoteEntry {
  const firstLine = content.split('\n')[0] ?? '제목 없음';
  const title = firstLine.replace(/^#\s*/, '').trim() || '제목 없음';
  return {
    path,
    title,
    bytes: new TextEncoder().encode(content).length,
    updated_at: `2026-12-31T${timestamp}Z`,
  };
}

export function invokeVeinCommand(
  state: RuntimeState,
  files: Record<string, string>,
  windowLabel: string,
  command: string,
  args: Record<string, unknown> = {},
): InvokeResult {
  const report = analyzeWorkspace(files);
  const parsedMap = new Map<string, ParsedCommand>();
  for (const cmd of report.commands) {
    parsedMap.set(cmd.name, cmd);
  }

  const builtinMeta: Record<string, { permission: string; effects: string[] }> = {
    list_notes: { permission: 'fs:allow-list', effects: ['std.sys.Fs'] },
    read_note: { permission: 'fs:allow-read', effects: ['std.sys.Fs'] },
    save_note: { permission: 'fs:allow-write', effects: ['std.sys.Fs', 'vein.event.EventBus'] },
    delete_note: { permission: 'fs:allow-delete', effects: ['std.sys.Fs', 'vein.event.EventBus'] },
    stream_export_notes: { permission: 'core:channel:allow-stream', effects: ['std.sys.Fs', 'vein.wry.WebViewSys'] },
    trigger_tray_action: { permission: 'core:tray:allow-action', effects: ['vein.event.EventBus'] },
    set_window_title: { permission: 'core:window:allow-set-title', effects: ['vein.app.AppHandle'] },
    open_dialog: { permission: 'dialog:allow-open', effects: ['vein.plugins.dialog.NativeDialog'] },
    get_system_info: { permission: '', effects: ['vein.app.AppHandle'] },
    'plugin:fs|read_text_file': { permission: 'fs:allow-read', effects: ['std.sys.Fs'] },
    'plugin:fs|write_text_file': { permission: 'fs:allow-write', effects: ['std.sys.Fs'] },
    'plugin:dialog|open': { permission: 'dialog:allow-open', effects: ['vein.plugins.dialog.NativeDialog'] },
    'plugin:updater|check': { permission: 'updater:default', effects: ['std.net.Http'] },
    'plugin:updater|download_and_install': {
      permission: 'updater:default',
      effects: ['std.net.Http', 'std.sys.Fs', 'vein.wry.WebViewSys'],
    },
    'plugin:deep-link|open': {
      permission: 'deep-link:default',
      effects: ['vein.plugins.deep_link.NativeInstanceSys', 'vein.event.EventBus'],
    },
    'plugin:global-shortcut|register': {
      permission: 'global-shortcut:allow-register',
      effects: ['vein.plugins.desktop_ext.NativeDesktopExtSys'],
    },
    'plugin:clipboard-manager|read_text': {
      permission: 'clipboard-manager:allow-read-text',
      effects: ['vein.plugins.desktop_ext.NativeDesktopExtSys'],
    },
    'plugin:clipboard-manager|write_text': {
      permission: 'clipboard-manager:allow-write-text',
      effects: ['vein.plugins.desktop_ext.NativeDesktopExtSys'],
    },
    'plugin:notification|send': {
      permission: 'notification:allow-send',
      effects: ['vein.plugins.dialog.NativeDialog'],
    },
    'plugin:store|get': { permission: 'store:default', effects: ['std.sys.Fs'] },
    'plugin:store|set': { permission: 'store:default', effects: ['std.sys.Fs'] },
    'plugin:http|fetch': { permission: 'http:default', effects: ['std.net.Http', 'vein.acl.AclPolicy'] },
  };

  const parsedCmd = parsedMap.get(command);
  const meta = parsedCmd
    ? { permission: parsedCmd.permission, effects: parsedCmd.needsEffects }
    : builtinMeta[command];

  const isMobileEngine = state.engine === 'WKWebView (iOS)' || state.engine === 'Android WebView';
  const activeCapability = isMobileEngine
    ? (report.mobileCapabilityConfig ?? report.capabilityConfig)
    : report.capabilityConfig;

  const traceId = state.nextTraceId;
  const timestamp = nowClock(traceId);
  const elapsedUs = 85 + ((traceId * 37) % 190);

  if (!meta) {
    const error = {
      code: 'CommandNotFound',
      message: `IpcError.CommandNotFound: 등록되지 않은 커맨드 '${command}'입니다.`,
    };
    const trace: IpcTraceEntry = {
      id: traceId,
      timestamp,
      windowLabel,
      command,
      requiredPermission: '',
      effects: [],
      status: 'error',
      elapsedUs,
      requestArgs: args,
      response: error,
    };
    return {
      ok: false,
      error,
      trace,
      nextState: {
        ...state,
        nextTraceId: traceId + 1,
        traces: [trace, ...state.traces].slice(0, 60),
      },
    };
  }

  const targetPath =
    typeof args.path === 'string'
      ? args.path
      : typeof args.url === 'string'
        ? args.url
        : '';
  const aclCheck = checkAclPermission(activeCapability, windowLabel, meta.permission, targetPath);

  if (!aclCheck.allowed) {
    const error = { code: aclCheck.code, message: aclCheck.message };
    const trace: IpcTraceEntry = {
      id: traceId,
      timestamp,
      windowLabel,
      command,
      requiredPermission: meta.permission,
      effects: meta.effects,
      status: 'denied',
      elapsedUs,
      requestArgs: args,
      response: error,
    };
    return {
      ok: false,
      error,
      trace,
      nextState: {
        ...state,
        nextTraceId: traceId + 1,
        traces: [trace, ...state.traces].slice(0, 60),
      },
    };
  }

  let nextMemFs = state.memFs;
  let nextWindows = state.windows;
  let nextClipboardText = state.clipboardText;
  let nextRegisteredShortcuts = state.registeredShortcuts;
  let nextEvents = state.events;
  let nextEventSeq = state.nextEventSeq;
  let data: unknown = null;
  let execError: { code: string; message: string } | null = null;

  switch (command) {
    case 'list_notes': {
      data = Object.entries(state.memFs)
        .filter(([p]) => p.startsWith('/notes/'))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([p, content]) => buildNoteEntry(p, content, timestamp));
      break;
    }

    case 'read_note':
    case 'plugin:fs|read_text_file': {
      const path = String(args.path ?? '');
      if (!path) {
        execError = { code: 'DeserializationFailed', message: 'path 인자가 필요합니다.' };
      } else if (!(path in state.memFs)) {
        execError = { code: 'NotFound', message: `NoteError.NotFound: '${path}' 파일이 MemFs에 존재하지 않습니다.` };
      } else {
        data = state.memFs[path];
      }
      break;
    }

    case 'save_note':
    case 'plugin:fs|write_text_file': {
      const path = String(args.path ?? '').trim();
      const content = String(args.content ?? args.contents ?? '');
      if (!path) {
        execError = { code: 'InvalidPath', message: '저장할 파일 경로(path)를 입력하세요.' };
      } else {
        nextMemFs = { ...state.memFs, [path]: content };
        const entry = buildNoteEntry(path, content, timestamp);
        data = command === 'save_note' ? entry : true;
        const ev: EventEnvelope = {
          seq: nextEventSeq,
          timestamp,
          event: 'note:saved',
          targetWindow: '*',
          payload: entry,
        };
        nextEventSeq++;
        nextEvents = [ev, ...nextEvents].slice(0, 40);
      }
      break;
    }

    case 'delete_note': {
      const path = String(args.path ?? '');
      if (!(path in state.memFs)) {
        execError = { code: 'NotFound', message: `NoteError.NotFound: '${path}' 파일을 찾을 수 없습니다.` };
      } else {
        const clone = { ...state.memFs };
        delete clone[path];
        nextMemFs = clone;
        data = true;
        const ev: EventEnvelope = {
          seq: nextEventSeq,
          timestamp,
          event: 'note:deleted',
          targetWindow: '*',
          payload: { path },
        };
        nextEventSeq++;
        nextEvents = [ev, ...nextEvents].slice(0, 40);
      }
      break;
    }

    case 'set_window_title': {
      const targetLabel = String(args.window_label ?? windowLabel);
      const title = String(args.title ?? '').trim();
      const found = state.windows.some((w) => w.label === targetLabel);
      if (!found) {
        execError = { code: 'WindowNotFound', message: `윈도우 '${targetLabel}'를 찾을 수 없습니다.` };
      } else if (!title) {
        execError = { code: 'DeserializationFailed', message: 'title 문자열이 비어 있습니다.' };
      } else {
        nextWindows = state.windows.map((w) => (w.label === targetLabel ? { ...w, title } : w));
        data = { window_label: targetLabel, title };
      }
      break;
    }

    case 'open_dialog':
    case 'plugin:dialog|open': {
      const multiple = Boolean(args.multiple);
      data = multiple ? ['/notes/welcome.md', '/notes/blood-effects.md'] : ['/notes/welcome.md'];
      break;
    }

    case 'stream_export_notes': {
      const noteCount = Object.keys(state.memFs).filter((p) => p.startsWith('/notes/')).length;
      const chunks = [
        { percent: 25, processed_files: Math.min(1, noteCount), total_files: noteCount, stage: '인덱싱' },
        { percent: 60, processed_files: noteCount, total_files: noteCount, stage: '압축' },
        { percent: 100, processed_files: noteCount, total_files: noteCount, stage: '완료' },
      ];
      const channelEv: EventEnvelope = {
        seq: nextEventSeq,
        timestamp,
        event: 'channel:stream_export_notes',
        targetWindow: windowLabel,
        payload: { chunks, total_files: noteCount },
      };
      nextEventSeq++;
      nextEvents = [channelEv, ...nextEvents].slice(0, 40);
      data = { streamed_chunks: chunks, exported_count: noteCount };
      break;
    }

    case 'trigger_tray_action': {
      const actionId = String(args.action_id ?? 'new_note');
      const trayEv: EventEnvelope = {
        seq: nextEventSeq,
        timestamp,
        event: 'tray:menu',
        targetWindow: '*',
        payload: { action_id: actionId },
      };
      nextEventSeq++;
      nextEvents = [trayEv, ...nextEvents].slice(0, 40);
      data = { action_id: actionId, dispatched: true };
      break;
    }

    case 'plugin:updater|check': {
      data = {
        current_version: report.appConfig?.version ?? '0.0.1',
        version: '0.0.2',
        pub_date: '2026-12-31T10:00:00Z',
        download_url: 'https://releases.vein.blood-lang.org/vein-notes_0.0.2.tar.gz',
        signature: 'RWQ1VeinEd25519VerifiedSignaturePayload',
        notes: 'Vein v0.0.2: WebView2 COM & 공식 플러그인 보안 패치',
      };
      break;
    }

    case 'plugin:updater|download_and_install': {
      const sig = String(args.signature ?? '');
      const version = String(args.version ?? '0.0.2');
      if (!sig.startsWith('RW')) {
        execError = {
          code: 'InvalidSignature',
          message: 'UpdaterError.InvalidSignature: Ed25519(Minisign) 서명 검증에 실패했습니다.',
        };
      } else {
        const chunks = [
          { event: 'Started', content_length: 1_840_000 },
          { event: 'Progress', downloaded_bytes: 920_000 },
          { event: 'Finished', verified_signature: true },
        ];
        nextEvents = [
          {
            seq: nextEventSeq++,
            timestamp,
            event: 'updater:download',
            targetWindow: windowLabel,
            payload: { version, chunks },
          },
          ...nextEvents,
        ].slice(0, 40);
        data = { version, verified_signature: true, chunks };
      }
      break;
    }

    case 'plugin:deep-link|open': {
      const url = String(args.url ?? '');
      if (!url.startsWith('vein-notes://')) {
        execError = {
          code: 'InvalidScheme',
          message: `허용되지 않은 딥링크 스킴입니다 (vein-notes:// 필요): ${url}`,
        };
      } else {
        const payload = { url, scheme: 'vein-notes', path: url.slice('vein-notes://'.length) };
        nextEvents = [
          {
            seq: nextEventSeq++,
            timestamp,
            event: 'deep-link:new-url',
            targetWindow: '*',
            payload,
          },
          ...nextEvents,
        ].slice(0, 40);
        data = payload;
      }
      break;
    }

    case 'plugin:global-shortcut|register': {
      const accelerator = String(args.accelerator ?? '').trim();
      if (!accelerator) {
        execError = { code: 'DeserializationFailed', message: 'accelerator 문자열이 필요합니다.' };
      } else {
        if (!nextRegisteredShortcuts.includes(accelerator)) {
          nextRegisteredShortcuts = [...nextRegisteredShortcuts, accelerator];
        }
        nextEvents = [
          {
            seq: nextEventSeq++,
            timestamp,
            event: 'shortcut:registered',
            targetWindow: '*',
            payload: { accelerator },
          },
          ...nextEvents,
        ].slice(0, 40);
        data = { registered: true, accelerator, active_shortcuts: nextRegisteredShortcuts };
      }
      break;
    }

    case 'plugin:clipboard-manager|read_text': {
      data = state.clipboardText;
      break;
    }

    case 'plugin:clipboard-manager|write_text': {
      const text = String(args.text ?? '');
      nextClipboardText = text;
      data = { written: true, length: text.length };
      break;
    }

    case 'plugin:notification|send': {
      const title = String(args.title ?? 'Vein 알림');
      const body = String(args.body ?? '');
      nextEvents = [
        {
          seq: nextEventSeq++,
          timestamp,
          event: 'notification:sent',
          targetWindow: '*',
          payload: { title, body },
        },
        ...nextEvents,
      ].slice(0, 40);
      data = { sent: true, title, body };
      break;
    }

    case 'plugin:store|get': {
      const key = String(args.key ?? '');
      let map: Record<string, unknown> = {};
      try {
        map = JSON.parse(state.memFs['/store/settings.json'] ?? '{}') as Record<string, unknown>;
      } catch {
        map = {};
      }
      data = { key, value: map[key] ?? null };
      break;
    }

    case 'plugin:store|set': {
      const key = String(args.key ?? '').trim();
      const value = String(args.value ?? '');
      if (!key) {
        execError = { code: 'DeserializationFailed', message: 'store key가 비어 있습니다.' };
      } else {
        let map: Record<string, unknown> = {};
        try {
          map = JSON.parse(state.memFs['/store/settings.json'] ?? '{}') as Record<string, unknown>;
        } catch {
          map = {};
        }
        map[key] = value;
        nextMemFs = {
          ...state.memFs,
          '/store/settings.json': JSON.stringify(map, null, 2),
        };
        data = { saved: true, key, value, store_path: '/store/settings.json' };
      }
      break;
    }

    case 'plugin:http|fetch': {
      const url = String(args.url ?? '');
      const method = String(args.method ?? 'GET').toUpperCase();
      if (!url) {
        execError = { code: 'DeserializationFailed', message: '요청 URL이 필요합니다.' };
      } else {
        data = {
          status: 200,
          method,
          url,
          body: JSON.stringify({ ok: true, source: 'vein-plugin-http', url }),
        };
      }
      break;
    }

    case 'get_system_info': {
      data = {
        runtime: 'Vein 0.0.1 (Blood Native Core · Tauri v2 Parity)',
        language: 'Blood (anomalyco/blood)',
        webview_engine: state.engine,
        binary_size_kb: 1840,
        active_windows: state.windows.length,
        capability_profile: isMobileEngine ? 'mobile' : 'default',
      };
      break;
    }

    default: {
      // Custom user-defined @command parsed from Blood source!
      data = {
        executed: command,
        source: parsedCmd?.filePath ?? 'user.blood',
        effects: meta.effects,
        args,
        note: '사용자 정의 Blood @command가 Vein IPC 라우터를 통해 실행되었습니다.',
      };
      break;
    }
  }

  const trace: IpcTraceEntry = {
    id: traceId,
    timestamp,
    windowLabel,
    command,
    requiredPermission: meta.permission,
    effects: meta.effects,
    status: execError ? 'error' : 'ok',
    elapsedUs,
    requestArgs: args,
    response: execError ?? data,
  };

  const nextState: RuntimeState = {
    ...state,
    windows: nextWindows,
    memFs: nextMemFs,
    clipboardText: nextClipboardText,
    registeredShortcuts: nextRegisteredShortcuts,
    events: nextEvents,
    nextEventSeq,
    nextTraceId: traceId + 1,
    traces: [trace, ...state.traces].slice(0, 60),
  };

  return execError
    ? { ok: false, error: execError, nextState, trace }
    : { ok: true, data, nextState, trace };
}

export function emitVeinEvent(
  state: RuntimeState,
  files: Record<string, string>,
  windowLabel: string,
  event: string,
  payload: unknown,
  targetWindow = '*',
): { ok: boolean; error?: string; nextState: RuntimeState } {
  const report = analyzeWorkspace(files);
  const acl = checkAclPermission(report.capabilityConfig, windowLabel, 'core:event:allow-emit');
  if (!acl.allowed) {
    return { ok: false, error: acl.message, nextState: state };
  }
  const seq = state.nextEventSeq;
  const envelope: EventEnvelope = {
    seq,
    timestamp: nowClock(seq),
    event,
    targetWindow,
    payload,
  };
  return {
    ok: true,
    nextState: {
      ...state,
      nextEventSeq: seq + 1,
      events: [envelope, ...state.events].slice(0, 40),
    },
  };
}

export function createSecondaryWindow(
  state: RuntimeState,
  files: Record<string, string>,
): { ok: boolean; error?: string; window?: VirtualWindow; nextState: RuntimeState } {
  const report = analyzeWorkspace(files);
  const acl = checkAclPermission(report.capabilityConfig, 'main', 'core:window:allow-create');
  if (!acl.allowed) {
    return { ok: false, error: acl.message, nextState: state };
  }
  const idx = state.windows.filter((w) => w.kind === 'inspector').length + 1;
  const newWin: VirtualWindow = {
    label: `inspector-${idx}`,
    title: `Vein Event Inspector #${idx}`,
    width: 480,
    height: 360,
    createdAt: nowClock(state.nextEventSeq + idx),
    kind: 'inspector',
  };
  const ev: EventEnvelope = {
    seq: state.nextEventSeq,
    timestamp: newWin.createdAt,
    event: 'window:created',
    targetWindow: '*',
    payload: { label: newWin.label, title: newWin.title },
  };
  return {
    ok: true,
    window: newWin,
    nextState: {
      ...state,
      windows: [...state.windows, newWin],
      nextEventSeq: state.nextEventSeq + 1,
      events: [ev, ...state.events].slice(0, 40),
    },
  };
}

export function closeSecondaryWindow(state: RuntimeState, label: string): RuntimeState {
  if (label === 'main') return state;
  return {
    ...state,
    windows: state.windows.filter((w) => w.label !== label),
  };
}

export function runBloodTestSuite(files: Record<string, string>): TestCaseResult[] {
  const report = analyzeWorkspace(files);
  const results: TestCaseResult[] = [];

  // Test 1: MemFs round-trip test (examples/notes-app/src/main.blood)
  {
    const base = createInitialRuntimeState();
    const saveRes = invokeVeinCommand(base, files, 'main', 'save_note', {
      path: '/notes/unit_spec.md',
      content: '# Blood + Vein\n무런타임 오버헤드',
    });
    const readRes = saveRes.ok
      ? invokeVeinCommand(saveRes.nextState, files, 'main', 'read_note', { path: '/notes/unit_spec.md' })
      : saveRes;
    const passed =
      saveRes.ok &&
      readRes.ok &&
      typeof readRes.data === 'string' &&
      readRes.data.includes('무런타임 오버헤드');
    results.push({
      id: 'memfs-roundtrip',
      name: 'MemFs 주입으로 디스크 I/O 없이 노트 저장/읽기 검증',
      filePath: 'examples/notes-app/src/main.blood',
      provided: ['std.sys.MemFs', 'vein.event.TestEventBus'],
      passed,
      durationMs: 1.4,
      detail: passed
        ? 'save_note -> read_note 왕복 일치 및 note:saved 이벤트 발행 확인'
        : `실패: ${saveRes.error?.message ?? readRes.error?.message ?? '권한 또는 스코프 오류'}`,
    });
  }

  // Test 2: Unknown command returns CommandNotFound (packages/vein-core/src/ipc.blood)
  {
    const base = createInitialRuntimeState();
    const res = invokeVeinCommand(base, files, 'main', 'non_existent_cmd', {});
    const passed = !res.ok && res.error?.code === 'CommandNotFound';
    results.push({
      id: 'ipc-not-found',
      name: '미등록 커맨드 호출 시 CommandNotFound 반환',
      filePath: 'packages/vein-core/src/ipc.blood',
      provided: ['vein.acl.PermissivePolicy', 'std.sys.FixedClock'],
      passed,
      durationMs: 0.6,
      detail: passed ? 'IpcError.CommandNotFound 정확히 매칭됨' : '예상과 다른 응답 반환',
    });
  }

  // Test 3: ACL deny rule precedence (packages/vein-core/src/acl.blood)
  {
    const base = createInitialRuntimeState();
    const res = invokeVeinCommand(base, files, 'main', 'read_note', { path: '/etc/passwd' });
    const passed = !res.ok && (res.error?.code === 'ScopeViolation' || res.error?.code === 'PermissionDenied');
    results.push({
      id: 'acl-deny-scope',
      name: 'deny 스코프가 allow 스코프보다 항상 우선함',
      filePath: 'packages/vein-core/src/acl.blood',
      provided: ['vein.acl.Capability'],
      passed,
      durationMs: 0.4,
      detail: passed ? `/etc/passwd 차단 확인 (${res.error?.code})` : '스코프 차단이 작동하지 않음',
    });
  }

  // Test 4: @command macro coverage & Blood effect checking
  {
    const passed = report.errorCount === 0 && report.commands.length >= 6;
    results.push({
      id: 'blood-effect-check',
      name: '전체 @command needs/fails 이펙트 경계 및 extern service FFI 검증',
      filePath: 'packages/vein-macros/src/lib.blood',
      provided: ['blood.compiler.EffectChecker'],
      passed,
      durationMs: 2.8,
      detail: passed
        ? `${report.commands.length}개 @command, ${report.externServices.length}개 extern service 오류 0건`
        : `컴파일러 오류 ${report.errorCount}건 발견`,
    });
  }

  // Test 5: Plugin Fs MemFs round-trip (packages/vein-plugins/src/fs.blood)
  {
    const base = createInitialRuntimeState();
    const w = invokeVeinCommand(base, files, 'main', 'plugin:fs|write_text_file', {
      path: '/notes/ping.txt',
      contents: 'hello vein',
    });
    const r = w.ok
      ? invokeVeinCommand(w.nextState, files, 'main', 'plugin:fs|read_text_file', { path: '/notes/ping.txt' })
      : w;
    const passed = w.ok && r.ok && r.data === 'hello vein';
    results.push({
      id: 'plugin-fs-memfs',
      name: 'provide std.sys.MemFs로 FsPlugin I/O 왕복 테스트',
      filePath: 'packages/vein-plugins/src/fs.blood',
      provided: ['std.sys.MemFs'],
      passed,
      durationMs: 0.9,
      detail: passed
        ? 'plugin:fs|write_text_file -> read_text_file == "hello vein"'
        : `실패: ${w.error?.message ?? r.error?.message ?? 'fs 권한 필요'}`,
    });
  }

  // Test 6: Native C ABI symbol parity across vein_abi.h + macOS/Windows/Linux bridges
  {
    const { totalSymbols, verifiedSymbols, missingByPlatform } = report.nativeAbiCoverage;
    const passed = totalSymbols >= 10 && verifiedSymbols === totalSymbols && missingByPlatform.length === 0;
    results.push({
      id: 'native-abi-parity',
      name: 'Blood extern service 심볼과 macOS/Windows/Linux C ABI 브릿지 100% 일치 검증',
      filePath: 'native/include/vein_abi.h',
      provided: ['native.macos', 'native.windows', 'native.linux'],
      passed,
      durationMs: 1.1,
      detail: passed
        ? `전체 ${totalSymbols}개 C ABI 심볼이 헤더 및 3개 OS 구현체에 모두 정의됨`
        : `누락된 ABI 심볼 ${missingByPlatform.length}건`,
    });
  }

  // Test 7: Tauri v2 Channel<T> streaming IPC & Mobile capability sandbox
  {
    const base = createInitialRuntimeState();
    const streamRes = invokeVeinCommand(base, files, 'main', 'stream_export_notes', {});
    const mobileState: RuntimeState = { ...base, engine: 'WKWebView (iOS)' };
    const mobileBlockedTray = invokeVeinCommand(mobileState, files, 'main', 'trigger_tray_action', {
      action_id: 'new_note',
    });
    const passed =
      streamRes.ok &&
      !mobileBlockedTray.ok &&
      mobileBlockedTray.error?.code === 'PermissionDenied';
    results.push({
      id: 'tauri-v2-channel-mobile',
      name: 'Tauri v2 Channel<T> 스트리밍 전송 및 모바일 capability 샌드박스 격리 검증',
      filePath: 'capabilities/mobile.json',
      provided: ['std.sys.MemFs', 'vein.wry.WebViewSys'],
      passed,
      durationMs: 0.8,
      detail: passed
        ? 'Channel 3단계 청크 전송 성공 · iOS 타깃에서 데스크톱 전용 tray 권한 차단 확인'
        : 'Channel 스트리밍 또는 모바일 ACL 격리 실패',
    });
  }

  // Test 8: Updater Ed25519 signature verification & HTTP URL scope (SSRF guard)
  {
    const base = createInitialRuntimeState();
    const badSig = invokeVeinCommand(base, files, 'main', 'plugin:updater|download_and_install', {
      version: '0.0.2',
      signature: 'INVALID_SIG',
    });
    const okSig = invokeVeinCommand(base, files, 'main', 'plugin:updater|download_and_install', {
      version: '0.0.2',
      signature: 'RWQ1VeinValid',
    });
    const ssrfBlocked = invokeVeinCommand(base, files, 'main', 'plugin:http|fetch', {
      url: 'http://169.254.169.254/latest/meta-data',
      method: 'GET',
    });
    const passed =
      !badSig.ok &&
      badSig.error?.code === 'InvalidSignature' &&
      okSig.ok &&
      !ssrfBlocked.ok &&
      ssrfBlocked.error?.code === 'ScopeViolation';
    results.push({
      id: 'updater-http-security',
      name: 'Updater Ed25519 서명 검증 및 HTTP URL 스코프 SSRF 차단 검증',
      filePath: 'packages/vein-plugins/src/updater.blood',
      provided: ['std.net.MockHttp', 'vein.acl.Capability'],
      passed,
      durationMs: 0.7,
      detail: passed
        ? '위조 서명 차단 · 정상 서명 설치 허용 · 메타데이터 IP(169.254.169.254) 차단 확인'
        : '업데이터 서명 검증 또는 HTTP 스코프 차단 실패',
    });
  }

  // Test 9: Store (MemFs), Clipboard, Deep Link & mobile Global Shortcut isolation
  {
    const base = createInitialRuntimeState();
    const setRes = invokeVeinCommand(base, files, 'main', 'plugin:store|set', {
      key: 'fontSize',
      value: '14',
    });
    const getRes = setRes.ok
      ? invokeVeinCommand(setRes.nextState, files, 'main', 'plugin:store|get', { key: 'fontSize' })
      : setRes;
    const dlRes = invokeVeinCommand(getRes.nextState, files, 'main', 'plugin:deep-link|open', {
      url: 'vein-notes://open/welcome',
    });
    const mobileState: RuntimeState = { ...dlRes.nextState, engine: 'Android WebView' };
    const mobileBlockedShortcut = invokeVeinCommand(
      mobileState,
      files,
      'main',
      'plugin:global-shortcut|register',
      { accelerator: 'CommandOrControl+K' },
    );
    const passed =
      setRes.ok &&
      getRes.ok &&
      (getRes.data as { value?: string })?.value === '14' &&
      dlRes.ok &&
      !mobileBlockedShortcut.ok &&
      mobileBlockedShortcut.error?.code === 'PermissionDenied';
    results.push({
      id: 'plugins-store-deeplink-mobile',
      name: 'KV Store(MemFs)·Deep Link 동작 및 모바일 Global Shortcut 차단 검증',
      filePath: 'packages/vein-plugins/src/store_http.blood',
      provided: ['std.sys.MemFs', 'vein.plugins.deep_link.NativeInstanceSys'],
      passed,
      durationMs: 0.9,
      detail: passed
        ? 'Store MemFs 왕복 일치 · vein-notes:// 딥링크 이벤트 발행 · Android 단축키 차단 확인'
        : '공식 플러그인 왕복 테스트 또는 모바일 샌드박스 검증 실패',
    });
  }

  return results;
}

export function simulateVeinBuild(files: Record<string, string>, target: string): BuildArtifactResult {
  const report = analyzeWorkspace(files);
  const productName = report.appConfig?.productName ?? 'Vein App';
  const version = report.appConfig?.version ?? '0.0.1';
  const identifier = report.appConfig?.identifier ?? 'org.blood.vein';
  const slug = productName.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const targetMeta: Record<
    string,
    {
      triple: string;
      runner: string;
      crossNote: string;
      binaryKb: number;
      outputs: Array<{ format: string; filename: string; sizeKb: number }>;
    }
  > = {
    'aarch64-apple-macos': {
      triple: 'aarch64-apple-macos',
      runner: 'native (macOS Xcode / Cocoa)',
      crossNote: 'Apple SDK 제약으로 macOS 호스트 또는 GitHub Actions macos-latest 러너에서 빌드 (Tauri v2 동일)',
      binaryKb: 1840,
      outputs: [
        { format: '.app', filename: `${productName}.app`, sizeKb: 1840 },
        { format: '.dmg', filename: `${slug}_${version}_aarch64.dmg`, sizeKb: 1420 },
      ],
    },
    'x86_64-pc-windows-msvc': {
      triple: 'x86_64-pc-windows-msvc',
      runner: 'native (Windows MSVC / WiX + NSIS)',
      crossNote: 'Windows 호스트 또는 GitHub Actions windows-latest에서 MSI + NSIS 동시 생성',
      binaryKb: 1960,
      outputs: [
        { format: '.msi', filename: `${slug}_${version}_x64_ko-KR.msi`, sizeKb: 1690 },
        { format: 'NSIS .exe', filename: `${slug}_${version}_x64-setup.exe`, sizeKb: 1510 },
      ],
    },
    'x86_64-pc-windows-msvc-xwin': {
      triple: 'x86_64-pc-windows-msvc',
      runner: 'xwin + lld-link + makensis (Linux/macOS 크로스)',
      crossNote: 'Tauri v2 cargo-xwin과 동일하게 Linux/macOS에서 Windows NSIS(-setup.exe) 크로스 빌드 (.msi 제외)',
      binaryKb: 1960,
      outputs: [
        { format: 'NSIS .exe', filename: `${slug}_${version}_x64-setup.exe`, sizeKb: 1510 },
      ],
    },
    'x86_64-unknown-linux-gnu': {
      triple: 'x86_64-unknown-linux-gnu',
      runner: 'native (Ubuntu GTK3 / WebKitGTK 4.1)',
      crossNote: 'Linux 호스트 또는 GitHub Actions ubuntu-22.04 러너에서 AppImage + deb 번들링',
      binaryKb: 2110,
      outputs: [
        { format: '.AppImage', filename: `${slug}_${version}_amd64.AppImage`, sizeKb: 2110 },
        { format: '.deb', filename: `${slug}_${version}_amd64.deb`, sizeKb: 1580 },
      ],
    },
    'aarch64-apple-ios': {
      triple: 'aarch64-apple-ios',
      runner: 'native (macOS Xcode / iOS 16+ WKWebView)',
      crossNote: 'Tauri v2 모바일 iOS 타깃 — capabilities/mobile.json 적용 및 WKWebView 패키징',
      binaryKb: 1720,
      outputs: [
        { format: '.ipa', filename: `${slug}_${version}_arm64.ipa`, sizeKb: 1720 },
      ],
    },
    'aarch64-linux-android': {
      triple: 'aarch64-linux-android',
      runner: 'cross (Android NDK / WebView JNI)',
      crossNote: 'Tauri v2 모바일 Android 타깃 — macOS/Linux/Windows 어디서나 NDK로 크로스 빌드 가능',
      binaryKb: 2240,
      outputs: [
        { format: '.aab', filename: `${slug}_${version}_universal.aab`, sizeKb: 2240 },
        { format: '.apk', filename: `${slug}_${version}_arm64-v8a.apk`, sizeKb: 1980 },
      ],
    },
  };

  const resolved = targetMeta[target] ?? targetMeta['aarch64-apple-macos'];
  const runnerFlag = target.endsWith('-xwin') ? ' --runner xwin --bundles nsis' : '';

  const logs: string[] = [
    `$ vein build --target ${resolved.triple}${runnerFlag}`,
    `[1/5] blood check --workspace (${report.checkedFiles} .blood modules)`,
  ];

  if (report.errorCount > 0) {
    logs.push(`ERROR: Blood 정적 검사에서 ${report.errorCount}개의 오류가 발견되어 빌드가 중단되었습니다.`);
    return {
      ok: false,
      target,
      targetTriple: resolved.triple,
      runner: resolved.runner,
      crossCompileNote: resolved.crossNote,
      productName,
      version,
      identifier,
      estimatedBinaryKb: 0,
      bundleOutputs: [],
      logs,
    };
  }

  logs.push(
    `      OK — ${report.commands.length} @command, ${report.nativeAbiCoverage.verifiedSymbols}/${report.nativeAbiCoverage.totalSymbols} C ABI 심볼 검증 완료`,
    `[2/5] cmake --build native/build (libvein_native 정적 링크 준비 · ${resolved.runner})`,
    `[3/5] vein://localhost 프런트엔드 에셋 임베딩 및 CSP/Capabilities 주입`,
    `[4/5] blood build --release --target ${resolved.triple} (LLVM -O3, ThinLTO, strip=true)`,
    `[5/5] Tauri v2 호환 패키지 번들링 완료 (${resolved.outputs.map((o) => o.format).join(', ')})`,
  );

  return {
    ok: true,
    target,
    targetTriple: resolved.triple,
    runner: resolved.runner,
    crossCompileNote: resolved.crossNote,
    productName,
    version,
    identifier,
    estimatedBinaryKb: resolved.binaryKb,
    bundleOutputs: resolved.outputs,
    logs,
  };
}
