# Vein v0.2.0 — Blood 언어 기반 Tauri v2 완전 호환 데스크톱·모바일 프레임워크

**Vein**은 [`anomalyco/blood`](https://github.com/anomalyco/blood) 언어로 [`tauri-apps/tauri`](https://github.com/tauri-apps/tauri) v2와 1:1 동일하게 동작하도록 설계·구현한 네이티브 데스크톱·모바일 애플리케이션 프레임워크 및 인터랙티브 개발 워크벤치입니다.

## 저장소 구성

- `vein/` — 독립 실행 가능한 Blood 워크스페이스 전체 소스 (50개 모듈)
  - `blood.toml`, `vein.conf.json` (AEAD v2 IPC Isolation + `vein-media://` 커스텀 프로토콜 + `externalBin` + macOS 공증/Windows 서명 + `plugins.updater` + `plugins.cli`), `capabilities/default.json` (`remote.urls` 포함), `capabilities/mobile.json`
  - `packages/vein-core` (`ResourceTable`, Multiwebview `create_child`/`set_bounds`/`reparent`/`close_child`, 동적 네이티브 메뉴 `core:menu|*`, `Channel<T>` 스트리밍, `EventBus.emit_to`, `SecurityPattern.Isolation`), `vein-tao`, `vein-wry`, `vein-macros`, `vein-api-js`, `vein-cli` (`migrator`, `audit`, `bindings`, `signer`, `package`, `permissions`, `init`)
  - `packages/vein-plugins/` — Tauri v2 공식 플러그인 전체 (`fs` + `watch`, `dialog`, `updater`, `deep_link` + `single-instance`, `desktop_ext` [단축키·클립보드·알림], `store_http` [KV Store + 스코프 HTTP], `shell_os` [Sidecar·Opener·OS·Process], `persisted_opener` [`persisted-scope` + `opener::open_path`], `sql`, `stronghold`, `log_window_state`, `autostart_watch`, `biometric`, `websocket_upload`, `geolocation_haptics`, `positioner_protocol`, `barcode_nfc` [`barcode-scanner` + `nfc`], `cli_localhost` [선언형 `cli` + `localhost` 에셋 서버], `webauthn` [FIDO2 하드웨어 패스키])
  - `native/` — 40개 C ABI 헤더(`vein_abi.h`), macOS Cocoa + `LocalAuthentication` + `CoreNFC` + `ASAuthorization` + `entitlements.plist`(`vein_macos.m`), Windows WebView2 COM + Windows Hello FIDO2(`vein_windows.cpp`), Linux GTK3/WebKitGTK + `libfido2`(`vein_linux.c`), iOS Swift(`VeinMobileBridge.swift`), Android Kotlin(`VeinMobileBridge.kt`) 및 `CMakeLists.txt`
  - `examples/notes-app/` — 데스크톱/모바일(`@mobile_entry`) 겸용 예제 앱 + 자동 생성 타입 안전 TS 바인딩(`ui/bindings.gen.ts`)
- `AGENTS.md` & `skills/vein/` — [`anomalyco/blood`](https://github.com/anomalyco/blood)의 `skills/blood/SKILL.md` 규칙과 1:1 호환되는 AI 코딩 에이전트 스킬 패키지 (`SKILL.md`, `references/commands-ipc-acl.md`, `references/plugins-and-ffi.md`, `references/tauri-migration-and-release.md`)
- `.github/workflows/release.yml` — 3-OS 네이티브 빌드 매트릭스 + Linux→Windows `xwin` NSIS + Apple `notarytool` 공증 + Windows 코드 서명 워크플로우
- `src/` — Vein 프레임워크 소스 탐색·전후 비교 Diff·다중 파일 폴더/ZIP Tauri v2 마이그레이터·실시간 Blood `@command` 인터프리터·AI 에이전트 스킬 동기화기·배포 패키징(`releases/latest.json`, DMG/NSIS/WiX, iOS XcodeGen, Android Gradle)·ACL 스키마 자동 생성기 웹 워크벤치

## AI 코딩 에이전트 온보딩 (`anomalyco/blood` + `skills/vein/SKILL.md`)

Blood와 Vein은 기존 LLM 학습 컷오프 이후 설계된 언어·프레임워크이므로, **Claude Code · OpenCode · Codex CLI · Cursor** 등의 코딩 에이전트에 아래 프롬프트를 전달해 언어 스킬과 프레임워크 스킬을 함께 로드하세요:

> *"Set up Blood from https://github.com/anomalyco/blood (read `skills/blood/SKILL.md`) and read `AGENTS.md` + `skills/vein/SKILL.md` in this repository before writing, testing, migrating, or packaging Vein apps."*

## Tauri v2 → Vein (Blood) 1:1 매핑

| Tauri v2 (Rust) | Vein (Blood) | 핵심 구현 |
|---|---|---|
| `tao` + `tray` + `menu` + `plugin-positioner` | `vein/packages/vein-tao` + `positioner_protocol.blood` | `NativeWindowSys`, 동적 네이티브 메뉴(`core:menu|*`), `TrayCenter` 등 9종 창 배치 |
| `wry` + Multiwebview + `register_uri_scheme_protocol` | `vein/packages/vein-wry` + `vein/native/` | `vein_abi.h` 40개 C ABI + Multiwebview 분할/리패런팅 + `vein-media://` 프로토콜 |
| `Pattern::Isolation` + `remote.urls` + `ResourceTable` | `vein/packages/vein-core/src/{ipc,acl,resource}.blood` | AEAD(`vein-aes-gcm:v2:<nonce>:<tag>`) 검증, 원격 URL ACL, `ResourceId` 수명주기 |
| `Tauri.swift` / `TauriActivity.kt` + `ios/android init` | `vein/native/{ios,android}` + `gen/{apple,android}` | iOS XcodeGen/Info.plist + Android Gradle/Manifest + Biometric·Barcode·NFC·Passkey |
| `tauri-specta` + `@tauri-apps/api` | `examples/notes-app/ui/bindings.gen.ts` + `@vein-apps/api` | `@command` · `struct` · `enum` 기반 강타입 TypeScript RPC 래퍼 자동 생성 |
| `plugin-persisted-scope` + `plugin-opener` | `vein/packages/vein-plugins/src/persisted_opener.blood` | 승인 경로 영속화(`deny` 최우선 보장) 및 로컬 파일 안전 실행(`open_path`) |
| `plugin-barcode-scanner` + `plugin-nfc` | `vein/packages/vein-plugins/src/barcode_nfc.blood` | QR/EAN-13 카메라 바코드 스캔 및 CoreNFC / Android `NfcAdapter` NDEF 태그 |
| `plugin-cli` + `plugin-localhost` + `webauthn` | `vein/packages/vein-plugins/src/{cli_localhost,webauthn}.blood` | 선언형 CLI 파서, 127.0.0.1 루프백 에셋 서버, FIDO2/WebAuthn 하드웨어 패스키 |
| `tauri-bundler` + `tauri-build` ACL + `migrate` | `vein/packages/vein-cli` + `releases/latest.json` + `permissions/` | DMG/NSIS/WiX + `latest.json` 업데이터 피드 + `permissions.toml` 자동 생성 + 전후 Diff |
| `skills/blood/SKILL.md` (`anomalyco/blood`) | `AGENTS.md` + `skills/vein/SKILL.md` | 에이전트 전용 Blood 문법 가드·이펙트 테스트(`provide`)·IPC/ACL/이관 레퍼런스 |

## 로컬 실행 및 빌드

```bash
# 1. 웹 워크벤치 및 실시간 런타임 실행
npm install
npm run dev

# 2. 엔진 단위 테스트 실행
npx --yes tsx --test src/engine/*.test.ts

# 3. 네이티브 C ABI 브릿지 및 Blood 워크스페이스 빌드 (blood + OS SDK 설치 환경)
cmake -S vein/native -B vein/native/build -DCMAKE_BUILD_TYPE=Release
cmake --build vein/native/build --config Release

cd vein
blood check --workspace
blood test --workspace
vein skill sync opencode
vein permissions generate --out permissions/
vein package --updater-json --mobile-gen
vein bindings --out examples/notes-app/ui/bindings.gen.ts
vein signer generate --write ~/.vein/release.key
vein build --target aarch64-apple-macos
```

