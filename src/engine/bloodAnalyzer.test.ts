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
  assert.equal(report.checkedFiles, 33);
  assert.ok(report.commands.length >= 9);
  assert.ok(report.pluginCommands.length >= 50);
  assert.ok(report.structs.length >= 10);
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:shell|spawn_sidecar'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:sql|select'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:stronghold|insert_record'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:biometric|authenticate'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:websocket|connect'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:upload|upload'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:geolocation|get_current_position'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:positioner|move_window'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'core:protocol|fetch_custom_scheme'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:persisted-scope|save'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:opener|open_path'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:barcode-scanner|scan'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:nfc|scan_ndef'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:cli|get_matches'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:localhost|start'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:webauthn|register_passkey'));
  assert.ok(report.externServices.length >= 12);
  assert.ok(report.testBlocks.length >= 16);
});

test('detects undeclared std.sys.Fs, std.net.Http, and std.sys.Process effect usage in @command', () => {
  const files = buildFileMap();
  files['examples/notes-app/src/main.blood'] += `
@command
pub fn leaky_read(p: str) -> str {
    std.sys.Fs.read_to_string(p) ?? ""
}

@command
pub fn leaky_http(u: str) -> str {
    std.net.Http.get(u) ?? ""
}

@command
pub fn leaky_proc(b: str) -> str {
    std.sys.Process.spawn(b)
}

@command
pub fn leaky_sql(q: str) -> str {
    std.db.Sql.query_json("sqlite:notes.db", q, []) ?? "[]"
}
`;
  const report = analyzeWorkspace(files);
  assert.ok(report.diagnostics.some((d) => d.code === 'E0401' && d.message.includes('leaky_read')));
  assert.ok(report.diagnostics.some((d) => d.code === 'E0403' && d.message.includes('leaky_http')));
  assert.ok(report.diagnostics.some((d) => d.code === 'E0404' && d.message.includes('leaky_proc')));
  assert.ok(report.diagnostics.some((d) => d.code === 'E0405' && d.message.includes('leaky_sql')));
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

test('verifies 100% C ABI symbol coverage (40/40) across vein_abi.h and OS native shims', () => {
  const files = buildFileMap();
  const report = analyzeWorkspace(files);
  assert.equal(report.nativeAbiCoverage.totalSymbols, 40);
  assert.equal(report.nativeAbiCoverage.verifiedSymbols, 40);

  // Removing a symbol from Linux shim must trigger E0502
  files['native/linux/vein_linux.c'] = files['native/linux/vein_linux.c'].replace('vein_webauthn_register', 'removed_fn');
  const broken = analyzeWorkspace(files);
  assert.ok(broken.diagnostics.some((d) => d.code === 'E0502' && d.message.includes('vein_webauthn_register')));
});

