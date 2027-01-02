import type { AnalysisReport } from './bloodAnalyzer';
import {
  VEIN_AGENTS_MD_CONTENT,
  VEIN_REF_COMMANDS_IPC_ACL,
  VEIN_REF_PLUGINS_AND_FFI,
  VEIN_REF_TAURI_MIGRATION_RELEASE,
  VEIN_SKILL_MD_CONTENT,
} from '../framework/agentSkillFiles';

export type AgentSkillTarget = 'opencode' | 'claude' | 'codex' | 'cursor';

export interface AgentTargetDescriptor {
  id: AgentSkillTarget;
  label: string;
  subtitle: string;
  primaryPath: string;
  secondaryPath: string;
}

export const AGENT_SKILL_TARGETS: AgentTargetDescriptor[] = [
  {
    id: 'opencode',
    label: 'OpenCode · Anomaly',
    subtitle: 'anomalyco/blood 표준 레이아웃 (skills/vein/SKILL.md + AGENTS.md)',
    primaryPath: 'skills/vein/SKILL.md',
    secondaryPath: 'AGENTS.md',
  },
  {
    id: 'claude',
    label: 'Claude Code',
    subtitle: 'Anthropic 프로젝트 스킬 (.claude/skills/vein/SKILL.md + CLAUDE.md)',
    primaryPath: '.claude/skills/vein/SKILL.md',
    secondaryPath: 'CLAUDE.md',
  },
  {
    id: 'codex',
    label: 'Codex CLI',
    subtitle: 'Codex 로컬 스킬 패키지 (.codex/skills/vein/SKILL.md + AGENTS.md)',
    primaryPath: '.codex/skills/vein/SKILL.md',
    secondaryPath: 'AGENTS.md',
  },
  {
    id: 'cursor',
    label: 'Cursor Rules',
    subtitle: '글롭 매칭 에이전트 규칙 (.cursor/rules/vein.mdc + skills/vein/SKILL.md)',
    primaryPath: '.cursor/rules/vein.mdc',
    secondaryPath: 'skills/vein/SKILL.md',
  },
];

export interface AgentSkillOptions {
  target: AgentSkillTarget;
  includeLiveCommands?: boolean;
}

export interface AgentSkillBundleResult {
  target: AgentSkillTarget;
  onboardingPrompt: string;
  installShellSnippet: string;
  generatedFiles: Record<string, string>;
  syncedCommandCount: number;
  logs: string[];
}

export interface AgentSkillDoctorCheck {
  id: string;
  title: string;
  passed: boolean;
  detail: string;
  filePath: string;
}

export interface AgentSkillDoctorReport {
  checks: AgentSkillDoctorCheck[];
  passCount: number;
  totalCount: number;
  allPassed: boolean;
  skillLineCount: number;
}

const SNAPSHOT_HEADING = '## 5. Live Workspace @command & ACL Snapshot';

function stripExistingSnapshot(markdown: string): string {
  const idx = markdown.indexOf(`\n${SNAPSHOT_HEADING}`);
  if (idx === -1) return markdown.trimEnd();
  return markdown.slice(0, idx).trimEnd();
}

function buildLiveWorkspaceSnapshot(
  files: Record<string, string>,
  report: AnalysisReport,
): { markdown: string; commandCount: number } {
  const productName = report.appConfig?.productName ?? 'Vein Notes';
  const identifier = report.appConfig?.identifier ?? 'org.blood-lang.vein.notes';
  const version = report.appConfig?.version ?? '0.2.0';
  const securityUse = report.appConfig?.app?.security?.pattern?.use ?? 'isolation';

  const appCommands = report.commands.filter((c) => c.filePath.startsWith('examples/'));
  const targetCommands = appCommands.length > 0 ? appCommands : report.commands.slice(0, 12);

  let fsAllow: string[] = [];
  let fsDeny: string[] = [];
  try {
    const rawCap = files['capabilities/default.json'];
    if (rawCap) {
      const parsed = JSON.parse(rawCap) as {
        scopes?: { fs?: { allow?: string[]; deny?: string[] } };
      };
      fsAllow = parsed.scopes?.fs?.allow ?? [];
      fsDeny = parsed.scopes?.fs?.deny ?? [];
    }
  } catch {
    // Keep empty arrays when capability JSON is invalid
  }

  const cmdRows =
    targetCommands.length > 0
      ? targetCommands
          .map((cmd) => {
            const wireParams = cmd.params
              .filter((p) => !p.type.startsWith('State<'))
              .map((p) => `${p.name}: ${p.type}`)
              .join(', ');
            const perm = cmd.permission || 'public';
            const needs = cmd.needsEffects.length > 0 ? cmd.needsEffects.join(', ') : 'pure';
            return `| \`${cmd.name}(${wireParams}) -> ${cmd.returnType}\` | \`${perm}\` | \`${needs}\` | \`${cmd.filePath}\` |`;
          })
          .join('\n')
      : '| *(no app @command registered)* | `-` | `-` | `-` |';

  const markdown = `

${SNAPSHOT_HEADING}

- **Product**: \`${productName}\` (\`${identifier}\` · v${version})
- **IPC Security Pattern**: \`${securityUse}\`
- **Desktop FS Allow Scope**: ${fsAllow.length > 0 ? fsAllow.map((s) => `\`${s}\``).join(', ') : '*(none)*'}
- **Desktop FS Deny Scope (highest precedence)**: ${fsDeny.length > 0 ? fsDeny.map((s) => `\`${s}\``).join(', ') : '*(none)*'}

