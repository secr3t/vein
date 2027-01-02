import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWorkspace } from './bloodAnalyzer';
import {
  applyAgentSkillToWorkspace,
  auditAgentSkillReadiness,
  buildAgentOnboardingPrompt,
} from './agentSkillGenerator';
import { scaffoldBloodCommand } from './veinScaffold';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';

function buildDefaultMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of VEIN_FRAMEWORK_FILES) {
    map[f.path] = f.content;
  }
  return map;
}

test('default Vein workspace includes valid AGENTS.md and skills/vein/SKILL.md paired with anomalyco/blood', () => {
  const files = buildDefaultMap();
  const report = analyzeWorkspace(files);
  assert.equal(report.errorCount, 0);

  const doctor = auditAgentSkillReadiness(files, report);
  // First 5 structural checks pass immediately out of the box
  const structuralChecks = doctor.checks.filter((c) => c.id !== 'SKILL-COMMAND-SYNC');
  for (const chk of structuralChecks) {
    assert.equal(chk.passed, true, `Expected ${chk.id} to pass: ${chk.detail}`);
  }
  assert.ok(doctor.skillLineCount > 40 && doctor.skillLineCount <= 220);
});

test('applyAgentSkillToWorkspace syncs newly scaffolded @command signatures and emits Claude/Cursor/Codex layouts', () => {
  const baseFiles = buildDefaultMap();
  const scaffolded = scaffoldBloodCommand(baseFiles, {
    name: 'sync_agent_vault',
    permission: 'app:allow-sync-agent-vault',
    effects: ['std.sys.Fs', 'vein.event.EventBus'],
  });
  assert.equal(scaffolded.ok, true);

  const reportBefore = analyzeWorkspace(scaffolded.nextFiles);
  assert.equal(reportBefore.errorCount, 0);

  // Sync for Claude Code
  const claudeSynced = applyAgentSkillToWorkspace(scaffolded.nextFiles, reportBefore, {
    target: 'claude',
    includeLiveCommands: true,
  });
  assert.ok(claudeSynced.nextFiles['.claude/skills/vein/SKILL.md']);
  assert.ok(claudeSynced.nextFiles['CLAUDE.md']);
  assert.ok(
    claudeSynced.nextFiles['.claude/skills/vein/SKILL.md'].includes('sync_agent_vault'),
    'Claude skill should include newly scaffolded @command',
  );
  assert.ok(
    claudeSynced.nextFiles['skills/vein/SKILL.md'].includes('app:allow-sync-agent-vault'),
    'Canonical skill should include required ACL capability',
  );

  // Verify all 6 doctor checks (including SKILL-COMMAND-SYNC) pass after sync
  const doctorAfter = auditAgentSkillReadiness(claudeSynced.nextFiles, reportBefore);
  assert.equal(doctorAfter.allPassed, true);
  assert.equal(doctorAfter.passCount, 6);

  // Sync for Cursor (.mdc) and Codex (.codex)
  const cursorSynced = applyAgentSkillToWorkspace(claudeSynced.nextFiles, reportBefore, {
    target: 'cursor',
  });
  assert.ok(cursorSynced.nextFiles['.cursor/rules/vein.mdc'].includes('globs: ["**/*.blood"'));

  const codexSynced = applyAgentSkillToWorkspace(cursorSynced.nextFiles, reportBefore, {
    target: 'codex',
  });
  assert.ok(codexSynced.nextFiles['.codex/skills/vein/SKILL.md'].includes('name: vein'));
  assert.ok(buildAgentOnboardingPrompt('opencode').includes('https://github.com/anomalyco/blood'));
});
