export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface BloodDiagnostic {
  id: string;
  filePath: string;
  line: number;
  severity: DiagnosticSeverity;
  code: string;
  message: string;
}

export interface ParsedCommand {
  name: string;
  permission: string;
  params: Array<{ name: string; type: string }>;
  returnType: string;
  needsEffects: string[];
  failsErrors: string[];
  filePath: string;
  line: number;
  bodySource?: string;
}

export interface ParsedExternService {
  name: string;
  symbols: string[];
  filePath: string;
  line: number;
  packagePath: string;
}

export interface ParsedTestBlock {
  title: string;
  providedServices: string[];
  filePath: string;
  line: number;
}

export interface ParsedBloodStruct {
  name: string;
  fields: Array<{ name: string; type: string }>;
  filePath: string;
  line: number;
}

export interface ParsedBloodEnumVariant {
  name: string;
  fields: Array<{ name: string; type: string }>;
}

export interface ParsedBloodEnum {
  name: string;
  variants: ParsedBloodEnumVariant[];
  filePath: string;
  line: number;
}


export interface CapabilityConfig {
  identifier: string;
  description?: string;
  platforms?: string[];
  windows: string[];
  webviews?: string[];
  permissions: string[];
  remote?: {
    urls: string[];
  };
  scopes?: {
    fs?: {
      allow: string[];
      deny: string[];
    };
    http?: {
      allow: string[];
      deny: string[];
    };
    websocket?: {
      urls?: string[];
    };
    shell?: {
      sidecars?: string[];
    };
    sql?: {
      connections?: string[];
    };
  };
}

export interface VeinAppConfig {
  productName: string;
  version: string;
  identifier: string;
  app?: {
    withGlobalVein?: boolean;
    windows?: Array<{
      label: string;
      title: string;
      width: number;
      height: number;
      resizable?: boolean;
      decorations?: boolean;
      transparent?: boolean;
      preventOverflow?: boolean;
      backgroundThrottling?: string;
      allowLinkPreview?: boolean;
    }>;
    security?: {
      csp?: string;
      freezePrototype?: boolean;
      pattern?: {
        use: 'brownfield' | 'isolation';
        options?: { dir?: string };
      };
      assetProtocol?: {
        enable: boolean;
        scope: string[];
      };
      capabilities?: string[];
    };
  };
  bundle?: {
    active?: boolean;
    targets?: string | string[];
    externalBin?: string[];
    macOS?: {
      minimumSystemVersion?: string;
      hardenedRuntime?: boolean;
      entitlements?: string;
      signingIdentity?: string | null;
      frameworks?: string[];
    };
    windows?: {
      certificateThumbprint?: string | null;
      digestAlgorithm?: string;
      timestampUrl?: string;
      webviewInstallMode?: { type: string };
    };
  };
  plugins?: {
    updater?: {
      active?: boolean;
      pubkey?: string;
      endpoints?: string[];
    };
    cli?: {
      description?: string;
      args?: Array<{
        name: string;
        short?: string;
        takesValue?: boolean;
        multiple?: boolean;
        description?: string;
      }>;
      subcommands?: Record<
        string,
        {
          description?: string;
          args?: Array<{
            name: string;
            short?: string;
            takesValue?: boolean;
          }>;
        }
      >;
    };
    [key: string]: unknown;
  };
}

export interface NativeAbiCoverage {
  totalSymbols: number;
  verifiedSymbols: number;
  missingByPlatform: Array<{ symbol: string; platform: string }>;
}

export interface AnalysisReport {
  diagnostics: BloodDiagnostic[];
  commands: ParsedCommand[];
  pluginCommands: ParsedCommand[];
  structs: ParsedBloodStruct[];
  enums: ParsedBloodEnum[];
  externServices: ParsedExternService[];
  testBlocks: ParsedTestBlock[];
  capabilityConfig: CapabilityConfig | null;
  mobileCapabilityConfig: CapabilityConfig | null;
  appConfig: VeinAppConfig | null;
  nativeAbiCoverage: NativeAbiCoverage;
  checkedFiles: number;
  errorCount: number;
  warningCount: number;
}

