import { useState } from 'react';
import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import { AnalysisReport } from '../engine/bloodAnalyzer';

interface ArchitectureViewProps {
  report: AnalysisReport;
  onOpenFile: (path: string) => void;
  onTogglePermission: (permission: string) => void;
  onAddFsScope: (kind: 'allow' | 'deny', pattern: string) => void;
  onRemoveFsScope: (kind: 'allow' | 'deny', pattern: string) => void;
}

const PARITY_ROWS: Array<{
  subsystem: string;
  tauriRust: string;
  veinBlood: string;
  benefit: string;
  filePath: string;
}> = [
  {
    subsystem: '네이티브 윈도우 · 이벤트 루프',
    tauriRust: 'tao (winit 포크)',
    veinBlood: 'vein-tao · extern service NativeWindowSys',
    benefit: '@repr(C) + abi.C 구조체로 FFI 경계를 명시적 이펙트로 격리',
    filePath: 'packages/vein-tao/src/lib.blood',
  },
  {
    subsystem: '시스템 WebView 엔진',
    tauriRust: 'wry (WKWebView / WebView2 / WebKitGTK)',
    veinBlood: 'vein-wry · extern service WebViewSys + @export',
    benefit: 'vein:// 커스텀 프로토콜과 양방향 IPC C 콜백을 제로 런타임 비용으로 연결',
    filePath: 'packages/vein-wry/src/lib.blood',
  },
  {
    subsystem: 'IPC 커맨드 매크로',
    tauriRust: '#[tauri::command] proc_macro',
    veinBlood: '@command(permission = "...") + @derive(std.json.Codec)',
    benefit: '생명주기(\'a) 주석 없이 needs/fails 시그니처를 컴파일 타임에 직접 검증',
    filePath: 'packages/vein-macros/src/lib.blood',
  },
  {
    subsystem: '상태 관리 · 의존성 주입',
    tauriRust: 'tauri::State<T> (런타임 TypeMap)',
    veinBlood: 'Blood 이펙트 시스템 (needs { ... } / provide { ... })',
    benefit: '누락된 의존성을 런타임 패닉 대신 컴파일 타임에 차단하고 MemFs로 단위 테스트',
    filePath: 'examples/notes-app/src/main.blood',
  },
  {
    subsystem: '권한 · ACL 보안 모델',
    tauriRust: 'tauri-utils ACL + capabilities/*.json',
    veinBlood: 'vein.acl · Capability + blood.toml [permissions].ffi',
    benefit: '런타임 윈도우/경로 스코프 ACL과 컴파일 타임 FFI 매니페스트 이중 방어',
    filePath: 'packages/vein-core/src/acl.blood',
  },
  {
    subsystem: '멀티 윈도우 이벤트 버스',
    tauriRust: 'tauri::Emitter / Listener (tokio 채널)',
    veinBlood: 'vein.event · ScopedEventHub (scope / spawn)',
    benefit: 'Blood 구조적 동시성으로 윈도우 종료 시 백그라운드 누수 원천 차단',
    filePath: 'packages/vein-core/src/event.blood',
  },
  {
    subsystem: '프런트엔드 게스트 SDK',
    tauriRust: '@tauri-apps/api (invoke / emit / listen)',
    veinBlood: '@vein-apps/api (동일 시그니처 TypeScript SDK)',
    benefit: '기존 Tauri React/Vue/Svelte 프런트엔드 코드를 그대로 이식 가능',
    filePath: 'packages/vein-api-js/index.ts',
  },
  {
    subsystem: 'CLI · 네이티브 번들러',
    tauriRust: 'cargo tauri dev / build',
    veinBlood: 'vein-cli · blood check / test / build (dmg·msi·AppImage)',
    benefit: 'Blood 증분 체크와 MemFs 테스트 게이트 통과 후 경량 네이티브 바이너리 생성',
    filePath: 'packages/vein-cli/src/main.blood',
  },
];

const ARCH_LAYERS: Array<{
  step: string;
  title: string;
  subtitle: string;
  filePath: string;
}> = [
  {
    step: '01',
    title: 'Guest WebView UI',
    subtitle: '@vein-apps/api · invoke() / listen()',
    filePath: 'packages/vein-api-js/index.ts',
  },
  {
    step: '02',
    title: 'vein-wry Bridge',
    subtitle: 'vein://localhost · @export C 콜백',
    filePath: 'packages/vein-wry/src/lib.blood',
  },
  {
    step: '03',
    title: 'vein-core ACL & Router',
    subtitle: 'capabilities/default.json · fails { IpcError }',
    filePath: 'packages/vein-core/src/ipc.blood',
  },
  {
    step: '04',
    title: 'Blood Effect Boundary',
    subtitle: 'needs { std.sys.Fs, NativeWindowSys }',
    filePath: 'packages/vein-tao/src/lib.blood',
  },
];

