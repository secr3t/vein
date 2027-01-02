import type { FrameworkFile } from './veinFiles';

export const VEIN_AGENTS_MD_CONTENT = `# AGENTS.md — Vein (Blood Language Desktop & Mobile Framework)

This repository implements **Vein v0.2.0**, a 1:1 [tauri-apps/tauri](https://github.com/tauri-apps/tauri) v2 compatible desktop and mobile application framework written in [anomalyco/blood](https://github.com/anomalyco/blood).

## 0. Required Skills Before Editing Code

1. **Upstream Blood Language Skill**: Read \`skills/blood/SKILL.md\` from [\`https://github.com/anomalyco/blood\`](https://github.com/anomalyco/blood) for Blood compiler diagnostics, value semantics, \`@derive\`, and standard library rules.
2. **Vein Framework Skill**: Read \`skills/vein/SKILL.md\` in this workspace before creating or modifying \`.blood\` modules, \`vein.conf.json\`, \`capabilities/*.json\`, or \`native/\` C ABI bridges.
3. **No Upfront Reference Dumps**: Do **not** read all \`skills/vein/references/*.md\` files upfront. Open only the specific reference file matching your task.

## 1. Workspace Boundaries & Invariants

- \`blood.toml\` — Declares workspace members and enforces \`[permissions] ffi = ["packages/vein-tao", "packages/vein-wry", "packages/vein-plugins"]\`.
  - **Hard Rule**: Never declare \`extern "C" service\` inside \`packages/vein-core\` or application crates (\`examples/*\`). Keep \`vein-core\` 100% pure Blood.
- \`vein.conf.json\` — Declarative Tauri v2-compatible app, window, CSP, AEAD v2 Isolation, bundler, updater, and CLI configuration.
- \`capabilities/default.json\` & \`capabilities/mobile.json\` — Fine-grained ACL permissions, \`scopes.fs\` (\`allow\` / \`deny\`), and \`remote.urls\`. Desktop-only permissions (\`tray:*\`, \`shell:allow-execute\`, \`autostart:*\`, \`cli:*\`) must never leak into \`capabilities/mobile.json\`.
- \`examples/notes-app/ui/bindings.gen.ts\` — Auto-generated TypeScript IPC client. Never edit \`*.gen.ts\` manually; run \`blood run -p vein-cli -- bindings\`.
- \`native/include/vein_abi.h\` — 40 C ABI symbols implemented across macOS (\`vein_macos.m\`), Windows (\`vein_windows.cpp\`), Linux (\`vein_linux.c\`), iOS (\`VeinMobileBridge.swift\`), and Android (\`VeinMobileBridge.kt\`).

## 2. Blood Language Syntax Rules (Strict)

- **Line Endings**: \`LF\` only (\`eol=lf\`). Never commit \`CRLF\`.
- **Comments**: Use \`//\` and \`///\` only. Block comments (\`/* ... */\`) are rejected by the Blood lexer.
- **Statements**: One statement per line; no trailing semicolons in \`.blood\` files; empty blocks are \`{}\`.
- **No Lifetimes, No GC**: Blood uses value semantics and typed algebraic effects (\`needs { ... }\`, \`fails { ... }\`). Do not invent Rust lifetime annotations (\`'a\`) or \`Arc<Mutex<T>>\` wrappers; use \`State<T>\` (\`state.get()\` / \`state.set(next)\`) for managed app state.
- **Deterministic Effect Testing**: Unit tests (\`test "..." { ... }\`) must inject pure in-memory effect handlers via \`provide { std.sys.MemFs.new() }\` instead of touching host OS state.

## 3. Inner Loop & Finish Gates

- **Inner Loop (after every edit)**:
  1. \`blood run -p vein-cli -- bindings examples/notes-app/ui/bindings.gen.ts\`
  2. \`blood test --workspace\`
- **Finish Gates (before committing or packaging)**:
  1. \`blood check --workspace\` (must pass with 0 errors)
  2. \`blood run -p vein-cli -- audit\` (must pass all 8 CSP / AEAD Isolation / ACL / Sidecar checks)
  3. \`blood run -p vein-cli -- permissions generate\` (when \`@command\` or plugins change)
  4. \`blood run -p vein-cli -- skill sync\` (when public \`@command\` signatures or ACL permissions change)
`;

