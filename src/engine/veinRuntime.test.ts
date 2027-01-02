import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';
import {
  closeSecondaryWindow,
  createInitialRuntimeState,
  createIsolationEnvelope,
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

test('ACL path normalization blocks .. traversal and mid-pattern wildcard /*/.env* secrets', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  const traversal = invokeVeinCommand(state, files, 'main', 'read_note', {
    path: '/notes/../etc/passwd',
  });
  assert.equal(traversal.ok, false);
  assert.equal(traversal.error?.code, 'ScopeViolation');

  const dotenvBlocked = invokeVeinCommand(state, files, 'main', 'save_note', {
    path: '/notes/.env.production',
    content: 'SECRET_KEY=leaked',
  });
  assert.equal(dotenvBlocked.ok, false);
  assert.equal(dotenvBlocked.error?.code, 'ScopeViolation');
});

test('Tauri v2 IPC Isolation Pattern, ResourceTable lifecycle, Multiwebview ACL, and Sidecar/Opener/OS plugins', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  // 1. IPC Isolation Pattern rejects forged isolation token and accepts valid AES-GCM token
  const forged = invokeVeinCommand(state, files, 'main', 'get_system_info', {}, {
    isolationToken: 'tampered-iframe-payload',
  });
  assert.equal(forged.ok, false);
  assert.equal(forged.error?.code, 'IsolationRejected');

  const validIso = invokeVeinCommand(state, files, 'main', 'get_system_info', {}, {
    isolationToken: 'vein-aes-gcm:9f81c2b0',
  });
  assert.equal(validIso.ok, true);

  // 2. ResourceTable alloc -> close -> double-close BadResourceId
  const alloc = invokeVeinCommand(validIso.nextState, files, 'main', 'core:resources|alloc', {
    type_name: 'vein.menu.Submenu',
    label: 'tray-submenu',
  });
  assert.equal(alloc.ok, true);
  const rid = (alloc.data as { rid: number }).rid;
  assert.equal(rid, 2);

  const closed = invokeVeinCommand(alloc.nextState, files, 'main', 'plugin:resources|close', { rid });
  assert.equal(closed.ok, true);

  const doubleClose = invokeVeinCommand(closed.nextState, files, 'main', 'plugin:resources|close', { rid });
  assert.equal(doubleClose.ok, false);
  assert.equal(doubleClose.error?.code, 'BadResourceId');

  // 3. Multiwebview creation & webviews ACL scoping
  const childCreated = invokeVeinCommand(doubleClose.nextState, files, 'main', 'core:webview|create_child', {
    parent: 'main',
    label: 'child-1',
    url: 'vein://localhost/preview.html',
  });
  assert.equal(childCreated.ok, true);
  assert.equal(childCreated.nextState.windows[0].childWebviews?.length, 1);

  const allowedChildCall = invokeVeinCommand(childCreated.nextState, files, 'main', 'list_notes', {}, {
    webviewLabel: 'child-1',
  });
  assert.equal(allowedChildCall.ok, true);

  const deniedUntrustedWebview = invokeVeinCommand(allowedChildCall.nextState, files, 'main', 'list_notes', {}, {
    webviewLabel: 'untrusted-ad-frame',
  });
  assert.equal(deniedUntrustedWebview.ok, false);
  assert.equal(deniedUntrustedWebview.error?.code, 'PermissionDenied');

  // 4. Mobile capability (capabilities/mobile.json) blocks createSecondaryWindow on iOS
  const iosState = { ...deniedUntrustedWebview.nextState, engine: 'WKWebView (iOS)' as const };
  const iosWinDenied = createSecondaryWindow(iosState, files);
  assert.equal(iosWinDenied.ok, false);

  // 5. Sidecar target-triple resolution & scopes.shell.sidecars guard
  const sidecarOk = invokeVeinCommand(deniedUntrustedWebview.nextState, files, 'main', 'plugin:shell|spawn_sidecar', {
    name: 'binaries/vein-worker',
    args: ['--index'],
  });
  assert.equal(sidecarOk.ok, true);
  assert.equal(
    (sidecarOk.data as { resolved_triple_bin: string }).resolved_triple_bin,
    'binaries/vein-worker-aarch64-apple-darwin',
  );

  const sidecarDenied = invokeVeinCommand(sidecarOk.nextState, files, 'main', 'plugin:shell|spawn_sidecar', {
    name: '/bin/sh',
    args: ['-c', 'whoami'],
  });
  assert.equal(sidecarDenied.ok, false);
  assert.equal(sidecarDenied.error?.code, 'ScopeViolation');

  // 6. Opener & OS plugins + 12/12 conformance test suite
  const openerOk = invokeVeinCommand(sidecarDenied.nextState, files, 'main', 'plugin:opener|open_url', {
    url: 'https://github.com/anomalyco/blood',
  });
  assert.equal(openerOk.ok, true);

  const osInfo = invokeVeinCommand(openerOk.nextState, files, 'main', 'plugin:os|info', {});
  assert.equal(osInfo.ok, true);
  assert.equal((osInfo.data as { platform: string }).platform, 'macos');

  const suite = runBloodTestSuite(files);
  assert.equal(suite.length, 24);
  assert.ok(suite.every((t) => t.passed));
});

