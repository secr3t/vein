# Vein Reference: Rust Tauri v2 Migration, Code Signing & Multi-Target Release

## 1. Rust Tauri v2 -> Vein Blood Migration Rules

Run `blood run -p vein-cli -- migrate ./src-tauri` to automate conversion, then verify these mappings:

| Rust Tauri v2 Construct | Vein (Blood) Construct |
|---|---|
| `#[tauri::command] pub async fn foo(...)` | `@command("app:allow-foo") pub fn foo(...)` with typed `needs { ... }` |
| `tauri::State<'_, Arc<Mutex<AppState>>>` | `State<AppState>` (`state.get()` / `state.set(next)`, zero mutex boilerplate) |
| `tauri::AppHandle` / `window.emit("ev", p)` | `needs { vein.app.AppHandle, vein.event.EventBus }` -> `EventBus.emit("ev", p)` |
| `tauri::ipc::Channel<Progress>` | `Channel<Progress>` -> `on_event.send(Progress { ... })` |
| `Result<T, MyError>` (`thiserror::Error`) | `-> T fails { MyError }` with `@derive(Copy, serde.Serialize, std.Show) pub enum MyError` |
| `&str` / `String` / `Vec<T>` / `HashMap<K, V>` | `str` / `[T]` / `Map<K, V>` (or `std.SecureMap` for untrusted external keys) |
| `@tauri-apps/api/core` & `@tauri-apps/plugin-*` | `@vein-apps/api` + generated `bindings.gen.ts` RPC client |

## 2. Signing, Notarization & Release Packaging

1. **Ed25519 Updater Keypair**:
   - `blood run -p vein-cli -- signer generate "vein-release-ed25519"`
   - Store public key Base64 in `vein.conf.json -> plugins.updater.pubkey`; keep private key in `VEIN_SIGNING_PRIVATE_KEY` CI secret.
2. **Release Manifests & Mobile Native Projects**:
   - Generate `releases/latest.json`, macOS DMG layout, Windows NSIS (`.nsi`) / WiX v4 (`.wxs`), iOS XcodeGen (`gen/apple/project.yml`), and Android Gradle (`gen/android/app/build.gradle.kts`).
3. **Cross-Platform Build Matrix**:
   - macOS Universal/ARM64: `blood run -p vein-cli -- build aarch64-apple-macos native dmg,app` + `xcrun notarytool submit`.
   - Windows Native or Linux->Windows Cross: `blood run -p vein-cli -- build x86_64-pc-windows-msvc xwin nsis`.
   - Linux AppImage/Deb: `blood run -p vein-cli -- build x86_64-unknown-linux-gnu native appimage,deb`.
   - Mobile iOS / Android: `aarch64-apple-ios` and `aarch64-linux-android` with `@mobile_entry`.