export const VEIN_SKILL_MD_CONTENT = `---
name: vein
description: >-
  Build, test, audit, migrate, and package Tauri v2-compatible native desktop and
  mobile applications in the Blood programming language (anomalyco/blood) using
  the Vein v0.2.0 framework. Covers @command IPC handlers, typed algebraic effects
  (needs/fails/provide), State<T>, Channel<T> streaming, AEAD v2 Isolation,
  Multiwebview, dynamic menus, Capabilities/ACL scopes, 19 official plugins,
  40 C ABI native bridges, Rust Tauri v2 migration, and 6-target release bundling.
---

# Vein Framework Skill (Blood Language · Tauri v2 Parity)

Use this skill whenever working on a **Vein** workspace (\`vein.conf.json\`, \`blood.toml\`, \`@command\`, \`capabilities/*.json\`, \`packages/vein-*\`, or \`@vein-apps/api\`). Pair this skill with the upstream Blood language skill (\`skills/blood/SKILL.md\` from [\`https://github.com/anomalyco/blood\`](https://github.com/anomalyco/blood)).

## 1. Operational Rules

### Check What Already Exists First
Before writing custom helpers or raw FFI bindings, inspect Vein's built-in modules:
- \`blood map --sig 'vein.core.*'\` — \`AppHandle\`, \`Builder\`, \`State<T>\`, \`Channel<T>\`, \`EventBus\`, \`ResourceTable\`, \`SecurityPattern.Isolation\`, \`AclManifest\`.
- \`blood map --sig 'vein.plugins.*'\` — All 19 Tauri v2 official plugins are already implemented in Blood (\`fs\`, \`watch\`, \`dialog\`, \`sql\`, \`stronghold\`, \`store\`, \`http\`, \`shell\`/sidecar, \`opener\`, \`persisted-scope\`, \`updater\`, \`deep-link\`, \`single-instance\`, \`biometric\`, \`webauthn\`, \`websocket\`, \`upload\`, \`geolocation\`, \`haptics\`, \`barcode-scanner\`, \`nfc\`, \`positioner\`, \`custom-protocol\`, \`log\`, \`window-state\`, \`autostart\`, \`cli\`, \`localhost\`).

### No Upfront Reference Dumps
Do **not** read all files under \`skills/vein/references/\` upfront. Load only the targeted reference you need:
- \`skills/vein/references/commands-ipc-acl.md\` — Writing \`@command\`, \`State<T>\`, \`Channel<T>\`, Multiwebview, dynamic menus, AEAD v2 Isolation, and \`capabilities/*.json\` ACL rules.
- \`skills/vein/references/plugins-and-ffi.md\` — Using or authoring \`VeinPlugin\` packages, \`blood.toml\` FFI isolation, and the 40 C ABI symbols in \`native/include/vein_abi.h\`.
- \`skills/vein/references/tauri-migration-and-release.md\` — Migrating Rust \`tauri-apps/tauri\` v2 apps (\`#[tauri::command]\`, \`tauri.conf.json\`, \`@tauri-apps/api\`) and configuring Ed25519 signing, macOS \`notarytool\`, Windows \`xwin\`, iOS XcodeGen, and Android Gradle.

### Inner Loop & Finish Gates
1. **Inner loop**: Edit \`.blood\` -> regenerate TS RPC bindings (\`vein bindings\`) -> run reached tests (\`blood test\`).
2. **Finish gates**: \`blood check --workspace\` -> \`vein audit\` (8 security gates) -> \`vein permissions generate\` -> \`vein build <target-triple>\`.

## 2. Canonical Vein Idioms in Blood

### Writing an ACL-Gated \`@command\` with Typed Effects
\`\`\`blood
@derive(Copy, serde.Serialize, serde.Deserialize, std.Show)
pub struct NoteSummary {
    pub slug: str,
    pub bytes: u64,
}

@command("notes:allow-save")
pub fn save_note(slug: str, body: str, counter: State<NoteCounter>) -> NoteSummary
    needs { std.sys.Fs, vein.event.EventBus }
    fails { vein.plugins.fs.FsError }
{
    let path = "/notes/" + slug + ".md"
    std.sys.Fs.write_string(path, body)?
    let cur = counter.get()
    counter.set(NoteCounter { saved_count: cur.saved_count + 1 })
    vein.event.EventBus.emit("note:saved", path)
    NoteSummary { slug: slug, bytes: body.len() }
}
\`\`\`

### Deterministic Unit Testing via \`provide\` Effect Handlers
\`\`\`blood
test "save_note persists to MemFs without touching host disk" {
    provide {
        std.sys.MemFs.new(),
        vein.event.EventBus.in_memory(),
    } {
        let state = State.new(NoteCounter { saved_count: 0 })
        let res = save_note("roadmap", "# Vein v0.2", state)?
        assert res.slug == "roadmap"
    }
}
\`\`\`

## 3. CLI Quick Reference (\`vein-cli\`)

- \`blood check --workspace\` — Type-check modules, typed effects (\`needs\`/\`fails\`), and \`blood.toml\` FFI boundaries.
- \`blood test --workspace\` — Execute all deterministic \`provide\` unit tests across packages.
- \`blood run -p vein-cli -- add command <snake_name> <scope:allow-perm>\` — Scaffold a \`@command\`, grant ACL permission, and update \`bindings.gen.ts\`.
- \`blood run -p vein-cli -- add plugin <name>\` — Scaffold a \`VeinPlugin\` module in \`packages/vein-plugins/src/\` and wire \`Builder.plugin(...)\`.
- \`blood run -p vein-cli -- bindings [out.gen.ts]\` — Regenerate end-to-end TypeScript types and camelCase \`invoke()\` wrappers (\`tauri-specta\` equivalent).
- \`blood run -p vein-cli -- permissions generate\` — Emit \`permissions/autogenerated/permissions.toml\` and \`acl-manifests.schema.json\`.
- \`blood run -p vein-cli -- audit\` — Verify 8 security gates (CSP, AEAD v2 Isolation, Capabilities, Sidecar allowlist, Mobile isolation, \`remote.urls\`, Updater pubkey, FFI boundary).
- \`blood run -p vein-cli -- migrate <./src-tauri>\` — Convert Rust Tauri v2 \`tauri.conf.json\`, \`#[tauri::command]\`, and \`@tauri-apps/*\` imports to Vein Blood.
- \`blood run -p vein-cli -- skill <sync|doctor|install> [opencode|claude|codex|cursor]\` — Sync workspace \`@command\` catalog into agent skill files.
- \`blood run -p vein-cli -- build <aarch64-apple-macos|x86_64-pc-windows-msvc|x86_64-unknown-linux-gnu|aarch64-apple-ios|aarch64-linux-android> [native|xwin]\` — Compile native release bundles.

## 4. High-Frequency Pitfalls

1. **Block comments fail compilation**: Blood rejects \`/* ... */\`; always use \`//\` or \`///\`.
2. **Missing capability grant**: Every \`@command("scope:allow-x")\` is denied by default at the IPC boundary until listed in \`capabilities/default.json\` (and \`capabilities/mobile.json\` if mobile-safe).
3. **\`deny\` always beats \`allow\` and \`persisted-scope\`**: \`scopes.fs.deny\` (e.g. \`/**/.env*\`, \`/**/secrets/**\`) cannot be bypassed by runtime user-persisted scopes.
4. **AEAD v2 Isolation active by default**: When \`vein.conf.json\` specifies \`"security": { "pattern": { "use": "isolation" } }\`, raw unsigned IPC frames are rejected; use \`@vein-apps/api\` \`invoke()\` so the Isolation iframe seals frames with \`vein-aes-gcm:v2:<nonce>:<tag>\`.
5. **FFI in pure crates**: Adding \`extern "C" service\` to \`vein-core\` or \`examples/*\` triggers \`E0401 FFI Permission Denied\`. Put OS C ABI calls in \`vein-tao\`, \`vein-wry\`, or \`vein-plugins\`.
`;

