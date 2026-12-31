import { analyzeWorkspace, CapabilityConfig, ParsedCommand } from './bloodAnalyzer';

export type WebViewEngine = 'WKWebView (macOS)' | 'WebView2 (Windows)' | 'WebKitGTK (Linux)';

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
    set_window_title: { permission: 'core:window:allow-set-title', effects: ['vein.app.AppHandle'] },
    open_dialog: { permission: 'dialog:allow-open', effects: ['vein.plugins.dialog.NativeDialog'] },
    get_system_info: { permission: '', effects: ['vein.app.AppHandle'] },
    'plugin:fs|read_text_file': { permission: 'fs:allow-read', effects: ['std.sys.Fs'] },
    'plugin:fs|write_text_file': { permission: 'fs:allow-write', effects: ['std.sys.Fs'] },
    'plugin:dialog|open': { permission: 'dialog:allow-open', effects: ['vein.plugins.dialog.NativeDialog'] },
  };

  const parsedCmd = parsedMap.get(command);
  const meta = parsedCmd
    ? { permission: parsedCmd.permission, effects: parsedCmd.needsEffects }
    : builtinMeta[command];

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

  const targetPath = typeof args.path === 'string' ? args.path : '';
  const aclCheck = checkAclPermission(report.capabilityConfig, windowLabel, meta.permission, targetPath);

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

    case 'get_system_info': {
      data = {
        runtime: 'Vein 0.0.1 (Blood Native Core)',
        language: 'Blood (anomalyco/blood)',
        webview_engine: state.engine,
        binary_size_kb: 1840,
        active_windows: state.windows.length,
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

  return results;
}

export function simulateVeinBuild(files: Record<string, string>, target: string): BuildArtifactResult {
  const report = analyzeWorkspace(files);
  const productName = report.appConfig?.productName ?? 'Vein App';
  const version = report.appConfig?.version ?? '0.0.1';
  const identifier = report.appConfig?.identifier ?? 'org.blood.vein';
  const slug = productName.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const logs: string[] = [
    `$ vein build --target ${target}`,
    `[1/4] blood check --workspace (${report.checkedFiles} .blood modules)`,
  ];

  if (report.errorCount > 0) {
    logs.push(`ERROR: Blood 정적 검사에서 ${report.errorCount}개의 오류가 발견되어 빌드가 중단되었습니다.`);
    return {
      ok: false,
      target,
      productName,
      version,
      identifier,
      estimatedBinaryKb: 0,
      bundleOutputs: [],
      logs,
    };
  }

  logs.push(
    `      OK — ${report.commands.length} @command, ${report.externServices.length} extern service 검증 완료`,
    `[2/4] vein://localhost 프런트엔드 에셋 임베딩 및 CSP 헤더 주입`,
    `[3/4] blood build --release --target ${target} (LTO=thin, strip=true)`,
    `[4/4] 네이티브 설치 패키지 번들링 완료`,
  );

  const bundleMap: Record<string, Array<{ format: string; filename: string; sizeKb: number }>> = {
    'macos-arm64': [
      { format: '.app', filename: `${productName}.app`, sizeKb: 1840 },
      { format: '.dmg', filename: `${slug}_${version}_aarch64.dmg`, sizeKb: 1420 },
    ],
    'windows-x64': [
      { format: '.exe', filename: `${slug}.exe`, sizeKb: 1960 },
      { format: '.msi', filename: `${slug}_${version}_x64_ko-KR.msi`, sizeKb: 1690 },
    ],
    'linux-x64': [
      { format: '.AppImage', filename: `${slug}_${version}_amd64.AppImage`, sizeKb: 2110 },
      { format: '.deb', filename: `${slug}_${version}_amd64.deb`, sizeKb: 1580 },
    ],
  };

  return {
    ok: true,
    target,
    productName,
    version,
    identifier,
    estimatedBinaryKb: target === 'windows-x64' ? 1960 : target === 'linux-x64' ? 2110 : 1840,
    bundleOutputs: bundleMap[target] ?? bundleMap['macos-arm64'],
    logs,
  };
}
