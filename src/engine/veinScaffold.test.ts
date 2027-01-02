import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';
import { analyzeWorkspace } from './bloodAnalyzer';
import { scaffoldBloodCommand, scaffoldBloodPlugin } from './veinScaffold';
import { createInitialRuntimeState, invokeVeinCommand } from './veinRuntime';

function buildDefaultFiles(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of VEIN_FRAMEWORK_FILES) {
    map[f.path] = f.content;
  }
  return map;
}

test('scaffoldBloodCommand injects valid @command, updates capabilities, and passes bloodAnalyzer', () => {
  const files = buildDefaultFiles();
  const res = scaffoldBloodCommand(files, {
    name: 'export_markdown_pdf',
    permission: 'app:allow-export-pdf',
    effects: ['std.sys.Fs', 'vein.event.EventBus'],
  });

  assert.equal(res.ok, true);
  assert.equal(res.name, 'export_markdown_pdf');
  assert.ok(res.nextFiles['examples/notes-app/src/main.blood'].includes('pub fn export_markdown_pdf('));
  assert.ok(res.nextFiles['capabilities/default.json'].includes('app:allow-export-pdf'));

  const report = analyzeWorkspace(res.nextFiles);
  assert.equal(report.errorCount, 0);
  assert.ok(report.commands.some((c) => c.name === 'export_markdown_pdf'));

  // Newly scaffolded command is immediately invokable in the live runtime!
  const runtime = createInitialRuntimeState();
  const inv = invokeVeinCommand(runtime, res.nextFiles, 'main', 'export_markdown_pdf', { input: 'hello' });
  assert.equal(inv.ok, true);
});

test('scaffoldBloodPlugin generates valid VeinPlugin module, wires Builder, and passes bloodAnalyzer', () => {
  const files = buildDefaultFiles();
  const res = scaffoldBloodPlugin(files, { name: 'audio_recorder' });

  assert.equal(res.ok, true);
  assert.equal(res.targetPath, 'packages/vein-plugins/src/audio_recorder.blood');
  assert.ok(res.nextFiles[res.targetPath].includes('pub struct AudioRecorderPlugin'));
  assert.ok(res.nextFiles['examples/notes-app/src/main.blood'].includes('.plugin(AudioRecorderPlugin.init())'));
  assert.ok(res.nextFiles['capabilities/default.json'].includes('audio-recorder:default'));

  const report = analyzeWorkspace(res.nextFiles);
  assert.equal(report.errorCount, 0);
  assert.ok(report.commands.some((c) => c.name === 'audio_recorder_ping'));
  assert.ok(report.pluginCommands.some((c) => c.name === 'plugin:audio-recorder|ping'));

  const runtime = createInitialRuntimeState();
  const pluginInv = invokeVeinCommand(runtime, res.nextFiles, 'main', 'plugin:audio-recorder|ping', {
    payload: 'check',
  });
  assert.equal(pluginInv.ok, true);
});

test('scaffolder rejects invalid or duplicate names gracefully', () => {
  const files = buildDefaultFiles();
  const bad = scaffoldBloodCommand(files, { name: '123-bad' });
  assert.equal(bad.ok, false);

  const dup = scaffoldBloodCommand(files, { name: 'list_notes' });
  assert.equal(dup.ok, false);
});