| Active \`@command\` Signature | Required Capability | Typed Effects (\`needs\`) | Module |
|---|---|---|---|
${cmdRows}
`;

  return { markdown, commandCount: targetCommands.length };
}

function buildCursorRuleMdc(skillBody: string): string {
  const withoutFrontmatter = skillBody.replace(/^---[\s\S]*?---\s*/, '');
  return `---
description: Vein v0.2.0 framework & Blood language rules (Tauri v2 parity, @command IPC, typed effects, Capabilities ACL)
globs: ["**/*.blood", "vein.conf.json", "blood.toml", "capabilities/*.json", "native/**/*"]
alwaysApply: false
---

${withoutFrontmatter}`;
}

function buildClaudeMd(agentsMd: string): string {
  return `# CLAUDE.md — Blood Language + Vein v0.2.0 Agent Instructions

Always load \`.claude/skills/vein/SKILL.md\` (and upstream \`skills/blood/SKILL.md\` from \`https://github.com/anomalyco/blood\`) before editing \`.blood\` modules, \`vein.conf.json\`, or \`capabilities/*.json\`.

${agentsMd.replace(/^# AGENTS\.md[^\n]*\n+/, '')}`;
}

export function buildAgentOnboardingPrompt(target: AgentSkillTarget): string {
  switch (target) {
    case 'claude':
      return 'Set up Blood from https://github.com/anomalyco/blood (read skills/blood/SKILL.md) and read CLAUDE.md + .claude/skills/vein/SKILL.md in this repository before writing, migrating, or testing Vein code.';
    case 'codex':
      return 'Set up Blood from https://github.com/anomalyco/blood (read skills/blood/SKILL.md) and read AGENTS.md + .codex/skills/vein/SKILL.md in this repository before editing Vein Blood modules.';
    case 'cursor':
      return 'Set up Blood from https://github.com/anomalyco/blood (read skills/blood/SKILL.md) and apply .cursor/rules/vein.mdc + skills/vein/SKILL.md when working on .blood, vein.conf.json, or capabilities/*.json.';
    case 'opencode':
    default:
      return 'Set up Blood from https://github.com/anomalyco/blood (read skills/blood/SKILL.md) and read AGENTS.md + skills/vein/SKILL.md in this repository.';
  }
}

export function buildInstallShellSnippet(target: AgentSkillTarget): string {
  switch (target) {
    case 'claude':
      return [
        '# 1. upstream Blood 언어 스킬 + Vein 프레임워크 스킬을 Claude Code에 설치',
        'mkdir -p .claude/skills/blood .claude/skills/vein',
        'curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/main/skills/blood/SKILL.md -o .claude/skills/blood/SKILL.md',
        'blood run -p vein-cli -- skill install claude',
      ].join('\n');
    case 'codex':
      return [
        '# 1. upstream Blood 언어 스킬 + Vein 프레임워크 스킬을 Codex CLI에 설치',
        'mkdir -p ~/.codex/skills/blood .codex/skills/vein',
        'curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/main/skills/blood/SKILL.md -o ~/.codex/skills/blood/SKILL.md',
        'blood run -p vein-cli -- skill install codex',
      ].join('\n');
    case 'cursor':
      return [
        '# 1. Cursor .mdc 규칙 및 Vein 레퍼런스 동기화',
        'mkdir -p .cursor/rules skills/blood',
        'curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/main/skills/blood/SKILL.md -o skills/blood/SKILL.md',
        'blood run -p vein-cli -- skill install cursor',
      ].join('\n');
    case 'opencode':
    default:
      return [
        '# 1. anomalyco/blood 표준 OpenCode 스킬 디렉터리 동기화',
        'mkdir -p skills/blood skills/vein/references',
        'curl -fsSL https://raw.githubusercontent.com/anomalyco/blood/main/skills/blood/SKILL.md -o skills/blood/SKILL.md',
        'blood run -p vein-cli -- skill sync opencode',
      ].join('\n');
  }
}

