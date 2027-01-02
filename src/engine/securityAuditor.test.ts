import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';
import { auditVeinSecurity, remediateSecurityConfig } from './securityAuditor';

function buildFileMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of VEIN_FRAMEWORK_FILES) {
    map[f.path] = f.content;
  }
  return map;
}

test('default Vein v0.0.2 workspace passes all 8 integrated security audit checks', () => {
  const audit = auditVeinSecurity(buildFileMap());
  assert.equal(audit.findings.length, 8);
  assert.equal(audit.passCount, 8);
  assert.equal(audit.warnCount, 0);
  assert.equal(audit.failCount, 0);
  assert.equal(audit.allClear, true);
});

test('detects unsafe CSP, brownfield downgrade, wildcard sidecar, and mobile privilege leak, then remediates cleanly', () => {
  const files = buildFileMap();

  const conf = JSON.parse(files['vein.conf.json']);
  conf.app.security.csp = "default-src * 'unsafe-eval'";
  conf.app.security.pattern.use = 'brownfield';
  conf.app.security.freezePrototype = false;
  files['vein.conf.json'] = JSON.stringify(conf, null, 2);

  const cap = JSON.parse(files['capabilities/default.json']);
  cap.scopes.fs.allow.push('/*');
  cap.scopes.shell.sidecars = ['binaries/*'];
  cap.scopes.websocket.urls.push('ws://insecure.remote.example/ws');
  files['capabilities/default.json'] = JSON.stringify(cap, null, 2);

  const mobileCap = JSON.parse(files['capabilities/mobile.json']);
  mobileCap.permissions.push('shell:allow-spawn-sidecar', 'positioner:default');
  files['capabilities/mobile.json'] = JSON.stringify(mobileCap, null, 2);

  const weakenedAudit = auditVeinSecurity(files);
  assert.equal(weakenedAudit.allClear, false);
  assert.ok(weakenedAudit.failCount >= 4);

  const remediatedFiles = remediateSecurityConfig(files);
  const afterRemediation = auditVeinSecurity(remediatedFiles);
  assert.equal(afterRemediation.allClear, true);
  assert.equal(afterRemediation.passCount, 8);
});
