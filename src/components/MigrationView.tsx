import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileArchive,
  FileCode2,
  FolderUp,
  GitMerge,
  Play,
  RotateCcw,
} from 'lucide-react';
import { computeLineDiff } from '../engine/lineDiff';
import {
  buildSampleTauriRepoFiles,
  migrateTauriProject,
  migrateTauriRepository,
  TAURI_MIGRATION_PRESETS,
  TauriMigrationResult,
  TauriRepositoryDiscovery,
} from '../engine/tauriMigrator';
import { buildZipArchive } from '../engine/zipBuilder';
import { normalizeUploadedRepoPaths, readZipArchive } from '../engine/zipReader';

interface MigrationViewProps {
  hasAppliedMigration: boolean;
  onApplyMigration: (migration: TauriMigrationResult, includeVeinConf: boolean) => void;
  onOpenFile: (path: string) => void;
  onGoToRuntime: () => void;
}

type PreviewMode = 'blood' | 'diff' | 'bindings' | 'frontend' | 'mapping';

export function MigrationView({
  hasAppliedMigration,
  onApplyMigration,
  onOpenFile,
  onGoToRuntime,
}: MigrationViewProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(TAURI_MIGRATION_PRESETS[0].id);
  const [tauriConfInput, setTauriConfInput] = useState<string>(
    TAURI_MIGRATION_PRESETS[0].tauriConfJson,
  );
  const [rustSourceInput, setRustSourceInput] = useState<string>(
    TAURI_MIGRATION_PRESETS[0].rustSource,
  );
  const [cargoTomlInput, setCargoTomlInput] = useState<string>(
    TAURI_MIGRATION_PRESETS[0].cargoToml ?? '',
  );
  const [frontendInput, setFrontendInput] = useState<string>(
    TAURI_MIGRATION_PRESETS[0].frontendSource ?? '',
  );

  const [uploadedRepo, setUploadedRepo] = useState<{
    label: string;
    files: Record<string, string>;
    discovery: TauriRepositoryDiscovery;
  } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [previewMode, setPreviewMode] = useState<PreviewMode>('blood');
  const [diffTarget, setDiffTarget] = useState<'backend' | 'frontend' | 'config'>('backend');
  const [includeVeinConf, setIncludeVeinConf] = useState<boolean>(false);
  const [applyFeedback, setApplyFeedback] = useState<string | null>(null);

  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const migration = useMemo<TauriMigrationResult>(() => {
    if (uploadedRepo) {
      return migrateTauriRepository(uploadedRepo.files).migration;
    }
    return migrateTauriProject({
      tauriConfJson: tauriConfInput,
      rustSource: rustSourceInput,
      cargoToml: cargoTomlInput,
      frontendFiles: frontendInput.trim() ? { 'src/App.tsx': frontendInput } : {},
    });
  }, [uploadedRepo, tauriConfInput, rustSourceInput, cargoTomlInput, frontendInput]);

  const activeDiff = useMemo(() => {
    if (!migration.ok) return null;
    if (diffTarget === 'frontend') {
      const firstCm = migration.frontendCodemods[0];
      return {
        leftTitle: `${firstCm?.filePath ?? 'src/App.tsx'} (@tauri-apps/*)`,
        rightTitle: `${firstCm?.filePath ?? 'src/App.tsx'} (@vein-apps/* 코드모드)`,
        report: computeLineDiff(frontendInput, firstCm?.updatedCode ?? frontendInput),
      };
    }
    if (diffTarget === 'config') {
      return {
        leftTitle: 'src-tauri/tauri.conf.json',
        rightTitle: 'vein.conf.json',
        report: computeLineDiff(tauriConfInput, migration.veinConfJson),
      };
    }
    return {
      leftTitle: 'src-tauri/src/lib.rs (Rust #[tauri::command])',
      rightTitle: `${migration.bloodModulePath} (Blood @command)`,
      report: computeLineDiff(rustSourceInput, migration.bloodSource),
    };
  }, [migration, diffTarget, rustSourceInput, frontendInput, tauriConfInput]);

  const handleSelectPreset = (presetId: string) => {
    const found = TAURI_MIGRATION_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setUploadedRepo(null);
    setUploadError(null);
    setSelectedPresetId(found.id);
    setTauriConfInput(found.tauriConfJson);
    setRustSourceInput(found.rustSource);
    setCargoTomlInput(found.cargoToml ?? '');
    setFrontendInput(found.frontendSource ?? '');
    setApplyFeedback(null);
  };

  const handleResetCurrentPreset = () => {
    handleSelectPreset(selectedPresetId);
  };

  const ingestRepoFileMap = (label: string, rawMap: Record<string, string>) => {
    const normalized = normalizeUploadedRepoPaths(rawMap);
    if (Object.keys(normalized).length === 0) {
      setUploadError('업로드된 저장소에서 변환 가능한 Tauri v2 텍스트 파일(.rs, .json, .toml, .tsx)을 찾지 못했습니다.');
      return;
    }
    const { discovery } = migrateTauriRepository(normalized);
    setUploadedRepo({ label, files: normalized, discovery });
    setUploadError(null);
    setApplyFeedback(null);
    if (discovery.tauriConfPath) {
      setTauriConfInput(normalized[discovery.tauriConfPath]);
    }
    if (discovery.cargoTomlPath) {
      setCargoTomlInput(normalized[discovery.cargoTomlPath]);
    }
    if (discovery.rustFilePaths.length > 0) {
      setRustSourceInput(
        discovery.rustFilePaths
          .map((p) => `// --- Module: ${p} ---\n${normalized[p]}`)
          .join('\n\n'),
      );
    }
    if (discovery.frontendFilePaths.length > 0) {
      setFrontendInput(normalized[discovery.frontendFilePaths[0]]);
    }
  };

  const handleZipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const extracted = await readZipArchive(buf);
      ingestRepoFileMap(file.name, extracted);
    } catch (err) {
      setUploadError(`ZIP 해제 오류: ${(err as Error).message}`);
    }
  };

  const handleFolderChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const filesArray = Array.from(fileList);
    e.target.value = '';
    try {
      const rawMap: Record<string, string> = {};
      for (const f of filesArray) {
        if (f.size > 1_500_000) continue;
        const relPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        if (/(?:^|\/)(?:node_modules|target|dist|\.git)(?:\/|$)/.test(relPath)) continue;
        if (!/\.(json|toml|rs|ts|tsx|js|jsx|vue|svelte)$/i.test(relPath)) continue;
        rawMap[relPath] = await f.text();
      }
      const rootLabel =
        ((filesArray[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '')
          .split('/')[0] || 'uploaded-tauri-folder';
      ingestRepoFileMap(rootLabel, rawMap);
    } catch (err) {
      setUploadError(`폴더 읽기 오류: ${(err as Error).message}`);
    }
  };

  const handleLoadSampleMultiFileRepo = () => {
    const sample = buildSampleTauriRepoFiles();
    ingestRepoFileMap('sample-tauri-v2-workspace.zip', sample);
  };

  const handleDownloadSampleTauriZip = () => {
    const sample = buildSampleTauriRepoFiles();
    const bytes = buildZipArchive(sample);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'sample-tauri-v2-repo.zip';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleApply = () => {
    if (!migration.ok) return;
    onApplyMigration(migration, includeVeinConf);
    setApplyFeedback(
      `${migration.bloodModulePath} 모듈(${migration.commands.length}개 @command), bindings.gen.ts 타입 바인딩 및 ACL 권한을 워크스페이스에 병합했습니다.`,
    );
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Primary Action */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tauri v2 저장소 자동 마이그레이터 · TS 바인딩 생성기
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            다중 파일 Tauri v2 폴더 또는 <span className="font-mono text-slate-800">.zip</span> 아카이브를 업로드해{' '}
            <span className="font-mono text-slate-800">Cargo.toml</span>,{' '}
            <span className="font-mono text-slate-800">#[tauri::command]</span>, 프런트엔드{' '}
            <span className="font-mono text-slate-800">@tauri-apps/*</span> 코드모드 및{' '}
            <span className="font-mono text-slate-800">bindings.gen.ts</span>를 일괄 변환합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={includeVeinConf}
              onChange={(e) => setIncludeVeinConf(e.target.checked)}
              className="accent-red-700"
            />
            <span>vein.conf.json 덮어쓰기</span>
          </label>

          <button
            type="button"
            onClick={handleResetCurrentPreset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>예제 복원</span>
          </button>

          <button
            type="button"
            disabled={!migration.ok || migration.commands.length === 0}
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <GitMerge className="w-3.5 h-3.5" aria-hidden="true" />
            <span>워크스페이스에 병합 적용</span>
          </button>
        </div>
      </div>

      {/* Multi-File Folder / ZIP Repository Upload & Preset Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
            {TAURI_MIGRATION_PRESETS.map((preset) => {
              const active = !uploadedRepo && preset.id === selectedPresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={handleZipFileChange}
              className="sr-only"
              aria-label="Tauri v2 ZIP 아카이브 업로드"
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              webkitdirectory=""
              onChange={handleFolderChange}
              className="sr-only"
              aria-label="Tauri v2 프로젝트 폴더 업로드"
            />

            <button
              type="button"
              onClick={() => zipInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileArchive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>.zip 업로드</span>
            </button>

            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>폴더 업로드</span>
            </button>

            <button
              type="button"
              onClick={handleLoadSampleMultiFileRepo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-800 bg-red-50 hover:bg-red-100/80 border border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>다중 파일 샘플 불러오기</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadSampleTauriZip}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>샘플 .zip 받기</span>
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
          <div className="flex flex-wrap items-center gap-2">
            {uploadedRepo ? (
              <>
                <span className="font-semibold text-slate-900">
                  저장소: {uploadedRepo.label}
                </span>
                <span aria-hidden="true">·</span>
                <span>Rust 모듈 {uploadedRepo.discovery.rustFilePaths.length}개</span>
                <span aria-hidden="true">·</span>
                <span>프런트엔드 {uploadedRepo.discovery.frontendFilePaths.length}개</span>
                <span aria-hidden="true">·</span>
                <span>Capabilities {uploadedRepo.discovery.capabilityFilePaths.length}개</span>
              </>
            ) : (
              <span>
                단일 편집 모드 — 아래 Rust / Cargo.toml / 프런트엔드 소스를 수정하면 실시간 재분석됩니다
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span>커맨드 {migration.commands.length}개</span>
            <span aria-hidden="true">·</span>
            <span>구조체/열거형 {migration.structs.length + migration.enums.length}개</span>
            <span aria-hidden="true">·</span>
            <span>Cargo 플러그인 {migration.detectedCargoPlugins.length}종</span>
            <span aria-hidden="true">·</span>
            <span>ACL 권한 {migration.requiredPermissions.length}개</span>
          </div>
        </div>

        {uploadError && (
          <div role="alert" className="px-3 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
            {uploadError}
          </div>
        )}
      </section>

      {/* Post-Apply Confirmation Banner */}
      {(applyFeedback || hasAppliedMigration) && (
        <div
          role="status"
          className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>
              {applyFeedback ??
                '이관된 Blood 모듈(migrated_tauri.blood)과 자동 생성된 bindings.gen.ts가 워크스페이스에 활성화되어 있습니다.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => onOpenFile(migration.bloodModulePath)}
              className="inline-flex items-center gap-1 font-semibold text-emerald-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Blood 모듈 열기</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenFile('examples/notes-app/ui/bindings.gen.ts')}
              className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>bindings.gen.ts 열기</span>
            </button>
            <button
              type="button"
              onClick={onGoToRuntime}
              className="inline-flex items-center gap-1 font-semibold text-red-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>실시간 런타임에서 호출하기</span>
            </button>
          </div>
        </div>
      )}

      {/* 2-Column Interactive Converter Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        {/* Left: Input Tauri v2 Sources */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/70">
            <h2 className="text-sm font-semibold text-slate-900">
              원본 Tauri v2 소스 입력 (Rust · Frontend · Config)
            </h2>
            <span className="text-xs text-slate-500">
              Mutex/HashMap · thiserror Enum · @tauri-apps/* 지원
            </span>
          </div>

          <div className="p-4 space-y-4 flex-1 flex flex-col">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="migrator-rust-input"
                  className="text-xs font-semibold text-slate-800 font-mono"
                >
                  src-tauri/src/**/*.rs (#[tauri::command])
                </label>
                <span className="text-[11px] text-slate-500">
                  State&lt;Mutex&lt;T&gt;&gt; · HashMap · 커스텀 에러 Enum
                </span>
              </div>
              <textarea
                id="migrator-rust-input"
                value={rustSourceInput}
                onChange={(e) => {
                  setUploadedRepo(null);
                  setRustSourceInput(e.target.value);
                }}
                rows={12}
                spellCheck={false}
                className="w-full p-3 text-xs leading-5 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white resize-y"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="migrator-frontend-input"
                  className="block text-xs font-semibold text-slate-800 font-mono mb-1.5"
                >
                  src/App.tsx (@tauri-apps/* 프런트엔드)
                </label>
                <textarea
                  id="migrator-frontend-input"
                  value={frontendInput}
                  onChange={(e) => {
                    setUploadedRepo(null);
                    setFrontendInput(e.target.value);
                  }}
                  rows={8}
                  spellCheck={false}
                  className="w-full p-2.5 text-xs leading-5 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white resize-y"
                />
              </div>

              <div>
                <label
                  htmlFor="migrator-conf-input"
                  className="block text-xs font-semibold text-slate-800 font-mono mb-1.5"
                >
                  src-tauri/tauri.conf.json
                </label>
                <textarea
                  id="migrator-conf-input"
                  value={tauriConfInput}
                  onChange={(e) => {
                    setUploadedRepo(null);
                    setTauriConfInput(e.target.value);
                  }}
                  rows={8}
                  spellCheck={false}
                  className="w-full p-2.5 text-xs leading-5 font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white resize-y"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Right: Generated Vein Blood Output, TS Bindings, Frontend Codemod & Effect Mapping */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setPreviewMode('blood')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === 'blood'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Blood 모듈
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('diff')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === 'diff'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                전후 비교 (Diff)
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('bindings')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === 'bindings'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                TS 바인딩 (bindings.gen.ts)
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('frontend')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === 'frontend'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                프런트엔드 코드모드
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('mapping')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === 'mapping'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                이펙트 · 설정 요약
              </button>
            </div>
          </div>

          {!migration.ok ? (
            <div className="p-6 text-xs text-red-800 bg-red-50/60 flex-1">
              <p className="font-semibold">변환 오류</p>
              <p className="mt-1 font-mono">{migration.error}</p>
            </div>
          ) : previewMode === 'blood' ? (
            <div className="flex-1 flex flex-col">
              <div className="px-4 py-2 border-b border-slate-200 bg-white flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono text-slate-800">{migration.bloodModulePath}</span>
                <span>
                  커스텀 에러 열거형 {migration.enums.length}개 · 데이터 구조체 {migration.structs.length}개
                </span>
              </div>
              <pre className="p-4 text-xs leading-5 font-mono text-slate-100 bg-slate-950 overflow-auto flex-1 max-h-[540px]">
                {migration.bloodSource}
              </pre>
            </div>
          ) : previewMode === 'diff' && activeDiff ? (
            <div className="flex-1 flex flex-col">
              <div className="px-4 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setDiffTarget('backend')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      diffTarget === 'backend'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Rust → Blood
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffTarget('frontend')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      diffTarget === 'frontend'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    프런트엔드 코드모드
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffTarget('config')}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      diffTarget === 'config'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    tauri.conf → vein.conf
                  </button>
                </div>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <span className="text-emerald-700 font-semibold">+{activeDiff.report.addedCount}줄</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-red-700 font-semibold">-{activeDiff.report.removedCount}줄</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-slate-500">동일 {activeDiff.report.unchangedCount}줄</span>
                </div>
              </div>

              <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-[11px] font-mono text-slate-600">
                <div className="px-3 py-1.5 border-r border-slate-200 truncate">{activeDiff.leftTitle}</div>
                <div className="px-3 py-1.5 truncate">{activeDiff.rightTitle}</div>
              </div>

              <div className="overflow-auto flex-1 max-h-[505px] font-mono text-[11px] leading-5">
                {activeDiff.report.sideBySide.map((row, idx) => (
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
                      <span className="w-9 px-1.5 text-right select-none text-slate-400 tabular-nums shrink-0 border-r border-slate-100">
                        {row.leftLineNumber ?? ''}
                      </span>
                      <span className="w-4 text-center select-none shrink-0 font-semibold text-red-700">
                        {row.leftKind === 'remove' ? '-' : ' '}
                      </span>
                      <span className="px-1.5 whitespace-pre overflow-x-auto">{row.leftText}</span>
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
                      <span className="w-9 px-1.5 text-right select-none text-slate-400 tabular-nums shrink-0 border-r border-slate-100">
                        {row.rightLineNumber ?? ''}
                      </span>
                      <span className="w-4 text-center select-none shrink-0 font-semibold text-emerald-700">
                        {row.rightKind === 'add' ? '+' : ' '}
                      </span>
                      <span className="px-1.5 whitespace-pre overflow-x-auto">{row.rightText}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : previewMode === 'bindings' ? (
            <div className="flex-1 flex flex-col">
              <div className="px-4 py-2 border-b border-slate-200 bg-white flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono text-slate-800">examples/notes-app/ui/bindings.gen.ts</span>
                <span>tauri-specta 호환 강타입 TypeScript RPC 래퍼</span>
              </div>
              <pre className="p-4 text-xs leading-5 font-mono text-slate-100 bg-slate-950 overflow-auto flex-1 max-h-[540px]">
                {migration.generatedBindingsTs}
              </pre>
            </div>
          ) : previewMode === 'frontend' ? (
            <div className="flex-1 flex flex-col">
              {migration.frontendCodemods.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">
                  왼쪽 프런트엔드 입력란에 <span className="font-mono">@tauri-apps/api</span> 또는{' '}
                  <span className="font-mono">@tauri-apps/plugin-*</span> 코드를 입력하거나 폴더/.zip을 업로드하세요.
                </div>
              ) : (
                <>
                  <div className="px-4 py-2.5 border-b border-slate-200 bg-white text-xs text-slate-600 space-y-1">
                    {migration.frontendCodemods.map((cm) => (
                      <div key={cm.filePath} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900">{cm.filePath}</span>
                        <span className="text-emerald-800 font-medium tabular-nums">
                          {cm.replacements}건 자동 치환 ({cm.changes.join(' · ') || '변경 없음'})
                        </span>
                      </div>
                    ))}
                  </div>
                  <pre className="p-4 text-xs leading-5 font-mono text-slate-100 bg-slate-950 overflow-auto flex-1 max-h-[500px]">
                    {migration.frontendCodemods.map((cm) => `// ${cm.filePath}\n${cm.updatedCode}`).join('\n\n')}
                  </pre>
                </>
              )}
            </div>
          ) : (
            <div className="p-4 space-y-4 overflow-auto flex-1 max-h-[560px]">
              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2">
                  제거된 Tauri 런타임 DI → 추론된 Blood 컴파일 타임 이펙트 · fails 에러
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2.5 px-3">커맨드</th>
                        <th className="py-2.5 px-3">제거된 DI</th>
                        <th className="py-2.5 px-3">Blood needs / fails</th>
                        <th className="py-2.5 px-3">ACL 권한</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {migration.commands.map((cmd) => (
                        <tr key={cmd.name} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                            {cmd.name}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-500">
                            {cmd.strippedInjectedParams.length > 0
                              ? cmd.strippedInjectedParams.join(', ')
                              : '없음'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-red-800">
                            {cmd.inferredEffects.join(', ')}
                            {cmd.isFallible ? ` · fails { ${cmd.errorType} }` : ''}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-emerald-800">
                            {cmd.permission}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
                <div className="font-semibold text-slate-900">매니페스트 및 Cargo.toml 변환 내역</div>
                {migration.configChanges.map((note) => (
                  <div key={note} className="flex items-center gap-1.5 text-slate-700">
                    <ArrowRight className="w-3 h-3 text-red-700 shrink-0" aria-hidden="true" />
                    <span>{note}</span>
                  </div>
                ))}
                {migration.detectedCargoPlugins.length > 0 && (
                  <div className="pt-1 font-mono text-slate-600">
                    감지된 크레이트: {migration.detectedCargoPlugins.join(', ')}
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-900 mb-1.5">변환된 vein.conf.json</div>
                <pre className="p-3 text-xs leading-5 font-mono text-slate-100 bg-slate-950 rounded-lg overflow-auto max-h-56">
                  {migration.veinConfJson}
                </pre>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