export function ArchitectureView({
  report,
  onOpenFile,
  onTogglePermission,
  onAddFsScope,
  onRemoveFsScope,
}: ArchitectureViewProps) {
  const [newScopeKind, setNewScopeKind] = useState<'allow' | 'deny'>('allow');
  const [newScopePattern, setNewScopePattern] = useState('');

  const allowScopes = report.capabilityConfig?.scopes?.fs?.allow ?? [];
  const denyScopes = report.capabilityConfig?.scopes?.fs?.deny ?? [];
  const activePermissions = report.capabilityConfig?.permissions ?? [];

  const handleSubmitScope = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newScopePattern.trim();
    if (!cleaned) return;
    onAddFsScope(newScopeKind, cleaned);
    setNewScopePattern('');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Tauri ↔ Blood 1:1 아키텍처 및 권한 매트릭스
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Vein은 Tauri의 모든 핵심 계층을 <span className="font-mono text-slate-800">anomalyco/blood</span>의 소유권·이펙트·구조적 동시성 모델로 재설계했습니다.
        </p>
      </div>

      {/* 4-Stage Pipeline Flow */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="text-base font-semibold text-slate-900">
            IPC 호출 및 이펙트 경계 파이프라인
          </h2>
          <span className="text-xs text-slate-500">각 계층을 클릭하면 해당 Blood 소스 파일로 이동합니다.</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {ARCH_LAYERS.map((layer, idx) => (
            <button
              key={layer.step}
              type="button"
              onClick={() => onOpenFile(layer.filePath)}
              className="group text-left p-4 bg-slate-50 hover:bg-red-50/50 border border-slate-200 hover:border-red-300 rounded-lg transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                <span>{layer.step}</span>
                {idx < ARCH_LAYERS.length - 1 && (
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-red-700 transition-colors" aria-hidden="true" />
                )}
              </div>
              <div className="mt-2 text-sm font-semibold text-slate-900 group-hover:text-red-800">
                {layer.title}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-600">{layer.subtitle}</div>
              <div className="mt-3 text-xs font-medium text-red-700">소스 보기</div>
            </button>
          ))}
        </div>
      </section>

      {/* 1:1 Tauri vs Blood Parity Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">
            Tauri (Rust) vs. Vein (Blood) 1:1 기능 대응표
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">{PARITY_ROWS.length}개 핵심 계층</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">서브시스템</th>
                <th className="py-3 px-4">Tauri (Rust)</th>
                <th className="py-3 px-4">Vein (Blood)</th>
                <th className="py-3 px-4">Blood 언어 고유 이점</th>
                <th className="py-3 px-4 text-right">구현 코드</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {PARITY_ROWS.map((row) => (
                <tr key={row.subsystem} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                    {row.subsystem}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-600">{row.tauriRust}</td>
                  <td className="py-3 px-4 font-mono text-red-800 font-medium">{row.veinBlood}</td>
                  <td className="py-3 px-4 text-slate-700">{row.benefit}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenFile(row.filePath)}
                      className="text-xs font-semibold text-red-700 hover:text-red-900 hover:underline cursor-pointer"
                    >
                      코드 보기
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Capabilities & FS Scope Policy Editor */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* FS Scope Manager */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                파일시스템 경로 스코프 정책
              </h2>
              <p className="text-xs text-slate-500">
                <span className="font-mono">deny</span> 규칙은 항상 <span className="font-mono">allow</span> 규칙보다 우선합니다.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenFile('capabilities/default.json')}
              className="text-xs font-semibold text-red-700 hover:underline whitespace-nowrap cursor-pointer"
            >
              JSON 보기
            </button>
          </div>

          <form onSubmit={handleSubmitScope} className="flex flex-wrap items-center gap-2">
            <label htmlFor="scope-kind" className="sr-only">
              스코프 유형
            </label>
            <select
              id="scope-kind"
              value={newScopeKind}
              onChange={(e) => setNewScopeKind(e.target.value as 'allow' | 'deny')}
              className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
            >
              <option value="allow">allow</option>
              <option value="deny">deny</option>
            </select>

            <label htmlFor="scope-pattern-input" className="sr-only">
              경로 패턴
            </label>
            <input
              id="scope-pattern-input"
              type="text"
              value={newScopePattern}
              onChange={(e) => setNewScopePattern(e.target.value)}
              placeholder="/tmp/* 또는 /notes/secret*"
              className="flex-1 min-w-[160px] px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700 focus:bg-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>규칙 추가</span>
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <h3 className="text-xs font-semibold text-emerald-800 mb-2">허용 경로 (allow)</h3>
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {allowScopes.map((rule) => (
                  <li
                    key={rule}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono text-slate-800"
                  >
                    <span className="truncate">{rule}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveFsScope('allow', rule)}
                      aria-label={`allow 규칙 ${rule} 삭제`}
                      className="text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-red-800 mb-2">차단 경로 (deny)</h3>
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {denyScopes.map((rule) => (
                  <li
                    key={rule}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs font-mono text-slate-800"
                  >
                    <span className="truncate">{rule}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveFsScope('deny', rule)}
                      aria-label={`deny 규칙 ${rule} 삭제`}
                      className="text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Parsed @command Effects Matrix */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                감지된 Blood @command 이펙트 표
              </h2>
              <p className="text-xs text-slate-500">
                소스 코드에서 자동 파싱된 <span className="font-mono">needs</span> / <span className="font-mono">fails</span> 시그니처입니다.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {report.commands.length}개
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">커맨드</th>
                  <th className="py-2.5 px-4">needs 이펙트</th>
                  <th className="py-2.5 px-4">ACL 상태</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.commands.map((cmd) => {
                  const hasPerm = !cmd.permission || activePermissions.includes(cmd.permission);
                  return (
                    <tr key={`${cmd.filePath}:${cmd.name}`} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                        {cmd.name}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">
                        {cmd.needsEffects.length > 0 ? cmd.needsEffects.join(', ') : 'pure'}
                      </td>
                      <td className="py-2.5 px-4">
                        {cmd.permission ? (
                          <button
                            type="button"
                            onClick={() => onTogglePermission(cmd.permission)}
                            className={`text-xs font-semibold cursor-pointer hover:underline ${
                              hasPerm ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {hasPerm ? `허용 (${cmd.permission})` : `차단됨 (${cmd.permission})`}
                          </button>
                        ) : (
                          <span className="text-slate-500">공개</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
