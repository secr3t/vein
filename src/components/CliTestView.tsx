import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Package, Play, Terminal, XCircle } from 'lucide-react';
import { AnalysisReport } from '../engine/bloodAnalyzer';
import {
  BuildArtifactResult,
  runBloodTestSuite,
  simulateVeinBuild,
  TestCaseResult,
} from '../engine/veinRuntime';

interface CliTestViewProps {
  fileContents: Record<string, string>;
  report: AnalysisReport;
  onDownloadZip: () => void;
}

const TARGETS = [
  { id: 'macos-arm64', label: 'macOS (Apple Silicon)' },
  { id: 'windows-x64', label: 'Windows (x64 WebView2)' },
  { id: 'linux-x64', label: 'Linux (x64 WebKitGTK)' },
];

export function CliTestView({ fileContents, report, onDownloadZip }: CliTestViewProps) {
  const [target, setTarget] = useState<string>('macos-arm64');
  const [testResults, setTestResults] = useState<TestCaseResult[]>(() =>
    runBloodTestSuite(fileContents),
  );
  const [buildResult, setBuildResult] = useState<BuildArtifactResult | null>(null);
  const [terminalLines, setTerminalLines] = useState<string[]>([
    'Vein CLI v0.0.1 (Blood Toolchain 연동 준비 완료)',
    '사용 가능한 명령: blood check, blood test, vein build, vein info, clear',
  ]);
  const [cmdInput, setCmdInput] = useState('');
  const terminalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalLines]);

  const appendLogs = (lines: string[]) => {
    setTerminalLines((prev) => [...prev, ...lines].slice(-80));
  };

  const handleRunCheck = () => {
    const summary =
      report.errorCount === 0
        ? `OK: ${report.checkedFiles}개 Blood 모듈 검사 통과 (오류 0, 경고 ${report.warningCount})`
        : `FAILED: 오류 ${report.errorCount}건, 경고 ${report.warningCount}건`;
    appendLogs([
      '$ blood check --workspace',
      ...report.diagnostics.map((d) => `  [${d.code}] ${d.filePath}:${d.line} — ${d.message}`),
      summary,
    ]);
  };

  const handleRunTests = () => {
    const results = runBloodTestSuite(fileContents);
    setTestResults(results);
    const passed = results.filter((r) => r.passed).length;
    appendLogs([
      '$ blood test --workspace --provide std.sys.MemFs',
      ...results.map(
        (r) => `  ${r.passed ? 'PASS' : 'FAIL'} [${r.durationMs.toFixed(1)}ms] ${r.name}`,
      ),
      `결과: ${passed}/${results.length} 테스트 통과`,
    ]);
  };

  const handleRunBuild = (overrideTarget?: string) => {
    const activeTarget = overrideTarget ?? target;
    const res = simulateVeinBuild(fileContents, activeTarget);
    setBuildResult(res);
    appendLogs(res.logs);
  };

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = cmdInput.trim();
    if (!raw) return;
    setCmdInput('');

    if (raw === 'clear') {
      setTerminalLines([]);
      return;
    }
    if (raw.startsWith('blood check') || raw === 'check') {
      handleRunCheck();
      return;
    }
    if (raw.startsWith('blood test') || raw === 'test') {
      handleRunTests();
      return;
    }
    if (raw.startsWith('vein build') || raw === 'build') {
      const arg = raw.split(/\s+/).find((tok) => ['macos-arm64', 'windows-x64', 'linux-x64'].includes(tok));
      handleRunBuild(arg);
      return;
    }
    if (raw === 'vein info' || raw === 'info') {
      appendLogs([
        `$ ${raw}`,
        `Product: ${report.appConfig?.productName ?? 'Vein Notes'} (${report.appConfig?.version ?? '0.0.1'})`,
        `Modules: ${report.checkedFiles} .blood files · ${report.commands.length} @command · ${report.externServices.length} extern service`,
      ]);
      return;
    }
    appendLogs([
      `$ ${raw}`,
      '알 수 없는 명령입니다. blood check, blood test, vein build, vein info, clear 중 하나를 입력하세요.',
    ]);
  };

  const passCount = testResults.filter((t) => t.passed).length;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Blood 툴체인 CLI · MemFs 단위 테스트 · 번들러
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            <span className="font-mono text-slate-800">blood check</span> 증분 검사,{' '}
            <span className="font-mono text-slate-800">provide {'{ std.sys.MemFs }'}</span> 기반 테스트 스위트, OS별 네이티브 패키지 번들링을 검증합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRunCheck}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>blood check</span>
          </button>
          <button
            type="button"
            onClick={handleRunTests}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>blood test 실행</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left: Test Suite Results */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Blood 단위 테스트 스위트 (provide 주입)
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              통과 {passCount} / {testResults.length}
            </span>
          </div>

          <ul className="divide-y divide-slate-100">
            {testResults.map((tc) => (
              <li key={tc.id} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {tc.passed ? (
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">{tc.name}</div>
                      <div className="mt-1 text-[11px] font-mono text-slate-500">
                        {tc.filePath} · provide {'{ '}
                        {tc.provided.join(', ')}
                        {' }'}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{tc.detail}</p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {tc.durationMs.toFixed(1)}ms
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Right: Native Bundler + Interactive Terminal */}
        <div className="space-y-6">
          {/* Cross-Platform Bundle Builder */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  크로스 플랫폼 네이티브 번들 빌드 (vein build)
                </h2>
                <p className="text-xs text-slate-500">
                  OS 내장 WebView를 재사용해 Electron 대비 약 95% 작은 네이티브 바이너리를 생성합니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleRunBuild()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Package className="w-3.5 h-3.5" aria-hidden="true" />
                <span>릴리스 빌드</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
              {TARGETS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTarget(t.id)}
                  className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    target === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {buildResult && (
              <div className="border-t border-slate-200 pt-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={`font-semibold ${
                      buildResult.ok ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {buildResult.ok ? '번들 빌드 성공' : '빌드 실패 (정적 검사 오류 확인)'}
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {buildResult.identifier} · v{buildResult.version}
                  </span>
                </div>

                {buildResult.ok && (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {buildResult.bundleOutputs.map((out) => (
                      <div
                        key={out.filename}
                        className="px-3 py-2 flex items-center justify-between text-xs font-mono"
                      >
                        <span className="text-slate-900">{out.filename}</span>
                        <span className="text-slate-600 tabular-nums">
                          {out.format} · {(out.sizeKb / 1024).toFixed(2)} MB
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {buildResult.ok && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={onDownloadZip}
                      className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      전체 Blood 워크스페이스 ZIP 내보내기
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Interactive CLI Console */}
          <section className="bg-slate-950 text-slate-100 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-2 font-mono text-slate-300">
                <Terminal className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>vein-cli</span>
              </span>
              <button
                type="button"
                onClick={() => setTerminalLines([])}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                지우기
              </button>
            </div>

            <div
              ref={terminalRef}
              className="p-4 h-60 overflow-y-auto font-mono text-xs leading-5 space-y-1"
            >
              {terminalLines.length === 0 ? (
                <div className="text-slate-500">명령을 입력하거나 위 실행 버튼을 누르세요.</div>
              ) : (
                terminalLines.map((line, i) => (
                  <div
                    key={`${i}-${line.slice(0, 12)}`}
                    className={
                      line.startsWith('ERROR') || line.includes('FAIL')
                        ? 'text-red-400'
                        : line.startsWith('OK') || line.includes('PASS')
                          ? 'text-emerald-400'
                          : line.startsWith('$')
                            ? 'text-amber-300 font-semibold'
                            : 'text-slate-300'
                    }
                  >
                    {line}
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleCommandSubmit}
              className="px-4 py-2.5 border-t border-slate-800 flex items-center gap-2 bg-slate-900"
            >
              <span className="font-mono text-xs text-red-400 shrink-0">$</span>
              <label htmlFor="cli-command-input" className="sr-only">
                CLI 명령 입력
              </label>
              <input
                id="cli-command-input"
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                placeholder="blood check, blood test, vein build windows-x64..."
                className="flex-1 bg-transparent text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors cursor-pointer"
              >
                실행
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
