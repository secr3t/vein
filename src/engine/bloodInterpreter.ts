import { ParsedCommand } from './bloodAnalyzer';
import type { EventEnvelope, RuntimeState, SqlNoteRow } from './veinRuntime';
import { normalizeVeinPath } from './veinRuntime';

export interface BloodInterpreterResult {
  ok: boolean;
  value?: unknown;
  error?: {
    code: string;
    message: string;
  };
  nextState: RuntimeState;
}

interface EvalContext {
  env: Record<string, unknown>;
  cmd: ParsedCommand;
  windowLabel: string;
  memFs: Record<string, string>;
  vaultRecords: Record<string, string>;
  sqlRows: SqlNoteRow[];
  events: EventEnvelope[];
  nextEventSeq: number;
  channels: Record<number, { label: string; messages: unknown[] }>;
}

function nowClock(seq: number): string {
  const sec = (seq * 3) % 60;
  const min = Math.floor((seq * 3) / 60) % 60;
  return `09:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function stripOuterBlock(rawBody: string): string {
  const trimmed = rawBody.trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace + 1, lastBrace).trim();
  }
  return trimmed;
}

function splitTopLevelArgs(raw: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inStr = false;
  let escaped = false;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"' && !escaped) {
      inStr = !inStr;
    }
    escaped = ch === '\\' && !escaped;
    if (inStr) continue;
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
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

function splitTopLevelByOperator(expr: string, op: string): [string, string] | null {
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = 0; i <= expr.length - op.length; i++) {
    const ch = expr[i];
    if (ch === '"' && !escaped) {
      inStr = !inStr;
    }
    escaped = ch === '\\' && !escaped;
    if (inStr) continue;
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0 && expr.slice(i, i + op.length) === op) {
      // Avoid matching `==` when looking for `=` or `!=`
      if (op === '+' || op === '-' || op === '==' || op === '!=' || op === '>=' || op === '<=' || op === '??' || op === '&&' || op === '||') {
        const left = expr.slice(0, i).trim();
        const right = expr.slice(i + op.length).trim();
        if (left && right) return [left, right];
      } else if ((op === '>' || op === '<') && expr[i + 1] !== '=' && expr[i - 1] !== '-') {
        const left = expr.slice(0, i).trim();
        const right = expr.slice(i + 1).trim();
        if (left && right) return [left, right];
      }
    }
  }
  return null;
}

function defaultForBloodType(type: string): unknown {
  const t = type.trim();
  if (t === 'str') return '';
  if (t === 'bool') return false;
  if (/^(u8|u16|u32|u64|i8|i16|i32|i64|f32|f64)$/.test(t)) return 0;
  if (t.startsWith('[') && t.endsWith(']')) return [];
  if (t.startsWith('Channel<')) return { __channelRid: 1 };
  if (t.startsWith('State<') && t.endsWith('>')) {
    return { __stateKey: t.slice(6, -1).trim() || 'DefaultState' };
  }
  return null;
}

function interpolateStringLiteral(rawContent: string, ctx: EvalContext): string {
  let out = '';
  let i = 0;
  while (i < rawContent.length) {
    if (rawContent[i] === '\\' && i + 1 < rawContent.length) {
      const next = rawContent[i + 1];
      if (next === 'n') out += '\n';
      else if (next === 't') out += '\t';
      else if (next === '"') out += '"';
      else if (next === '$') out += '$';
      else out += next;
      i += 2;
      continue;
    }
    if (rawContent[i] === '$' && rawContent[i + 1] === '{') {
      const endIdx = rawContent.indexOf('}', i + 2);
      if (endIdx !== -1) {
        const innerExpr = rawContent.slice(i + 2, endIdx).trim();
        const val = evalBloodExpr(innerExpr, ctx);
        out += val === undefined || val === null ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
        i = endIdx + 1;
        continue;
      }
    }
    out += rawContent[i];
    i++;
  }
  return out;
}

class BloodFailSignal extends Error {
  code: string;
  detailMessage: string;

  constructor(code: string, detailMessage: string) {
    super(detailMessage);
    this.code = code;
    this.detailMessage = detailMessage;
  }
}

function parseFailStatement(rawFail: string, ctx: EvalContext): never {
  // e.g. fail NoteError.NotFound { path: p } or fail IpcError.HandlerFailed { code: "E1", message: "bad" } or fail BadInput { reason: "empty" }
  const body = rawFail.replace(/^fail\s+/, '').trim();
  const braceIdx = body.indexOf('{');
  if (braceIdx === -1) {
    const variant = body.split('.').pop() ?? 'HandlerFailed';
    throw new BloodFailSignal(variant, `${body}`);
  }
  const head = body.slice(0, braceIdx).trim();
  const variant = head.split('.').pop() || head || 'HandlerFailed';
  const fieldsSrc = body.slice(braceIdx + 1, body.lastIndexOf('}')).trim();
  const fieldPairs = splitTopLevelArgs(fieldsSrc);
  const parsedFields: Record<string, unknown> = {};
  for (const pair of fieldPairs) {
    const colon = pair.indexOf(':');
    if (colon === -1) {
      const key = pair.trim();
      parsedFields[key] = ctx.env[key];
    } else {
      const key = pair.slice(0, colon).trim();
      const valExpr = pair.slice(colon + 1).trim();
      parsedFields[key] = evalBloodExpr(valExpr, ctx);
    }
  }
  const code = typeof parsedFields.code === 'string' ? parsedFields.code : (head || variant);
  const msg =
    typeof parsedFields.message === 'string'
      ? parsedFields.message
      : typeof parsedFields.reason === 'string'
        ? `${head}: ${parsedFields.reason}`
        : `${head}: ${JSON.stringify(parsedFields)}`;
  throw new BloodFailSignal(code, msg);
}

function evalFunctionCall(callee: string, argExprs: string[], ctx: EvalContext): unknown {
  const args = argExprs.map((a) => evalBloodExpr(a, ctx));

  switch (callee) {
    case 'Ok':
      return args[0] ?? null;

    case 'Err':
      throw new BloodFailSignal('HandlerFailed', String(args[0] ?? 'Err'));

    case 'std.json.encode':
      return JSON.stringify(args[0] ?? null);

    case 'std.sys.Fs.read_to_string': {
      const p = normalizeVeinPath(String(args[0] ?? ''));
      return p in ctx.memFs ? ctx.memFs[p] : null;
    }

    case 'std.sys.Fs.exists': {
      const p = normalizeVeinPath(String(args[0] ?? ''));
      return p in ctx.memFs;
    }

    case 'std.sys.Fs.write_string':
    case 'std.sys.Fs.write': {
      const p = normalizeVeinPath(String(args[0] ?? ''));
      const content = String(args[1] ?? '');
      if (!p) return false;
      ctx.memFs = { ...ctx.memFs, [p]: content };
      return true;
    }

    case 'std.sys.Fs.remove_file': {
      const p = normalizeVeinPath(String(args[0] ?? ''));
      if (!(p in ctx.memFs)) return false;
      const clone = { ...ctx.memFs };
      delete clone[p];
      ctx.memFs = clone;
      return true;
    }

    case 'std.sys.Fs.read_dir': {
      const dir = normalizeVeinPath(String(args[0] ?? '/notes'));
      const prefix = dir.endsWith('/') ? dir : `${dir}/`;
      return Object.keys(ctx.memFs)
        .filter((k) => k.startsWith(prefix))
        .sort();
    }

    case 'vein.event.EventBus.emit':
    case 'EventBus.emit': {
      const topic = String(args[0] ?? 'custom:event');
      const payload = args[1] ?? null;
      const seq = ctx.nextEventSeq++;
      ctx.events = [
        {
          seq,
          timestamp: nowClock(seq),
          event: topic,
          targetWindow: '*',
          payload,
        },
        ...ctx.events,
      ].slice(0, 40);
      return true;
    }

    case 'vein.event.EventBus.emit_to':
    case 'EventBus.emit_to': {
      const targetWin = String(args[0] ?? ctx.windowLabel);
      const topic = String(args[1] ?? 'custom:event');
      const payload = args[2] ?? null;
      const seq = ctx.nextEventSeq++;
      ctx.events = [
        {
          seq,
          timestamp: nowClock(seq),
          event: topic,
          targetWindow: targetWin,
          payload,
        },
        ...ctx.events,
      ].slice(0, 40);
      return true;
    }

    case 'std.db.Sql.query_json':
    case 'std.db.Sql.select': {
      return JSON.stringify(ctx.sqlRows);
    }

    case 'std.db.Sql.execute': {
      const nextId = (ctx.sqlRows.reduce((m, r) => Math.max(m, r.id), 0) || 0) + 1;
      const vals = Array.isArray(args[2]) ? args[2] : [];
      ctx.sqlRows = [
        ...ctx.sqlRows,
        {
          id: nextId,
          path: String(vals[0] ?? `/notes/item-${nextId}.md`),
          tag: String(vals[1] ?? 'custom'),
          pinned: Number(vals[2] ?? 0),
        },
      ];
      return 1;
    }

    case 'std.net.Http.get_text':
    case 'std.net.Http.get': {
      const url = String(args[0] ?? '');
      return JSON.stringify({ ok: true, url, status: 200 });
    }

    case 'std.sys.Process.capture': {
      const bin = String(args[0] ?? 'binaries/vein-worker');
      const pArgs = Array.isArray(args[1]) ? args[1].map(String) : [];
      return `${bin} ok (${pArgs.join(' ')})`.trim();
    }

    case 'NativeKeychainSys.get_secret': {
      const account = String(args[1] ?? '');
      return `stronghold-bound:${account}`;
    }

    case 'NativeBiometricSys.authenticate': {
      return true;
    }

    case 'NativeGeoHapticsSys.current_position': {
      return [37566500, 126978000];
    }

    case 'NativeGeoHapticsSys.trigger_haptics': {
      return true;
    }

    case 'NativeBarcodeNfcSys.scan_barcode': {
      return 'vein-notes://qr/verified';
    }

    case 'NativeBarcodeNfcSys.read_ndef': {
      return 'vein-notes://nfc/card-777';
    }

    case 'NativeWebAuthnSys.register_passkey': {
      return 'vein-passkey-es256';
    }

    case 'NativeWebAuthnSys.verify_assertion': {
      return true;
    }

    case 'std.collections.Map.new': {
      return {};
    }

    default: {
      // Method call on variable: e.g. on_event.send(...) or text.len() or text.contains(...)
      const dotIdx = callee.lastIndexOf('.');
      if (dotIdx !== -1) {
        const recvExpr = callee.slice(0, dotIdx).trim();
        const method = callee.slice(dotIdx + 1).trim();
        const recvVal = evalBloodExpr(recvExpr, ctx);

        if (method === 'len') {
          if (typeof recvVal === 'string' || Array.isArray(recvVal)) return recvVal.length;
          if (recvVal && typeof recvVal === 'object') return Object.keys(recvVal).length;
          return 0;
        }
        if (method === 'is_empty') {
          if (typeof recvVal === 'string' || Array.isArray(recvVal)) return recvVal.length === 0;
          return !recvVal;
        }
        if (method === 'trim' && typeof recvVal === 'string') {
          return recvVal.trim();
        }
        if (method === 'to_uppercase' && typeof recvVal === 'string') {
          return recvVal.toUpperCase();
        }
        if (method === 'to_lowercase' && typeof recvVal === 'string') {
          return recvVal.toLowerCase();
        }
        if (method === 'contains' && typeof recvVal === 'string') {
          return recvVal.includes(String(args[0] ?? ''));
        }
        if (method === 'starts_with' && typeof recvVal === 'string') {
          return recvVal.startsWith(String(args[0] ?? ''));
        }
        if (method === 'ends_with' && typeof recvVal === 'string') {
          return recvVal.endsWith(String(args[0] ?? ''));
        }
        if (method === 'send') {
          const frame = args[0] ?? null;
          const rid =
            typeof recvVal === 'number'
              ? recvVal
              : typeof (recvVal as { __channelRid?: number } | null)?.__channelRid === 'number'
                ? (recvVal as { __channelRid: number }).__channelRid
                : 1;
          const existing = ctx.channels[rid] ?? { label: recvExpr, messages: [] };
          ctx.channels = {
            ...ctx.channels,
            [rid]: { ...existing, messages: [...existing.messages, frame] },
          };
          const seq = ctx.nextEventSeq++;
          ctx.events = [
            {
              seq,
              timestamp: nowClock(seq),
              event: `channel:${ctx.cmd.name}`,
              targetWindow: ctx.windowLabel,
              payload: { channel_rid: rid, frame },
            },
            ...ctx.events,
          ].slice(0, 40);
          return true;
        }
        // Tauri v2 / Vein managed `State<T>` (`state.get()` / `state.set(NextStruct)`)
        const stateKey = (recvVal as { __stateKey?: string } | null)?.__stateKey;
        if (stateKey && method === 'get') {
          const storageKey = `__managed_state:${stateKey}`;
          const raw = ctx.vaultRecords[storageKey];
          if (raw) {
            try {
              const parsed = JSON.parse(raw) as Record<string, unknown>;
              return { ...parsed, __managedStateDefaultZero: true };
            } catch {
              // fall through
            }
          }
          return { count: 0, frames_processed: 0, active_url: '', __managedStateDefaultZero: true };
        }
        if (stateKey && method === 'set') {
          const nextObj =
            args[0] && typeof args[0] === 'object' ? (args[0] as Record<string, unknown>) : { value: args[0] };
          const cleanCopy = { ...nextObj };
          delete cleanCopy.__managedStateDefaultZero;
          ctx.vaultRecords = {
            ...ctx.vaultRecords,
            [`__managed_state:${stateKey}`]: JSON.stringify(cleanCopy),
          };
          return true;
        }
      }
      return null;
    }
  }
}

function isBalancedWrappingParens(s: string): boolean {
  if (!s.startsWith('(') || !s.endsWith(')')) return false;
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' && !escaped) inStr = !inStr;
    escaped = ch === '\\' && !escaped;
    if (inStr) continue;
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0 && i < s.length - 1) return false;
    }
  }
  return depth === 0;
}

export function evalBloodExpr(rawExpr: string, ctx: EvalContext): unknown {
  let expr = rawExpr.trim().replace(/\?$/, '').trim();
  if (!expr || expr === '()') return null;

  if (isBalancedWrappingParens(expr)) {
    return evalBloodExpr(expr.slice(1, -1), ctx);
  }

  if (expr.startsWith('fail ')) {
    return parseFailStatement(expr, ctx);
  }

  // Inline `if cond { a } else { b }`
  const inlineIf = expr.match(/^if\s+([^{]+)\{\s*([\s\S]*?)\s*\}\s*else\s*\{\s*([\s\S]*?)\s*\}$/);
  if (inlineIf) {
    const cond = Boolean(evalBloodExpr(inlineIf[1].trim(), ctx));
    return evalBlockStatements(cond ? inlineIf[2] : inlineIf[3], ctx);
  }

  // Null-coalescing `a ?? b` (common in Blood `std.sys.Fs.read_to_string(p) ?? fail ...`)
  const coal = splitTopLevelByOperator(expr, '??');
  if (coal) {
    const leftVal = evalBloodExpr(coal[0], ctx);
    if (leftVal !== null && leftVal !== undefined && leftVal !== false) {
      return leftVal;
    }
    return evalBloodExpr(coal[1], ctx);
  }

  // Logical OR / AND
  const orSplit = splitTopLevelByOperator(expr, '||');
  if (orSplit) {
    return Boolean(evalBloodExpr(orSplit[0], ctx)) || Boolean(evalBloodExpr(orSplit[1], ctx));
  }
  const andSplit = splitTopLevelByOperator(expr, '&&');
  if (andSplit) {
    return Boolean(evalBloodExpr(andSplit[0], ctx)) && Boolean(evalBloodExpr(andSplit[1], ctx));
  }

  // Comparisons
  for (const op of ['==', '!=', '>=', '<=', '>', '<'] as const) {
    const cmp = splitTopLevelByOperator(expr, op);
    if (cmp) {
      const l = evalBloodExpr(cmp[0], ctx);
      const r = evalBloodExpr(cmp[1], ctx);
      if (op === '==') return l === r;
      if (op === '!=') return l !== r;
      if (op === '>=') return Number(l) >= Number(r);
      if (op === '<=') return Number(l) <= Number(r);
      if (op === '>') return Number(l) > Number(r);
      if (op === '<') return Number(l) < Number(r);
    }
  }

  // Unary `!`
  if (expr.startsWith('!')) {
    return !evalBloodExpr(expr.slice(1), ctx);
  }

  // String literal (only if single top-level string without `+` outside)
  const addSplit = splitTopLevelByOperator(expr, '+');
  if (addSplit) {
    const l = evalBloodExpr(addSplit[0], ctx);
    const r = evalBloodExpr(addSplit[1], ctx);
    if (typeof l === 'string' || typeof r === 'string') {
      return `${String(l ?? '')}${String(r ?? '')}`;
    }
    return Number(l ?? 0) + Number(r ?? 0);
  }

  const subSplit = splitTopLevelByOperator(expr, '-');
  if (subSplit) {
    const l = evalBloodExpr(subSplit[0], ctx);
    const r = evalBloodExpr(subSplit[1], ctx);
    return Number(l ?? 0) - Number(r ?? 0);
  }

  if (expr === 'true') return true;
  if (expr === 'false') return false;
  if (/^-?[0-9]+(?:\.[0-9]+)?$/.test(expr)) return Number(expr);

  // Pure double-quoted string with `${...}` interpolation
  if (expr.startsWith('"') && expr.endsWith('"') && expr.length >= 2) {
    return interpolateStringLiteral(expr.slice(1, -1), ctx);
  }

  // Array literal `[a, b, c]`
  if (expr.startsWith('[') && expr.endsWith(']')) {
    const inner = expr.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevelArgs(inner).map((item) => evalBloodExpr(item, ctx));
  }

  // Struct literal `StructName { field: expr, shorthand }`
  const structMatch = expr.match(/^([A-Z][A-Za-z0-9_.]*)\s*\{([\s\S]*)\}$/);
  if (structMatch) {
    const fieldsSrc = structMatch[2].trim();
    const obj: Record<string, unknown> = {};
    if (fieldsSrc) {
      for (const seg of splitTopLevelArgs(fieldsSrc)) {
        const colon = seg.indexOf(':');
        if (colon === -1) {
          const k = seg.trim();
          if (k) obj[k] = ctx.env[k] ?? null;
        } else {
          const k = seg.slice(0, colon).trim();
          const vExpr = seg.slice(colon + 1).trim();
          obj[k] = evalBloodExpr(vExpr, ctx);
        }
      }
    }
    return obj;
  }

  // Function or method call `callee(arg1, arg2)`
  const openParen = expr.indexOf('(');
  if (openParen > 0 && expr.endsWith(')')) {
    const callee = expr.slice(0, openParen).trim();
    if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(callee)) {
      const innerArgs = expr.slice(openParen + 1, -1).trim();
      const argList = innerArgs ? splitTopLevelArgs(innerArgs) : [];
      return evalFunctionCall(callee, argList, ctx);
    }
  }

  // Field access ` variable.field `
  if (/^[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z0-9_]+$/.test(expr)) {
    const [varName, prop] = expr.split('.');
    const target = ctx.env[varName];
    if (Array.isArray(target) && /^[0-9]+$/.test(prop)) {
      return target[Number(prop)];
    }
    if (target && typeof target === 'object') {
      const rec = target as Record<string, unknown>;
      if (prop in rec) {
        return rec[prop];
      }
      if (rec.__managedStateDefaultZero) {
        return 0;
      }
    }
  }

  if (expr in ctx.env) {
    return ctx.env[expr];
  }

  return expr;
}

function splitStatements(blockContent: string): string[] {
  const lines = blockContent.split('\n');
  const stmts: string[] = [];
  let current = '';
  let depth = 0;
  let inStr = false;
  let escaped = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx];
    // strip line comments outside strings
    let cleanLine = '';
    for (let j = 0; j < rawLine.length; j++) {
      const ch = rawLine[j];
      if (!inStr && ch === '/' && rawLine[j + 1] === '/') break;
      if (ch === '"' && !escaped) inStr = !inStr;
      escaped = ch === '\\' && !escaped;
      if (!inStr) {
        if (ch === '{' || ch === '(' || ch === '[') depth++;
        else if (ch === '}' || ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
      }
      cleanLine += ch;
    }

    const trimmed = cleanLine.trim();
    if (!trimmed) continue;

    // Continuation lines like `?? fail ...` or `.method(...)` attach to previous statement
    if (
      depth === 0 &&
      stmts.length > 0 &&
      !current &&
      (trimmed.startsWith('??') || trimmed.startsWith('else ') || trimmed.startsWith('else{'))
    ) {
      current = stmts.pop()! + ' ' + trimmed;
      if (depth === 0) {
        stmts.push(current.trim());
        current = '';
      }
      continue;
    }

    current = current ? `${current}\n${trimmed}` : trimmed;

    // Peek ahead: if depth === 0, check if next non-empty line starts with `??` or `else`
    let nextContinues = false;
    if (depth === 0) {
      for (let k = idx + 1; k < lines.length; k++) {
        const nextTrim = lines[k].replace(/\/\/.*$/, '').trim();
        if (!nextTrim) continue;
        if (nextTrim.startsWith('??') || nextTrim.startsWith('else ') || nextTrim.startsWith('else{')) {
          nextContinues = true;
        }
        break;
      }
    }

    if (depth === 0 && !nextContinues) {
      stmts.push(current.trim());
      current = '';
    }
  }

  if (current.trim()) {
    stmts.push(current.trim());
  }
  return stmts;
}

function evalBlockStatements(blockSrc: string, ctx: EvalContext): unknown {
  const stmts = splitStatements(blockSrc);
  let lastVal: unknown = null;

  for (const stmtRaw of stmts) {
    const stmt = stmtRaw.replace(/;$/, '').trim();
    if (!stmt) continue;

    if (stmt.startsWith('return ')) {
      return evalBloodExpr(stmt.slice('return '.length), ctx);
    }

    if (stmt.startsWith('fail ')) {
      parseFailStatement(stmt, ctx);
    }

    // `if cond { ... }` (with optional `else { ... }`)
    if (stmt.startsWith('if ')) {
      const firstBrace = stmt.indexOf('{');
      if (firstBrace !== -1) {
        const condExpr = stmt.slice(3, firstBrace).trim();
        // Find matching closing brace for the `then` block
        let depth = 0;
        let thenEnd = -1;
        for (let i = firstBrace; i < stmt.length; i++) {
          if (stmt[i] === '{') depth++;
          else if (stmt[i] === '}') {
            depth--;
            if (depth === 0) {
              thenEnd = i;
              break;
            }
          }
        }
        if (thenEnd !== -1) {
          const thenBlock = stmt.slice(firstBrace + 1, thenEnd);
          const rest = stmt.slice(thenEnd + 1).trim();
          const condVal = Boolean(evalBloodExpr(condExpr, ctx));
          if (condVal) {
            lastVal = evalBlockStatements(thenBlock, ctx);
          } else if (rest.startsWith('else')) {
            const elseOpen = rest.indexOf('{');
            const elseClose = rest.lastIndexOf('}');
            if (elseOpen !== -1 && elseClose > elseOpen) {
              lastVal = evalBlockStatements(rest.slice(elseOpen + 1, elseClose), ctx);
            }
          }
          continue;
        }
      }
    }

    // `let [mut] ident [: Type] = expr`
    const letMatch = stmt.match(/^let\s+(?:mut\s+)?([A-Za-z_][A-Za-z0-9_]*)(?:\s*:[^=]+)?\s*=\s*([\s\S]+)$/);
    if (letMatch) {
      const varName = letMatch[1];
      const val = evalBloodExpr(letMatch[2], ctx);
      if (varName !== '_') {
        ctx.env[varName] = val;
      }
      lastVal = null;
      continue;
    }

    // Assignment `ident = expr`
    const assignMatch = stmt.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*([\s\S]+)$/);
    if (assignMatch && !stmt.includes('==') && assignMatch[1] in ctx.env) {
      const val = evalBloodExpr(assignMatch[2], ctx);
      ctx.env[assignMatch[1]] = val;
      lastVal = null;
      continue;
    }

    lastVal = evalBloodExpr(stmt, ctx);
  }

  return lastVal;
}

export function executeBloodCommandBody(
  cmd: ParsedCommand,
  args: Record<string, unknown>,
  state: RuntimeState,
  windowLabel = 'main',
): BloodInterpreterResult {
  if (!cmd.bodySource) {
    return {
      ok: true,
      value: {
        executed: cmd.name,
        source: cmd.filePath,
        args,
      },
      nextState: state,
    };
  }

  const env: Record<string, unknown> = {};
  for (const param of cmd.params) {
    if (param.name in args) {
      env[param.name] = args[param.name];
    } else {
      env[param.name] = defaultForBloodType(param.type);
    }
  }

  const ctx: EvalContext = {
    env,
    cmd,
    windowLabel,
    memFs: state.memFs,
    vaultRecords: state.vaultRecords ?? {},
    sqlRows: state.sqlRows,
    events: state.events,
    nextEventSeq: state.nextEventSeq,
    channels: state.channels ?? {},
  };

  try {
    const innerBody = stripOuterBlock(cmd.bodySource);
    const value = evalBlockStatements(innerBody, ctx);
    return {
      ok: true,
      value,
      nextState: {
        ...state,
        memFs: ctx.memFs,
        vaultRecords: ctx.vaultRecords,
        sqlRows: ctx.sqlRows,
        events: ctx.events,
        nextEventSeq: ctx.nextEventSeq,
        channels: ctx.channels,
      },
    };
  } catch (err) {
    if (err instanceof BloodFailSignal) {
      return {
        ok: false,
        error: {
          code: err.code,
          message: err.detailMessage,
        },
        nextState: {
          ...state,
          memFs: ctx.memFs,
          sqlRows: ctx.sqlRows,
          events: ctx.events,
          nextEventSeq: ctx.nextEventSeq,
          channels: ctx.channels,
        },
      };
    }
    return {
      ok: false,
      error: {
        code: 'HandlerFailed',
        message: `Blood @command 실행 오류(${cmd.name}): ${(err as Error).message}`,
      },
      nextState: state,
    };
  }
}