function parseListInsideBraces(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitTopLevelCommas(raw: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '<' || ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === '>' || ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const seg = raw.slice(start, i).trim();
      if (seg) parts.push(seg);
      start = i + 1;
    }
  }
  const tail = raw.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseParams(raw: string): Array<{ name: string; type: string }> {
  if (!raw.trim()) return [];
  return splitTopLevelCommas(raw).map((segment) => {
    const idx = segment.indexOf(':');
    if (idx === -1) return { name: segment, type: 'unknown' };
    return {
      name: segment.slice(0, idx).trim(),
      type: segment.slice(idx + 1).trim(),
    };
  });
}

function extractFfiPackagesFromBloodToml(toml: string): string[] {
  const match = toml.match(/ffi\s*=\s*\[([^\]]*)\]/m);
  if (!match) return [];
  return Array.from(match[1].matchAll(/"([^"]+)"/g)).map((m) => m[1]);
}

function getPackagePrefix(filePath: string): string {
  const parts = filePath.split('/');
  if (parts.length >= 2 && (parts[0] === 'packages' || parts[0] === 'examples')) {
    return `${parts[0]}/${parts[1]}`;
  }
  return '';
}

function checkBalancedBraces(filePath: string, content: string): BloodDiagnostic[] {
  const diagnostics: BloodDiagnostic[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (!inString && ch === '/' && line[j + 1] === '/') {
        break;
      }
      if (ch === '"' && !escaped) {
        inString = !inString;
      }
      escaped = ch === '\\' && !escaped;
      if (inString) continue;
      if (ch === '{') depth++;
      if (ch === '}') {
        depth--;
        if (depth < 0) {
          diagnostics.push({
            id: `${filePath}:brace:${i + 1}`,
            filePath,
            line: i + 1,
            severity: 'error',
            code: 'E0102',
            message: '닫는 중괄호 `}`가 대응되는 여는 중괄호 `{`보다 많습니다.',
          });
          return diagnostics;
        }
      }
    }
  }

  if (depth > 0) {
    diagnostics.push({
      id: `${filePath}:brace-unclosed`,
      filePath,
      line: lines.length,
      severity: 'error',
      code: 'E0101',
      message: `닫히지 않은 블록 중괄호가 ${depth}개 남아 있습니다.`,
    });
  }
  return diagnostics;
}

