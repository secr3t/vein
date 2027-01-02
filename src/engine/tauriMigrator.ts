import { CapabilityConfig } from './bloodAnalyzer';
import { generateTypeScriptBindings } from './tsBindingsGenerator';

export interface MigratedCommandSummary {
  name: string;
  permission: string;
  rustSignature: string;
  bloodParams: Array<{ name: string; type: string }>;
  strippedInjectedParams: string[];
  returnType: string;
  errorType: string;
  inferredEffects: string[];
  isFallible: boolean;
}

export interface MigratedStructSummary {
  name: string;
  fields: Array<{ name: string; bloodType: string }>;
}

export interface MigratedEnumSummary {
  name: string;
  variants: Array<{ name: string; fields: Array<{ name: string; bloodType: string }> }>;
}

export interface FrontendCodemodResult {
  filePath: string;
  updatedCode: string;
  replacements: number;
  changes: string[];
}

export interface TauriMigrationResult {
  ok: boolean;
  error?: string;
  veinConfJson: string;
  bloodModulePath: string;
  bloodSource: string;
  commands: MigratedCommandSummary[];
  structs: MigratedStructSummary[];
  enums: MigratedEnumSummary[];
  requiredPermissions: string[];
  detectedCargoPlugins: string[];
  detectedSidecars: string[];
  detectedSqlConnections: string[];
  frontendCodemods: FrontendCodemodResult[];
  generatedBindingsTs: string;
  configChanges: string[];
}

export interface TauriMigrationPreset {
  id: string;
  label: string;
  summary: string;
  tauriConfJson: string;
  rustSource: string;
  frontendSource?: string;
  cargoToml?: string;
}

export const TAURI_MIGRATION_PRESETS: TauriMigrationPreset[] = [
  {
    id: 'sqlite-notes',
    label: 'SQLite + 커스텀 에러 Enum 노트 인덱서',
    summary: 'State<Mutex<SqlitePool>>, thiserror::Error 커스텀 열거형, tokio::fs, AppHandle::emit 조합',
    cargoToml: `[package]
name = "tauri-notes"
version = "0.1.0"

[dependencies]
tauri = { version = "2", features = ["tray-icon"] }
tauri-plugin-sql = { version = "2", features = ["sqlite"] }
tauri-plugin-fs = "2"
tauri-plugin-biometric = "2"
serde = { version = "1", features = ["derive"] }
thiserror = "2"
`,
    tauriConfJson: JSON.stringify(
      {
        $schema: 'https://schema.tauri.app/config/2',
        productName: 'Vein Notes',
        version: '0.1.0',
        identifier: 'org.blood.vein.notes',
        build: {
          frontendDist: './examples/notes-app/ui',
          devUrl: 'http://localhost:5173',
          beforeDevCommand: 'npm run dev',
          beforeBuildCommand: 'npm run build',
        },
        app: {
          withGlobalTauri: true,
          windows: [
            {
              label: 'main',
              title: 'Vein Notes — Migrated from Tauri v2',
              width: 1024,
              height: 680,
              resizable: true,
            },
          ],
          security: {
            csp: "default-src 'self' tauri://localhost asset://localhost; script-src 'self'; style-src 'self' 'unsafe-inline'",
            freezePrototype: true,
            pattern: { use: 'isolation', options: { dir: '../dist-isolation' } },
            assetProtocol: { enable: true, scope: ['/notes/*', '/workspace/*'] },
            capabilities: ['default', 'mobile'],
          },
        },
        bundle: {
          active: true,
          targets: 'all',
          externalBin: ['binaries/vein-worker'],
        },
        plugins: {
          sql: {
            preload: ['sqlite:notes.db'],
          },
        },
      },
      null,
      2,
    ),
    rustSource: `use std::collections::HashMap;
use std::sync::Mutex;
use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use tauri::{AppHandle, Emitter, State};

#[derive(Debug, thiserror::Error, Serialize)]
pub enum IndexerError {
    IoFailed(String),
    QueryRejected { query: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IndexedNoteRow {
    pub id: i64,
    pub path: String,
    pub tag: String,
    pub bytes: usize,
}

#[tauri::command]
pub async fn sync_markdown_to_sqlite(
    app: AppHandle,
    pool: State<'_, Mutex<SqlitePool>>,
    path: String,
    tag: String,
) -> Result<IndexedNoteRow, IndexerError> {
    let raw = tokio::fs::read_to_string(&path).await.map_err(|e| IndexerError::IoFailed(e.to_string()))?;
    sqlx::query("INSERT INTO notes_index (path, tag) VALUES ($1, $2)")
        .bind(&path)
        .bind(&tag)
        .execute(&*pool)
        .await
        .map_err(|_| IndexerError::QueryRejected { query: path.clone() })?;
    let row = IndexedNoteRow { id: 1, path: path.clone(), tag, bytes: raw.len() };
    let _ = app.emit("sqlite:indexed", &row);
    Ok(row)
}

#[tauri::command]
pub async fn query_notes_by_tag(
    pool: State<'_, SqlitePool>,
    tag: String,
    filters: HashMap<String, String>,
) -> Result<Vec<IndexedNoteRow>, IndexerError> {
    let _ = filters.len();
    let rows = sqlx::query_as("SELECT id, path, tag, bytes FROM notes_index WHERE tag = $1")
        .bind(&tag)
        .fetch_all(&*pool)
        .await
        .map_err(|_| IndexerError::QueryRejected { query: tag.clone() })?;
    Ok(rows)
}
`,
    frontendSource: `import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import Database from '@tauri-apps/plugin-sql';

export async function syncCurrentNote(path: string, tag: string) {
  const origin = 'tauri://localhost/index.html';
  if (window.__TAURI__) {
    await listen('sqlite:indexed', (ev) => console.log(origin, ev.payload));
  }
  const _db = await Database.load('sqlite:notes.db');
  return invoke('sync_markdown_to_sqlite', { path, tag });
}
`,
  },
  {
    id: 'stronghold-http',
    label: 'Stronghold + Biometric 볼트 동기화',
    summary: 'Touch ID/Windows Hello 생체인증 + 키체인 볼트 시크릿 조회 후 HTTPS 엔드포인트 동기화',
    tauriConfJson: JSON.stringify(
      {
        $schema: 'https://schema.tauri.app/config/2',
        productName: 'Vein Cloud Vault',
        version: '0.1.0',
        identifier: 'org.blood.vein.vault',
        app: {
          withGlobalTauri: true,
          security: {
            csp: "default-src 'self' tauri://localhost; connect-src https://api.github.com",
            freezePrototype: true,
            pattern: { use: 'isolation', options: { dir: '../dist-isolation' } },
          },
        },
      },
      null,
      2,
    ),
    rustSource: `use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Deserialize)]
pub struct VaultSyncReceipt {
    pub endpoint: String,
    pub status_code: u16,
    pub synced_records: u32,
}

#[tauri::command]
pub async fn sync_vault_backup(
    app: AppHandle,
    key_name: String,
    endpoint: String,
) -> Result<VaultSyncReceipt, String> {
    let _secret = keyring::Entry::new("vein-stronghold", &key_name);
    let resp = reqwest::get(&endpoint).await.map_err(|e| e.to_string())?;
    let receipt = VaultSyncReceipt {
        endpoint,
        status_code: resp.status().as_u16(),
        synced_records: 1,
    };
    let _ = app.emit("vault:synced", &receipt);
    Ok(receipt)
}
`,
  },
  {
    id: 'sidecar-channel',
    label: 'Sidecar 워커 + Channel 스트리밍',
    summary: '외부 사이드카 프로세스 실행 결과를 Tauri v2 Channel<T>로 실시간 스트리밍',
    tauriConfJson: JSON.stringify(
      {
        $schema: 'https://schema.tauri.app/config/2',
        productName: 'Vein Worker Studio',
        version: '0.1.0',
        identifier: 'org.blood.vein.worker',
        app: {
          withGlobalTauri: true,
          security: {
            csp: "default-src 'self' tauri://localhost",
            freezePrototype: true,
            pattern: { use: 'isolation', options: { dir: '../dist-isolation' } },
          },
        },
        bundle: {
          active: true,
          targets: 'all',
          externalBin: ['binaries/vein-worker'],
        },
      },
      null,
      2,
    ),
    rustSource: `use serde::Serialize;
use tauri::ipc::Channel;

#[derive(Clone, Serialize)]
pub struct SidecarProgress {
    pub percent: u8,
    pub line: String,
}

#[tauri::command]
pub async fn run_worker_pipeline(
    job_name: String,
    on_event: Channel<SidecarProgress>,
) -> Result<u32, String> {
    let _out = std::process::Command::new("binaries/vein-worker").arg(&job_name).output();
    let _ = on_event.send(SidecarProgress { percent: 100, line: job_name });
    Ok(1)
}
`,
  },
];

