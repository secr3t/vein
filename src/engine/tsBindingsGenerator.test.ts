import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';
import { generateTypeScriptBindings, syncWorkspaceBindings } from './tsBindingsGenerator';
import { scaffoldBloodCommand } from './veinScaffold';

function buildFileMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of VEIN_FRAMEWORK_FILES) {
    map[f.path] = f.content;
  }
  return map;
}

test('generateTypeScriptBindings emits interfaces, discriminated unions, and camelCase command wrappers', () => {
  const files = buildFileMap();
  files['examples/notes-app/src/custom_types.blood'] = `module app.custom_types

pub enum SyncFault {
    Offline,
    QuotaExceeded(str),
}

pub struct SyncPayload {
    pub workspace_id: str,
    pub tags: [str],
    pub retry_count: u32,
}
`;

  const result = generateTypeScriptBindings(files);
  assert.ok(result.structCount >= 4);
  assert.ok(result.enumCount >= 1);
  assert.ok(result.commandCount >= 9);
  assert.ok(result.code.includes('export interface NoteEntry'));
  assert.ok(result.code.includes('export interface SyncPayload'));
  assert.ok(result.code.includes('export type SyncFault ='));
  assert.ok(result.code.includes('saveNote(args:'));
  assert.ok(result.code.includes('Channel<ExportProgress>'));
});

test('scaffolding a new @command automatically updates examples/notes-app/ui/bindings.gen.ts', () => {
  const files = syncWorkspaceBindings(buildFileMap());
  const res = scaffoldBloodCommand(files, {
    name: 'archive_selected_note',
    permission: 'app:allow-archive-selected-note',
  });
  assert.equal(res.ok, true);
  assert.ok(
    res.nextFiles['examples/notes-app/ui/bindings.gen.ts'].includes('archiveSelectedNote(args:'),
  );
});
