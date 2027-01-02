# AGENTS.md — Vein (Blood Language Desktop & Mobile Framework)

This repository implements **Vein v0.2.0**, a 1:1 [tauri-apps/tauri](https://github.com/tauri-apps/tauri) v2 compatible desktop and mobile application framework written in [anomalyco/blood](https://github.com/anomalyco/blood).

## 0. Required Skills Before Editing Code

1. **Upstream Blood Language Skill**: Read `skills/blood/SKILL.md` from [`https://github.com/anomalyco/blood`](https://github.com/anomalyco/blood) for Blood compiler diagnostics, value semantics, `@derive`, and standard library rules.
2. **Vein Framework Skill**: Read `skills/vein/SKILL.md` in this workspace before creating or modifying `.blood` modules, `vein.conf.json`, `capabilities/*.json`, or `native/` C ABI bridges.
3. **No Upfront Reference Dumps**: Do **not** read all `skills/vein/references/*.md` files upfront. Open only the specific reference file matching your task.

## 1. Workspace Boundaries & Invariants

- `blood.toml` — Declares workspace members and enforces `[permissions] ffi = ["packages/vein-tao", "packages/vein-wry", "packages/vein-plugins"]`.
  - **Hard Rule**: Never declare `extern "C" service` inside `packages/vein-core` or application crates (`examples/*`). Keep `vein-core` 100% pure Blood.
- `vein.conf.json` — Declarative Tauri v2-compatible app, window, CSP, AEAD v2 Isolation, bundler, updater, and CLI configuration.
- `capabilities/default.json` & `capabilities/mobile.json` — Fine-grained ACL permissions, `scopes.fs` (`allow` / `deny`), and `remote.urls`. Desktop-only permissions (`tray:*`, `shell:allow-execute`, `autostart:*`, `cli:*`) must never leak into `capabilities/mobile.json`.
- `examples/notes-app/ui/bindings.gen.ts` — Auto-generated TypeScript IPC client. Never edit `*.gen.ts` manually; run `blood run -p vein-cli -- bindings`.
- `native/include/vein_abi.h` — 40 C ABI symbols implemented across macOS (`vein_macos.m`), Windows (`vein_windows.cpp`), Linux (`vein_linux.c`), iOS (`VeinMobileBridge.swift`), and Android (`VeinMobileBridge.kt`).

## 2. Blood Language Syntax Rules (Strict)

- **Line Endings**: `LF` only (`eol=lf`). Never commit `CRLF`.
- **Comments**: Use `//` and `///` only. Block comments (`/* ... */`) are rejected by the Blood lexer.
- **Statements**: One statement per line; no trailing semicolons in `.blood` files; empty blocks are `{}`.
- **No Lifetimes, No GC**: Blood uses value semantics and typed algebraic effects (`needs { ... }`, `fails { ... }`). Do not invent Rust lifetime annotations (`'a`) or `Arc<Mutex<T>>` wrappers; use `State<T>` (`state.get()` / `state.set(next)`) for managed app state.
- **Deterministic Effect Testing**: Unit tests (`test "..." { ... }`) must inject pure in-memory effect handlers via `provide { std.sys.MemFs.new() }` instead of touching host OS state.

## 3. Inner Loop & Finish Gates

- **Inner Loop (after every edit)**:
  1. `blood run -p vein-cli -- bindings examples/notes-app/ui/bindings.gen.ts`
  2. `blood test --workspace`
- **Finish Gates (before committing or packaging)**:
  1. `blood check --workspace` (must pass with 0 errors)
  2. `blood run -p vein-cli -- audit` (must pass all 8 CSP / AEAD Isolation / ACL / Sidecar checks)
  3. `blood run -p vein-cli -- permissions generate` (when `@command` or plugins change)
  4. `blood run -p vein-cli -- skill sync` (when public `@command` signatures or ACL permissions change)