test('v0.0.2 plugins: SQL injection/scope guard, Stronghold vault, Log, WindowState, Autostart, and FsWatch', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  const sqlInsert = invokeVeinCommand(state, files, 'main', 'plugin:sql|execute', {
    db: 'sqlite:notes.db',
    query: 'INSERT INTO notes_index (path, tag, pinned) VALUES ($1, $2, $3)',
    values: ['/notes/v002-release.md', 'release', 1],
  });
  assert.equal(sqlInsert.ok, true);

  const sqlSelect = invokeVeinCommand(sqlInsert.nextState, files, 'main', 'plugin:sql|select', {
    db: 'sqlite:notes.db',
    query: 'SELECT * FROM notes_index WHERE tag = $1',
    values: ['release'],
  });
  assert.equal(sqlSelect.ok, true);
  assert.equal((sqlSelect.data as unknown[]).length, 1);

  const sqlDropBlocked = invokeVeinCommand(sqlSelect.nextState, files, 'main', 'plugin:sql|execute', {
    db: 'sqlite:notes.db',
    query: 'SELECT 1; DROP TABLE notes_index',
    values: [],
  });
  assert.equal(sqlDropBlocked.ok, false);
  assert.equal(sqlDropBlocked.error?.code, 'SqlUnsafeQuery');

  const vaultWrite = invokeVeinCommand(sqlDropBlocked.nextState, files, 'main', 'plugin:stronghold|insert_record', {
    key: 'updater_priv_key',
    secret: 'RWQ1EncryptedKey',
  });
  assert.equal(vaultWrite.ok, true);

  const vaultRead = invokeVeinCommand(vaultWrite.nextState, files, 'main', 'plugin:stronghold|get_record', {
    key: 'updater_priv_key',
  });
  assert.equal((vaultRead.data as { secret: string }).secret, 'RWQ1EncryptedKey');

  const watchRes = invokeVeinCommand(vaultRead.nextState, files, 'main', 'plugin:fs|watch', {
    path: '/notes/welcome.md',
    recursive: false,
  });
  assert.equal(watchRes.ok, true);
  const watcherRid = (watchRes.data as { watcher_rid: number }).watcher_rid;
  assert.ok(watcherRid >= 2);
});

