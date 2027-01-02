export interface UnlistenFn {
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
    return `__CHANNEL__:${this.id}`;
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
  return `${protocol}://localhost/${encoded}`;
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
