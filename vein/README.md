# Vein v0.0.1 — Blood 언어 기반 Tauri v2 완전 호환 프레임워크

**Vein**은 [anomalyco/blood](https://github.com/anomalyco/blood) 언어로 [tauri-apps/tauri](https://github.com/tauri-apps/tauri) v2의 전체 아키텍처(데스크톱 + 모바일 + 트레이/메뉴 + Channel 스트리밍 + 멀티 플랫폼 ACL + C/Obj-C/C++ 네이티브 브릿지 + CI 릴리스 파이프라인)를 1:1로 구현한 프레임워크입니다.

## 크로스 플랫폼 빌드 (Tauri v2 동일 전략)

```bash
# 1. Blood 정적 이펙트/타입 검사 및 MemFs 결정론적 테스트
blood check --workspace
blood test --workspace

# 2. 네이티브 OS 브릿지 정적 라이브러리 빌드 (macOS / Windows / Linux)
cmake -S native -B native/build -DCMAKE_BUILD_TYPE=Release
cmake --build native/build

# 3. 표준 Blood LLVM 타깃 트리플 릴리스 빌드
blood run -p vein-cli -- build aarch64-apple-macos native dmg,app
blood run -p vein-cli -- build x86_64-unknown-linux-gnu native appimage,deb
blood run -p vein-cli -- build x86_64-pc-windows-msvc native msi,nsis

# 4. Linux/macOS 호스트에서 Windows NSIS 크로스 컴파일 (Tauri v2 xwin 동일)
blood run -p vein-cli -- build x86_64-pc-windows-msvc xwin nsis
```