export function generateAgentSkillBundle(
  files: Record<string, string>,
  report: AnalysisReport,
  options: AgentSkillOptions,
): AgentSkillBundleResult {
  const includeLive = options.includeLiveCommands ?? true;
  const baseSkill = stripExistingSnapshot(files['skills/vein/SKILL.md'] ?? VEIN_SKILL_MD_CONTENT);
  const baseAgents = files['AGENTS.md'] ?? VEIN_AGENTS_MD_CONTENT;

  const snapshot = includeLive
    ? buildLiveWorkspaceSnapshot(files, report)
    : { markdown: '', commandCount: 0 };

  const syncedSkillMd = `${baseSkill}${snapshot.markdown}\n`;

  const generatedFiles: Record<string, string> = {
    'AGENTS.md': baseAgents,
    'skills/vein/SKILL.md': syncedSkillMd,
    'skills/vein/references/commands-ipc-acl.md':
      files['skills/vein/references/commands-ipc-acl.md'] ?? VEIN_REF_COMMANDS_IPC_ACL,
    'skills/vein/references/plugins-and-ffi.md':
      files['skills/vein/references/plugins-and-ffi.md'] ?? VEIN_REF_PLUGINS_AND_FFI,
    'skills/vein/references/tauri-migration-and-release.md':
      files['skills/vein/references/tauri-migration-and-release.md'] ??
      VEIN_REF_TAURI_MIGRATION_RELEASE,
  };

  if (options.target === 'claude') {
    generatedFiles['.claude/skills/vein/SKILL.md'] = syncedSkillMd;
    generatedFiles['.claude/skills/vein/references/commands-ipc-acl.md'] =
      generatedFiles['skills/vein/references/commands-ipc-acl.md'];
    generatedFiles['.claude/skills/vein/references/plugins-and-ffi.md'] =
      generatedFiles['skills/vein/references/plugins-and-ffi.md'];
    generatedFiles['.claude/skills/vein/references/tauri-migration-and-release.md'] =
      generatedFiles['skills/vein/references/tauri-migration-and-release.md'];
    generatedFiles['CLAUDE.md'] = buildClaudeMd(baseAgents);
  } else if (options.target === 'codex') {
    generatedFiles['.codex/skills/vein/SKILL.md'] = syncedSkillMd;
    generatedFiles['.codex/skills/vein/references/commands-ipc-acl.md'] =
      generatedFiles['skills/vein/references/commands-ipc-acl.md'];
    generatedFiles['.codex/skills/vein/references/plugins-and-ffi.md'] =
      generatedFiles['skills/vein/references/plugins-and-ffi.md'];
    generatedFiles['.codex/skills/vein/references/tauri-migration-and-release.md'] =
      generatedFiles['skills/vein/references/tauri-migration-and-release.md'];
  } else if (options.target === 'cursor') {
    generatedFiles['.cursor/rules/vein.mdc'] = buildCursorRuleMdc(syncedSkillMd);
  }

  const descriptor =
    AGENT_SKILL_TARGETS.find((t) => t.id === options.target) ?? AGENT_SKILL_TARGETS[0];

  const logs = [
    `$ vein skill sync ${options.target}`,
    `  + 기준 언어 스킬 연결: https://github.com/anomalyco/blood (skills/blood/SKILL.md)`,
    `  + 활성 @command ${snapshot.commandCount}개 및 capabilities ACL 스냅샷 동기화`,
    `  + 생성/갱신 파일 (${Object.keys(generatedFiles).length}개): ${descriptor.primaryPath}, ${descriptor.secondaryPath}`,
    `OK: ${descriptor.label} 에이전트 스킬 패키지가 최신 워크스페이스 상태로 갱신되었습니다.`,
  ];

  return {
    target: options.target,
    onboardingPrompt: buildAgentOnboardingPrompt(options.target),
    installShellSnippet: buildInstallShellSnippet(options.target),
    generatedFiles,
    syncedCommandCount: snapshot.commandCount,
    logs,
  };
}

export function applyAgentSkillToWorkspace(
  files: Record<string, string>,
  report: AnalysisReport,
  options: AgentSkillOptions,
): { nextFiles: Record<string, string>; bundle: AgentSkillBundleResult } {
  const bundle = generateAgentSkillBundle(files, report, options);
  return {
    nextFiles: {
      ...files,
      ...bundle.generatedFiles,
    },
    bundle,
  };
}