export const VEIN_REF_COMMANDS_IPC_ACL = `# Vein Reference: @command, Streaming IPC, Multiwebview & Capabilities ACL

## 1. \`@command\` Signatures & Automatic Parameter Injection

- Public functions annotated with \`@command("namespace:allow-action")\` (or public \`@command\` for unrestricted commands) are exposed over Vein's JSON-RPC IPC router.
- **Wire Parameters**: Primitive Blood types (\`str\`, \`bool\`, \`i32\`, \`i64\`, \`u32\`, \`u64\`, \`f64\`), slices (\`[T]\`), \`Option<T>\`, and \`@derive(serde.Serialize, serde.Deserialize)\` \`struct\` / \`enum\` types deserialize automatically from the frontend JSON payload.
- **Managed \`State<T>\`**: Parameters typed \`State<T>\` are injected by \`vein.app.Builder.manage(initial_value)\` and omitted from the frontend TypeScript signature in \`bindings.gen.ts\`. Read with \`state.get()\` and update with \`state.set(next_val)\`.
- **Streaming \`Channel<T>\`**: Parameters typed \`Channel<T>\` map to \`new Channel<T>()\` in \`@vein-apps/api\`. Call \`channel.send(chunk)\` inside Blood to stream real-time progress frames without waiting for final command return.

## 2. AEAD v2 IPC Isolation Pattern

When \`vein.conf.json\` configures:
\`\`\`json
"security": {
  "pattern": {
    "use": "isolation",
    "options": { "dir": "../dist-isolation", "cipher": "aes-256-gcm" }
  }
}
\`\`\`
Every IPC invoke request passes through the sandboxed Isolation iframe and carries an authenticated header \`vein-aes-gcm:v2:<24-hex-nonce>:<32-hex-tag>\` verified in \`packages/vein-core/src/ipc.blood\` BEFORE command dispatch or ACL lookup.

## 3. Capabilities, Path Scopes & Remote URL Rules

- \`capabilities/default.json\` targets desktop windows (\`["main", "preview-*"]\`).
- \`capabilities/mobile.json\` targets \`["mobile-main"]\` with \`"platforms": ["iOS", "android"]\`.
- **Filesystem Scopes**:
  - Normalize \`..\` segments prior to glob evaluation.
  - \`scopes.fs.deny\` is evaluated BEFORE \`scopes.fs.allow\` and BEFORE \`plugin-persisted-scope\`.
- **Remote Origin Access (\`remote.urls\`)**:
  - Remote WebView origins (\`https://*.vein.blood-lang.org\`) cannot access Vein IPC unless explicitly matched by \`remote.urls\` in the active capability file; insecure \`http://\` (except \`127.0.0.1\` / \`localhost\`) is flagged by \`vein audit\`.

## 4. Multiwebview & Dynamic Native Menus

- **Single-Window Multiwebview**: \`core:webview|create_child_webview\`, \`set_webview_bounds\`, \`reparent_webview\`, and \`close_child_webview\` divide a single \`tao\` OS window into isolated child WebViews, each checked independently against \`capabilities/*.json\` window glob patterns.
- **Dynamic Menu Builder**: \`core:menu|new_menu\`, \`append_menu_item\`, \`set_check_state\`, and \`popup_context_menu\` allocate native OS menu handles tracked in \`ResourceTable\` (\`rid: u32\`).
`;

