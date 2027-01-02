import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  KeyRound,
  Layers,
  Package,
  Play,
  Plus,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  applyAclSchemasToWorkspace,
  generateAclPermissionSchemas,
} from '../engine/aclSchemaGenerator';
import {
  AGENT_SKILL_TARGETS,
  AgentSkillTarget,
  applyAgentSkillToWorkspace,
  auditAgentSkillReadiness,
  generateAgentSkillBundle,
} from '../engine/agentSkillGenerator';
import { AnalysisReport } from '../engine/bloodAnalyzer';
import {
  applyReleaseArtifactsToWorkspace,
  generateReleaseArtifacts,
} from '../engine/releaseBundler';
import { auditVeinSecurity } from '../engine/securityAuditor';
import {
  applySigningConfigToWorkspace,
  createDefaultSigningConfig,
  generateMinisignKeypair,
  MinisignKeypair,
  SigningAndNotarizationConfig,
} from '../engine/signingToolkit';
import {
  applyStarterTemplate,
  StarterTemplateId,
  VEIN_STARTER_TEMPLATES,
} from '../engine/starterTemplates';
import {
  applyMigrationToWorkspace,
  migrateTauriProject,
  TAURI_MIGRATION_PRESETS,
} from '../engine/tauriMigrator';
import { syncWorkspaceBindings } from '../engine/tsBindingsGenerator';
import {
  BuildArtifactResult,
  runBloodTestSuite,
  simulateVeinBuild,
  TestCaseResult,
} from '../engine/veinRuntime';
import { scaffoldBloodCommand, scaffoldBloodPlugin } from '../engine/veinScaffold';
import { buildZipArchive } from '../engine/zipBuilder';

interface CliTestViewProps {
  fileContents: Record<string, string>;
  defaultFiles: Record<string, string>;
  report: AnalysisReport;
  onDownloadZip: () => void;
  onApplyScaffoldFiles: (nextFiles: Record<string, string>) => void;
  onOpenWorkspaceFile: (path: string) => void;
}

type ToolPanelMode = 'bundle' | 'packaging' | 'signing' | 'templates' | 'skill';

const TARGETS = [
  { id: 'aarch64-apple-macos', label: 'macOS (Apple Silicon)', sub: 'native · .app / .dmg' },
  { id: 'x86_64-pc-windows-msvc', label: 'Windows (MSVC 네이티브)', sub: 'native · .msi / NSIS' },
  { id: 'x86_64-pc-windows-msvc-xwin', label: 'Windows (xwin 크로스)', sub: 'Linux/macOS -> NSIS' },
  { id: 'x86_64-unknown-linux-gnu', label: 'Linux (x64 WebKitGTK)', sub: 'native · AppImage / .deb' },
  { id: 'aarch64-apple-ios', label: 'iOS (WKWebView 모바일)', sub: 'Xcode · .ipa' },
  { id: 'aarch64-linux-android', label: 'Android (NDK 크로스)', sub: 'NDK · .aab / .apk' },
];

