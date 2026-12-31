# Vein v0.0.1 — Blood 언어 기반 Tauri 호환 데스크톱 프레임워크

**Vein**은 [`anomalyco/blood`](https://github.com/anomalyco/blood) 언어로 [`tauri-apps/tauri`](https://github.com/tauri-apps/tauri)와 동일하게 동작하도록 설계·구현한 네이티브 데스크톱 애플리케이션 프레임워크 및 인터랙티브 워크벤치입니다.

## 저장소 구성

- `vein/` — 독립 실행 가능한 Blood 워크스페이스 전체 소스 (`blood.toml`, `vein.conf.json`, `capabilities/default.json`, `packages/vein-*`, `examples/notes-app`)
- `src/` — Vein 프레임워크 소스 탐색·정적 이펙트 검사·실시간 WebView/IPC/ACL 런타임 시뮬레이터 및 ZIP 내보내기 웹 워크벤치

## Tauri → Vein (Blood) 핵심 매핑

| Tauri (Rust) | Vein (Blood) | 핵심 Blood 언어 기능 |
|---|---|---|
| `tao` | `vein/packages/vein-tao` | `extern service NativeWindowSys`, `@repr(C) @derive(abi.C)` |
| `wry` | `vein/packages/vein-wry` | `extern service WebViewSys`, `@export`, `vein://localhost` |
| `#[tauri::command]` | `vein/packages/vein-macros` | `@command(permission = "...")`, `@derive(std.json.Codec)` |
| `tauri::State<T>` | Blood Effect System | `needs { ... }` / `provide { std.sys.MemFs }` |
| `tauri::Capabilities` | `vein/packages/vein-core/src/acl.blood` | 런타임 ACL + `blood.toml [permissions].ffi` |
| `tauri::Event` | `vein/packages/vein-core/src/event.blood` | 구조적 동시성(`scope` / `spawn`) 이벤트 버스 |
| `@tauri-apps/api` | `vein/packages/vein-api-js` | `@vein-apps/api` (`invoke`, `emit`, `listen`, `getCurrentWindow`) |
| `tauri-cli` | `vein/packages/vein-cli` | `blood check`, `blood test`, `vein build` |

## 로컬 실행

```bash
# 웹 워크벤치 및 실시간 런타임 실행
npm install
npm run dev

# 엔진 단위 테스트 실행
npx tsx --test src/engine/*.test.ts

# Blood 프레임워크 워크스페이스 검사 (blood 툴체인 설치 시)
cd vein
blood check --workspace
blood test --workspace
```