export function analyzeWorkspace(files: Record<string, string>): AnalysisReport {
  const diagnostics: BloodDiagnostic[] = [];
  const commands: ParsedCommand[] = [];
  const pluginCommands: ParsedCommand[] = [];
  const structs: ParsedBloodStruct[] = [];
  const enums: ParsedBloodEnum[] = [];
  const externServices: ParsedExternService[] = [];
  const testBlocks: ParsedTestBlock[] = [];

  let capabilityConfig: CapabilityConfig | null = null;
  let mobileCapabilityConfig: CapabilityConfig | null = null;
  let appConfig: VeinAppConfig | null = null;

  // 1. Validate vein.conf.json
  const confRaw = files['vein.conf.json'];
  if (!confRaw) {
    diagnostics.push({
      id: 'missing-vein-conf',
      filePath: 'vein.conf.json',
      line: 1,
      severity: 'error',
      code: 'E0201',
      message: 'vein.conf.json 설정 파일이 워크스페이스에 없습니다.',
    });
  } else {
    try {
      appConfig = JSON.parse(confRaw) as VeinAppConfig;
      if (!appConfig.productName || !appConfig.identifier) {
        diagnostics.push({
          id: 'vein-conf-fields',
          filePath: 'vein.conf.json',
          line: 1,
          severity: 'error',
          code: 'E0202',
          message: 'vein.conf.json에 productName 또는 identifier 필드가 누락되었습니다.',
        });
      }
    } catch (err) {
      diagnostics.push({
        id: 'vein-conf-json',
        filePath: 'vein.conf.json',
        line: 1,
        severity: 'error',
        code: 'E0203',
        message: `vein.conf.json JSON 파싱 오류: ${(err as Error).message}`,
      });
    }
  }

  // 2. Validate capabilities/default.json & capabilities/mobile.json
  const capRaw = files['capabilities/default.json'];
  if (!capRaw) {
    diagnostics.push({
      id: 'missing-cap',
      filePath: 'capabilities/default.json',
      line: 1,
      severity: 'error',
      code: 'E0210',
      message: 'capabilities/default.json 권한 매니페스트가 없습니다.',
    });
  } else {
    try {
      capabilityConfig = JSON.parse(capRaw) as CapabilityConfig;
      if (!Array.isArray(capabilityConfig.permissions) || !Array.isArray(capabilityConfig.windows)) {
        diagnostics.push({
          id: 'cap-schema',
          filePath: 'capabilities/default.json',
          line: 1,
          severity: 'error',
          code: 'E0211',
          message: 'capabilities/default.json에는 windows 및 permissions 배열이 필요합니다.',
        });
      }
    } catch (err) {
      diagnostics.push({
        id: 'cap-json',
        filePath: 'capabilities/default.json',
        line: 1,
        severity: 'error',
        code: 'E0212',
        message: `capabilities/default.json JSON 파싱 오류: ${(err as Error).message}`,
      });
    }
  }

  const mobileCapRaw = files['capabilities/mobile.json'];
  if (mobileCapRaw) {
    try {
      mobileCapabilityConfig = JSON.parse(mobileCapRaw) as CapabilityConfig;
    } catch (err) {
      diagnostics.push({
        id: 'mobile-cap-json',
        filePath: 'capabilities/mobile.json',
        line: 1,
        severity: 'error',
        code: 'E0213',
        message: `capabilities/mobile.json JSON 파싱 오류: ${(err as Error).message}`,
      });
    }
  }

  const allowedFfiPackages = extractFfiPackagesFromBloodToml(files['blood.toml'] ?? '');
  let checkedFiles = 0;

  // 3. Analyze every .blood file
  for (const [filePath, content] of Object.entries(files)) {
    if (!filePath.endsWith('.blood')) continue;
    checkedFiles++;

    diagnostics.push(...checkBalancedBraces(filePath, content));

    const lines = content.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();

      if (trimmed.startsWith('@command')) {
        const permMatch = trimmed.match(/permission\s*=\s*"([^"]+)"/);
        const permission = permMatch ? permMatch[1] : '';

        let sigText = '';
        let fnLine = i + 1;
        let bodyStartLine = i + 1;
        for (let k = i + 1; k < Math.min(lines.length, i + 10); k++) {
          if (k === i + 1) fnLine = k + 1;
          sigText += ' ' + lines[k].trim();
          if (lines[k].includes('{') && !lines[k].trim().startsWith('needs') && !lines[k].trim().startsWith('fails')) {
            bodyStartLine = k;
            break;
          }
          if (lines[k].trim() === '{') {
            bodyStartLine = k;
            break;
          }
        }

        const fnMatch = sigText.match(/pub\s+fn\s+([a-zA-Z0-9_]+)\s*\(([^)]*)\)\s*->\s*([^\n{]+?)(?:\s+needs|\s+fails|\s*\{)/);
        if (fnMatch) {
          const name = fnMatch[1];
          const params = parseParams(fnMatch[2]);
          const returnType = fnMatch[3].replace(/\s*\/\s*pure\s*$/, '').trim();
          const needsMatch = sigText.match(/needs\s*\{([^}]+)\}/);
          const failsMatch = sigText.match(/fails\s*\{([^}]+)\}/);
          const needsEffects = needsMatch ? parseListInsideBraces(needsMatch[1]) : [];
          const failsErrors = failsMatch ? parseListInsideBraces(failsMatch[1]) : [];

          let depth = 0;
          let started = false;
          let bodyText = '';
          for (let b = bodyStartLine; b < lines.length; b++) {
            const rawLine = lines[b];
            const firstBraceIdx = b === bodyStartLine ? rawLine.indexOf('{') : -1;
            const bl = firstBraceIdx >= 0 ? rawLine.slice(firstBraceIdx) : rawLine;
            for (const ch of bl) {
              if (ch === '{') {
                depth++;
                started = true;
              } else if (ch === '}') {
                depth--;
              }
            }
            bodyText += bl + '\n';
            if (started && depth <= 0) break;
          }

          commands.push({
            name,
            permission,
            params,
            returnType,
            needsEffects,
            failsErrors,
            filePath,
            line: fnLine,
            bodySource: bodyText,
          });

          if (bodyText.includes('std.sys.Fs.') && !needsEffects.includes('std.sys.Fs')) {
            diagnostics.push({
              id: `${filePath}:effect-fs:${fnLine}`,
              filePath,
              line: fnLine,
              severity: 'error',
              code: 'E0401',
              message: `함수 \`${name}\`이 std.sys.Fs를 호출하지만 시그니처에 \`needs { std.sys.Fs }\` 선언이 누락되었습니다.`,
            });
          }

          if (bodyText.includes('std.net.Http.') && !needsEffects.includes('std.net.Http')) {
            diagnostics.push({
              id: `${filePath}:effect-http:${fnLine}`,
              filePath,
              line: fnLine,
              severity: 'error',
              code: 'E0403',
              message: `함수 \`${name}\`이 std.net.Http를 호출하지만 시그니처에 \`needs { std.net.Http }\` 선언이 누락되었습니다.`,
            });
          }

          if (bodyText.includes('std.sys.Process.') && !needsEffects.includes('std.sys.Process')) {
            diagnostics.push({
              id: `${filePath}:effect-proc:${fnLine}`,
              filePath,
              line: fnLine,
              severity: 'error',
              code: 'E0404',
              message: `함수 \`${name}\`이 std.sys.Process를 호출하지만 시그니처에 \`needs { std.sys.Process }\` 선언이 누락되었습니다.`,
            });
          }

          if (bodyText.includes('std.db.Sql.') && !needsEffects.includes('std.db.Sql')) {
            diagnostics.push({
              id: `${filePath}:effect-sql:${fnLine}`,
              filePath,
              line: fnLine,
              severity: 'error',
              code: 'E0405',
              message: `함수 \`${name}\`이 std.db.Sql을 호출하지만 시그니처에 \`needs { std.db.Sql }\` 선언이 누락되었습니다.`,
            });
          }

          if (bodyText.includes('fail ') && failsErrors.length === 0) {
            diagnostics.push({
              id: `${filePath}:fails:${fnLine}`,
              filePath,
              line: fnLine,
              severity: 'error',
              code: 'E0402',
              message: `함수 \`${name}\`에 \`fail\` 표현식이 있지만 \`fails { ... }\` 에러 타입이 선언되지 않았습니다.`,
            });
          }

          if (permission && capabilityConfig && !capabilityConfig.permissions.includes(permission)) {
            diagnostics.push({
              id: `${filePath}:acl:${i + 1}`,
              filePath,
              line: i + 1,
              severity: 'warning',
              code: 'W0301',
              message: `커맨드 \`${name}\`이 요구하는 권한 \`${permission}\`이 현재 capabilities/default.json에서 비활성화되어 있습니다.`,
            });
          }
        }
      }

      if (trimmed.includes('CommandMeta {')) {
        let block = '';
        for (let k = i; k < Math.min(lines.length, i + 12); k++) {
          block += ' ' + lines[k].trim();
          if (lines[k].includes('invoke_fn')) break;
        }
        const nameMatch = block.match(/name:\s*"([^"]+)"/);
        const permMatch = block.match(/required_permission:\s*"([^"]*)"/);
        const effMatch = block.match(/declared_effects:\s*\[([^\]]*)\]/);
        if (nameMatch) {
          const effects = effMatch
            ? Array.from(effMatch[1].matchAll(/"([^"]+)"/g)).map((m) => m[1])
            : [];
          pluginCommands.push({
            name: nameMatch[1],
            permission: permMatch ? permMatch[1] : '',
            params: [{ name: 'raw', type: 'str' }],
            returnType: 'str',
            needsEffects: effects,
            failsErrors: ['IpcError'],
            filePath,
            line: i + 1,
          });
        }
      }

      const externMatch = trimmed.match(/^(?:pub\s+)?extern\s+service\s+([A-Za-z0-9_]+)/);
      if (externMatch) {
        const serviceName = externMatch[1];
        const pkg = getPackagePrefix(filePath);
        const symbols: string[] = [];
        for (let k = i + 1; k < Math.min(lines.length, i + 30); k++) {
          const symMatch = lines[k].match(/=\s*"([^"]+)"/);
          if (symMatch) symbols.push(symMatch[1]);
          if (lines[k].trim() === '}') break;
        }
        externServices.push({
          name: serviceName,
          symbols,
          filePath,
          line: i + 1,
          packagePath: pkg,
        });

        if (pkg && allowedFfiPackages.length > 0 && !allowedFfiPackages.includes(pkg)) {
          diagnostics.push({
            id: `${filePath}:ffi:${i + 1}`,
            filePath,
            line: i + 1,
            severity: 'error',
            code: 'E0501',
            message: `패키지 \`${pkg}\`가 extern service \`${serviceName}\`를 선언했으나 blood.toml [permissions].ffi에 등록되지 않았습니다.`,
          });
        }
      }

      const testMatch = trimmed.match(/^test\s+"([^"]+)"/);
      if (testMatch) {
        const title = testMatch[1];
        const providedServices: string[] = [];
        for (let k = i + 1; k < Math.min(lines.length, i + 25); k++) {
          const provMatch = lines[k].match(/provide\s*\{([^}]+)\}/);
          if (provMatch) {
            providedServices.push(...parseListInsideBraces(provMatch[1]));
          }
          if (lines[k].trim() === '}') break;
        }
        testBlocks.push({
          title,
          providedServices,
          filePath,
          line: i + 1,
        });
      }

      const structMatch = trimmed.match(/^pub\s+struct\s+([A-Za-z0-9_]+)(?:<[^>]+>)?\s*\{/);
      if (structMatch && !trimmed.endsWith('}')) {
        const structName = structMatch[1];
        const fields: Array<{ name: string; type: string }> = [];
        for (let k = i + 1; k < Math.min(lines.length, i + 45); k++) {
          const fl = lines[k].replace(/\/\/.*$/, '').trim();
          if (fl === '}') break;
          const fm = fl.replace(/,$/, '').match(/^(?:pub\s+)?([a-zA-Z0-9_]+)\s*:\s*(.+)$/);
          if (fm) {
            fields.push({ name: fm[1], type: fm[2].trim() });
          }
        }
        structs.push({ name: structName, fields, filePath, line: i + 1 });
      }

      const enumMatch = trimmed.match(/^pub\s+enum\s+([A-Za-z0-9_]+)(?:<[^>]+>)?\s*\{/);
      if (enumMatch && !trimmed.endsWith('}')) {
        const enumName = enumMatch[1];
        const variants: ParsedBloodEnumVariant[] = [];
        for (let k = i + 1; k < Math.min(lines.length, i + 45); k++) {
          const el = lines[k].replace(/\/\/.*$/, '').trim();
          if (el === '}') break;
          if (!el) continue;
          const vm = el.replace(/,$/, '').match(/^([A-Za-z0-9_]+)(?:\s*\{([^}]*)\})?$/);
          if (vm) {
            variants.push({
              name: vm[1],
              fields: vm[2] ? parseParams(vm[2]) : [],
            });
          }
        }
        enums.push({ name: enumName, variants, filePath, line: i + 1 });
      }
    }
  }

  // 4. Verify every extern service C symbol matches native/include/vein_abi.h and OS native bridges
  const nativeTargets: Array<{ platform: string; path: string }> = [
    { platform: 'vein_abi.h', path: 'native/include/vein_abi.h' },
    { platform: 'macOS', path: 'native/macos/vein_macos.m' },
    { platform: 'Windows', path: 'native/windows/vein_windows.cpp' },
    { platform: 'Linux', path: 'native/linux/vein_linux.c' },
  ];
  const allSymbols = Array.from(new Set(externServices.flatMap((svc) => svc.symbols)));
  const missingByPlatform: Array<{ symbol: string; platform: string }> = [];
  let verifiedSymbols = 0;

  for (const sym of allSymbols) {
    let symbolOk = true;
    for (const target of nativeTargets) {
      const src = files[target.path];
      if (src !== undefined && !src.includes(sym)) {
        symbolOk = false;
        missingByPlatform.push({ symbol: sym, platform: target.platform });
        diagnostics.push({
          id: `abi-missing:${target.platform}:${sym}`,
          filePath: target.path,
          line: 1,
          severity: 'error',
          code: 'E0502',
          message: `C ABI 심볼 \`${sym}\`이 ${target.platform} 네이티브 브릿지(${target.path})에 구현되지 않았습니다.`,
        });
      }
    }
    if (symbolOk) verifiedSymbols++;
  }

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return {
    diagnostics,
    commands,
    pluginCommands,
    structs,
    enums,
    externServices,
    testBlocks,
    capabilityConfig,
    mobileCapabilityConfig,
    appConfig,
    nativeAbiCoverage: {
      totalSymbols: allSymbols.length,
      verifiedSymbols,
      missingByPlatform,
    },
    checkedFiles,
    errorCount,
    warningCount,
  };
}