export const VEIN_REF_PLUGINS_AND_FFI = `# Vein Reference: Official Blood Plugins, Custom VeinPlugin & 40 C ABI Bridges

## 1. Official \`packages/vein-plugins\` Catalog (19 Modules)

| Blood Module | Tauri v2 Equivalent | Key Capabilities & ACL Guards |
|---|---|---|
| \`fs.blood\` + \`autostart_watch.blood\` | \`plugin-fs\` + \`plugin-autostart\` | Scoped read/write, recursive \`watch\`, LoginItem / Registry / XDG autostart |
| \`dialog.blood\` | \`plugin-dialog\` | Native open/save file pickers & message dialogs |
| \`persisted_opener.blood\` | \`plugin-persisted-scope\` + \`plugin-opener\` | Persist user-approved picker paths (\`deny\` still wins) + safe \`open_path\` / \`open_url\` |
| \`sql.blood\` | \`plugin-sql\` | \`sqlite:\` / \`postgres:\` pooled queries with DDL/multi-statement guard |
| \`stronghold.blood\` | \`plugin-stronghold\` | Argon2id + XChaCha20-Poly1305 encrypted secret vault & OS keychain binding |
| \`store_http.blood\` | \`plugin-store\` + \`plugin-http\` | Persistent JSON KV store + URL-allowlisted native HTTP client |
| \`shell_os.blood\` | \`plugin-shell\` + \`plugin-os\` + \`plugin-process\` | Allowlisted \`externalBin\` sidecars (blocks shell metacharacters) + OS info |
| \`updater.blood\` | \`plugin-updater\` | \`releases/latest.json\` semver check + Ed25519 Minisign signature verification |
| \`deep_link.blood\` | \`plugin-deep-link\` + \`plugin-single-instance\` | \`vein://\` custom URI routing + desktop single-instance focus lock |
| \`desktop_ext.blood\` | \`global-shortcut\` + \`clipboard\` + \`notification\` | Global hotkeys, system clipboard read/write, native toast notifications |
| \`log_window_state.blood\` | \`plugin-log\` + \`plugin-window-state\` | Structured rotating log targets + window geometry persistence |
| \`biometric.blood\` + \`webauthn.blood\` | \`plugin-biometric\` + FIDO2 Passkey | Touch ID / Face ID / Windows Hello + CTAP2/WebAuthn hardware passkeys |
| \`websocket_upload.blood\` | \`plugin-websocket\` + \`plugin-upload\` | \`wss://\` TLS-enforced frames + chunked \`Channel<T>\` streaming uploads |
| \`geolocation_haptics.blood\` | \`plugin-geolocation\` + \`plugin-haptics\` | CoreLocation / FusedLocation micro-degree coords + Haptic Engine feedback |
| \`barcode_nfc.blood\` | \`plugin-barcode-scanner\` + \`plugin-nfc\` | AVFoundation / MLKit QR & EAN-13 scanner + CoreNFC / \`NfcAdapter\` NDEF |
| \`positioner_protocol.blood\` | \`plugin-positioner\` + Custom URI Protocol | 9 tray/screen anchor presets (\`TrayCenter\`, etc.) + \`vein-media://\` zero-copy stream |
| \`cli_localhost.blood\` | \`plugin-cli\` + \`plugin-localhost\` | Declarative flag/subcommand parser from \`vein.conf.json\` + \`127.0.0.1\` asset server |

## 2. Authoring a Custom Plugin & FFI Boundary

1. Scaffold via \`blood run -p vein-cli -- add plugin <name>\`.
2. Implement \`init()\`, \`register_commands()\`, and \`@command("<plugin>:allow-<verb>")\` inside \`packages/vein-plugins/src/<name>.blood\`.
3. Register with \`.plugin(MyPlugin.init())\` in \`examples/notes-app/src/main.blood\`.
4. If calling native OS APIs:
   - Declare the C signature in \`native/include/vein_abi.h\`.
   - Implement across \`native/macos/vein_macos.m\`, \`native/windows/vein_windows.cpp\`, \`native/linux/vein_linux.c\` (and \`native/ios/VeinMobileBridge.swift\`, \`native/android/VeinMobileBridge.kt\` when mobile-supported).
   - Bind via \`extern "C" service NativeMySys { ... }\` **only** inside \`packages/vein-tao\`, \`packages/vein-wry\`, or \`packages/vein-plugins\` (listed under \`[permissions] ffi\` in \`blood.toml\`).
`;

