import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';
import { analyzeWorkspace } from './bloodAnalyzer';
import { auditVeinSecurity } from './securityAuditor';
import {
  applySigningConfigToWorkspace,
  createDefaultSigningConfig,
  generateMinisignKeypair,
} from './signingToolkit';
import { applyStarterTemplate, VEIN_STARTER_TEMPLATES } from './starterTemplates';
import { createInitialRuntimeState, invokeVeinCommand, runBloodTestSuite } from './veinRuntime';

function buildFileMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of VEIN_FRAMEWORK_FILES) {
    map[f.path] = f.content;
  }
  return map;
}

test('generateMinisignKeypair creates updater-compatible Ed25519 pubkey and applySigningConfigToWorkspace updates config, plist, and CI workflow', () => {
  const files = buildFileMap();
  const report = analyzeWorkspace(files);
  const keypair = generateMinisignKeypair('vein v0.1.0 release key', 'strong-passphrase');

  assert.ok(keypair.publicKeyBase64.startsWith('dW50cnVzdGVk'));
  assert.equal(keypair.hasPassword, true);
  assert.ok(keypair.githubActionsEnvSnippet.includes('VEIN_SIGNING_PRIVATE_KEY='));

  const cfg = {
    ...createDefaultSigningConfig(report.appConfig),
    updaterPubkey: keypair.publicKeyBase64,
    macSigningIdentity: 'Developer ID Application: Acme Blood Labs (ACME88K21)',
    winSigningMode: 'azure-trusted-signing' as const,
    winThumbprintOrEndpoint: 'https://eus.codesigning.azure.net',
  };

  const applied = applySigningConfigToWorkspace(files, cfg);
  assert.ok(applied.nextFiles['vein.conf.json'].includes(keypair.publicKeyBase64));
  assert.ok(applied.nextFiles['vein.conf.json'].includes('ACME88K21'));
  assert.ok(applied.nextFiles['native/macos/entitlements.plist'].includes('com.apple.security.personal-information.location'));
  assert.ok(applied.nextFiles['.github/workflows/release.yml'].includes('xcrun notarytool submit'));
  assert.ok(applied.nextFiles['.github/workflows/release.yml'].includes('Azure Trusted Signing'));

  // Verify the newly generated Minisign public key passes updater check in live runtime
  const runtime = createInitialRuntimeState();
  const checkRes = invokeVeinCommand(runtime, applied.nextFiles, 'main', 'plugin:updater|check', {});
  assert.equal(checkRes.ok, true);

  // Security audit remains 8/8 PASS
  const audit = auditVeinSecurity(applied.nextFiles);
  assert.equal(audit.allClear, true);
  assert.equal(audit.passCount, 8);
});

test('all 4 create-vein-app starter templates pass Blood static analysis, 8/8 security audits, 24/24 blood test suite, and live @command execution', () => {
  const baseFiles = buildFileMap();

  for (const tpl of VEIN_STARTER_TEMPLATES) {
    const { nextFiles } = applyStarterTemplate(baseFiles, tpl.id);
    const report = analyzeWorkspace(nextFiles);
    assert.equal(
      report.errorCount,
      0,
      `Template ${tpl.id} had analyzer errors: ${JSON.stringify(report.diagnostics)}`,
    );

    const audit = auditVeinSecurity(nextFiles);
    assert.equal(
      audit.allClear,
      true,
      `Template ${tpl.id} failed security audit: ${JSON.stringify(audit.findings.filter((f) => f.status !== 'pass'))}`,
    );
    assert.equal(audit.passCount, 8);
    assert.ok(nextFiles['examples/notes-app/ui/bindings.gen.ts'].includes('getSystemInfo'));

    const suite = runBloodTestSuite(nextFiles);
    assert.equal(
      suite.every((s) => s.passed),
      true,
      `Template ${tpl.id} failed blood test suite: ${JSON.stringify(suite.filter((s) => !s.passed))}`,
    );
  }

  // Verify minimal-desktop State<CounterState> increments across consecutive invocations
  const minimalFiles = applyStarterTemplate(baseFiles, 'minimal-desktop').nextFiles;
  const g1 = invokeVeinCommand(createInitialRuntimeState(), minimalFiles, 'main', 'greet_user', {
    name: 'Alice',
  });
  assert.equal(g1.ok, true);
  assert.equal((g1.data as { invocation_count: number }).invocation_count, 1);

  const g2 = invokeVeinCommand(g1.nextState, minimalFiles, 'main', 'greet_user', {
    name: 'Bob',
  });
  assert.equal(g2.ok, true);
  assert.equal((g2.data as { invocation_count: number }).invocation_count, 2);

  // Verify mobile-biometric-geo tuple FFI indexing returns real micro-degree numbers
  const mobileFiles = applyStarterTemplate(baseFiles, 'mobile-biometric-geo').nextFiles;
  const chk = invokeVeinCommand(createInitialRuntimeState(), mobileFiles, 'main', 'secure_field_checkin', {
    reason: '현장 보안 점검',
  });
  assert.equal(chk.ok, true);
  assert.equal((chk.data as { latitude_micro: number }).latitude_micro, 37566500);
  assert.equal((chk.data as { longitude_micro: number }).longitude_micro, 126978000);
});
