export interface UnlistenFn {
  (): void;
}

export interface Event<T> {
  event: string;
  targetWindow: string;
  payload: T;
  seq: number;
}

/** Tauri v2의 Channel<T>와 동일한 스트리밍 IPC 수신 객체 */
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

interface VeinInternals {
  invoke<T>(command: string, args?: Record<string, unknown> | ArrayBuffer | Uint8Array): Promise<T>;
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
    throw new Error('Vein v2 WebView 브릿지(__VEIN_INTERNALS__)가 초기화되지 않았습니다.');
  }
  return window.__VEIN_INTERNALS__;
}

/** Tauri v2 core.invoke() 동일 시그니처 (JSON 및 Raw Binary ArrayBuffer 지원) */
export async function invoke<T = unknown>(
  command: string,
  args: Record<string, unknown> | ArrayBuffer | Uint8Array = {},
): Promise<T> {
  return internals().invoke<T>(command, args);
}

/** Tauri v2 convertFileSrc() 동일 구현 (로컬 파일 경로 -> vein://asset.localhost URL) */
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

export function getCurrentWindow(label = 'main') {
  return {
    label,
    setTitle: (title: string) => invoke<void>('set_window_title', { window_label: label, title }),
    emit: (event: string, payload?: unknown) => emitTo(label, event, payload),
  };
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