export const VEIN_REF_TAURI_MIGRATION_RELEASE = `# Vein Reference: Rust Tauri v2 Migration, Code Signing & Multi-Target Release

## 1. Rust Tauri v2 -> Vein Blood Migration Rules

Run \`blood run -p vein-cli -- migrate ./src-tauri\` to automate conversion, then verify these mappings:

| Rust Tauri v2 Construct | Vein (Blood) Construct |
|---|---|
| \`#[tauri::command] pub async fn foo(...)\` | \`@command("app:allow-foo") pub fn foo(...)\` with typed \`needs { ... }\` |
| \`tauri::State<'_, Arc<Mutex<AppState>>>\` | \`State<AppState>\` (\`state.get()\` / \`state.set(next)\`, zero mutex boilerplate) |
| \`tauri::AppHandle\` / \`window.emit("ev", p)\` | \`needs { vein.app.AppHandle, vein.event.EventBus }\` -> \`EventBus.emit("ev", p)\` |
| \`tauri::ipc::Channel<Progress>\` | \`Channel<Progress>\` -> \`on_event.send(Progress { ... })\` |
| \`Result<T, MyError>\` (\`thiserror::Error\`) | \`-> T fails { MyError }\` with \`@derive(Copy, serde.Serialize, std.Show) pub enum MyError\` |
| \`&str\` / \`String\` / \`Vec<T>\` / \`HashMap<K, V>\` | \`str\` / \`[T]\` / \`Map<K, V>\` (or \`std.SecureMap\` for untrusted external keys) |
| \`@tauri-apps/api/core\` & \`@tauri-apps/plugin-*\` | \`@vein-apps/api\` + generated \`bindings.gen.ts\` RPC client |

## 2. Signing, Notarization & Release Packaging

1. **Ed25519 Updater Keypair**:
   - \`blood run -p vein-cli -- signer generate "vein-release-ed25519"\`
   - Store public key Base64 in \`vein.conf.json -> plugins.updater.pubkey\`; keep private key in \`VEIN_SIGNING_PRIVATE_KEY\` CI secret.
2. **Release Manifests & Mobile Native Projects**:
   - Generate \`releases/latest.json\`, macOS DMG layout, Windows NSIS (\`.nsi\`) / WiX v4 (\`.wxs\`), iOS XcodeGen (\`gen/apple/project.yml\`), and Android Gradle (\`gen/android/app/build.gradle.kts\`).
3. **Cross-Platform Build Matrix**:
   - macOS Universal/ARM64: \`blood run -p vein-cli -- build aarch64-apple-macos native dmg,app\` + \`xcrun notarytool submit\`.
   - Windows Native or Linux->Windows Cross: \`blood run -p vein-cli -- build x86_64-pc-windows-msvc xwin nsis\`.
   - Linux AppImage/Deb: \`blood run -p vein-cli -- build x86_64-unknown-linux-gnu native appimage,deb\`.
   - Mobile iOS / Android: \`aarch64-apple-ios\` and \`aarch64-linux-android\` with \`@mobile_entry\`.
`;

