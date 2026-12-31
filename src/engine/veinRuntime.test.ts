import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';
import {
  closeSecondaryWindow,
  createInitialRuntimeState,
  createSecondaryWindow,
  invokeVeinCommand,
  runBloodTestSuite,
  simulateVeinBuild,
} from './veinRuntime';

function buildFileMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of VEIN_FRAMEWORK_FILES) {
    map[f.path] = f.content;
  }
  return map;
}

test('invoke save_note and read_note update MemFs and emit note:saved event', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  const saved = invokeVeinCommand(state, files, 'main', 'save_note', {
    path: '/notes/new-spec.md',
    content: '# 새 노트\n본문 내용',
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.nextState.events[0]?.event, 'note:saved');

  const loaded = invokeVeinCommand(saved.nextState, files, 'main', 'read_note', {
    path: '/notes/new-spec.md',
  });
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data, '# 새 노트\n본문 내용');
});

test('ACL blocks save_note when fs:allow-write is removed from capabilities/default.json', () => {
  const files = buildFileMap();
  const cap = JSON.parse(files['capabilities/default.json']);
  cap.permissions = cap.permissions.filter((p: string) => p !== 'fs:allow-write');
  files['capabilities/default.json'] = JSON.stringify(cap, null, 2);

  const state = createInitialRuntimeState();
  const res = invokeVeinCommand(state, files, 'main', 'save_note', {
    path: '/notes/blocked.md',
    content: 'blocked',
  });
  assert.equal(res.ok, false);
  assert.equal(res.error?.code, 'PermissionDenied');
  assert.equal(res.trace.status, 'denied');
});

test('ACL scope blocks reading paths outside /notes/* or matching deny list', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  const res = invokeVeinCommand(state, files, 'main', 'read_note', {
    path: '/etc/shadow',
  });
  assert.equal(res.ok, false);
  assert.equal(res.error?.code, 'ScopeViolation');
});

test('multi-window creation and closing update active window list', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  const created = createSecondaryWindow(state, files);
  assert.equal(created.ok, true);
  assert.equal(created.nextState.windows.length, 2);
  assert.equal(created.window?.label, 'inspector-1');

  const afterClose = closeSecondaryWindow(created.nextState, 'inspector-1');
  assert.equal(afterClose.windows.length, 1);
});

test('blood test suite and Tauri v2 target triple builds succeed on default workspace', () => {
  const files = buildFileMap();
  const results = runBloodTestSuite(files);
  assert.ok(results.length >= 7);
  assert.ok(results.every((r) => r.passed));

  const macBuild = simulateVeinBuild(files, 'aarch64-apple-macos');
  assert.equal(macBuild.ok, true);
  assert.equal(macBuild.targetTriple, 'aarch64-apple-macos');
  assert.equal(macBuild.bundleOutputs.length, 2);

  const xwinBuild = simulateVeinBuild(files, 'x86_64-pc-windows-msvc-xwin');
  assert.equal(xwinBuild.ok, true);
  assert.equal(xwinBuild.bundleOutputs.length, 1);
  assert.equal(xwinBuild.bundleOutputs[0].format, 'NSIS .exe');

  const androidBuild = simulateVeinBuild(files, 'aarch64-linux-android');
  assert.equal(androidBuild.ok, true);
  assert.equal(androidBuild.bundleOutputs[0].format, '.aab');
});

test('Tauri v2 Channel<T> streams progress chunks and mobile capability blocks desktop-only tray action', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  const streamRes = invokeVeinCommand(state, files, 'main', 'stream_export_notes', {});
  assert.equal(streamRes.ok, true);
  assert.equal(streamRes.nextState.events[0]?.event, 'channel:stream_export_notes');

  const iosState = { ...state, engine: 'WKWebView (iOS)' as const };
  const trayDenied = invokeVeinCommand(iosState, files, 'main', 'trigger_tray_action', {
    action_id: 'new_note',
  });
  assert.equal(trayDenied.ok, false);
  assert.equal(trayDenied.error?.code, 'PermissionDenied');
});

test('Tauri v2 official plugins (updater, deep-link, clipboard, store, scoped http) work with ACL guards', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  const check = invokeVeinCommand(state, files, 'main', 'plugin:updater|check', {});
  assert.equal(check.ok, true);

  const badInstall = invokeVeinCommand(check.nextState, files, 'main', 'plugin:updater|download_and_install', {
    version: '0.0.2',
    signature: 'FORGED',
  });
  assert.equal(badInstall.ok, false);
  assert.equal(badInstall.error?.code, 'InvalidSignature');

  const clipWrite = invokeVeinCommand(badInstall.nextState, files, 'main', 'plugin:clipboard-manager|write_text', {
    text: 'Blood FFI Clipboard',
  });
  assert.equal(clipWrite.ok, true);
  const clipRead = invokeVeinCommand(clipWrite.nextState, files, 'main', 'plugin:clipboard-manager|read_text', {});
  assert.equal(clipRead.ok, true);
  assert.equal(clipRead.data, 'Blood FFI Clipboard');

  const storeSet = invokeVeinCommand(clipRead.nextState, files, 'main', 'plugin:store|set', {
    key: 'editorTabSize',
    value: '4',
  });
  assert.equal(storeSet.ok, true);
  const storeGet = invokeVeinCommand(storeSet.nextState, files, 'main', 'plugin:store|get', {
    key: 'editorTabSize',
  });
  assert.equal(storeGet.ok, true);
  assert.equal((storeGet.data as { value?: string }).value, '4');

  const httpOk = invokeVeinCommand(storeGet.nextState, files, 'main', 'plugin:http|fetch', {
    url: 'https://api.github.com/repos/anomalyco/blood',
    method: 'GET',
  });
  assert.equal(httpOk.ok, true);

  const httpBlocked = invokeVeinCommand(httpOk.nextState, files, 'main', 'plugin:http|fetch', {
    url: 'http://169.254.169.254/latest/meta-data',
    method: 'GET',
  });
  assert.equal(httpBlocked.ok, false);
  assert.equal(httpBlocked.error?.code, 'ScopeViolation');
});

