import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';
import { analyzeWorkspace } from './bloodAnalyzer';
import { createInitialRuntimeState, invokeVeinCommand } from './veinRuntime';
import {
  applyMigrationToWorkspace,
  mapRustTypeToBlood,
  migrateTauriProject,
  TAURI_MIGRATION_PRESETS,
} from './tauriMigrator';

function defaultFilesMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of VEIN_FRAMEWORK_FILES) {
    map[f.path] = f.content;
  }
  return map;
}

test('Rust types map cleanly to Blood types including references, Vec, Option, and Channel', () => {
  assert.equal(mapRustTypeToBlood('&str'), 'str');
  assert.equal(mapRustTypeToBlood('String'), 'str');
  assert.equal(mapRustTypeToBlood('Vec<IndexedNoteRow>'), '[IndexedNoteRow]');
  assert.equal(mapRustTypeToBlood('Option<u32>'), 'u32');
  assert.equal(mapRustTypeToBlood('tauri::ipc::Channel<SidecarProgress>'), 'Channel<SidecarProgress>');
});

test('migrateTauriProject converts tauri.conf.json and strips injected State/AppHandle params into Blood effects', () => {
  const preset = TAURI_MIGRATION_PRESETS[0];
  const res = migrateTauriProject({
    tauriConfJson: preset.tauriConfJson,
    rustSource: preset.rustSource,
  });

  assert.equal(res.ok, true);
  assert.ok(res.veinConfJson.includes('"withGlobalVein": true'));
  assert.ok(!res.veinConfJson.includes('withGlobalTauri'));
  assert.ok(res.veinConfJson.includes('vein://localhost'));
  assert.equal(res.structs.length, 1);
  assert.equal(res.commands.length, 2);

  const syncCmd = res.commands.find((c) => c.name === 'sync_markdown_to_sqlite');
  assert.ok(syncCmd);
  assert.deepEqual(
    syncCmd.bloodParams.map((p) => `${p.name}:${p.type}`),
    ['path:str', 'tag:str'],
  );
  assert.equal(syncCmd.strippedInjectedParams.length, 2);
  assert.ok(syncCmd.inferredEffects.includes('std.db.Sql'));
  assert.ok(syncCmd.inferredEffects.includes('std.sys.Fs'));
  assert.ok(syncCmd.inferredEffects.includes('vein.event.EventBus'));
});

test('applyMigrationToWorkspace produces 0 analyzer errors across all 3 Tauri v2 presets and executes via IPC', () => {
  for (const preset of TAURI_MIGRATION_PRESETS) {
    const baseFiles = defaultFilesMap();
    const migrated = migrateTauriProject({
      tauriConfJson: preset.tauriConfJson,
      rustSource: preset.rustSource,
    });
    assert.equal(migrated.ok, true, `Preset ${preset.id} failed to migrate`);

    const mergedFiles = applyMigrationToWorkspace(baseFiles, migrated);
    const report = analyzeWorkspace(mergedFiles);
    assert.equal(report.errorCount, 0, `Preset ${preset.id} produced diagnostics: ${JSON.stringify(report.diagnostics)}`);
    assert.equal(report.warningCount, 0);

    const firstCmd = migrated.commands[0];
    assert.ok(firstCmd);
    const runtime = createInitialRuntimeState();
    const invokeRes = invokeVeinCommand(runtime, mergedFiles, 'main', firstCmd.name, {
      path: '/notes/welcome.md',
      tag: 'migrated',
    });
    assert.equal(invokeRes.ok, true, `Migrated command ${firstCmd.name} failed at runtime`);
  }
});

test('deep Rust AST unwraps Arc/Mutex/RwLock, maps HashMap<K,V>, converts custom error enums, and migrates multi-file repos with frontend codemod', async () => {
  const {
    buildSampleTauriRepoFiles,
    codemodFrontendSource,
    migrateTauriRepository,
    parseCargoTomlPlugins,
  } = await import('./tauriMigrator');

  assert.equal(mapRustTypeToBlood('Arc<Mutex<HashMap<String, u64>>>'), 'std.collections.Map<str, u64>');
  assert.equal(mapRustTypeToBlood('std::path::PathBuf'), 'str');

  const sampleRepo = buildSampleTauriRepoFiles();
  const cargoRes = parseCargoTomlPlugins(sampleRepo['src-tauri/Cargo.toml']);
  assert.ok(cargoRes.plugins.includes('tauri-plugin-biometric'));
  assert.ok(cargoRes.plugins.includes('tauri-plugin-sql'));

  const codemod = codemodFrontendSource('src/App.tsx', sampleRepo['src/App.tsx']);
  assert.ok(codemod.replacements > 0);
  assert.ok(codemod.updatedCode.includes("from '@vein-apps/api'"));
  assert.ok(!codemod.updatedCode.includes('@tauri-apps/'));
  assert.ok(codemod.updatedCode.includes('window.__VEIN__'));
  assert.ok(codemod.updatedCode.includes('vein://localhost'));

  const { discovery, migration: repoMigration } = migrateTauriRepository(sampleRepo);
  assert.equal(repoMigration.ok, true);
  assert.equal(discovery.rustFilePaths.length, 2);
  assert.ok(repoMigration.enums.some((e) => e.name === 'IndexerError'));
  assert.ok(repoMigration.bloodSource.includes('fails { IndexerError }'));
  assert.ok(repoMigration.generatedBindingsTs.includes('syncMarkdownToSqlite'));
  assert.ok(repoMigration.generatedBindingsTs.includes('streamCloudSnapshot'));

  // Merging multi-file migrated repo into workspace must pass static analysis with 0 errors
  const merged = applyMigrationToWorkspace(defaultFilesMap(), repoMigration);
  const report = analyzeWorkspace(merged);
  assert.equal(report.errorCount, 0, JSON.stringify(report.diagnostics));
  assert.ok(merged['examples/notes-app/ui/bindings.gen.ts'].includes('streamCloudSnapshot'));
});