export const VEIN_AGENT_SKILL_FILES: FrameworkFile[] = [
  {
    path: 'AGENTS.md',
    packageGroup: 'Agent Skills',
    language: 'markdown',
    description: 'AI 코딩 에이전트(Claude Code · OpenCode · Codex · Cursor)용 루트 Blood + Vein 작업 규칙 및 검증 게이트',
    tauriEquivalent: 'AGENTS.md (anomalyco/blood convention)',
    content: VEIN_AGENTS_MD_CONTENT,
  },
  {
    path: 'skills/vein/SKILL.md',
    packageGroup: 'Agent Skills',
    language: 'markdown',
    description: 'anomalyco/blood skills/blood/SKILL.md와 짝을 이루는 Vein v0.2.0 공식 AI 에이전트 스킬 정의서',
    tauriEquivalent: 'skills/blood/SKILL.md (anomalyco/blood)',
    content: VEIN_SKILL_MD_CONTENT,
  },
  {
    path: 'skills/vein/references/commands-ipc-acl.md',
    packageGroup: 'Agent Skills',
    language: 'markdown',
    description: '@command · State<T> · Channel<T> 스트리밍 · AEAD v2 Isolation · Multiwebview · Capabilities ACL 상세 레퍼런스',
    tauriEquivalent: 'skills/blood/references/* (IPC & ACL)',
    content: VEIN_REF_COMMANDS_IPC_ACL,
  },
  {
    path: 'skills/vein/references/plugins-and-ffi.md',
    packageGroup: 'Agent Skills',
    language: 'markdown',
    description: '19개 공식 Blood 플러그인 카탈로그 · 커스텀 VeinPlugin 작성 · blood.toml FFI 격리 및 40개 C ABI 심볼 레퍼런스',
    tauriEquivalent: 'skills/blood/references/* (Plugins & FFI)',
    content: VEIN_REF_PLUGINS_AND_FFI,
  },
  {
    path: 'skills/vein/references/tauri-migration-and-release.md',
    packageGroup: 'Agent Skills',
    language: 'markdown',
    description: 'Rust Tauri v2 -> Vein Blood 자동 이관 매핑 · Ed25519 서명 · macOS 공증 · Windows xwin · 모바일 번들링 레퍼런스',
    tauriEquivalent: 'skills/blood/references/* (Migration & Release)',
    content: VEIN_REF_TAURI_MIGRATION_RELEASE,
  },
];
