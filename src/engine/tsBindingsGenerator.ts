import { AnalysisReport, analyzeWorkspace, ParsedBloodEnum, ParsedBloodStruct, ParsedCommand } from './bloodAnalyzer';

export interface GeneratedBindingsResult {
  filePath: string;
  code: string;
  commandCount: number;
  structCount: number;
  enumCount: number;
}

function snakeToCamel(name: string): string {
  return name.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

function splitGenericArgs(inner: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '<' || ch === '[' || ch === '(') depth++;
    else if (ch === '>' || ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const seg = inner.slice(start, i).trim();
      if (seg) parts.push(seg);
      start = i + 1;
    }
  }
  const tail = inner.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

export function mapBloodTypeToTypeScript(bloodType: string, knownTypes?: Set<string>): string {
  const t = bloodType.trim();
  if (!t || t === '()') return 'void';
  if (t === 'str') return 'string';
  if (t === 'bool') return 'boolean';
  if (/^(u8|u16|u32|u64|u128|i8|i16|i32|i64|f32|f64|ResourceId)$/.test(t)) return 'number';

  if (t.startsWith('[') && t.endsWith(']')) {
    const inner = mapBloodTypeToTypeScript(t.slice(1, -1), knownTypes);
    return inner.includes('|') ? `Array<${inner}>` : `${inner}[]`;
  }

  const chanMatch = t.match(/^Channel<(.+)>$/);
  if (chanMatch) {
    return `Channel<${mapBloodTypeToTypeScript(chanMatch[1], knownTypes)}>`;
  }

  const mapMatch = t.match(/^(?:std\.collections\.)?Map<(.+)>$/);
  if (mapMatch) {
    const [k, v] = splitGenericArgs(mapMatch[1]);
    const keyTs = mapBloodTypeToTypeScript(k ?? 'str', knownTypes);
    const valTs = mapBloodTypeToTypeScript(v ?? 'str', knownTypes);
    return `Record<${keyTs === 'number' ? 'number' : 'string'}, ${valTs}>`;
  }

  const optMatch = t.match(/^Option<(.+)>$/);
  if (optMatch) {
    return `${mapBloodTypeToTypeScript(optMatch[1], knownTypes)} | null`;
  }

  if (knownTypes && !knownTypes.has(t)) {
    return 'Record<string, unknown>';
  }
  return t;
}

function collectReferencedTypeNames(typeStr: string, acc: Set<string>): void {
  const tokens = typeStr.match(/[A-Z][A-Za-z0-9_]*/g) ?? [];
  for (const tok of tokens) {
    if (tok !== 'Channel' && tok !== 'Map' && tok !== 'Option') {
      acc.add(tok);
    }
  }
}

