import { useMemo, useState } from 'react';
import { Check, Copy, FileCode2, Play, RotateCcw, Search } from 'lucide-react';
import { AnalysisReport } from '../engine/bloodAnalyzer';
import { computeLineDiff } from '../engine/lineDiff';
import { FrameworkFile } from '../framework/veinFiles';
import { CodeViewer } from './CodeViewer';

interface WorkspaceViewProps {
  filesMeta: FrameworkFile[];
  fileContents: Record<string, string>;
  originalContents: Record<string, string>;
  selectedPath: string;
  highlightLine: number | null;
  report: AnalysisReport;
  onSelectFile: (path: string, line?: number | null) => void;
  onUpdateFile: (path: string, nextContent: string) => void;
  onResetFile: (path: string) => void;
  onRunCheck: () => void;
  lastCheckedAt: string | null;
}

const LANGUAGE_LABELS: Record<string, string> = {
  blood: 'Blood',
  typescript: 'TypeScript',
  json: 'JSON',
  toml: 'TOML',
  markdown: 'Markdown',
  c: 'C / Obj-C / C++',
  yaml: 'YAML',
  swift: 'Swift (iOS)',
  kotlin: 'Kotlin (Android)',
};

export function WorkspaceView({
  filesMeta,
  fileContents,
  originalContents,
  selectedPath,
  highlightLine,
  report,
  onSelectFile,
  onUpdateFile,
  onResetFile,
  onRunCheck,
  lastCheckedAt,
}: WorkspaceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [mode, setMode] = useState<'view' | 'edit' | 'diff'>('view');
  const [copied, setCopied] = useState(false);

  const activeMeta = filesMeta.find((f) => f.path === selectedPath) ?? filesMeta[0];
  const activeContent = fileContents[activeMeta.path] ?? '';
  const baselineContent = originalContents[activeMeta.path] ?? '';
  const isNewFile = !Object.prototype.hasOwnProperty.call(originalContents, activeMeta.path);
  const isModified = !isNewFile && activeContent !== baselineContent;
  const lineCount = activeContent.split('\n').length;

  const fileDiff = useMemo(() => {
    if (mode !== 'diff') return null;
    return computeLineDiff(baselineContent, activeContent);
  }, [mode, baselineContent, activeContent]);

  const groupedFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = filesMeta.filter(
      (f) =>
        !q ||
        f.path.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.tauriEquivalent.toLowerCase().includes(q),
    );
    const groups = new Map<string, FrameworkFile[]>();
    for (const file of filtered) {
      const list = groups.get(file.packageGroup) ?? [];
      list.push(file);
      groups.set(file.packageGroup, list);
    }
    return Array.from(groups.entries());
  }, [filesMeta, searchQuery]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
      <div className="mb-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Vein 프레임워크 소스 워크스페이스
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Blood 언어의 <span className="font-mono text-slate-800">needs</span> 이펙트 경계와{' '}
            <span className="font-mono text-slate-800">extern service</span> C ABI로 구현된 Tauri 호환 전체 모듈을 탐색하고 직접 수정할 수 있습니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 tabular-nums">
          <span className="whitespace-nowrap">모듈 {report.checkedFiles}개</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">@command {report.commands.length}개</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            C ABI {report.nativeAbiCoverage.verifiedSymbols}/{report.nativeAbiCoverage.totalSymbols}
          </span>
          <span aria-hidden="true">·</span>
          <span
            className={`whitespace-nowrap ${
              report.errorCount > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700 font-medium'
            }`}
          >
            오류 {report.errorCount} / 경고 {report.warningCount}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 items-start">
        {/* Left Sidebar: Package & File Explorer */}
        <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200">
            <label htmlFor="workspace-file-search" className="sr-only">
              워크스페이스 파일 검색
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="workspace-file-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="파일 또는 Tauri 모듈 검색..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-red-700 focus:bg-white transition-colors"
              />
            </div>
          </div>

          <div className="max-h-[660px] overflow-y-auto divide-y divide-slate-100">
            {groupedFiles.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                검색어와 일치하는 파일이 없습니다.
              </div>
            ) : (
              groupedFiles.map(([groupName, groupFiles]) => (
                <div key={groupName} className="py-2">
                  <div className="px-3.5 pb-1 text-[11px] font-semibold text-slate-500">
                    {groupName}
                  </div>
                  <ul>
                    {groupFiles.map((file) => {
                      const isSelected = file.path === activeMeta.path;
                      const fileChanged =
                        Object.prototype.hasOwnProperty.call(originalContents, file.path) &&
                        fileContents[file.path] !== originalContents[file.path];
                      const shortName = file.path.split('/').slice(-2).join('/');
                      return (
                        <li key={file.path}>
                          <button
                            type="button"
                            onClick={() => onSelectFile(file.path, null)}
                            className={`w-full text-left px-3.5 py-1.5 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-red-50 text-red-900 font-semibold'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <FileCode2
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isSelected ? 'text-red-700' : 'text-slate-400'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="truncate font-mono">{shortName}</span>
                            </span>
                            {fileChanged && (
                              <span className="text-[11px] text-amber-700 font-medium shrink-0">
                                수정됨
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Right Main Column: Code Editor + Diagnostics */}
        <div className="min-w-0 space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Contextual File Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
              <div className="min-w-0">
                <div className="text-sm font-mono font-semibold text-slate-900 truncate">
                  {activeMeta.path}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{LANGUAGE_LABELS[activeMeta.language]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums font-mono">{lineCount}줄</span>
                  <span aria-hidden="true">·</span>
                  <span>Tauri 대응: {activeMeta.tauriEquivalent}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setMode('view')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === 'view'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    구문 보기
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('edit')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === 'edit'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    코드 편집
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('diff')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === 'diff'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    변경 비교
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onRunCheck}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Blood 검사 실행</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      <span>복사됨</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>복사</span>
                    </>
                  )}
                </button>

                {isModified && (
                  <button
                    type="button"
                    onClick={() => onResetFile(activeMeta.path)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>원본 복원</span>
                  </button>
                )}
              </div>
            </div>

            <div className="px-4 py-2.5 border-b border-slate-100 text-xs text-slate-600 bg-white flex flex-wrap items-center justify-between gap-2">
              <span>{activeMeta.description}</span>
              {mode === 'edit' && activeMeta.language === 'blood' && (
                <span className="text-slate-500">
                  수정·추가한 <span className="font-mono text-slate-800">@command</span> 본문은 실시간 런타임의{' '}
                  <span className="font-mono text-slate-800">invoke()</span>에서 즉시 인터프리터로 실행됩니다.
                </span>
              )}
            </div>

            {mode === 'view' ? (
              <div className="max-h-[520px] overflow-auto">
                <CodeViewer
                  code={activeContent}
                  language={activeMeta.language}
                  highlightLine={highlightLine}
                />
              </div>
            ) : mode === 'edit' ? (
              <div className="p-0">
                <label htmlFor="blood-code-editor" className="sr-only">
                  {activeMeta.path} 코드 편집기
                </label>
                <textarea
                  id="blood-code-editor"
                  value={activeContent}
                  onChange={(e) => onUpdateFile(activeMeta.path, e.target.value)}
                  spellCheck={false}
                  rows={24}
                  className="w-full p-4 font-mono text-[13px] leading-6 text-slate-900 bg-white focus:outline-none resize-y"
                />
              </div>
            ) : (
              <div className="flex flex-col">
                <div className="px-4 py-2 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span className="text-slate-600">
                    {isNewFile
                      ? '새로 생성된 워크스페이스 파일 (기본 스냅샷 대비 전체 추가)'
                      : isModified
                        ? '기본 프레임워크 스냅샷 대비 변경 내역'
                        : '원본 스냅샷과 동일합니다 (코드 편집 탭에서 수정 후 비교 가능)'}
                  </span>
                  {fileDiff && (
                    <span className="flex items-center gap-2">
                      <span className="text-emerald-700 font-semibold">+{fileDiff.addedCount}줄</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-red-700 font-semibold">-{fileDiff.removedCount}줄</span>
                    </span>
                  )}
                </div>
                {!isModified && !isNewFile ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    현재 파일(<span className="font-mono text-slate-700">{activeMeta.path}</span>)에 수정된 줄이 없습니다.{' '}
                    <button
                      type="button"
                      onClick={() => setMode('edit')}
                      className="font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      코드 편집
                    </button>
                    에서 내용을 변경하면 줄 단위 전후 비교가 표시됩니다.
                  </div>
                ) : (
                  <div className="max-h-[480px] overflow-auto font-mono text-xs leading-5">
                    {fileDiff?.sideBySide.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-2 border-b border-slate-100 min-w-[640px]"
                      >
                        <div
                          className={`flex border-r border-slate-200 ${
                            row.leftKind === 'remove'
                              ? 'bg-red-50/90 text-red-950'
                              : row.leftKind === 'empty'
                                ? 'bg-slate-50/70 text-slate-300'
                                : 'bg-white text-slate-700'
                          }`}
                        >
                          <span className="w-10 px-2 text-right select-none text-slate-400 tabular-nums shrink-0 border-r border-slate-100">
                            {row.leftLineNumber ?? ''}
                          </span>
                          <span className="w-4 text-center select-none shrink-0 font-semibold text-red-700">
                            {row.leftKind === 'remove' ? '-' : ' '}
                          </span>
                          <span className="px-2 whitespace-pre overflow-x-auto">{row.leftText}</span>
                        </div>
                        <div
                          className={`flex ${
                            row.rightKind === 'add'
                              ? 'bg-emerald-50/90 text-emerald-950'
                              : row.rightKind === 'empty'
                                ? 'bg-slate-50/70 text-slate-300'
                                : 'bg-white text-slate-700'
                          }`}
                        >
                          <span className="w-10 px-2 text-right select-none text-slate-400 tabular-nums shrink-0 border-r border-slate-100">
                            {row.rightLineNumber ?? ''}
                          </span>
                          <span className="w-4 text-center select-none shrink-0 font-semibold text-emerald-700">
                            {row.rightKind === 'add' ? '+' : ' '}
                          </span>
                          <span className="px-2 whitespace-pre overflow-x-auto">{row.rightText}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Static Analysis Diagnostics Panel */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <span>Blood 컴파일러 정적 검사 결과</span>
                <span className="text-xs font-normal text-slate-500 tabular-nums">
                  {lastCheckedAt ? `· 마지막 실행 ${lastCheckedAt}` : '· 실시간 분석 활성'}
                </span>
              </div>
              <div className="text-xs tabular-nums text-slate-600">
                오류 {report.errorCount}건 · 경고 {report.warningCount}건
              </div>
            </div>

            {report.diagnostics.length === 0 ? (
              <div className="px-4 py-5 text-sm text-emerald-800 bg-emerald-50/40">
                모든 Blood 모듈({report.checkedFiles}개)의 <span className="font-mono">needs</span> 이펙트 경계,{' '}
                <span className="font-mono">vein_abi.h</span> 및 3개 OS 네이티브 브릿지 C ABI({report.nativeAbiCoverage.verifiedSymbols}/{report.nativeAbiCoverage.totalSymbols} 심볼),{' '}
                ACL 정책 검사를 오류 없이 통과했습니다.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {report.diagnostics.map((diag) => (
                  <li key={diag.id}>
                    <button
                      type="button"
                      onClick={() => onSelectFile(diag.filePath, diag.line)}
                      className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              diag.severity === 'error' ? 'text-red-700' : 'text-amber-700'
                            }`}
                          >
                            {diag.severity === 'error' ? '오류' : '경고'} {diag.code}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono text-slate-600 truncate">
                            {diag.filePath}:{diag.line}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-800">{diag.message}</p>
                      </div>
                      <span className="text-xs font-medium text-red-700 shrink-0">위치 이동</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
