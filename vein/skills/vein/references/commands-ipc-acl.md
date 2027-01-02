# Vein Reference: @command, Streaming IPC, Multiwebview & Capabilities ACL

## 1. `@command` Signatures & Automatic Parameter Injection

- Public functions annotated with `@command("namespace:allow-action")` (or public `@command` for unrestricted commands) are exposed over Vein's JSON-RPC IPC router.
- **Wire Parameters**: Primitive Blood types (`str`, `bool`, `i32`, `i64`, `u32`, `u64`, `f64`), slices (`[T]`), `Option<T>`, and `@derive(serde.Serialize, serde.Deserialize)` `struct` / `enum` types deserialize automatically from the frontend JSON payload.
- **Managed `State<T>`**: Parameters typed `State<T>` are injected by `vein.app.Builder.manage(initial_value)` and omitted from the frontend TypeScript signature in `bindings.gen.ts`. Read with `state.get()` and update with `state.set(next_val)`.
- **Streaming `Channel<T>`**: Parameters typed `Channel<T>` map to `new Channel<T>()` in `@vein-apps/api`. Call `channel.send(chunk)` inside Blood to stream real-time progress frames without waiting for final command return.

## 2. AEAD v2 IPC Isolation Pattern

When `vein.conf.json` configures:
```json
"security": {
  "pattern": {
    "use": "isolation",
    "options": { "dir": "../dist-isolation", "cipher": "aes-256-gcm" }
  }
}
```
Every IPC invoke request passes through the sandboxed Isolation iframe and carries an authenticated header `vein-aes-gcm:v2:<24-hex-nonce>:<32-hex-tag>` verified in `packages/vein-core/src/ipc.blood` BEFORE command dispatch or ACL lookup.

## 3. Capabilities, Path Scopes & Remote URL Rules

- `capabilities/default.json` targets desktop windows (`["main", "preview-*"]`).
- `capabilities/mobile.json` targets `["mobile-main"]` with `"platforms": ["iOS", "android"]`.
- **Filesystem Scopes**:
  - Normalize `..` segments prior to glob evaluation.
  - `scopes.fs.deny` is evaluated BEFORE `scopes.fs.allow` and BEFORE `plugin-persisted-scope`.
- **Remote Origin Access (`remote.urls`)**:
  - Remote WebView origins (`https://*.vein.blood-lang.org`) cannot access Vein IPC unless explicitly matched by `remote.urls` in the active capability file; insecure `http://` (except `127.0.0.1` / `localhost`) is flagged by `vein audit`.

## 4. Multiwebview & Dynamic Native Menus

- **Single-Window Multiwebview**: `core:webview|create_child_webview`, `set_webview_bounds`, `reparent_webview`, and `close_child_webview` divide a single `tao` OS window into isolated child WebViews, each checked independently against `capabilities/*.json` window glob patterns.
- **Dynamic Menu Builder**: `core:menu|new_menu`, `append_menu_item`, `set_check_state`, and `popup_context_menu` allocate native OS menu handles tracked in `ResourceTable` (`rid: u32`).
