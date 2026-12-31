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

test('blood test suite and vein build succeed on default workspace', () => {
  const files = buildFileMap();
  const results = runBloodTestSuite(files);
  assert.ok(results.length >= 5);
  assert.ok(results.every((r) => r.passed));

  const build = simulateVeinBuild(files, 'macos-arm64');
  assert.equal(build.ok, true);
  assert.equal(build.bundleOutputs.length, 2);
});