export function generateTypeScriptBindings(
  files: Record<string, string>,
  existingReport?: AnalysisReport,
): GeneratedBindingsResult {
  const report = existingReport ?? analyzeWorkspace(files);
  const filePath = 'examples/notes-app/ui/bindings.gen.ts';

  // Deduplicate @command functions by name (app modules take precedence)
  const cmdMap = new Map<string, ParsedCommand>();
  for (const cmd of report.commands) {
    if (!cmdMap.has(cmd.name) || cmd.filePath.startsWith('examples/')) {
      cmdMap.set(cmd.name, cmd);
    }
  }
  const commands = Array.from(cmdMap.values());

  const structMap = new Map<string, ParsedBloodStruct>();
  for (const st of report.structs) {
    if (st.fields.length === 0) continue; // skip marker plugin structs like FsPlugin {}
    if (!structMap.has(st.name) || st.filePath.startsWith('examples/')) {
      structMap.set(st.name, st);
    }
  }

  const enumMap = new Map<string, ParsedBloodEnum>();
  for (const en of report.enums) {
    if (en.variants.length === 0) continue;
    if (!enumMap.has(en.name) || en.filePath.startsWith('examples/')) {
      enumMap.set(en.name, en);
    }
  }

  // Include all structs/enums declared in examples/* plus any struct/enum referenced by @command signatures
  const referenced = new Set<string>();
  for (const st of structMap.values()) {
    if (st.filePath.startsWith('examples/')) referenced.add(st.name);
  }
  for (const en of enumMap.values()) {
    if (en.filePath.startsWith('examples/')) referenced.add(en.name);
  }
  for (const cmd of commands) {
    collectReferencedTypeNames(cmd.returnType, referenced);
    for (const p of cmd.params) collectReferencedTypeNames(p.type, referenced);
    for (const e of cmd.failsErrors) {
      if (e !== 'IpcError') collectReferencedTypeNames(e, referenced);
    }
  }

  // Transitively include nested field types
  let added = true;
  while (added) {
    added = false;
    for (const name of Array.from(referenced)) {
      const st = structMap.get(name);
      if (st) {
        for (const f of st.fields) {
          const before = referenced.size;
          collectReferencedTypeNames(f.type, referenced);
          if (referenced.size > before) added = true;
        }
      }
      const en = enumMap.get(name);
      if (en) {
        for (const v of en.variants) {
          for (const f of v.fields) {
            const before = referenced.size;
            collectReferencedTypeNames(f.type, referenced);
            if (referenced.size > before) added = true;
          }
        }
      }
    }
  }

  const knownTypes = new Set<string>();
  for (const name of referenced) {
    if (structMap.has(name) || enumMap.has(name)) {
      knownTypes.add(name);
    }
  }

  const usesChannel = commands.some((c) => c.params.some((p) => p.type.includes('Channel<')));
  const lines: string[] = [
    '// AUTO-GENERATED BY VEIN BINDINGS GENERATOR (tauri-specta parity)',
    '// Source: Blood @command, pub struct & pub enum declarations across workspace',
    usesChannel
      ? "import { invoke, Channel } from '@vein-apps/api';"
      : "import { invoke } from '@vein-apps/api';",
    '',
  ];

  let emittedStructCount = 0;
  for (const name of referenced) {
    const st = structMap.get(name);
    if (!st) continue;
    emittedStructCount++;
    lines.push(`export interface ${st.name} {`);
    for (const f of st.fields) {
      lines.push(`  ${f.name}: ${mapBloodTypeToTypeScript(f.type, knownTypes)};`);
    }
    lines.push('}', '');
  }

  let emittedEnumCount = 0;
  for (const name of referenced) {
    const en = enumMap.get(name);
    if (!en) continue;
    emittedEnumCount++;
    const allUnit = en.variants.every((v) => v.fields.length === 0);
    if (allUnit) {
      lines.push(`export type ${en.name} = ${en.variants.map((v) => `'${v.name}'`).join(' | ')};`, '');
    } else {
      lines.push(`export type ${en.name} =`);
      en.variants.forEach((v, idx) => {
        const suffix = idx === en.variants.length - 1 ? ';' : '';
        if (v.fields.length === 0) {
          lines.push(`  | { kind: '${v.name}' }${suffix}`);
        } else {
          const fieldsCode = v.fields
            .map((f) => `${f.name}: ${mapBloodTypeToTypeScript(f.type, knownTypes)}`)
            .join('; ');
          lines.push(`  | { kind: '${v.name}'; ${fieldsCode} }${suffix}`);
        }
      });
      lines.push('');
    }
  }

  lines.push('export const commands = {');
  for (const cmd of commands) {
    const methodName = snakeToCamel(cmd.name);
    const retTs = mapBloodTypeToTypeScript(cmd.returnType, knownTypes);
    const docParts = [
      cmd.permission ? `@command(permission = "${cmd.permission}")` : '@command',
      cmd.needsEffects.length > 0 ? `needs { ${cmd.needsEffects.join(', ')} }` : '',
      cmd.failsErrors.length > 0 ? `fails { ${cmd.failsErrors.join(', ')} }` : '',
    ].filter(Boolean);
    lines.push(`  /** ${docParts.join(' · ')} */`);
    if (cmd.params.length === 0) {
      lines.push(`  ${methodName}(): Promise<${retTs}> {`);
      lines.push(`    return invoke<${retTs}>('${cmd.name}');`);
      lines.push('  },');
    } else {
      const argsType = cmd.params
        .map((p) => `${p.name}: ${mapBloodTypeToTypeScript(p.type, knownTypes)}`)
        .join('; ');
      lines.push(`  ${methodName}(args: { ${argsType} }): Promise<${retTs}> {`);
      lines.push(`    return invoke<${retTs}>('${cmd.name}', args);`);
      lines.push('  },');
    }
  }
  lines.push('};', '');

  return {
    filePath,
    code: lines.join('\n'),
    commandCount: commands.length,
    structCount: emittedStructCount,
    enumCount: emittedEnumCount,
  };
}

export function syncWorkspaceBindings(files: Record<string, string>): Record<string, string> {
  const generated = generateTypeScriptBindings(files);
  return {
    ...files,
    [generated.filePath]: generated.code,
  };
}
