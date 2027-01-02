# Vein Reference: Official Blood Plugins, Custom VeinPlugin & 40 C ABI Bridges

## 1. Official `packages/vein-plugins` Catalog (19 Modules)

| Blood Module | Tauri v2 Equivalent | Key Capabilities & ACL Guards |
|---|---|---|
| `fs.blood` + `autostart_watch.blood` | `plugin-fs` + `plugin-autostart` | Scoped read/write, recursive `watch`, LoginItem / Registry / XDG autostart |
| `dialog.blood` | `plugin-dialog` | Native open/save file pickers & message dialogs |
| `persisted_opener.blood` | `plugin-persisted-scope` + `plugin-opener` | Persist user-approved picker paths (`deny` still wins) + safe `open_path` / `open_url` |
| `sql.blood` | `plugin-sql` | `sqlite:` / `postgres:` pooled queries with DDL/multi-statement guard |
| `stronghold.blood` | `plugin-stronghold` | Argon2id + XChaCha20-Poly1305 encrypted secret vault & OS keychain binding |
| `store_http.blood` | `plugin-store` + `plugin-http` | Persistent JSON KV store + URL-allowlisted native HTTP client |
| `shell_os.blood` | `plugin-shell` + `plugin-os` + `plugin-process` | Allowlisted `externalBin` sidecars (blocks shell metacharacters) + OS info |
| `updater.blood` | `plugin-updater` | `releases/latest.json` semver check + Ed25519 Minisign signature verification |
| `deep_link.blood` | `plugin-deep-link` + `plugin-single-instance` | `vein://` custom URI routing + desktop single-instance focus lock |
| `desktop_ext.blood` | `global-shortcut` + `clipboard` + `notification` | Global hotkeys, system clipboard read/write, native toast notifications |
| `log_window_state.blood` | `plugin-log` + `plugin-window-state` | Structured rotating log targets + window geometry persistence |
| `biometric.blood` + `webauthn.blood` | `plugin-biometric` + FIDO2 Passkey | Touch ID / Face ID / Windows Hello + CTAP2/WebAuthn hardware passkeys |
| `websocket_upload.blood` | `plugin-websocket` + `plugin-upload` | `wss://` TLS-enforced frames + chunked `Channel<T>` streaming uploads |
| `geolocation_haptics.blood` | `plugin-geolocation` + `plugin-haptics` | CoreLocation / FusedLocation micro-degree coords + Haptic Engine feedback |
| `barcode_nfc.blood` | `plugin-barcode-scanner` + `plugin-nfc` | AVFoundation / MLKit QR & EAN-13 scanner + CoreNFC / `NfcAdapter` NDEF |
| `positioner_protocol.blood` | `plugin-positioner` + Custom URI Protocol | 9 tray/screen anchor presets (`TrayCenter`, etc.) + `vein-media://` zero-copy stream |
| `cli_localhost.blood` | `plugin-cli` + `plugin-localhost` | Declarative flag/subcommand parser from `vein.conf.json` + `127.0.0.1` asset server |

## 2. Authoring a Custom Plugin & FFI Boundary

1. Scaffold via `blood run -p vein-cli -- add plugin <name>`.
2. Implement `init()`, `register_commands()`, and `@command("<plugin>:allow-<verb>")` inside `packages/vein-plugins/src/<name>.blood`.
3. Register with `.plugin(MyPlugin.init())` in `examples/notes-app/src/main.blood`.
4. If calling native OS APIs:
   - Declare the C signature in `native/include/vein_abi.h`.
   - Implement across `native/macos/vein_macos.m`, `native/windows/vein_windows.cpp`, `native/linux/vein_linux.c` (and `native/ios/VeinMobileBridge.swift`, `native/android/VeinMobileBridge.kt` when mobile-supported).
   - Bind via `extern "C" service NativeMySys { ... }` **only** inside `packages/vein-tao`, `packages/vein-wry`, or `packages/vein-plugins` (listed under `[permissions] ffi` in `blood.toml`).
