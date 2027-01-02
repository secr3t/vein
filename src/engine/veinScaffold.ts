import { CapabilityConfig } from './bloodAnalyzer';
import { syncWorkspaceBindings } from './tsBindingsGenerator';

export interface ScaffoldResult {
  ok: boolean;
  kind: 'command' | 'plugin';
  name: string;
  targetPath: string;
  permission: string;
  nextFiles: Record<string, string>;
  logs: string[];
  error?: string;
}

export function sanitizeBloodIdentifier(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function toPascalCase(snake: string): string {
  return snake
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

function addPermissionToCapabilities(
  files: Record<string, string>,
  permission: string,
): Record<string, string> {
  if (!permission || !files['capabilities/default.json']) return files;
  try {
    const cap = JSON.parse(files['capabilities/default.json']) as CapabilityConfig;
    if (!cap.permissions.includes(permission)) {
      cap.permissions = [...cap.permissions, permission];
      return {
        ...files,
        'capabilities/default.json': JSON.stringify(cap, null, 2) + '\n',
      };
    }
  } catch {
    // Keep existing file if user edited invalid JSON
  }
  return files;
}

export function scaffoldBloodCommand(
  files: Record<string, string>,
  options: {
    name: string;
    permission?: string;
    effects?: string[];
  },
): ScaffoldResult {
  const cleanName = sanitizeBloodIdentifier(options.name);
  const mainPath = 'examples/notes-app/src/main.blood';

  if (!cleanName || /^[0-9]/.test(cleanName)) {
    return {
      ok: false,
      kind: 'command',
      name: options.name,
      targetPath: mainPath,
      permission: '',
      nextFiles: files,
      logs: [`ERROR: 유효한 Blood snake_case 커맨드 이름을 입력하세요 (입력값: "${options.name}").`],
      error: '유효하지 않은 커맨드 이름입니다.',
    };
  }

  const mainSrc = files[mainPath];
  if (!mainSrc) {
    return {
      ok: false,
      kind: 'command',
      name: cleanName,
      targetPath: mainPath,
      permission: '',
      nextFiles: files,
      logs: [`ERROR: ${mainPath} 파일을 찾을 수 없습니다.`],
      error: `${mainPath} 파일이 없습니다.`,
    };
  }

  if (mainSrc.includes(`pub fn ${cleanName}(`)) {
    return {
      ok: false,
      kind: 'command',
      name: cleanName,
      targetPath: mainPath,
      permission: '',
      nextFiles: files,
      logs: [`ERROR: 커맨드 '${cleanName}'이 이미 ${mainPath}에 정의되어 있습니다.`],
      error: `이미 존재하는 커맨드 이름입니다: ${cleanName}`,
    };
  }

  const permission = (options.permission ?? `app:allow-${cleanName.replace(/_/g, '-')}`).trim();
  const effects =
    options.effects && options.effects.length > 0
      ? options.effects.map((e) => e.trim()).filter(Boolean)
      : ['vein.app.AppHandle'];
  const usesFs = effects.includes('std.sys.Fs');
  const usesEvent = effects.includes('vein.event.EventBus');

  const bodyLines: string[] = [];
  if (usesFs) {
    bodyLines.push('    let _files = std.sys.Fs.read_dir("/notes") ?? []');
  }
  if (usesEvent) {
    bodyLines.push(`    vein.event.EventBus.emit("cmd:${cleanName}", input)`);
  }
  bodyLines.push(`    "ok:${cleanName}:\${input}"`);

  const attrLine = permission ? `@command(permission = "${permission}")` : '@command';
  const needsLine = effects.length > 0 ? `\n    needs { ${effects.join(', ')} }` : '';
  const snippet = [
    attrLine,
    `pub fn ${cleanName}(input: str) -> str${needsLine}`,
    '{',
    ...bodyLines,
    '}',
    '',
  ].join('\n');

  const anchor = '// Tauri v2 스타일 통합 런타임 진입점';
  let updatedMain = mainSrc.includes(anchor)
    ? mainSrc.replace(anchor, `${snippet}\n${anchor}`)
    : `${mainSrc}\n\n${snippet}`;

  const handlerAnchor = 'get_system_info,';
  if (updatedMain.includes(handlerAnchor)) {
    updatedMain = updatedMain.replace(
      handlerAnchor,
      `${handlerAnchor}\n                ${cleanName},`,
    );
  }

  let nextFiles: Record<string, string> = {
    ...files,
    [mainPath]: updatedMain,
  };
  nextFiles = addPermissionToCapabilities(nextFiles, permission);
  nextFiles = syncWorkspaceBindings(nextFiles);

  return {
    ok: true,
    kind: 'command',
    name: cleanName,
    targetPath: mainPath,
    permission,
    nextFiles,
    logs: [
      `$ vein add command ${cleanName}${permission ? ` --permission ${permission}` : ''}`,
      `  + ${mainPath}: @command pub fn ${cleanName}(input: str) -> str 추가`,
      `  + vein.generate_handler([...])에 ${cleanName} 자동 등록`,
      permission
        ? `  + capabilities/default.json에 '${permission}' 권한 추가`
        : '  + 공개 커맨드(권한 불필요)로 등록',
      `OK: 스캐폴딩 완료 — 실시간 런타임 IPC Playground에서 즉시 invoke("${cleanName}") 호출 가능`,
    ],
  };
}

export function scaffoldBloodPlugin(
  files: Record<string, string>,
  options: { name: string },
): ScaffoldResult {
  const cleanName = sanitizeBloodIdentifier(options.name);
  const pluginPath = `packages/vein-plugins/src/${cleanName}.blood`;

  if (!cleanName || /^[0-9]/.test(cleanName)) {
    return {
      ok: false,
      kind: 'plugin',
      name: options.name,
      targetPath: pluginPath,
      permission: '',
      nextFiles: files,
      logs: [`ERROR: 유효한 snake_case 플러그인 이름을 입력하세요 (입력값: "${options.name}").`],
      error: '유효하지 않은 플러그인 이름입니다.',
    };
  }

  if (files[pluginPath]) {
    return {
      ok: false,
      kind: 'plugin',
      name: cleanName,
      targetPath: pluginPath,
      permission: '',
      nextFiles: files,
      logs: [`ERROR: 플러그인 파일 '${pluginPath}'이 이미 존재합니다.`],
      error: `이미 존재하는 플러그인입니다: ${cleanName}`,
    };
  }

  const pascal = toPascalCase(cleanName);
  const slug = cleanName.replace(/_/g, '-');
  const permission = `${slug}:default`;
  const commandName = `${cleanName}_ping`;

  const pluginSource = `module vein.plugins.${cleanName}

import vein.app.{Plugin}
import vein.ipc.{IpcRouter, CommandMeta, IpcError}

@derive(Copy, std.Eq, std.Show, std.json.Codec)
pub struct ${pascal}Status {
    pub plugin: str,
    pub active: bool,
    pub detail: str,
}

pub struct ${pascal}Plugin {}

impl ${pascal}Plugin {
    pub fn init() -> ${pascal}Plugin {
        ${pascal}Plugin {}
    }
}

impl Plugin for ${pascal}Plugin {
    fn name(self) -> str { "vein-plugin-${slug}" }

    fn register_commands(self, router: IpcRouter) -> IpcRouter {
        router.register(CommandMeta {
            name: "plugin:${slug}|ping",
            required_permission: "${permission}",
            declared_effects: ["std.sys.Fs"],
            invoke_fn: fn(raw) {
                std.json.encode(${commandName}(raw))
            },
        })
    }
}

@command(permission = "${permission}")
pub fn ${commandName}(payload: str) -> ${pascal}Status
    needs { std.sys.Fs }
{
    let _dir = std.sys.Fs.read_dir("/notes") ?? []
    ${pascal}Status {
        plugin: "vein-plugin-${slug}",
        active: true,
        detail: "pong:\${payload}",
    }
}

test "${pascal}Plugin MemFs 단위 테스트" {
    provide { std.sys.MemFs } {
        let res = ${commandName}("health")
        assert res.active == true
        assert res.plugin == "vein-plugin-${slug}"
    }
}
`;

  let nextFiles: Record<string, string> = {
    ...files,
    [pluginPath]: pluginSource,
  };

  const mainPath = 'examples/notes-app/src/main.blood';
  const mainSrc = nextFiles[mainPath];
  if (mainSrc) {
    let updatedMain = mainSrc;
    const importLine = `import vein.plugins.${cleanName}.{${pascal}Plugin}`;
    if (!updatedMain.includes(importLine)) {
      updatedMain = updatedMain.replace(
        'import vein.plugins.store_http.{StorePlugin, HttpPlugin}',
        `import vein.plugins.store_http.{StorePlugin, HttpPlugin}\n${importLine}`,
      );
    }
    const pluginCall = `.plugin(${pascal}Plugin.init())`;
    if (!updatedMain.includes(pluginCall)) {
      updatedMain = updatedMain.replace(
        '.plugin(HttpPlugin.init())',
        `.plugin(HttpPlugin.init())\n            ${pluginCall}`,
      );
    }
    nextFiles[mainPath] = updatedMain;
  }

  nextFiles = addPermissionToCapabilities(nextFiles, permission);
  nextFiles = syncWorkspaceBindings(nextFiles);

  return {
    ok: true,
    kind: 'plugin',
    name: cleanName,
    targetPath: pluginPath,
    permission,
    nextFiles,
    logs: [
      `$ vein add plugin ${cleanName}`,
      `  + ${pluginPath} 생성 (${pascal}Plugin + @command ${commandName} + MemFs 테스트)`,
      `  + ${mainPath}: Builder.plugin(${pascal}Plugin.init()) 등록`,
      `  + capabilities/default.json에 '${permission}' 권한 추가`,
      `OK: 플러그인 스캐폴딩 완료 — 워크스페이스에서 즉시 확인 및 blood check 가능`,
    ],
  };
}
