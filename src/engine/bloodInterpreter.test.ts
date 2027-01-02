import test from 'node:test';
import assert from 'node:assert/strict';
import { VEIN_FRAMEWORK_FILES } from '../framework/veinFiles';
import { analyzeWorkspace } from './bloodAnalyzer';
import { executeBloodCommandBody } from './bloodInterpreter';
import { createInitialRuntimeState } from './veinRuntime';

function buildFileMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of VEIN_FRAMEWORK_FILES) {
    map[f.path] = f.content;
  }
  return map;
}

test('bloodInterpreter executes let bindings, string interpolation, MemFs I/O, EventBus.emit, and struct return literals', () => {
  const files = buildFileMap();
  files['examples/notes-app/src/main.blood'] += `
pub struct SummaryCard {
    pub path: str,
    pub preview: str,
    pub saved: bool,
}

@command(permission = "fs:allow-write")
pub fn build_summary_card(name: str, headline: str) -> SummaryCard
    needs { std.sys.Fs, vein.event.EventBus }
{
    let path = "/notes/\${name}.md"
    let full = "# \${headline}\\nGenerated live"
    std.sys.Fs.write_string(path, full)
    let read_back = std.sys.Fs.read_to_string(path) ?? ""
    vein.event.EventBus.emit("summary:created", path)
    Ok(SummaryCard { path: path, preview: read_back, saved: true })
}
`;

  const report = analyzeWorkspace(files);
  const cmd = report.commands.find((c) => c.name === 'build_summary_card');
  assert.ok(cmd);

  const state = createInitialRuntimeState();
  const res = executeBloodCommandBody(
    cmd,
    { name: 'sprint-review', headline: 'Sprint 14' },
    state,
    'main',
  );

  assert.equal(res.ok, true);
  assert.equal(res.error, undefined);
  const data = res.value as { path: string; preview: string; saved: boolean };
  assert.equal(data.path, '/notes/sprint-review.md');
  assert.equal(data.saved, true);
  assert.ok(data.preview.includes('# Sprint 14'));
  assert.equal(res.nextState.memFs['/notes/sprint-review.md'], data.preview);
  assert.equal(res.nextState.events[0]?.event, 'summary:created');
});

test('bloodInterpreter handles if/else conditionals and fail ErrorVariant branches cleanly', () => {
  const files = buildFileMap();
  files['examples/notes-app/src/main.blood'] += `
@command
pub fn validate_note_title(title: str) -> str
    fails { NoteError }
{
    if title == "" {
        fail NoteError.InvalidTitle { reason: "Title must not be empty" }
    } else {
        Ok("valid:\${title}")
    }
}
`;

  const report = analyzeWorkspace(files);
  const cmd = report.commands.find((c) => c.name === 'validate_note_title');
  assert.ok(cmd);

  const state = createInitialRuntimeState();
  const failRes = executeBloodCommandBody(cmd, { title: '' }, state, 'main');
  assert.equal(failRes.ok, false);
  assert.ok(failRes.error);
  assert.equal(failRes.error?.code, 'NoteError.InvalidTitle');

  const okRes = executeBloodCommandBody(cmd, { title: 'Architecture' }, state, 'main');
  assert.equal(okRes.ok, true);
  assert.equal(okRes.error, undefined);
  assert.equal(okRes.value, 'valid:Architecture');
});

test('bloodInterpreter executes same-line opening brace pure @command functions cleanly', () => {
  const files = buildFileMap();
  files['examples/notes-app/src/main.blood'] += `
@command
pub fn verify_live_hook(tag: str) -> str {
    "vein-ok:" + tag
}
`;

  const report = analyzeWorkspace(files);
  const cmd = report.commands.find((c) => c.name === 'verify_live_hook');
  assert.ok(cmd);

  const res = executeBloodCommandBody(cmd, { tag: 'e2e-verified' }, createInitialRuntimeState(), 'main');
  assert.equal(res.ok, true);
  assert.equal(res.value, 'vein-ok:e2e-verified');
});