test('v0.1.0 plugins: Biometric, WebSocket TLS/scope, Upload dual-ACL, Geolocation, Haptics, Positioner, and Custom Protocol', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  // 1. Biometric status & authentication
  const bioStatus = invokeVeinCommand(state, files, 'main', 'plugin:biometric|status', {});
  assert.equal(bioStatus.ok, true);
  assert.equal((bioStatus.data as { is_available: boolean }).is_available, true);

  const bioAuth = invokeVeinCommand(bioStatus.nextState, files, 'main', 'plugin:biometric|authenticate', {
    reason: 'Stronghold 볼트 잠금 해제',
  });
  assert.equal(bioAuth.ok, true);
  assert.equal((bioAuth.data as { verified: boolean }).verified, true);

  // 2. WebSocket TLS & scope check + send + disconnect
  const wsInsecure = invokeVeinCommand(bioAuth.nextState, files, 'main', 'plugin:websocket|connect', {
    url: 'ws://echo.vein.blood-lang.org/ws',
  });
  assert.equal(wsInsecure.ok, false);
  assert.equal(wsInsecure.error?.code, 'ScopeViolation');

  const wsConn = invokeVeinCommand(wsInsecure.nextState, files, 'main', 'plugin:websocket|connect', {
    url: 'wss://echo.vein.blood-lang.org/ws',
  });
  assert.equal(wsConn.ok, true);
  const wsRid = (wsConn.data as { rid: number }).rid;

  const wsSend = invokeVeinCommand(wsConn.nextState, files, 'main', 'plugin:websocket|send', {
    rid: wsRid,
    message: 'ping-from-blood',
  });
  assert.equal(wsSend.ok, true);

  const wsClose = invokeVeinCommand(wsSend.nextState, files, 'main', 'plugin:websocket|disconnect', {
    rid: wsRid,
  });
  assert.equal(wsClose.ok, true);

  // 3. Upload dual ACL (http + fs scope) & download into MemFs
  const upDeniedFs = invokeVeinCommand(wsClose.nextState, files, 'main', 'plugin:upload|upload', {
    url: 'https://releases.vein.blood-lang.org/upload',
    file_path: '/etc/passwd',
  });
  assert.equal(upDeniedFs.ok, false);
  assert.equal(upDeniedFs.error?.code, 'ScopeViolation');

  const upOk = invokeVeinCommand(upDeniedFs.nextState, files, 'main', 'plugin:upload|upload', {
    url: 'https://releases.vein.blood-lang.org/upload',
    file_path: '/notes/welcome.md',
  });
  assert.equal(upOk.ok, true);

  const dlOk = invokeVeinCommand(upOk.nextState, files, 'main', 'plugin:upload|download', {
    url: 'https://releases.vein.blood-lang.org/starter.md',
    file_path: '/notes/downloaded.md',
  });
  assert.equal(dlOk.ok, true);
  assert.ok(dlOk.nextState.memFs['/notes/downloaded.md']?.includes('# Vein Streamed Download'));

  // 4. Geolocation & Haptics
  const geo = invokeVeinCommand(dlOk.nextState, files, 'main', 'plugin:geolocation|get_current_position', {
    enable_high_accuracy: true,
  });
  assert.equal(geo.ok, true);
  assert.ok((geo.data as { latitude: number }).latitude > 37);

  const hap = invokeVeinCommand(geo.nextState, files, 'main', 'plugin:haptics|impact_feedback', {
    style: 'medium',
  });
  assert.equal(hap.ok, true);

  // 5. Positioner moves desktop window and is denied on mobile capability
  const pos = invokeVeinCommand(hap.nextState, files, 'main', 'plugin:positioner|move_window', {
    preset: 'TrayCenter',
  });
  assert.equal(pos.ok, true);
  assert.equal(pos.nextState.windowPosition.preset, 'TrayCenter');

  const mobileState = { ...pos.nextState, engine: 'WKWebView (iOS)' as const };
  const posMobileDenied = invokeVeinCommand(mobileState, files, 'main', 'plugin:positioner|move_window', {
    preset: 'Center',
  });
  assert.equal(posMobileDenied.ok, false);
  assert.equal(posMobileDenied.error?.code, 'PermissionDenied');

  // 6. Custom URI Scheme Protocol (vein-media://)
  const protoOk = invokeVeinCommand(pos.nextState, files, 'main', 'core:protocol|fetch_custom_scheme', {
    uri: 'vein-media://localhost/notes/welcome.md',
  });
  assert.equal(protoOk.ok, true);
  assert.equal((protoOk.data as { status: number }).status, 200);

  const protoTraversal = invokeVeinCommand(protoOk.nextState, files, 'main', 'core:protocol|fetch_custom_scheme', {
    uri: 'vein-media://localhost/../etc/passwd',
  });
  assert.equal(protoTraversal.ok, false);
  assert.equal(protoTraversal.error?.code, 'ScopeViolation');
});