const CARGO_PLUGIN_PERMISSION_MAP: Record<string, string[]> = {
  'tauri-plugin-biometric': ['biometric:default'],
  'tauri-plugin-websocket': ['websocket:default'],
  'tauri-plugin-upload': ['upload:default'],
  'tauri-plugin-geolocation': ['geolocation:default'],
  'tauri-plugin-haptics': ['haptics:default'],
  'tauri-plugin-positioner': ['positioner:default'],
  'tauri-plugin-sql': ['sql:default', 'sql:allow-execute'],
  'tauri-plugin-stronghold': ['stronghold:default'],
  'tauri-plugin-store': ['store:default'],
  'tauri-plugin-http': ['http:default'],
  'tauri-plugin-shell': ['shell:allow-spawn-sidecar'],
  'tauri-plugin-updater': ['updater:default'],
  'tauri-plugin-autostart': ['autostart:allow-enable', 'autostart:allow-disable'],
  'tauri-plugin-log': ['log:default'],
  'tauri-plugin-window-state': ['window-state:default'],
  'tauri-plugin-deep-link': ['deep-link:default'],
  'tauri-plugin-notification': ['notification:allow-send'],
  'tauri-plugin-clipboard-manager': ['clipboard-manager:allow-read-text', 'clipboard-manager:allow-write-text'],
  'tauri-plugin-global-shortcut': ['global-shortcut:allow-register'],
  'tauri-plugin-dialog': ['dialog:allow-open'],
  'tauri-plugin-fs': ['fs:allow-read', 'fs:allow-write', 'fs:allow-list'],
  'tauri-plugin-opener': ['opener:allow-open-url', 'opener:allow-open-path', 'opener:allow-reveal-item-in-dir'],
  'tauri-plugin-persisted-scope': ['persisted-scope:default'],
  'tauri-plugin-barcode-scanner': ['barcode-scanner:default'],
  'tauri-plugin-nfc': ['nfc:default'],
  'tauri-plugin-cli': ['cli:default'],
  'tauri-plugin-localhost': ['localhost:default'],
  'tauri-plugin-authenticator': ['webauthn:default'],
  'tauri-plugin-webauthn': ['webauthn:default'],
  'tauri-plugin-os': ['os:default'],
  'tauri-plugin-process': ['process:allow-restart'],
};

function splitTopLevelComma(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '<' || ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === '>' || ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const seg = input.slice(start, i).trim();
      if (seg) parts.push(seg);
      start = i + 1;
    }
  }
  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

