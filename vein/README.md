# Vein — Blood 언어 기반 Tauri 호환 데스크톱 프레임워크

**Vein**은 [anomalyco/blood](https://github.com/anomalyco/blood) 언어로 [tauri-apps/tauri](https://github.com/tauri-apps/tauri)의 아키텍처와 개발자 경험을 1:1로 구현한 네이티브 데스크톱 프레임워크입니다.

## 핵심 설계 매핑 (Tauri → Vein)

- **vein-tao** (`tao` 대응): `extern service NativeWindowSys`와 `@repr(C) @derive(abi.C)`로 macOS Cocoa / Win32 / Linux GTK3 윈도우 및 이벤트 루프를 연결합니다.
- **vein-wry** (`wry` 대응): OS 내장 WebView(WKWebView / WebView2 / WebKitGTK)와 `vein://localhost` 커스텀 프로토콜을 제공합니다.
- **vein-core**: Blood의 `needs { ... }` 이펙트 시스템과 `fails { IpcError }` 타입 에러를 결합하여 컴파일 타임 + 런타임 이중 권한 경계를 강제합니다.
- **테스트 용이성**: `provide { std.sys.MemFs }` 블록으로 실제 디스크 I/O 없이 모든 Tauri 플러그인과 `@command` 핸들러를 밀리초 단위로 결정론적 테스트할 수 있습니다.

## 빠른 시작

```bash
# 1. 워크스페이스 전체 이펙트·타입 증분 검사
blood check --workspace

# 2. MemFs 주입 결정론적 테스트 실행
blood test --workspace

# 3. 개발 모드 실행
blood run -p vein-cli -- dev

# 4. 릴리스 네이티브 번들 빌드 (dmg / msi / AppImage)
blood run -p vein-cli -- build macos-arm64
```
