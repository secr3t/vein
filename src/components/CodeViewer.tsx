import React from 'react';
import { FileLanguage } from '../framework/veinFiles';

interface CodeViewerProps {
  code: string;
  language: FileLanguage;
  highlightLine?: number | null;
}

const BLOOD_KEYWORDS = new Set([
  'module',
  'import',
  'pub',
  'fn',
  'struct',
  'enum',
  'trait',
  'impl',
  'for',
  'service',
  'extern',
  'needs',
  'fails',
  'fail',
  'provide',
  'test',
  'assert',
  'let',
  'mut',
  'if',
  'else',
  'match',
  'try',
  'catch',
  'defer',
  'move',
  'loop',
  'break',
  'continue',
  'return',
  'scope',
  'spawn',
  'true',
  'false',
]);

const TS_KEYWORDS = new Set([
  'export',
  'import',
  'from',
  'interface',
  'declare',
  'global',
  'function',
  'async',
  'await',
  'const',
  'let',
  'return',
  'if',
  'throw',
  'new',
  'void',
  'unknown',
  'string',
  'number',
  'boolean',
]);

const C_KEYWORDS = new Set([
  'typedef',
  'struct',
  'extern',
  'static',
  'const',
  'void',
  'return',
  'if',
  'else',
  'while',
  'for',
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'uint64_t',
  'int',
  'char',
  'nullptr',
  'NULL',
]);

const SWIFT_KEYWORDS = new Set([
  'import',
  'final',
  'class',
  'struct',
  'public',
  'private',
  'override',
  'func',
  'let',
  'var',
  'if',
  'else',
  'return',
  'true',
  'false',
  'nil',
]);

const KOTLIN_KEYWORDS = new Set([
  'package',
  'import',
  'class',
  'inner',
  'companion',
  'object',
  'init',
  'private',
  'external',
  'override',
  'fun',
  'val',
  'var',
  'lateinit',
  'return',
  'true',
  'false',
  'as',
]);

function highlightLineTokens(line: string, language: FileLanguage): React.ReactNode {
  if (language === 'markdown') {
    if (line.startsWith('#')) {
      return <span className="font-semibold text-slate-900">{line}</span>;
    }
    if (line.startsWith('```')) {
      return <span className="text-slate-400">{line}</span>;
    }
    return <span className="text-slate-700">{line}</span>;
  }

  // Comments & preprocessor
  const commentPrefix = language === 'toml' || language === 'yaml' ? '#' : '//';
  const trimmed = line.trimStart();
  if (language !== 'json' && trimmed.startsWith(commentPrefix)) {
    return <span className="text-slate-400">{line}</span>;
  }
  if (language === 'c' && trimmed.startsWith('#')) {
    return <span className="text-red-700 font-medium">{line}</span>;
  }

  // Tokenize strings, attributes (@derive, @command, @repr, @export, @interface), keywords, numbers
  const tokenRegex = /("(?:[^"\\]|\\.)*"|@[A-Za-z_][A-Za-z0-9_]*|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b)/g;
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      parts.push(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('"')) {
      parts.push(
        <span key={key++} className="text-emerald-700">
          {token}
        </span>,
      );
    } else if (token.startsWith('@')) {
      parts.push(
        <span key={key++} className="text-red-700 font-medium">
          {token}
        </span>,
      );
    } else if (/^\d/.test(token)) {
      parts.push(
        <span key={key++} className="text-amber-700">
          {token}
        </span>,
      );
    } else if (
      (language === 'blood' && BLOOD_KEYWORDS.has(token)) ||
      (language === 'typescript' && TS_KEYWORDS.has(token)) ||
      (language === 'c' && C_KEYWORDS.has(token)) ||
      (language === 'swift' && SWIFT_KEYWORDS.has(token)) ||
      (language === 'kotlin' && KOTLIN_KEYWORDS.has(token))
    ) {
      parts.push(
        <span key={key++} className="text-indigo-700 font-medium">
          {token}
        </span>,
      );
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(token) && language !== 'json' && language !== 'yaml') {
      parts.push(
        <span key={key++} className="text-sky-800">
          {token}
        </span>,
      );
    } else {
      parts.push(token);
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < line.length) {
    parts.push(line.slice(lastIdx));
  }
  return parts.length > 0 ? parts : ' ';
}

export function CodeViewer({ code, language, highlightLine }: CodeViewerProps) {
  const lines = code.split('\n');

  return (
    <div className="overflow-auto bg-white font-mono text-[13px] leading-6">
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((line, index) => {
            const lineNum = index + 1;
            const isHighlighted = highlightLine === lineNum;
            return (
              <tr
                key={lineNum}
                className={isHighlighted ? 'bg-red-50' : 'hover:bg-slate-50/70'}
              >
                <td className="select-none w-12 pr-4 pl-3 text-right text-xs text-slate-400 tabular-nums align-top border-r border-slate-100 bg-slate-50/60">
                  {lineNum}
                </td>
                <td className="pl-4 pr-6 whitespace-pre text-slate-800 align-top">
                  {highlightLineTokens(line, language)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