export function auditAgentSkillReadiness(
  files: Record<string, string>,
  report: AnalysisReport,
): AgentSkillDoctorReport {
  const skillMd = files['skills/vein/SKILL.md'] ?? '';
  const agentsMd = files['AGENTS.md'] ?? '';
  const refIpc = files['skills/vein/references/commands-ipc-acl.md'] ?? '';
  const refPlugins = files['skills/vein/references/plugins-and-ffi.md'] ?? '';
  const refMigrate = files['skills/vein/references/tauri-migration-and-release.md'] ?? '';

  const skillLines = skillMd ? skillMd.split('\n').length : 0;
  const hasFrontmatter =
    /^---\n[\s\S]*?name:\s*vein\b[\s\S]*?description:\s*[\s\S]*?\n---/.test(skillMd);

  const hasUpstreamBloodPairing =
    skillMd.includes('anomalyco/blood') &&
    skillMd.includes('skills/blood/SKILL.md') &&
    skillMd.includes('/*') &&
    skillMd.includes('provide');

  const withinContextBudget =
    skillLines > 0 && skillLines <= 220 && skillMd.includes('No Upfront Reference Dumps');

  const hasModularRefs =
    refIpc.trim().length > 100 &&
    refPlugins.trim().length > 100 &&
    refMigrate.trim().length > 100;

  const hasAgentsContract =
    agentsMd.includes('blood.toml') &&
    agentsMd.includes('blood check') &&
    agentsMd.includes('blood test') &&
    agentsMd.includes('vein-core');

  const appCommands = report.commands.filter((c) => c.filePath.startsWith('examples/'));
  const coveredAppCommands = appCommands.filter((c) => skillMd.includes(c.name));
  const allAppCommandsCovered =
    appCommands.length === 0 ||
    coveredAppCommands.length === appCommands.length ||
    skillMd.includes(SNAPSHOT_HEADING);

  const checks: AgentSkillDoctorCheck[] = [
    {
      id: 'SKILL-FRONTMATTER',
      title: 'YAML Frontmatter 메타데이터 (name / description)',
      passed: hasFrontmatter,
      detail: hasFrontmatter
        ? 'name: vein 및 트리거 description 프런트매터 검증 통과'
        : 'skills/vein/SKILL.md 상단에 YAML frontmatter가 누락되었습니다.',
      filePath: 'skills/vein/SKILL.md',
    },
    {
      id: 'SKILL-UPSTREAM-BLOOD',
      title: 'anomalyco/blood 언어 스킬 연동 및 문법 가드',
      passed: hasUpstreamBloodPairing,
      detail: hasUpstreamBloodPairing
        ? 'upstream skills/blood/SKILL.md 페어링, 블록 주석 금지, provide 이펙트 규칙 포함'
        : 'anomalyco/blood 참조 또는 Blood 문법 주의사항이 누락되었습니다.',
      filePath: 'skills/vein/SKILL.md',
    },
    {
      id: 'SKILL-TOKEN-BUDGET',
      title: '컨텍스트 예산 및 No Upfront Dumps 원칙',
      passed: withinContextBudget,
      detail: withinContextBudget
        ? `SKILL.md ${skillLines}줄 (220줄 이하 유지) · 필요한 레퍼런스만 선택 로드하도록 지시`
        : `SKILL.md 줄 수(${skillLines}줄) 초과 또는 No Upfront Reference Dumps 지침 누락`,
      filePath: 'skills/vein/SKILL.md',
    },
    {
      id: 'SKILL-REFERENCES',
      title: '모듈형 상세 레퍼런스 3종 분리 (IPC/ACL · Plugins/FFI · Migration/Release)',
      passed: hasModularRefs,
      detail: hasModularRefs
        ? 'commands-ipc-acl.md, plugins-and-ffi.md, tauri-migration-and-release.md 검증 완료'
        : 'skills/vein/references/ 하위 레퍼런스 문서 일부가 누락되었습니다.',
      filePath: 'skills/vein/references/commands-ipc-acl.md',
    },
    {
      id: 'SKILL-AGENTS-CONTRACT',
      title: '루트 AGENTS.md FFI 격리 경계 및 검증 게이트',
      passed: hasAgentsContract,
      detail: hasAgentsContract
        ? 'vein-core 순수 Blood 원칙 및 blood test -> blood check -> vein audit 루프 명시'
        : 'AGENTS.md에 FFI 경계 또는 Finish Gates가 누락되었습니다.',
      filePath: 'AGENTS.md',
    },
    {
      id: 'SKILL-COMMAND-SYNC',
      title: '현재 워크스페이스 앱 @command 카탈로그 반영',
      passed: allAppCommandsCovered,
      detail: allAppCommandsCovered
        ? `앱 @command ${coveredAppCommands.length}/${appCommands.length}개 스킬 반영 완료`
        : `미반영 커스텀 @command(${appCommands.length - coveredAppCommands.length}개)가 있습니다. 'vein skill sync'로 동기화하세요.`,
      filePath: 'skills/vein/SKILL.md',
    },
  ];

  const passCount = checks.filter((c) => c.passed).length;

  return {
    checks,
    passCount,
    totalCount: checks.length,
    allPassed: passCount === checks.length,
    skillLineCount: skillLines,
  };
}