export function CliTestView({
  fileContents,
  defaultFiles,
  report,
  onDownloadZip,
  onApplyScaffoldFiles,
  onOpenWorkspaceFile,
}: CliTestViewProps) {
  const [panelMode, setPanelMode] = useState<ToolPanelMode>('bundle');
  const [target, setTarget] = useState<string>('aarch64-apple-macos');
  const [testResults, setTestResults] = useState<TestCaseResult[]>(() =>
    runBloodTestSuite(fileContents),
  );
  const [buildResult, setBuildResult] = useState<BuildArtifactResult | null>(null);

  // Scaffolding state
  const [scaffoldKind, setScaffoldKind] = useState<'command' | 'plugin'>('command');
  const [scaffoldName, setScaffoldName] = useState<string>('export_markdown_pdf');
  const [scaffoldPermission, setScaffoldPermission] = useState<string>('app:allow-export-pdf');
  const [scaffoldUseFs, setScaffoldUseFs] = useState<boolean>(true);
  const [scaffoldUseEvent, setScaffoldUseEvent] = useState<boolean>(true);
  const [lastScaffold, setLastScaffold] = useState<{
    ok: boolean;
    message: string;
    targetPath?: string;
  } | null>(null);

  // Code Signing & Notarization state
  const [signingConfig, setSigningConfig] = useState<SigningAndNotarizationConfig>(() =>
    createDefaultSigningConfig(report.appConfig),
  );
  const [keyComment, setKeyComment] = useState<string>('vein v0.2.0 release key');
  const [keyPassphrase, setKeyPassphrase] = useState<string>('');
  const [generatedKeypair, setGeneratedKeypair] = useState<MinisignKeypair | null>(null);
  const [signingAppliedMsg, setSigningAppliedMsg] = useState<string | null>(null);

  // Release Packaging, Mobile Native Gen & ACL Schema Auto-Generator state
  const [releaseBaseUrl, setReleaseBaseUrl] = useState<string>(
    'https://releases.vein.blood-lang.org/vein-notes/v0.2.0',
  );
  const [releaseNotes, setReleaseNotes] = useState<string>(
    'Vein Notes v0.2.0 — Tauri v2 Full Parity · 40 C ABI Native Bridges · FIDO2 Passkey',
  );
  const [selectedArtifactPath, setSelectedArtifactPath] = useState<string>('releases/latest.json');
  const [packagingFeedback, setPackagingFeedback] = useState<string | null>(null);

  const previewReleaseBundle = useMemo(
    () =>
      generateReleaseArtifacts(fileContents, {
        baseDownloadUrl: releaseBaseUrl,
        releaseNotes,
      }),
    [fileContents, releaseBaseUrl, releaseNotes],
  );
  const previewAclSchemas = useMemo(
    () => generateAclPermissionSchemas(fileContents),
    [fileContents],
  );

  // Starter Templates (create-vein-app) state
  const [starterProjectName, setStarterProjectName] = useState<string>('vein-vault-notes');
  const [starterIdentifier, setStarterIdentifier] = useState<string>('dev.blood.vein.notes');
  const [appliedTemplateMsg, setAppliedTemplateMsg] = useState<string | null>(null);

  // AI Coding Agent Skill (anomalyco/blood skills/blood/SKILL.md + skills/vein/SKILL.md) state
  const [agentTarget, setAgentTarget] = useState<AgentSkillTarget>('opencode');
  const [selectedSkillPreviewPath, setSelectedSkillPreviewPath] =
    useState<string>('skills/vein/SKILL.md');
  const [skillFeedback, setSkillFeedback] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);

  const previewSkillBundle = useMemo(
    () =>
      generateAgentSkillBundle(fileContents, report, {
        target: agentTarget,
        includeLiveCommands: true,
      }),
    [fileContents, report, agentTarget],
  );
  const skillDoctor = useMemo(
    () => auditAgentSkillReadiness(fileContents, report),
    [fileContents, report],
  );

  const [terminalLines, setTerminalLines] = useState<string[]>([
    'Vein CLI v0.2.0 (Blood Toolchain · Agent Skills · Packaging/Updater · ACL Schemas · Signer 준비 완료)',
    '사용 가능한 명령: blood check, blood test, vein skill <sync|doctor|install>, vein package, vein permissions, vein bindings, vein signer generate, vein init <template>, vein audit, vein migrate, vein add, vein build, clear',
  ]);
  const [cmdInput, setCmdInput] = useState('');
  const terminalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTestResults(runBloodTestSuite(fileContents));
  }, [fileContents]);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalLines]);

  const appendLogs = (lines: string[]) => {
    setTerminalLines((prev) => [...prev, ...lines].slice(-90));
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

  const handleSyncBindings = () => {
    const synced = syncWorkspaceBindings(fileContents);
    onApplyScaffoldFiles(synced);
    appendLogs([
      '$ vein bindings --out examples/notes-app/ui/bindings.gen.ts',
      `  + @command ${report.commands.length}개 · struct ${report.structs.length}개 · enum ${report.enums.length}개 분석 완료`,
      'OK: 강타입 TypeScript 바인딩(examples/notes-app/ui/bindings.gen.ts)이 갱신되었습니다.',
    ]);
  };

  const handleGenerateKeypair = () => {
    const kp = generateMinisignKeypair(keyComment, keyPassphrase);
    setGeneratedKeypair(kp);
    setSigningConfig((prev) => ({ ...prev, updaterPubkey: kp.publicKeyBase64 }));
    setSigningAppliedMsg(null);
    appendLogs([
      `$ vein signer generate --comment "${kp.comment}"`,
      `  + Key ID: ${kp.keyIdHex} (Minisign Ed25519)`,
      `  + Public Key (Base64): ${kp.publicKeyBase64.slice(0, 44)}...`,
      'OK: 새 업데이터 서명 키쌍이 생성되었습니다. [워크스페이스 및 CI에 적용]을 눌러 반영하세요.',
    ]);
  };

  const handleApplySigningConfig = () => {
    const { nextFiles, logs } = applySigningConfigToWorkspace(fileContents, signingConfig);
    onApplyScaffoldFiles(nextFiles);
    setSigningAppliedMsg(
      'vein.conf.json, native/macos/entitlements.plist, .github/workflows/release.yml에 서명·공증 설정을 반영했습니다.',
    );
    appendLogs(logs);
  };

  const handleApplyStarter = (templateId: StarterTemplateId) => {
    const { nextFiles, template, logs } = applyStarterTemplate(
      defaultFiles,
      templateId,
      starterProjectName,
      starterIdentifier,
    );
    onApplyScaffoldFiles(nextFiles);
    setAppliedTemplateMsg(
      `'${template.title}' 템플릿과 bindings.gen.ts가 현재 워크스페이스에 적용되었습니다.`,
    );
    appendLogs(logs);
  };

  const handleApplyReleasePackaging = () => {
    const nextFiles = applyReleaseArtifactsToWorkspace(fileContents, previewReleaseBundle);
    onApplyScaffoldFiles(nextFiles);
    setPackagingFeedback(
      `releases/latest.json 업데이터 피드, DMG/NSIS/WiX 인스톨러 및 iOS XcodeGen·Android Gradle 매니페스트(${previewReleaseBundle.files.length}개 파일)를 워크스페이스에 생성했습니다.`,
    );
    appendLogs(previewReleaseBundle.logs);
  };

  const handleApplyAclSchemas = () => {
    const nextFiles = applyAclSchemasToWorkspace(fileContents, previewAclSchemas);
    onApplyScaffoldFiles(nextFiles);
    setSelectedArtifactPath(previewAclSchemas.permissionsTomlPath);
    setPackagingFeedback(
      `${previewAclSchemas.permissionsTomlPath}(${previewAclSchemas.entries.length}개 allow/deny 규칙) 및 ${previewAclSchemas.capabilityJsonSchemaPath} 스키마를 워크스페이스에 생성했습니다.`,
    );
    appendLogs(previewAclSchemas.logs);
  };

  const handleDownloadStarterZip = (templateId: StarterTemplateId) => {
    const { nextFiles, template } = applyStarterTemplate(
      defaultFiles,
      templateId,
      starterProjectName,
      starterIdentifier,
    );
    const bytes = buildZipArchive(nextFiles);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${template.defaultProjectName}-v0.2.0.zip`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSyncAgentSkill = (overrideTarget?: AgentSkillTarget) => {
    const targetToUse = overrideTarget ?? agentTarget;
    if (overrideTarget) setAgentTarget(overrideTarget);
    const { nextFiles, bundle } = applyAgentSkillToWorkspace(fileContents, report, {
      target: targetToUse,
      includeLiveCommands: true,
    });
    onApplyScaffoldFiles(nextFiles);
    const descriptor =
      AGENT_SKILL_TARGETS.find((t) => t.id === targetToUse) ?? AGENT_SKILL_TARGETS[0];
    setSelectedSkillPreviewPath(descriptor.primaryPath);
    setSkillFeedback(
      `${descriptor.label} 스킬(${descriptor.primaryPath}, ${descriptor.secondaryPath})과 활성 @command ${bundle.syncedCommandCount}개 명세를 워크스페이스에 동기화했습니다.`,
    );
    appendLogs(bundle.logs);
  };

  const handleRunSkillDoctor = () => {
    const doc = auditAgentSkillReadiness(fileContents, report);
    appendLogs([
      '$ vein skill doctor',
      ...doc.checks.map(
        (c) => `  ${c.passed ? 'PASS' : 'WARN'} [${c.id}] ${c.title} — ${c.detail}`,
      ),
      `결과: ${doc.passCount}/${doc.totalCount} 에이전트 스킬 검증 항목 통과 (SKILL.md ${doc.skillLineCount}줄)`,
    ]);
  };

  const handleDownloadSkillZip = () => {
    const bytes = buildZipArchive(previewSkillBundle.generatedFiles);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `vein-agent-skill-${agentTarget}.zip`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyOnboardingPrompt = async () => {
    try {
      await navigator.clipboard.writeText(previewSkillBundle.onboardingPrompt);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Clipboard API restricted in some iframe contexts
    }
  };

  const handleRunScaffold = (
    kind: 'command' | 'plugin',
    name: string,
    permission?: string,
    effects?: string[],
  ) => {
    const res =
      kind === 'plugin'
        ? scaffoldBloodPlugin(fileContents, { name })
        : scaffoldBloodCommand(fileContents, { name, permission, effects });

    appendLogs(res.logs);
    if (res.ok) {
      onApplyScaffoldFiles(res.nextFiles);
      setTestResults(runBloodTestSuite(res.nextFiles));
      setLastScaffold({
        ok: true,
        message:
          kind === 'plugin'
            ? `플러그인 모듈 ${res.targetPath} 및 TS 바인딩 갱신 완료`
            : `@command ${res.name}, ACL 권한(${res.permission || '공개'}) 및 bindings.gen.ts 갱신 완료`,
        targetPath: res.targetPath,
      });
    } else {
      setLastScaffold({
        ok: false,
        message: res.error ?? '스캐폴딩 생성에 실패했습니다.',
      });
    }
  };

  const handleScaffoldSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const effects: string[] = [];
    if (scaffoldUseFs) effects.push('std.sys.Fs');
    if (scaffoldUseEvent) effects.push('vein.event.EventBus');
    if (effects.length === 0) effects.push('vein.app.AppHandle');
    handleRunScaffold(
      scaffoldKind,
      scaffoldName,
      scaffoldKind === 'command' ? scaffoldPermission : undefined,
      effects,
    );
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
    if (raw.startsWith('vein bindings') || raw === 'bindings') {
      handleSyncBindings();
      return;
    }
    if (raw.startsWith('vein signer')) {
      setPanelMode('signing');
      handleGenerateKeypair();
      return;
    }
    if (raw.startsWith('vein init')) {
      setPanelMode('templates');
      const tokens = raw.split(/\s+/);
      const matched = VEIN_STARTER_TEMPLATES.find((t) => tokens.includes(t.id));
      handleApplyStarter(matched?.id ?? 'local-first-vault-sql');
      return;
    }
    if (raw.startsWith('vein add ')) {
      const tokens = raw.split(/\s+/);
      const kind = tokens[2] === 'plugin' ? 'plugin' : 'command';
      const name = tokens[3] ?? '';
      const perm = tokens[4];
      handleRunScaffold(kind, name, perm, ['std.sys.Fs', 'vein.event.EventBus']);
      return;
    }
    if (raw.startsWith('vein build') || raw === 'build') {
      const tokens = raw.split(/\s+/);
      const hasXwin = tokens.includes('xwin') || tokens.includes('--runner=xwin');
      const matchedTarget = tokens.find((tok) => TARGETS.some((t) => t.id === tok));
      if (hasXwin && (!matchedTarget || matchedTarget === 'x86_64-pc-windows-msvc')) {
        handleRunBuild('x86_64-pc-windows-msvc-xwin');
      } else {
        handleRunBuild(matchedTarget);
      }
      return;
    }
    if (raw.startsWith('vein audit') || raw === 'audit') {
      const audit = auditVeinSecurity(fileContents, report);
      appendLogs([
        `$ ${raw}`,
        ...audit.findings.map(
          (f) =>
            `  ${f.status === 'pass' ? 'PASS' : f.status === 'warn' ? 'WARN' : 'FAIL'} [${f.id}] ${f.title} (${f.filePath})`,
        ),
        `OK: 보안 감사 완료 — 통과 ${audit.passCount}/${audit.findings.length} (주의 ${audit.warnCount}, 위험 ${audit.failCount})`,
      ]);
      return;
    }
    if (raw.startsWith('vein migrate') || raw === 'migrate') {
      const preset = TAURI_MIGRATION_PRESETS[0];
      const migrated = migrateTauriProject({
        tauriConfJson: preset.tauriConfJson,
        rustSource: preset.rustSource,
      });
      if (migrated.ok) {
        const nextFiles = applyMigrationToWorkspace(fileContents, migrated);
        onApplyScaffoldFiles(nextFiles);
        appendLogs([
          `$ ${raw}`,
          `  변환 완료: ${migrated.bloodModulePath} (${migrated.commands.map((c) => c.name).join(', ')})`,
          'OK: Tauri v2 커맨드와 bindings.gen.ts가 Blood 워크스페이스에 병합되었습니다.',
        ]);
      }
      return;
    }
    if (
      raw.startsWith('vein package') ||
      raw.startsWith('vein ios init') ||
      raw.startsWith('vein android init')
    ) {
      setPanelMode('packaging');
      handleApplyReleasePackaging();
      return;
    }
    if (raw.startsWith('vein permissions') || raw === 'permissions') {
      setPanelMode('packaging');
      handleApplyAclSchemas();
      return;
    }
    if (raw.startsWith('vein skill')) {
      setPanelMode('skill');
      const tokens = raw.split(/\s+/);
      const sub = tokens[2] ?? 'sync';
      const targetArg = (tokens[3] as AgentSkillTarget | undefined) ?? agentTarget;
      const validTarget = AGENT_SKILL_TARGETS.some((t) => t.id === targetArg)
        ? targetArg
        : agentTarget;
      if (sub === 'doctor') {
        handleRunSkillDoctor();
      } else {
        handleSyncAgentSkill(validTarget);
      }
      return;
    }
    if (raw === 'vein info' || raw === 'info') {
      appendLogs([
        `$ ${raw}`,
        `Product: ${report.appConfig?.productName ?? 'Vein Notes'} (${report.appConfig?.version ?? '0.2.0'})`,
        `Modules: ${report.checkedFiles} .blood files · ${report.commands.length} @command · ${report.nativeAbiCoverage.verifiedSymbols}/${report.nativeAbiCoverage.totalSymbols} C ABI`,
      ]);
      return;
    }
    appendLogs([
      `$ ${raw}`,
      '알 수 없는 명령입니다. blood check, blood test, vein skill <sync|doctor|install>, vein package, vein permissions, vein bindings, vein signer generate, vein init, vein audit, vein add, vein build, clear 중 하나를 입력하세요.',
    ]);
  };

  const passCount = testResults.filter((t) => t.passed).length;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Blood 툴체인 CLI · 서명/공증 배포 · 스타터 템플릿
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            <span className="font-mono text-slate-800">blood test</span> 적합성 스위트, 6종 타깃 번들러, Ed25519 코드 서명·macOS 공증·Windows 서명 및{' '}
            <span className="font-mono text-slate-800">create-vein-app</span> 템플릿을 관리합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncBindings}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>TS 바인딩 재생성</span>
          </button>
          <button
            type="button"
            onClick={handleRunCheck}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>blood check</span>
          </button>
          <button
            type="button"
            onClick={handleRunTests}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
            <span className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap shrink-0">
              통과 {passCount} / {testResults.length}
            </span>
          </div>

          <ul className="divide-y divide-slate-100 max-h-[820px] overflow-y-auto">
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

        {/* Right: Segmented Release & DX Tooling + Interactive Terminal */}
        <div className="space-y-6">
          {/* Segmented Workflow Switcher */}
          <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setPanelMode('bundle')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                panelMode === 'bundle'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Package className="w-3.5 h-3.5" aria-hidden="true" />
              <span>번들 · 스캐폴딩</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelMode('packaging')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                panelMode === 'packaging'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>패키징 · 권한 스키마</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelMode('signing')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                panelMode === 'signing'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>앱 서명 · 공증</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelMode('templates')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                panelMode === 'templates'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>스타터 템플릿</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelMode('skill')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                panelMode === 'skill'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>에이전트 스킬</span>
            </button>
          </div>

          {panelMode === 'bundle' && (
            <>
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
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Package className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>릴리스 빌드</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1.5 bg-slate-100 rounded-lg">
                  {TARGETS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTarget(t.id)}
                      className={`text-left px-3 py-2 rounded-md transition-colors cursor-pointer ${
                        target === t.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{t.label}</div>
                      <div className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">{t.sub}</div>
                    </button>
                  ))}
                </div>

                {buildResult && (
                  <div className="border-t border-slate-200 pt-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          buildResult.ok ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {buildResult.ok ? '번들 빌드 성공' : '빌드 실패 (정적 검사 오류 확인)'}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {buildResult.targetTriple} · v{buildResult.version}
                      </span>
                    </div>

                    <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
                      <div className="font-mono text-slate-800">Runner: {buildResult.runner}</div>
                      <div className="text-slate-600">{buildResult.crossCompileNote}</div>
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

              {/* CLI Scaffolding Generator (vein add command / plugin) */}
              <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Blood 커맨드 · 플러그인 스캐폴딩 생성기 (vein add)
                    </h2>
                    <p className="text-xs text-slate-500">
                      새 <span className="font-mono">@command</span> 또는 <span className="font-mono">VeinPlugin</span> 생성 시{' '}
                      <span className="font-mono">bindings.gen.ts</span>까지 자동 동기화합니다.
                    </p>
                  </div>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setScaffoldKind('command');
                        setScaffoldName('export_markdown_pdf');
                        setScaffoldPermission('app:allow-export-pdf');
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                        scaffoldKind === 'command'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      @command
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setScaffoldKind('plugin');
                        setScaffoldName('sqlite_cache');
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                        scaffoldKind === 'plugin'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      VeinPlugin
                    </button>
                  </div>
                </div>

                <form onSubmit={handleScaffoldSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="scaffold-name" className="block text-[11px] font-medium text-slate-600 mb-1">
                        {scaffoldKind === 'command' ? '커맨드 이름 (snake_case)' : '플러그인 이름 (snake_case)'}
                      </label>
                      <input
                        id="scaffold-name"
                        type="text"
                        value={scaffoldName}
                        onChange={(e) => setScaffoldName(e.target.value)}
                        placeholder={scaffoldKind === 'command' ? 'export_markdown_pdf' : 'sqlite_cache'}
                        className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white"
                      />
                    </div>

                    {scaffoldKind === 'command' ? (
                      <div>
                        <label htmlFor="scaffold-perm" className="block text-[11px] font-medium text-slate-600 mb-1">
                          요구 권한 (capabilities/default.json 자동 등록)
                        </label>
                        <input
                          id="scaffold-perm"
                          type="text"
                          value={scaffoldPermission}
                          onChange={(e) => setScaffoldPermission(e.target.value)}
                          placeholder="app:allow-export-pdf"
                          className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-red-700 focus:bg-white"
                        />
                      </div>
                    ) : (
                      <div className="flex items-end">
                        <div className="w-full px-3 py-1.5 text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded-lg truncate">
                          packages/vein-plugins/src/{scaffoldName || 'custom'}.blood
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {scaffoldKind === 'command' ? (
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={scaffoldUseFs}
                            onChange={(e) => setScaffoldUseFs(e.target.checked)}
                            className="accent-red-700"
                          />
                          <span className="font-mono">std.sys.Fs</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={scaffoldUseEvent}
                            onChange={(e) => setScaffoldUseEvent(e.target.checked)}
                            className="accent-red-700"
                          />
                          <span className="font-mono">vein.event.EventBus</span>
                        </label>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Builder.plugin() 등록 + MemFs 단위 테스트 자동 포함
                      </span>
                    )}

                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{scaffoldKind === 'command' ? '커맨드 생성' : '플러그인 생성'}</span>
                    </button>
                  </div>
                </form>

                {lastScaffold && (
                  <div
                    className={`px-3 py-2 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2 ${
                      lastScaffold.ok
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-red-50 text-red-800 border border-red-200'
                    }`}
                  >
                    <span>{lastScaffold.message}</span>
                    {lastScaffold.ok && lastScaffold.targetPath && (
                      <button
                        type="button"
                        onClick={() => onOpenWorkspaceFile(lastScaffold.targetPath!)}
                        className="font-semibold underline whitespace-nowrap cursor-pointer"
                      >
                        생성된 코드 보기
                      </button>
                    )}
                  </div>
                )}
              </section>
            </>
          )}

          {panelMode === 'packaging' && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    설치 패키징 · 모바일 네이티브 생성기 · ACL 권한 스키마
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tauri v2 호환 <span className="font-mono">releases/latest.json</span> 업데이터 피드, DMG/NSIS/WiX, iOS XcodeGen·Android Gradle 및 커스텀 플러그인 ACL TOML/Schema를 생성합니다.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleApplyAclSchemas}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    ACL 스키마 생성 적용
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyReleasePackaging}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    배포 · 모바일 매니페스트 적용
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="release-base-url" className="block text-[11px] font-medium text-slate-600 mb-1">
                    Updater 다운로드 베이스 URL
                  </label>
                  <input
                    id="release-base-url"
                    type="text"
                    value={releaseBaseUrl}
                    onChange={(e) => setReleaseBaseUrl(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="release-notes-input" className="block text-[11px] font-medium text-slate-600 mb-1">
                    latest.json 릴리스 노트
                  </label>
                  <input
                    id="release-notes-input"
                    type="text"
                    value={releaseNotes}
                    onChange={(e) => setReleaseNotes(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {packagingFeedback && (
                <div className="px-3 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <span>{packagingFeedback}</span>
                  <button
                    type="button"
                    onClick={() => onOpenWorkspaceFile(selectedArtifactPath)}
                    className="font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    워크스페이스에서 열기
                  </button>
                </div>
              )}

              <div>
                <label htmlFor="artifact-preview-select" className="block text-[11px] font-medium text-slate-600 mb-1">
                  생성 매니페스트 미리보기 ({previewReleaseBundle.files.length + 2}개 파일)
                </label>
                <select
                  id="artifact-preview-select"
                  value={selectedArtifactPath}
                  onChange={(e) => setSelectedArtifactPath(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {previewReleaseBundle.files.map((item) => (
                    <option key={item.path} value={item.path}>
                      {item.path} — {item.label}
                    </option>
                  ))}
                  <option value={previewAclSchemas.permissionsTomlPath}>
                    {previewAclSchemas.permissionsTomlPath} — 자동 생성 ACL allow/deny TOML ({previewAclSchemas.entries.length}개 규칙)
                  </option>
                  <option value={previewAclSchemas.capabilityJsonSchemaPath}>
                    {previewAclSchemas.capabilityJsonSchemaPath} — capabilities JSON Schema ({previewAclSchemas.allPermissionIdentifiers.length}개 권한 ID)
                  </option>
                </select>
              </div>

              <pre className="p-3 text-[11px] leading-5 font-mono text-slate-100 bg-slate-950 rounded-lg overflow-auto max-h-72">
                {selectedArtifactPath === previewAclSchemas.permissionsTomlPath
                  ? previewAclSchemas.permissionsToml
                  : selectedArtifactPath === previewAclSchemas.capabilityJsonSchemaPath
                    ? previewAclSchemas.capabilityJsonSchema
                    : (previewReleaseBundle.files.find((f) => f.path === selectedArtifactPath)?.content ??
                      previewReleaseBundle.latestJson)}
              </pre>
            </section>
          )}

          {panelMode === 'signing' && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    앱 서명 키 생성 · macOS 공증 · Windows 서명 설정
                  </h2>
                  <p className="text-xs text-slate-500">
                    Minisign Ed25519 업데이터 키쌍을 생성하고 Apple Notary 및 Windows Authenticode / Azure 서명 파이프라인을 구성합니다.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleApplySigningConfig}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>워크스페이스 및 CI에 적용</span>
                </button>
              </div>

              {/* Step 1: Minisign Keygen */}
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    01. Minisign Ed25519 업데이터 서명 키 생성기 (vein signer generate)
                  </span>
                  <button
                    type="button"
                    onClick={handleGenerateKeypair}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>새 Ed25519 서명 키쌍 생성</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="signer-comment" className="block text-[11px] font-medium text-slate-600 mb-1">
                      키 주석 (untrusted comment)
                    </label>
                    <input
                      id="signer-comment"
                      type="text"
                      value={keyComment}
                      onChange={(e) => setKeyComment(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="signer-pass" className="block text-[11px] font-medium text-slate-600 mb-1">
                      비밀키 암호 (선택 사항)
                    </label>
                    <input
                      id="signer-pass"
                      type="password"
                      value={keyPassphrase}
                      onChange={(e) => setKeyPassphrase(e.target.value)}
                      placeholder="CI VEIN_SIGNING_PRIVATE_KEY_PASSWORD"
                      className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="updater-pubkey" className="block text-[11px] font-medium text-slate-600 mb-1">
                    plugins.updater.pubkey (Base64 공개키)
                  </label>
                  <input
                    id="updater-pubkey"
                    type="text"
                    value={signingConfig.updaterPubkey}
                    onChange={(e) =>
                      setSigningConfig((prev) => ({ ...prev, updaterPubkey: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>

                {generatedKeypair && (
                  <pre className="p-2.5 text-[11px] leading-4 font-mono text-slate-100 bg-slate-950 rounded-lg overflow-x-auto">
                    {generatedKeypair.githubActionsEnvSnippet}
                  </pre>
                )}
              </div>

              {/* Step 2: macOS Signing & Apple Notary */}
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="text-xs font-semibold text-slate-900">
                  02. macOS Hardened Runtime · Apple Notary (notarytool)
                </div>
                <div>
                  <label htmlFor="mac-identity" className="block text-[11px] font-medium text-slate-600 mb-1">
                    bundle.macOS.signingIdentity
                  </label>
                  <input
                    id="mac-identity"
                    type="text"
                    value={signingConfig.macSigningIdentity}
                    onChange={(e) =>
                      setSigningConfig((prev) => ({ ...prev, macSigningIdentity: e.target.value }))
                    }
                    className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="mac-apple-id" className="block text-[11px] font-medium text-slate-600 mb-1">
                      Apple ID (공증 제출 계정)
                    </label>
                    <input
                      id="mac-apple-id"
                      type="text"
                      value={signingConfig.macAppleId}
                      onChange={(e) =>
                        setSigningConfig((prev) => ({ ...prev, macAppleId: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="mac-team-id" className="block text-[11px] font-medium text-slate-600 mb-1">
                      Apple Team ID
                    </label>
                    <input
                      id="mac-team-id"
                      type="text"
                      value={signingConfig.macTeamId}
                      onChange={(e) =>
                        setSigningConfig((prev) => ({ ...prev, macTeamId: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={signingConfig.macHardenedRuntime}
                      onChange={(e) =>
                        setSigningConfig((prev) => ({
                          ...prev,
                          macHardenedRuntime: e.target.checked,
                        }))
                      }
                      className="accent-red-700"
                    />
                    <span>Hardened Runtime</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={signingConfig.macAllowJit}
                      onChange={(e) =>
                        setSigningConfig((prev) => ({ ...prev, macAllowJit: e.target.checked }))
                      }
                      className="accent-red-700"
                    />
                    <span>WKWebView JIT</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={signingConfig.macAllowLocation}
                      onChange={(e) =>
                        setSigningConfig((prev) => ({
                          ...prev,
                          macAllowLocation: e.target.checked,
                        }))
                      }
                      className="accent-red-700"
                    />
                    <span>CoreLocation 권한</span>
                  </label>
                </div>
              </div>

              {/* Step 3: Windows Signing */}
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    03. Windows 코드 서명 (NSIS / MSI)
                  </span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() =>
                        setSigningConfig((prev) => ({
                          ...prev,
                          winSigningMode: 'authenticode-pfx',
                        }))
                      }
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                        signingConfig.winSigningMode === 'authenticode-pfx'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Authenticode (.pfx)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSigningConfig((prev) => ({
                          ...prev,
                          winSigningMode: 'azure-trusted-signing',
                        }))
                      }
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                        signingConfig.winSigningMode === 'azure-trusted-signing'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Azure Trusted Signing
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="win-thumbprint" className="block text-[11px] font-medium text-slate-600 mb-1">
                      {signingConfig.winSigningMode === 'azure-trusted-signing'
                        ? 'Azure Signing Endpoint'
                        : 'Certificate SHA1 Thumbprint'}
                    </label>
                    <input
                      id="win-thumbprint"
                      type="text"
                      value={signingConfig.winThumbprintOrEndpoint}
                      onChange={(e) =>
                        setSigningConfig((prev) => ({
                          ...prev,
                          winThumbprintOrEndpoint: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="win-timestamp" className="block text-[11px] font-medium text-slate-600 mb-1">
                      RFC3161 Timestamp Server URL
                    </label>
                    <input
                      id="win-timestamp"
                      type="text"
                      value={signingConfig.winTimestampUrl}
                      onChange={(e) =>
                        setSigningConfig((prev) => ({ ...prev, winTimestampUrl: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {signingAppliedMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-1.5">
                  <div>{signingAppliedMsg}</div>
                  <div className="flex flex-wrap items-center gap-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => onOpenWorkspaceFile('vein.conf.json')}
                      className="underline cursor-pointer"
                    >
                      vein.conf.json 보기
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenWorkspaceFile('native/macos/entitlements.plist')}
                      className="underline cursor-pointer"
                    >
                      entitlements.plist 보기
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenWorkspaceFile('.github/workflows/release.yml')}
                      className="underline cursor-pointer"
                    >
                      release.yml 보기
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {panelMode === 'templates' && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  프로젝트 스타터 템플릿 (create-vein-app · vein init)
                </h2>
                <p className="text-xs text-slate-500">
                  목적에 맞는 Blood + Vein 아키텍처 템플릿을 선택해 워크스페이스에 즉시 적용하거나 독립 실행형 ZIP으로 내려받습니다.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="starter-proj-name" className="block text-[11px] font-medium text-slate-600 mb-1">
                    프로젝트 이름 (productName)
                  </label>
                  <input
                    id="starter-proj-name"
                    type="text"
                    value={starterProjectName}
                    onChange={(e) => setStarterProjectName(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="starter-identifier" className="block text-[11px] font-medium text-slate-600 mb-1">
                    번들 식별자 (reverse-DNS identifier)
                  </label>
                  <input
                    id="starter-identifier"
                    type="text"
                    value={starterIdentifier}
                    onChange={(e) => setStarterIdentifier(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {appliedTemplateMsg && (
                <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <span>{appliedTemplateMsg}</span>
                  <button
                    type="button"
                    onClick={() => onOpenWorkspaceFile('examples/notes-app/src/main.blood')}
                    className="font-semibold underline whitespace-nowrap cursor-pointer"
                  >
                    main.blood 열기
                  </button>
                </div>
              )}

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {VEIN_STARTER_TEMPLATES.map((tpl) => (
                  <div key={tpl.id} className="p-3.5 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">{tpl.title}</div>
                        <div className="text-xs text-slate-600">{tpl.targetAudience}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownloadStarterZip(tpl.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Download className="w-3 h-3" aria-hidden="true" />
                          <span>.zip</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplyStarter(tpl.id)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          워크스페이스 적용
                        </button>
                      </div>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {tpl.includedPlugins.join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {panelMode === 'skill' && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    AI 코딩 에이전트 스킬 패키지 (anomalyco/blood 연동 · vein skill)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    원본 <span className="font-mono text-slate-700">anomalyco/blood</span>의{' '}
                    <span className="font-mono text-slate-700">skills/blood/SKILL.md</span>와 짝을 이루는 Vein 프레임워크 스킬 및 현재 워크스페이스{' '}
                    <span className="font-mono text-slate-700">@command</span> 스냅샷을 동기화합니다.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleRunSkillDoctor}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    스킬 진단
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSkillZip}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3 h-3" aria-hidden="true" />
                    <span>스킬 ZIP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSyncAgentSkill()}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    워크스페이스 스킬 동기화
                  </button>
                </div>
              </div>

              {/* Target Agent Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {AGENT_SKILL_TARGETS.map((item) => {
                  const active = agentTarget === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setAgentTarget(item.id);
                        setSelectedSkillPreviewPath(item.primaryPath);
                      }}
                      className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'border-red-700 bg-red-50/50'
                          : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                      <div className="mt-0.5 text-[11px] text-slate-600">{item.subtitle}</div>
                    </button>
                  );
                })}
              </div>

              {/* Ready-to-paste Agent Onboarding Prompt */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    에이전트 온보딩 프롬프트 (Blood 언어 스킬 + Vein 프레임워크 스킬 동시 로드)
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyOnboardingPrompt}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>{copiedPrompt ? '복사됨' : '프롬프트 복사'}</span>
                  </button>
                </div>
                <p className="text-xs font-mono text-slate-800 break-words leading-relaxed">
                  {previewSkillBundle.onboardingPrompt}
                </p>
                <pre className="p-2.5 bg-slate-900 text-slate-100 rounded text-[11px] font-mono overflow-x-auto leading-relaxed">
                  {previewSkillBundle.installShellSnippet}
                </pre>
              </div>

              {skillFeedback && (
                <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <span>{skillFeedback}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenWorkspaceFile(
                        fileContents[selectedSkillPreviewPath]
                          ? selectedSkillPreviewPath
                          : 'skills/vein/SKILL.md',
                      )
                    }
                    className="font-semibold underline whitespace-nowrap cursor-pointer"
                  >
                    워크스페이스에서 열기
                  </button>
                </div>
              )}

              {/* Skill Doctor Checks */}
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                <div className="px-3 py-2 bg-slate-50 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    에이전트 스킬 품질 진단 (anomalyco/blood 규격)
                  </span>
                  <span className="font-mono tabular-nums text-slate-600">
                    통과 {skillDoctor.passCount} / {skillDoctor.totalCount} · {skillDoctor.skillLineCount}줄
                  </span>
                </div>
                {skillDoctor.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className="px-3 py-2 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {chk.passed ? (
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      ) : (
                        <ShieldCheck
                          className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900">{chk.title}</div>
                        <div className="text-[11px] text-slate-500">{chk.detail}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenWorkspaceFile(chk.filePath)}
                      className="text-[11px] font-mono text-slate-600 hover:text-red-700 underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {chk.filePath}
                    </button>
                  </div>
                ))}
              </div>

              {/* Generated Skill File Preview */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="skill-preview-select" className="sr-only">
                    미리볼 스킬 파일 선택
                  </label>
                  <select
                    id="skill-preview-select"
                    value={
                      previewSkillBundle.generatedFiles[selectedSkillPreviewPath]
                        ? selectedSkillPreviewPath
                        : 'skills/vein/SKILL.md'
                    }
                    onChange={(e) => setSelectedSkillPreviewPath(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded"
                  >
                    {Object.keys(previewSkillBundle.generatedFiles).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  {fileContents[selectedSkillPreviewPath] && (
                    <button
                      type="button"
                      onClick={() => onOpenWorkspaceFile(selectedSkillPreviewPath)}
                      className="text-xs font-medium text-red-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      워크스페이스 편집기에서 열기
                    </button>
                  )}
                </div>
                <pre className="p-3 max-h-60 overflow-auto text-[11px] font-mono text-slate-800 bg-white leading-relaxed whitespace-pre-wrap">
                  {previewSkillBundle.generatedFiles[selectedSkillPreviewPath] ??
                    previewSkillBundle.generatedFiles['skills/vein/SKILL.md']}
                </pre>
              </div>
            </section>
          )}

          {/* Interactive CLI Console */}
          <section className="bg-slate-950 text-slate-100 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-2 font-mono text-slate-300">
                <Terminal className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>vein-cli v0.2.0</span>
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
              className="p-4 h-56 overflow-y-auto font-mono text-xs leading-5 space-y-1"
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
                placeholder="blood test, vein package, vein permissions, vein bindings..."
                className="flex-1 bg-transparent text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
