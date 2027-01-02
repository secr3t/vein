# Vein v0.2.0 — Blood 언어 기반 Tauri v2 완전 호환 프레임워크

**Vein**은 [anomalyco/blood](https://github.com/anomalyco/blood) 언어로 [tauri-apps/tauri](https://github.com/tauri-apps/tauri) v2의 전체 아키텍처(데스크톱 + 모바일 + 동적 트레이/메뉴 빌더 + Channel 스트리밍 + Multiwebview 분할 + Isolation AES-GCM 암호화 검증 + 원격 Origin 규칙 + 커스텀 URI 스킴 프로토콜 + PersistedScope/Opener/BarcodeScanner/NFC/CLI/Localhost/WebAuthn/Biometric/WebSocket/Upload/Geolocation/Haptics/Positioner/SQL/Stronghold/Log/WindowState/Autostart/FsWatch 공식 플러그인 + 다중 파일 폴더/ZIP Tauri 자동 이관기 & 디프 뷰어 + 타입 안전 TypeScript 바인딩 + ACL 권한 스키마 생성기 + DMG/NSIS/모바일 프로젝트 & 업데이터 피드 빌더)를 1:1로 구현한 프레임워크입니다.

## 주요 CLI 워크플로우 (v0.2.0)

```bash
# 1. 스타터 템플릿(create-vein-app) 초기화, TS 바인딩 및 ACL 권한 스키마(permissions.toml) 생성
blood run -p vein-cli -- init local-first-vault-sql
blood run -p vein-cli -- bindings examples/notes-app/ui/bindings.gen.ts
blood run -p vein-cli -- permissions generate

# 2. 기존 Rust Tauri v2 프로젝트(폴더 / .zip)를 Vein Blood + @vein-apps/api로 일괄 이관
blood run -p vein-cli -- migrate ./src-tauri

# 3. Minisign Ed25519 서명 키 생성, latest.json 업데이터 피드 생성 및 통합 보안 감사
blood run -p vein-cli -- signer generate vein-release-ed25519
blood run -p vein-cli -- audit
blood check --workspace
blood test --workspace

# 4. 네이티브 OS 브릿지 정적 라이브러리 빌드 (macOS / Windows / Linux, 40개 C ABI 심볼)
cmake -S native -B native/build -DCMAKE_BUILD_TYPE=Release
cmake --build native/build

# 5. 표준 Blood LLVM 타깃 트리플 릴리스 빌드 및 모바일 Xcode/Gradle 프로젝트 생성
blood run -p vein-cli -- build aarch64-apple-macos native dmg,app
blood run -p vein-cli -- build x86_64-unknown-linux-gnu native appimage,deb
blood run -p vein-cli -- build x86_64-pc-windows-msvc xwin nsis
```

## AI 코딩 에이전트 온보딩 (Claude Code · OpenCode · Codex · Cursor)

`anomalyco/blood`의 공식 `skills/blood/SKILL.md`와 본 워크스페이스의 `skills/vein/SKILL.md` + `AGENTS.md`를 함께 읽히면 에이전트가 제로샷으로 Blood + Vein 데스크톱·모바일 앱을 작성·검증·패키징할 수 있습니다:

> *"Set up Blood from https://github.com/anomalyco/blood (read `skills/blood/SKILL.md`) and read `AGENTS.md` + `skills/vein/SKILL.md` in this repository."*

```bash
blood run -p vein-cli -- skill sync opencode
blood run -p vein-cli -- skill install claude
blood run -p vein-cli -- skill doctor
```