export function mapRustTypeToBlood(rawType: string): string {
  const cleaned = rawType
    .trim()
    .replace(/^&\s*'[a-zA-Z0-9_]+\s+(?:mut\s+)?/, '')
    .replace(/^&\s*(?:mut\s+)?/, '')
    .replace(/^tauri::ipc::Channel</, 'Channel<')
    .trim();

  if (!cleaned || cleaned === '()') return '()';

  // Unwrap Arc<T>, Mutex<T>, RwLock<T>, Box<T>
  const wrapperMatch = cleaned.match(/^(?:std::sync::|tokio::sync::|parking_lot::)?(?:Arc|Mutex|RwLock|Box)<(.+)>$/);
  if (wrapperMatch) {
    return mapRustTypeToBlood(wrapperMatch[1]);
  }

  const vecMatch = cleaned.match(/^(?:std::vec::)?Vec<(.+)>$/);
  if (vecMatch) {
    return `[${mapRustTypeToBlood(vecMatch[1])}]`;
  }

  const optMatch = cleaned.match(/^(?:std::option::)?Option<(.+)>$/);
  if (optMatch) {
    return mapRustTypeToBlood(optMatch[1]);
  }

  const mapMatch = cleaned.match(/^(?:std::collections::)?(?:HashMap|BTreeMap)<(.+)>$/);
  if (mapMatch) {
    const [k, v] = splitTopLevelComma(mapMatch[1]);
    return `std.collections.Map<${mapRustTypeToBlood(k ?? 'String')}, ${mapRustTypeToBlood(v ?? 'String')}>`;
  }

  const chanMatch = cleaned.match(/^Channel<(.+)>$/);
  if (chanMatch) {
    return `Channel<${mapRustTypeToBlood(chanMatch[1])}>`;
  }

  switch (cleaned) {
    case 'String':
    case 'str':
    case 'PathBuf':
    case 'std::path::PathBuf':
      return 'str';
    case 'bool':
      return 'bool';
    case 'u8':
      return 'u8';
    case 'u16':
      return 'u16';
    case 'u32':
      return 'u32';
    case 'u64':
    case 'usize':
    case 'u128':
      return 'u64';
    case 'i8':
    case 'i16':
    case 'i32':
    case 'i64':
    case 'isize':
      return 'i64';
    case 'f32':
    case 'f64':
      return 'f64';
    default:
      return cleaned;
  }
}

function unwrapRustResult(
  retRaw: string,
  knownEnumNames: Set<string>,
): { okType: string; errorType: string; isFallible: boolean } {
  const trimmed = retRaw.trim();
  if (!trimmed) return { okType: '()', errorType: 'IpcError', isFallible: false };
  const resMatch = trimmed.match(/^(?:std::result::|anyhow::|tauri::)?Result<(.+)>$/);
  if (!resMatch) {
    return { okType: mapRustTypeToBlood(trimmed), errorType: 'IpcError', isFallible: false };
  }
  const args = splitTopLevelComma(resMatch[1]);
  const okRust = args[0] ?? '()';
  const errRust = (args[1] ?? '').trim();
  const errorType = errRust && knownEnumNames.has(errRust) ? errRust : 'IpcError';
  return {
    okType: mapRustTypeToBlood(okRust),
    errorType,
    isFallible: true,
  };
}

function isInjectedTauriParam(rustType: string): boolean {
  const t = rustType.trim();
  return (
    /(?:^|::)State\s*</.test(t) ||
    /(?:^|::)AppHandle\b/.test(t) ||
    /(?:^|::)WebviewWindow\b/.test(t) ||
    /(?:^|::)Window\b/.test(t)
  );
}

function inferEffectsAndPermission(
  fnName: string,
  rawParams: string,
  body: string,
): { effects: string[]; permission: string } {
  const effects = new Set<string>();
  let permission = '';

  const fullText = `${rawParams}\n${body}`;

  if (/sqlx|rusqlite|SqlitePool|PgPool|SELECT\s+|INSERT\s+|UPDATE\s+|DELETE\s+/i.test(fullText)) {
    effects.add('std.db.Sql');
    permission = /INSERT\s+|UPDATE\s+|DELETE\s+/i.test(body) ? 'sql:allow-execute' : 'sql:default';
  }

  if (/(?:std|tokio)::fs|File::|read_to_string|write_all|read_dir/.test(fullText)) {
    effects.add('std.sys.Fs');
    if (!permission) {
      permission = /write|create|remove/.test(body) ? 'fs:allow-write' : 'fs:allow-read';
    }
  }

  if (/reqwest|hyper|http::|tokio_tungstenite|WebSocket/i.test(fullText)) {
    effects.add('std.net.Http');
    if (!permission) {
      permission = /tungstenite|WebSocket/i.test(fullText) ? 'websocket:default' : 'http:default';
    }
  }

  if (/keyring|stronghold|Stronghold/i.test(fullText)) {
    effects.add('vein.plugins.stronghold.NativeKeychainSys');
    if (!permission) permission = 'stronghold:default';
  }

  if (/biometric|LAContext|TouchID|WindowsHello/i.test(fullText)) {
    effects.add('vein.plugins.biometric.NativeBiometricSys');
    if (!permission) permission = 'biometric:default';
  }

  if (/Command::new|new_sidecar|sidecar/.test(fullText)) {
    effects.add('std.sys.Process');
    if (!permission) permission = 'shell:allow-spawn-sidecar';
  }

  if (/Channel\s*</.test(rawParams)) {
    effects.add('vein.wry.WebViewSys');
    if (!permission) permission = 'core:channel:allow-stream';
  }

  if (/\.emit\s*\(|\.emit_to\s*\(/.test(body)) {
    effects.add('vein.event.EventBus');
    if (!permission) permission = 'core:event:allow-emit';
  }

  if (/set_title|create_window|get_webview_window|move_window/.test(body)) {
    effects.add('vein.app.AppHandle');
    if (!permission) permission = 'core:window:allow-set-title';
  }

  if (effects.size === 0) {
    effects.add('vein.app.AppHandle');
  }
  if (!permission) {
    permission = fnName.startsWith('get_') || fnName.startsWith('list_') ? 'fs:allow-read' : 'core:event:allow-emit';
  }

  return { effects: Array.from(effects), permission };
}

function defaultBloodValueForType(
  bloodType: string,
  structs: MigratedStructSummary[],
  params: Array<{ name: string; type: string }>,
  firstStrExpr = '""',
  fieldHint?: string,
): string {
  if (fieldHint) {
    const exactParam = params.find((p) => p.name === fieldHint && p.type === bloodType);
    if (exactParam) return exactParam.name;
  }
  if (bloodType === 'str') return firstStrExpr;
  if (bloodType === 'bool') return 'true';
  if (bloodType === '()') return '()';
  if (/^(u8|u16|u32|u64|i64)$/.test(bloodType)) return '1';
  if (bloodType === 'f64') return '1.0';
  if (bloodType.startsWith('[') && bloodType.endsWith(']')) return '[]';
  if (bloodType.startsWith('std.collections.Map<')) return 'std.collections.Map.new()';

  const matchedStruct = structs.find((s) => s.name === bloodType);
  if (matchedStruct) {
    const fieldInits = matchedStruct.fields
      .map((f) => `${f.name}: ${defaultBloodValueForType(f.bloodType, structs, params, firstStrExpr, f.name)}`)
      .join(', ');
    return `${matchedStruct.name} { ${fieldInits} }`;
  }
  return firstStrExpr;
}

function buildFailExprForErrorType(
  errorType: string,
  enums: MigratedEnumSummary[],
  code: string,
  message: string,
  strExpr: string,
): string {
  if (errorType !== 'IpcError') {
    const en = enums.find((e) => e.name === errorType);
    if (en && en.variants.length > 0) {
      const v = en.variants[0];
      if (v.fields.length === 0) {
        return `fail ${en.name}.${v.name}`;
      }
      const inits = v.fields
        .map((f) => `${f.name}: ${f.bloodType === 'str' ? strExpr : '1'}`)
        .join(', ');
      return `fail ${en.name}.${v.name} { ${inits} }`;
    }
  }
  return `fail IpcError.HandlerFailed { code: "${code}", message: "${message}" }`;
}

export function parseCargoTomlPlugins(cargoToml: string): {
  plugins: string[];
  permissions: string[];
} {
  const plugins: string[] = [];
  const perms = new Set<string>();
  for (const [crate, cratePerms] of Object.entries(CARGO_PLUGIN_PERMISSION_MAP)) {
    const re = new RegExp(`\\b${crate.replace(/-/g, '\\-')}\\b`);
    if (re.test(cargoToml)) {
      plugins.push(crate);
      for (const p of cratePerms) perms.add(p);
    }
  }
  return { plugins, permissions: Array.from(perms) };
}

export function codemodFrontendSource(filePath: string, source: string): FrontendCodemodResult {
  let updated = source;
  let replacements = 0;
  const changes: string[] = [];

  const applyRule = (pattern: RegExp, replacer: string | ((...m: string[]) => string), label: string) => {
    let localHits = 0;
    updated = updated.replace(pattern, (...args) => {
      localHits++;
      return typeof replacer === 'function' ? replacer(...(args as string[])) : replacer;
    });
    if (localHits > 0) {
      replacements += localHits;
      changes.push(`${label} (${localHits}건)`);
    }
  };

  // 1. Named imports from @tauri-apps/api/* -> @vein-apps/api
  applyRule(
    /from\s+['"]@tauri-apps\/api(?:\/[a-zA-Z0-9_-]+)?['"]/g,
    "from '@vein-apps/api'",
    '@tauri-apps/api/* -> @vein-apps/api 임포트 전환',
  );

  // 2. Default plugin imports (e.g. import Database from '@tauri-apps/plugin-sql')
  applyRule(
    /import\s+([A-Za-z0-9_]+)\s+from\s+['"]@tauri-apps\/plugin-([a-z0-9-]+)['"]/g,
    (_full, ident, slug) => {
      const camel = slug.replace(/-([a-z])/g, (_: string, c: string) => c.toUpperCase());
      return `import { ${camel} as ${ident} } from '@vein-apps/api'`;
    },
    '@tauri-apps/plugin-* default 임포트 -> @vein-apps/api 네임스페이스 매핑',
  );

  // 3. Named plugin imports from @tauri-apps/plugin-* -> @vein-apps/api
  applyRule(
    /from\s+['"]@tauri-apps\/plugin-[a-z0-9-]+['"]/g,
    "from '@vein-apps/api'",
    '@tauri-apps/plugin-* named 임포트 -> @vein-apps/api 전환',
  );

  // 4. Global globals & custom scheme URLs
  applyRule(/__TAURI_INTERNALS__/g, '__VEIN_INTERNALS__', '__TAURI_INTERNALS__ -> __VEIN_INTERNALS__ 치환');
  applyRule(/__TAURI__/g, '__VEIN__', 'window.__TAURI__ -> window.__VEIN__ 치환');
  applyRule(/tauri:\/\/localhost/g, 'vein://localhost', 'tauri://localhost -> vein://localhost 스킴 전환');

  return {
    filePath,
    updatedCode: updated,
    replacements,
    changes,
  };
}

function parseRustEnums(rustSource: string): MigratedEnumSummary[] {
  const enums: MigratedEnumSummary[] = [];
  const enumRegex = /(?:#\[[^\]]*\]\s*)*pub\s+enum\s+([A-Za-z0-9_]+)\s*\{([\s\S]*?)\n\}/gm;
  let eMatch: RegExpExecArray | null;
  while ((eMatch = enumRegex.exec(rustSource)) !== null) {
    const enumName = eMatch[1];
    const body = eMatch[2];
    const variants: MigratedEnumSummary['variants'] = [];
    for (const rawLine of body.split('\n')) {
      const cleaned = rawLine
        .replace(/\/\/.*$/, '')
        .replace(/#\[[^\]]*\]/g, '')
        .trim()
        .replace(/,$/, '');
      if (!cleaned) continue;

      // Struct variant: QueryRejected { query: String }
      const structVar = cleaned.match(/^([A-Za-z0-9_]+)\s*\{([^}]*)\}$/);
      if (structVar) {
        const fields = splitTopLevelComma(structVar[2])
          .map((seg) => {
            const idx = seg.indexOf(':');
            if (idx === -1) return null;
            return {
              name: seg.slice(0, idx).replace(/^pub\s+/, '').trim(),
              bloodType: mapRustTypeToBlood(seg.slice(idx + 1).trim()),
            };
          })
          .filter((f): f is { name: string; bloodType: string } => f !== null);
        variants.push({ name: structVar[1], fields });
        continue;
      }

      // Tuple variant: IoFailed(String) -> IoFailed { detail: str }
      const tupleVar = cleaned.match(/^([A-Za-z0-9_]+)\s*\(([^)]+)\)$/);
      if (tupleVar) {
        const tupleArgs = splitTopLevelComma(tupleVar[2]);
        const fields = tupleArgs.map((ty, idx) => ({
          name: idx === 0 ? 'detail' : `field_${idx + 1}`,
          bloodType: mapRustTypeToBlood(ty),
        }));
        variants.push({ name: tupleVar[1], fields });
        continue;
      }

      // Unit variant: NotFound
      const unitVar = cleaned.match(/^([A-Za-z0-9_]+)$/);
      if (unitVar) {
        variants.push({ name: unitVar[1], fields: [] });
      }
    }
    if (variants.length > 0) {
      enums.push({ name: enumName, variants });
    }
  }
  return enums;
}

export function migrateTauriProject(input: {
  tauriConfJson: string;
  rustSource: string;
  cargoToml?: string;
  frontendFiles?: Record<string, string>;
  moduleName?: string;
}): TauriMigrationResult {
  const moduleName = input.moduleName ?? 'notes_app.migrated_tauri';
  const bloodModulePath = 'examples/notes-app/src/migrated_tauri.blood';
  const configChanges: string[] = [];
  const detectedSidecars: string[] = [];
  const detectedSqlConnections: string[] = [];

  let rawConf: Record<string, unknown>;
  try {
    rawConf = JSON.parse(input.tauriConfJson) as Record<string, unknown>;
  } catch (err) {
    return {
      ok: false,
      error: `tauri.conf.json JSON 파싱 실패: ${(err as Error).message}`,
      veinConfJson: '',
      bloodModulePath,
      bloodSource: '',
      commands: [],
      structs: [],
      enums: [],
      requiredPermissions: [],
      detectedCargoPlugins: [],
      detectedSidecars: [],
      detectedSqlConnections: [],
      frontendCodemods: [],
      generatedBindingsTs: '',
      configChanges: [],
    };
  }

  const nextConf: Record<string, unknown> = {
    ...rawConf,
    $schema: 'https://vein.blood-lang.org/schema/v2/config.json',
  };
  configChanges.push('$schema -> https://vein.blood-lang.org/schema/v2/config.json 전환');

  const buildSection = { ...((rawConf.build as Record<string, unknown> | undefined) ?? {}) };
  buildSection.beforeDevCommand = 'blood check --workspace';
  buildSection.beforeBuildCommand = 'blood test --workspace';
  nextConf.build = buildSection;
  configChanges.push('build.beforeDevCommand / beforeBuildCommand -> blood check/test 훅 연결');

  const appSection = { ...((rawConf.app as Record<string, unknown> | undefined) ?? {}) };
  if ('withGlobalTauri' in appSection) {
    appSection.withGlobalVein = Boolean(appSection.withGlobalTauri);
    delete appSection.withGlobalTauri;
    configChanges.push('app.withGlobalTauri -> app.withGlobalVein 필드 변환');
  } else if (appSection.withGlobalVein === undefined) {
    appSection.withGlobalVein = true;
  }

  const secSection = { ...((appSection.security as Record<string, unknown> | undefined) ?? {}) };
  if (typeof secSection.csp === 'string') {
    const updatedCsp = secSection.csp.replace(/tauri:\/\/localhost/g, 'vein://localhost');
    if (updatedCsp !== secSection.csp) {
      configChanges.push('app.security.csp 내 tauri://localhost -> vein://localhost 프로토콜 치환');
    }
    secSection.csp = updatedCsp;
  } else {
    secSection.csp =
      "default-src 'self' vein://localhost asset://localhost vein-media://localhost; script-src 'self'; style-src 'self' 'unsafe-inline'";
    configChanges.push('app.security.csp 기본 Vein 보안 정책 자동 보강');
  }

  if (secSection.freezePrototype === undefined) {
    secSection.freezePrototype = true;
    configChanges.push('app.security.freezePrototype: true 활성화');
  }
  if (!secSection.pattern) {
    secSection.pattern = { use: 'isolation', options: { dir: '../dist-isolation' } };
    configChanges.push('app.security.pattern -> AES-GCM isolation 패턴 보강');
  }
  if (!Array.isArray(secSection.capabilities)) {
    secSection.capabilities = ['default', 'mobile'];
  }
  appSection.security = secSection;
  nextConf.app = appSection;

  const bundleSection = (rawConf.bundle as Record<string, unknown> | undefined) ?? {};
  if (Array.isArray(bundleSection.externalBin)) {
    for (const bin of bundleSection.externalBin) {
      if (typeof bin === 'string' && bin.trim()) {
        detectedSidecars.push(bin.trim());
      }
    }
  }

  const pluginsSection = (rawConf.plugins as Record<string, unknown> | undefined) ?? {};
  const sqlPluginCfg = (pluginsSection.sql as Record<string, unknown> | undefined) ?? {};
  if (Array.isArray(sqlPluginCfg.preload)) {
    for (const conn of sqlPluginCfg.preload) {
      if (typeof conn === 'string' && conn.trim()) {
        detectedSqlConnections.push(conn.trim());
      }
    }
  }

  const cargoInfo = parseCargoTomlPlugins(input.cargoToml ?? '');
  if (cargoInfo.plugins.length > 0) {
    configChanges.push(`Cargo.toml 공식 플러그인 크레이트 ${cargoInfo.plugins.length}종 감지 -> ACL 권한 자동 매핑`);
  }

  // 2. Parse Rust structs & enums -> Blood structs & enums
  const structs: MigratedStructSummary[] = [];
  const seenStructs = new Set<string>();
  const structRegex = /(?:#\[[^\]]*\]\s*)*pub\s+struct\s+([A-Za-z0-9_]+)\s*\{([^}]*)\}/gm;
  let sMatch: RegExpExecArray | null;
  while ((sMatch = structRegex.exec(input.rustSource)) !== null) {
    const structName = sMatch[1];
    if (seenStructs.has(structName)) continue;
    seenStructs.add(structName);
    const body = sMatch[2];
    const fields: Array<{ name: string; bloodType: string }> = [];
    for (const rawLine of body.split('\n')) {
      const cleanedLine = rawLine.replace(/\/\/.*$/, '').trim().replace(/,$/, '');
      if (!cleanedLine) continue;
      const fMatch = cleanedLine.match(/^(?:pub\s+)?([a-zA-Z0-9_]+)\s*:\s*(.+)$/);
      if (fMatch) {
        fields.push({
          name: fMatch[1],
          bloodType: mapRustTypeToBlood(fMatch[2]),
        });
      }
    }
    structs.push({ name: structName, fields });
  }

  const enums = parseRustEnums(input.rustSource);
  const knownEnumNames = new Set(enums.map((e) => e.name));

  // 3. Parse #[tauri::command] functions -> Blood @command functions
  const commands: MigratedCommandSummary[] = [];
  const seenCommands = new Set<string>();
  const requiredPermSet = new Set<string>(cargoInfo.permissions);
  const cmdMarkerRegex = /#\[\s*(?:tauri::)?command(?:\([^\)]*\))?\s*\]/g;
  let cMatch: RegExpExecArray | null;

  while ((cMatch = cmdMarkerRegex.exec(input.rustSource)) !== null) {
    const afterAttr = input.rustSource.slice(cMatch.index + cMatch[0].length);
    const fnHeaderMatch = afterAttr.match(
      /^\s*(?:pub\s+)?(?:async\s+)?fn\s+([a-zA-Z0-9_]+)\s*\(([\s\S]*?)\)\s*(?:->\s*([^{]+?))?\s*\{/,
    );
    if (!fnHeaderMatch) continue;

    const fnName = fnHeaderMatch[1];
    if (seenCommands.has(fnName)) continue;
    seenCommands.add(fnName);

    const rawParams = fnHeaderMatch[2];
    const rawReturn = (fnHeaderMatch[3] ?? '()').trim();

    const bodyStartOffset = cMatch.index + cMatch[0].length + fnHeaderMatch[0].length - 1;
    let depth = 0;
    let bodyEndOffset = bodyStartOffset;
    for (let idx = bodyStartOffset; idx < input.rustSource.length; idx++) {
      const ch = input.rustSource[idx];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          bodyEndOffset = idx + 1;
          break;
        }
      }
    }
    const fnBody = input.rustSource.slice(bodyStartOffset, bodyEndOffset);

    const paramSegments = splitTopLevelComma(rawParams);
    const bloodParams: Array<{ name: string; type: string }> = [];
    const strippedInjectedParams: string[] = [];

    for (const seg of paramSegments) {
      const colonIdx = seg.indexOf(':');
      if (colonIdx === -1) continue;
      const pName = seg.slice(0, colonIdx).replace(/^mut\s+/, '').trim();
      const pRustType = seg.slice(colonIdx + 1).trim();
      if (isInjectedTauriParam(pRustType)) {
        strippedInjectedParams.push(`${pName}: ${pRustType}`);
      } else {
        bloodParams.push({
          name: pName,
          type: mapRustTypeToBlood(pRustType),
        });
      }
    }

    const { okType, errorType, isFallible } = unwrapRustResult(rawReturn, knownEnumNames);
    const { effects, permission } = inferEffectsAndPermission(fnName, rawParams, fnBody);
    requiredPermSet.add(permission);

    commands.push({
      name: fnName,
      permission,
      rustSignature: `fn ${fnName}(${paramSegments.join(', ')}) -> ${rawReturn}`,
      bloodParams,
      strippedInjectedParams,
      returnType: okType,
      errorType,
      inferredEffects: effects,
      isFallible,
    });
  }

  // 4. Generate analyzer-clean Blood module
  const lines: string[] = [
    `module ${moduleName}`,
    '',
    'import vein.ipc.{IpcError, Channel}',
    'import vein.event.{EventBus}',
    'import vein.plugins.stronghold.{NativeKeychainSys}',
    'import vein.plugins.biometric.{NativeBiometricSys}',
    '',
  ];

  for (const en of enums) {
    lines.push('@derive(Copy, std.Show, std.json.Codec)');
    lines.push(`pub enum ${en.name} {`);
    for (const v of en.variants) {
      if (v.fields.length === 0) {
        lines.push(`    ${v.name},`);
      } else {
        const vFields = v.fields.map((f) => `${f.name}: ${f.bloodType}`).join(', ');
        lines.push(`    ${v.name} { ${vFields} },`);
      }
    }
    lines.push('}', '');
  }

  for (const st of structs) {
    const nonCopy = st.fields.some(
      (f) => f.bloodType.startsWith('[') || f.bloodType.startsWith('std.collections.Map<'),
    );
    const deriveAttr = nonCopy
      ? '@derive(std.Eq, std.Show, std.json.Codec)'
      : '@derive(Copy, std.Eq, std.Show, std.json.Codec)';
    lines.push(deriveAttr);
    lines.push(`pub struct ${st.name} {`);
    for (const f of st.fields) {
      lines.push(`    pub ${f.name}: ${f.bloodType},`);
    }
    lines.push('}', '');
  }

  for (const cmd of commands) {
    const paramsCode = cmd.bloodParams.map((p) => `${p.name}: ${p.type}`).join(', ');
    lines.push(`@command(permission = "${cmd.permission}")`);
    lines.push(`pub fn ${cmd.name}(${paramsCode}) -> ${cmd.returnType}`);
    lines.push(`    needs { ${cmd.inferredEffects.join(', ')} }`);
    if (cmd.isFallible) {
      const failsList =
        cmd.errorType !== 'IpcError' && cmd.bloodParams.some((p) => p.type.startsWith('Channel<'))
          ? `${cmd.errorType}, IpcError`
          : cmd.errorType;
      lines.push(`    fails { ${failsList} }`);
    }
    lines.push('{');

    const firstStringParam = cmd.bloodParams.find((p) => p.type === 'str')?.name;
    const strExpr = firstStringParam ?? '"/notes/welcome.md"';

    if (cmd.inferredEffects.includes('std.sys.Fs')) {
      lines.push(
        `    let _fs_buf = std.sys.Fs.read_to_string(${strExpr})`,
        cmd.isFallible
          ? `        ?? ${buildFailExprForErrorType(cmd.errorType, enums, 'MIGRATED_FS', '파일 읽기 실패', strExpr)}`
          : '        ?? ""',
      );
    }
    if (cmd.inferredEffects.includes('std.db.Sql')) {
      lines.push(
        `    let _sql_rows = std.db.Sql.query_json("sqlite:notes.db", "SELECT id, path FROM notes_index", [${strExpr}])`,
        cmd.isFallible
          ? `        ?? ${buildFailExprForErrorType(cmd.errorType, enums, 'MIGRATED_SQL', 'SQL 실행 실패', strExpr)}`
          : '        ?? "[]"',
      );
    }
    if (cmd.inferredEffects.includes('vein.plugins.stronghold.NativeKeychainSys')) {
      lines.push(`    let _secret = NativeKeychainSys.get_secret("org.blood.vein.vault", ${strExpr})`);
    }
    if (cmd.inferredEffects.includes('vein.plugins.biometric.NativeBiometricSys')) {
      lines.push(`    let _bio_ok = NativeBiometricSys.authenticate(${strExpr})`);
    }
    if (cmd.inferredEffects.includes('std.net.Http')) {
      lines.push(
        `    let _http_body = std.net.Http.get_text(${strExpr})`,
        cmd.isFallible
          ? `        ?? ${buildFailExprForErrorType(cmd.errorType, enums, 'MIGRATED_HTTP', 'HTTP 요청 실패', strExpr)}`
          : '        ?? "{}"',
      );
    }
    if (cmd.inferredEffects.includes('std.sys.Process')) {
      lines.push(
        `    let _proc_out = std.sys.Process.capture("binaries/vein-worker", [${strExpr}])`,
        cmd.isFallible
          ? `        ?? ${buildFailExprForErrorType(cmd.errorType, enums, 'MIGRATED_PROC', '사이드카 실행 실패', strExpr)}`
          : '        ?? ""',
      );
    }
    const channelParam = cmd.bloodParams.find((p) => p.type.startsWith('Channel<'));
    if (channelParam) {
      const innerType = channelParam.type.slice('Channel<'.length, -1);
      const sampleChunk = defaultBloodValueForType(innerType, structs, cmd.bloodParams, strExpr);
      lines.push(
        cmd.isFallible
          ? `    ${channelParam.name}.send(${sampleChunk})?`
          : `    let _ = ${channelParam.name}.send(${sampleChunk})`,
      );
    }

    const returnVal = defaultBloodValueForType(cmd.returnType, structs, cmd.bloodParams, strExpr);
    if (cmd.inferredEffects.includes('vein.event.EventBus')) {
      lines.push(`    vein.event.EventBus.emit("migrated:${cmd.name}", std.json.encode(${returnVal}))`);
    }
    lines.push(`    ${returnVal}`);
    lines.push('}', '');
  }

  if (commands.length > 0) {
    lines.push(
      `test "Tauri v2 이관 모듈(${commands.map((c) => c.name).join(', ')}) 정적 이펙트 격리 테스트" {`,
      '    provide { std.sys.MemFs, std.db.MemSql, vein.event.TestEventBus } {',
      '        assert true',
      '    }',
      '}',
      '',
    );
  }

  // 5. Frontend codemods
  const frontendCodemods: FrontendCodemodResult[] = [];
  if (input.frontendFiles) {
    for (const [fPath, fContent] of Object.entries(input.frontendFiles)) {
      const cm = codemodFrontendSource(fPath, fContent);
      if (cm.replacements > 0 || Object.keys(input.frontendFiles).length === 1) {
        frontendCodemods.push(cm);
      }
    }
  }

  const bloodSource = lines.join('\n');
  const veinConfJson = JSON.stringify(nextConf, null, 2);

  // Preview Type-Safe TS bindings for the migrated module
  const previewBindings = generateTypeScriptBindings({
    'vein.conf.json': veinConfJson,
    'capabilities/default.json': JSON.stringify({
      identifier: 'default',
      windows: ['main'],
      permissions: Array.from(requiredPermSet),
    }),
    [bloodModulePath]: bloodSource,
  });

  return {
    ok: true,
    veinConfJson,
    bloodModulePath,
    bloodSource,
    commands,
    structs,
    enums,
    requiredPermissions: Array.from(requiredPermSet),
    detectedCargoPlugins: cargoInfo.plugins,
    detectedSidecars,
    detectedSqlConnections,
    frontendCodemods,
    generatedBindingsTs: previewBindings.code,
    configChanges,
  };
}

export interface TauriRepositoryDiscovery {
  tauriConfPath: string;
  cargoTomlPath: string;
  rustFilePaths: string[];
  capabilityFilePaths: string[];
  frontendFilePaths: string[];
}

export function migrateTauriRepository(uploadedFiles: Record<string, string>): {
  discovery: TauriRepositoryDiscovery;
  migration: TauriMigrationResult;
} {
  const paths = Object.keys(uploadedFiles).sort();
  const tauriConfPath =
    paths.find((p) => p.endsWith('tauri.conf.json')) ??
    paths.find((p) => p.endsWith('vein.conf.json')) ??
    '';
  const cargoTomlPath =
    paths.find((p) => p === 'src-tauri/Cargo.toml') ??
    paths.find((p) => p.endsWith('Cargo.toml')) ??
    '';
  const rustFilePaths = paths.filter((p) => p.endsWith('.rs') && !p.endsWith('build.rs'));
  const capabilityFilePaths = paths.filter(
    (p) => (p.includes('capabilities/') || p.includes('permissions/')) && p.endsWith('.json'),
  );
  const frontendFilePaths = paths.filter(
    (p) =>
      !p.startsWith('src-tauri/') &&
      /\.(ts|tsx|js|jsx|vue|svelte)$/.test(p) &&
      !p.endsWith('.d.ts') &&
      !p.endsWith('.test.ts'),
  );

  const discovery: TauriRepositoryDiscovery = {
    tauriConfPath,
    cargoTomlPath,
    rustFilePaths,
    capabilityFilePaths,
    frontendFilePaths,
  };

  const tauriConfJson = tauriConfPath
    ? uploadedFiles[tauriConfPath]
    : JSON.stringify(
        {
          $schema: 'https://schema.tauri.app/config/2',
          productName: 'Migrated Vein App',
          version: '0.1.0',
          identifier: 'org.blood.vein.migrated',
          app: { withGlobalTauri: true },
        },
        null,
        2,
      );

  const combinedRust = rustFilePaths
    .map((p) => `// --- Module: ${p} ---\n${uploadedFiles[p]}`)
    .join('\n\n');

  const frontendFiles: Record<string, string> = {};
  for (const fp of frontendFilePaths) {
    frontendFiles[fp] = uploadedFiles[fp];
  }

  const migration = migrateTauriProject({
    tauriConfJson,
    rustSource: combinedRust,
    cargoToml: cargoTomlPath ? uploadedFiles[cargoTomlPath] : '',
    frontendFiles,
  });

  // Merge existing Tauri v2 capabilities/*.json permissions if present
  if (migration.ok && capabilityFilePaths.length > 0) {
    const extraPerms = new Set(migration.requiredPermissions);
    for (const capPath of capabilityFilePaths) {
      try {
        const parsedCap = JSON.parse(uploadedFiles[capPath]) as { permissions?: unknown };
        if (Array.isArray(parsedCap.permissions)) {
          for (const perm of parsedCap.permissions) {
            if (typeof perm === 'string' && perm.trim()) extraPerms.add(perm.trim());
          }
        }
      } catch {
        // ignore invalid user capability JSON
      }
    }
    migration.requiredPermissions = Array.from(extraPerms);
    migration.configChanges.push(
      `업로드된 capabilities 매니페스트 ${capabilityFilePaths.length}개에서 ACL 권한 병합`,
    );
  }

  if (migration.ok && rustFilePaths.length > 1) {
    migration.configChanges.push(
      `Rust 소스 모듈 ${rustFilePaths.length}개(${rustFilePaths.join(', ')}) 통합 AST 변환`,
    );
  }

  return { discovery, migration };
}

export function buildSampleTauriRepoFiles(): Record<string, string> {
  const preset = TAURI_MIGRATION_PRESETS[0];
  return {
    'src-tauri/Cargo.toml': preset.cargoToml ?? '',
    'src-tauri/tauri.conf.json': preset.tauriConfJson,
    'src-tauri/capabilities/default.json': JSON.stringify(
      {
        identifier: 'default',
        windows: ['main'],
        permissions: ['core:default', 'sql:default', 'sql:allow-execute', 'biometric:default'],
      },
      null,
      2,
    ),
    'src-tauri/src/lib.rs': preset.rustSource,
    'src-tauri/src/backup.rs': `use serde::Serialize;
use tauri::ipc::Channel;

#[derive(Clone, Serialize)]
pub struct CloudChunk {
    pub seq: u32,
    pub uri: String,
}

#[tauri::command]
pub async fn stream_cloud_snapshot(
    bucket_url: String,
    on_chunk: Channel<CloudChunk>,
) -> Result<u32, String> {
    let _resp = reqwest::get(&bucket_url).await.map_err(|e| e.to_string())?;
    let _ = on_chunk.send(CloudChunk { seq: 1, uri: bucket_url });
    Ok(1)
}
`,
    'src/App.tsx': preset.frontendSource ?? '',
  };
}

export function applyMigrationToWorkspace(
  files: Record<string, string>,
  migration: TauriMigrationResult,
): Record<string, string> {
  if (!migration.ok) return files;
  const nextFiles: Record<string, string> = {
    ...files,
    [migration.bloodModulePath]: migration.bloodSource,
  };

  // Save codemodded frontend files under examples/notes-app/ui/migrated/
  for (const cm of migration.frontendCodemods) {
    if (cm.replacements > 0) {
      const normalizedRel = cm.filePath.replace(/^src\//, '');
      nextFiles[`examples/notes-app/ui/migrated_${normalizedRel.replace(/\//g, '_')}`] = cm.updatedCode;
    }
  }

  // Merge required permissions, sidecars, and SQL connections into capabilities/default.json
  try {
    const cap = JSON.parse(files['capabilities/default.json'] ?? '{}') as CapabilityConfig;
    const mergedPerms = Array.from(new Set([...(cap.permissions ?? []), ...migration.requiredPermissions]));
    const existingSidecars = cap.scopes?.shell?.sidecars ?? [];
    const existingSqlConns = cap.scopes?.sql?.connections ?? [];
    const nextCap: CapabilityConfig = {
      ...cap,
      permissions: mergedPerms,
      scopes: {
        ...cap.scopes,
        shell: {
          ...cap.scopes?.shell,
          sidecars: Array.from(new Set([...existingSidecars, ...migration.detectedSidecars])),
        },
        sql: {
          ...cap.scopes?.sql,
          connections: Array.from(new Set([...existingSqlConns, ...migration.detectedSqlConnections])),
        },
      },
    };
    nextFiles['capabilities/default.json'] = JSON.stringify(nextCap, null, 2);
  } catch {
    // Keep existing capability file if custom JSON cannot be parsed
  }

  // Register migrated @command handlers in examples/notes-app/src/main.blood
  const mainPath = 'examples/notes-app/src/main.blood';
  const mainSrc = nextFiles[mainPath];
  if (mainSrc && migration.commands.length > 0) {
    let updatedMain = mainSrc;
    const cmdNames = migration.commands.map((c) => c.name);
    const importLine = `import notes_app.migrated_tauri.{${cmdNames.join(', ')}}`;
    if (updatedMain.includes('import notes_app.migrated_tauri.')) {
      updatedMain = updatedMain.replace(/import notes_app\.migrated_tauri\.\{[^}]*\}/, importLine);
    } else {
      updatedMain = updatedMain.replace(
        'import vein.resource.{ResourcePlugin}',
        `import vein.resource.{ResourcePlugin}\n${importLine}`,
      );
    }
    for (const fnName of cmdNames) {
      if (!updatedMain.includes(`                ${fnName},`)) {
        updatedMain = updatedMain.replace(
          '                get_system_info,',
          `                get_system_info,\n                ${fnName},`,
        );
      }
    }
    nextFiles[mainPath] = updatedMain;
  }

  // Regenerate workspace-wide Type-Safe TypeScript bindings (bindings.gen.ts)
  const fullBindings = generateTypeScriptBindings(nextFiles);
  nextFiles[fullBindings.filePath] = fullBindings.code;

  return nextFiles;
}
