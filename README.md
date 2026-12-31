# Vein v0.0.1 — Blood 언어 기반 Tauri v2 호환 데스크톱·모바일 프레임워크

**Vein**은 [`anomalyco/blood`](https://github.com/anomalyco/blood) 언어로 [`tauri-apps/tauri`](https://github.com/tauri-apps/tauri) v2와 동일하게 동작하도록 설계·구현한 네이티브 데스크톱·모바일 애플리케이션 프레임워크 및 인터랙티브 워크벤치입니다.

## 저장소 구성

- `vein/` — 독립 실행 가능한 Blood 워크스페이스 전체 소스 (32개 모듈)
  - `blood.toml`, `vein.conf.json`, `capabilities/default.json`, `capabilities/mobile.json`
  - `packages/vein-core`, `vein-tao` (윈도우 + 시스템 트레이/메뉴), `vein-wry` (`vein://` + `Channel<T>`), `vein-macros`, `vein-api-js`, `vein-cli` (`vein add command/plugin` 스캐폴딩 + 표준 LLVM 타깃 빌드)
  - `packages/vein-plugins/` — Tauri v2 공식 플러그인 전체 (`fs`, `dialog`, `updater`, `deep_link` + `single-instance`, `desktop_ext` [전역 단축키·클립보드·알림], `store_http` [KV Store + URL 스코프 HTTP])
  - `native/` — 21개 C ABI 헤더(`vein_abi.h`), macOS Cocoa(`vein_macos.m`), Windows WebView2 COM(`vein_windows.cpp`), Linux GTK3/WebKitGTK(`vein_linux.c`), iOS Swift(`VeinMobileBridge.swift`), Android Kotlin(`VeinMobileBridge.kt`) 및 `CMakeLists.txt`
  - `examples/notes-app/` — 데스크톱/모바일(`@mobile_entry`) 겸용 예제 앱
- `.github/workflows/release.yml` — Tauri v2 `tauri-action`과 동일한 3-OS 네이티브 빌드 매트릭스 + Linux→Windows `xwin` NSIS 크로스 빌드 워크플로우
- `src/` — Vein 프레임워크 소스 탐색·정적 이펙트/C ABI 검사·실시간 런타임·CLI 스캐폴딩 생성기 및 ZIP 내보내기 웹 워크벤치

## Tauri v2 → Vein (Blood) 1:1 매핑

| Tauri v2 (Rust) | Vein (Blood) | 핵심 구현 |
|---|---|---|
| `tao` + `tray` / `menu` | `vein/packages/vein-tao` | `extern service NativeWindowSys` · `NativeTraySys`, `@repr(C) @derive(abi.C)` |
| `wry` (`WKWebView`/`WebView2`/`WebKitGTK`) | `vein/packages/vein-wry` + `vein/native/` | `vein_abi.h` 21개 C ABI + macOS(`.m`)·Windows WebView2 COM(`.cpp`)·Linux(`.c`) |
| `Tauri.swift` / `TauriActivity.kt` | `vein/native/ios` + `vein/native/android` | iOS Swift `@_cdecl` + Android Kotlin JNI `libvein_app.so` |
| `#[tauri::command]` + `Channel<T>` | `vein/packages/vein-macros` + `vein-core/src/ipc.blood` | `@command(permission = "...")`, `Channel<T>`, `IpcBody.RawBytes` |
| `tauri-plugin-updater` | `vein/packages/vein-plugins/src/updater.blood` | Ed25519(Minisign) 서명 검증 + `Channel<DownloadEvent>` |
| `deep-link` + `single-instance` | `vein/packages/vein-plugins/src/deep_link.blood` | `vein-notes://` URI 스킴 + OS 뮤텍스/`flock` 싱글 인스턴스 락 |
| `global-shortcut` + `clipboard` + `notification` | `vein/packages/vein-plugins/src/desktop_ext.blood` | OS 네이티브 단축키·클립보드·알림 FFI 바인딩 |
| `tauri-plugin-store` + `http` | `vein/packages/vein-plugins/src/store_http.blood` | MemFs 검증 가능한 JSON KV Store + `scopes.http` SSRF 차단 |
| `cargo tauri build` + `cargo-xwin` | `vein/packages/vein-cli` + `release.yml` | `vein add command/plugin` 스캐폴딩 + 표준 LLVM 트리플 + `--runner xwin` NSIS |

## 로컬 실행 및 빌드

```bash
# 1. 웹 워크벤치 및 실시간 런타임 실행
npm install
npm run dev

# 2. 엔진 단위 테스트 실행
npx tsx --test src/engine/*.test.ts

# 3. 네이티브 C ABI 브릿지 및 Blood 워크스페이스 빌드 (blood + OS SDK 설치 환경)
cmake -S vein/native -B vein/native/build -DCMAKE_BUILD_TYPE=Release
cmake --build vein/native/build --config Release

cd vein
blood check --workspace
blood test --workspace
vein build --target aarch64-apple-macos

# Linux/macOS에서 Windows NSIS 크로스 빌드 (Tauri v2 cargo-xwin과 동일)
vein build --target x86_64-pc-windows-msvc --runner xwin --bundles nsis
```