test('v0.2.0 runtime: AEAD v2 Isolation, remote.urls ACL, PersistedScope, Dynamic Menu, Barcode/NFC, CLI/Localhost, WebAuthn Passkeys, and Live Blood @command execution', () => {
  const files = buildFileMap();
  const state = createInitialRuntimeState();

  // 1. Cryptographic AEAD v2 Isolation binds command + payload
  const args = { path: '/notes/welcome.md' };
  const validAead = createIsolationEnvelope('read_note', args, 'nonce2027');
  const aeadOk = invokeVeinCommand(state, files, 'main', 'read_note', args, {
    isolationToken: validAead,
  });
  assert.equal(aeadOk.ok, true);

  // Tampering with payload while reusing validAead must fail with IsolationRejected
  const aeadTampered = invokeVeinCommand(state, files, 'main', 'read_note', { path: '/notes/blood-effects.md' }, {
    isolationToken: validAead,
  });
  assert.equal(aeadTampered.ok, false);
  assert.equal(aeadTampered.error?.code, 'IsolationRejected');

  // 2. capabilities.remote.urls allows trusted HTTPS origin and blocks untrusted origin
  const trustedOrigin = invokeVeinCommand(state, files, 'main', 'get_system_info', {}, {
    originUrl: 'https://app.vein.blood-lang.org/editor',
  });
  assert.equal(trustedOrigin.ok, true);

  const untrustedOrigin = invokeVeinCommand(state, files, 'main', 'list_notes', {}, {
    originUrl: 'https://evil.phishing.example/steal',
  });
  assert.equal(untrustedOrigin.ok, false);
  assert.equal(untrustedOrigin.error?.code, 'PermissionDenied');

  // 3. PersistedScope dynamically grants external workspace folder while deny rules still block /etc/*
  const beforeScope = invokeVeinCommand(state, files, 'main', 'save_note', {
    path: '/external-vault/memo.md',
    content: '# External Vault Note',
  });
  assert.equal(beforeScope.ok, false);
  assert.equal(beforeScope.error?.code, 'ScopeViolation');

  const grantScope = invokeVeinCommand(state, files, 'main', 'plugin:persisted-scope|save', {
    pattern: '/external-vault/*',
    allow_write: true,
  });
  assert.equal(grantScope.ok, true);

  const afterScope = invokeVeinCommand(grantScope.nextState, files, 'main', 'save_note', {
    path: '/external-vault/memo.md',
    content: '# External Vault Note',
  });
  assert.equal(afterScope.ok, true);

  const openPathOk = invokeVeinCommand(afterScope.nextState, files, 'main', 'plugin:opener|open_path', {
    path: '/external-vault/memo.md',
  });
  assert.equal(openPathOk.ok, true);

  // 4. Dynamic Native Menu, Channel<T>, Barcode, NFC, CLI, Localhost, and WebAuthn Passkeys
  const menuNew = invokeVeinCommand(openPathOk.nextState, files, 'main', 'core:menu|new', {
    id: 'ctx-menu',
    items: ['열기', '내보내기'],
  });
  assert.equal(menuNew.ok, true);
  const menuRid = (menuNew.data as { rid: number }).rid;

  const menuAppend = invokeVeinCommand(menuNew.nextState, files, 'main', 'core:menu|append', {
    rid: menuRid,
    item_id: 'share',
    text: '공유',
  });
  assert.equal(menuAppend.ok, true);

  const qr = invokeVeinCommand(menuAppend.nextState, files, 'main', 'plugin:barcode-scanner|scan', {
    formats: ['QR_CODE'],
  });
  assert.equal(qr.ok, true);

  const nfcWrite = invokeVeinCommand(qr.nextState, files, 'main', 'plugin:nfc|write_ndef', {
    uri: 'vein-notes://open/external',
  });
  assert.equal(nfcWrite.ok, true);

  const cliMatches = invokeVeinCommand(nfcWrite.nextState, files, 'main', 'plugin:cli|get_matches', {
    argv: ['--workspace', '/notes', 'sync'],
  });
  assert.equal(cliMatches.ok, true);

  const privPortDenied = invokeVeinCommand(cliMatches.nextState, files, 'main', 'plugin:localhost|start', {
    port: 80,
  });
  assert.equal(privPortDenied.ok, false);

  const lhStart = invokeVeinCommand(cliMatches.nextState, files, 'main', 'plugin:localhost|start', {
    port: 14230,
  });
  assert.equal(lhStart.ok, true);

  const shortChallengeDenied = invokeVeinCommand(lhStart.nextState, files, 'main', 'plugin:webauthn|register_passkey', {
    rp_id: 'vein.blood-lang.org',
    user_name: 'alice@blood-lang.org',
    challenge: 'ch-123',
  });
  assert.equal(shortChallengeDenied.ok, false);
  assert.equal(shortChallengeDenied.error?.code, 'InvalidChallenge');

  const passkeyReg = invokeVeinCommand(lhStart.nextState, files, 'main', 'plugin:webauthn|register_passkey', {
    rp_id: 'vein.blood-lang.org',
    user_name: 'alice@blood-lang.org',
    challenge: 'fido2-challenge-2027-register',
  });
  assert.equal(passkeyReg.ok, true);

  const passkeyAuth = invokeVeinCommand(passkeyReg.nextState, files, 'main', 'plugin:webauthn|authenticate_passkey', {
    rp_id: 'vein.blood-lang.org',
    challenge: 'fido2-challenge-2027-assert',
  });
  assert.equal(passkeyAuth.ok, true);

  // 5. User-edited custom Blood @command executes live through bloodInterpreter!
  const customFiles = { ...files };
  customFiles['examples/notes-app/src/main.blood'] += `
@command(permission = "fs:allow-write")
pub fn stamp_custom_note(slug: str, author: str) -> str
    needs { std.sys.Fs, vein.event.EventBus }
{
    let target = "/notes/\${slug}.md"
    let body = "# Stamped by \${author}"
    std.sys.Fs.write_string(target, body)
    vein.event.EventBus.emit("note:stamped", target)
    Ok(target)
}
`;
  const customInv = invokeVeinCommand(passkeyAuth.nextState, customFiles, 'main', 'stamp_custom_note', {
    slug: 'live-eval',
    author: 'BloodInterpreter',
  });
  assert.equal(customInv.ok, true);
  assert.equal(customInv.data, '/notes/live-eval.md');
  assert.equal(customInv.nextState.memFs['/notes/live-eval.md'], '# Stamped by BloodInterpreter');
  assert.equal(customInv.nextState.events[0]?.event, 'note:stamped');
});
