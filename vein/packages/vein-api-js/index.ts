export interface UnlistenFn {
  (): void;
}

export interface Event<T> {
  event: string;
  targetWindow: string;
  payload: T;
  seq: number;
}

interface VeinInternals {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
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
    throw new Error('Vein WebView 런타임 브릿지(__VEIN_INTERNALS__)가 초기화되지 않았습니다.');
  }
  return window.__VEIN_INTERNALS__;
}

/** Tauri의 core.invoke()와 동일한 시그니처로 Blood @command 함수를 호출합니다. */
export async function invoke<T = unknown>(
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  return internals().invoke<T>(command, args);
}

/** 모든 Vein 윈도우와 Blood 백엔드 EventBus로 타입 이벤트를 송신합니다. */
export async function emit(event: string, payload?: unknown): Promise<void> {
  return internals().emit(event, payload);
}

/** 특정 윈도우 라벨을 대상으로 이벤트를 송신합니다. */
export async function emitTo(windowLabel: string, event: string, payload?: unknown): Promise<void> {
  return internals().emitTo(windowLabel, event, payload);
}

/** Blood 백엔드 및 타 윈도우에서 발생한 이벤트를 구독합니다. */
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
