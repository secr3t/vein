import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';
import { analyzeWorkspace } from './bloodAnalyzer';

function buildFileMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of VEIN_FRAMEWORK_FILES) {
    map[f.path] = f.content;
  }
  return map;
}

test('default Vein Blood workspace passes static analysis with zero errors', () => {
  const report = analyzeWorkspace(buildFileMap());
  assert.equal(report.errorCount, 0);
  assert.equal(report.warningCount, 0);
  assert.ok(report.checkedFiles >= 9);
  assert.ok(report.commands.length >= 7);
  assert.ok(report.externServices.length >= 3);
  assert.ok(report.testBlocks.length >= 4);
});

test('detects undeclared std.sys.Fs effect usage in @command function', () => {
  const files = buildFileMap();
  files['examples/notes-app/src/main.blood'] += `
@command
pub fn leaky_read(p: str) -> str {
    std.sys.Fs.read_to_string(p) ?? ""
}
`;
  const report = analyzeWorkspace(files);
  assert.ok(report.diagnostics.some((d) => d.code === 'E0401' && d.message.includes('leaky_read')));
});

test('warns when a command permission is revoked from capabilities/default.json', () => {
  const files = buildFileMap();
  const cap = JSON.parse(files['capabilities/default.json']);
  cap.permissions = cap.permissions.filter((p: string) => p !== 'fs:allow-write');
  files['capabilities/default.json'] = JSON.stringify(cap, null, 2);

  const report = analyzeWorkspace(files);
  assert.equal(report.errorCount, 0);
  assert.ok(report.diagnostics.some((d) => d.code === 'W0301' && d.message.includes('fs:allow-write')));
});

test('flags extern service in a package not authorized by blood.toml FFI manifest', () => {
  const files = buildFileMap();
  files['packages/vein-core/src/raw_test.blood'] = `module vein.raw_test
pub extern service UnauthorizedNative {
    fn bad_call() -> u64 = "bad_call"
}
`;
  const report = analyzeWorkspace(files);
  assert.ok(report.diagnostics.some((d) => d.code === 'E0501' && d.message.includes('UnauthorizedNative')));
});

test('verifies 100% C ABI symbol coverage across vein_abi.h and OS native shims', () => {
  const files = buildFileMap();
  const report = analyzeWorkspace(files);
  assert.ok(report.nativeAbiCoverage.totalSymbols >= 14);
  assert.equal(report.nativeAbiCoverage.verifiedSymbols, report.nativeAbiCoverage.totalSymbols);

  // Removing a symbol from Linux shim must trigger E0502
  files['native/linux/vein_linux.c'] = files['native/linux/vein_linux.c'].replace('vein_tray_create', 'removed_fn');
  const broken = analyzeWorkspace(files);
  assert.ok(broken.diagnostics.some((d) => d.code === 'E0502' && d.message.includes('vein_tray_create')));
});
