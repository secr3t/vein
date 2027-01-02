export type DiffLineKind = 'same' | 'add' | 'remove';

export interface UnifiedDiffLine {
  kind: DiffLineKind;
  oldLineNumber: number | null;
  newLineNumber: number | null;
  text: string;
}

export interface SideBySideDiffRow {
  leftLineNumber: number | null;
  leftText: string;
  leftKind: 'same' | 'remove' | 'empty';
  rightLineNumber: number | null;
  rightText: string;
  rightKind: 'same' | 'add' | 'empty';
}

export interface DiffReport {
  unified: UnifiedDiffLine[];
  sideBySide: SideBySideDiffRow[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
}

export function computeLineDiff(beforeText: string, afterText: string): DiffReport {
  const a = beforeText.replace(/\r\n/g, '\n').split('\n');
  const b = afterText.replace(/\r\n/g, '\n').split('\n');

  // Guard against quadratic blowup on very large files (> 900 lines)
  if (a.length * b.length > 810_000) {
    const maxLen = Math.max(a.length, b.length);
    const unified: UnifiedDiffLine[] = [];
    const sideBySide: SideBySideDiffRow[] = [];
    let addedCount = 0;
    let removedCount = 0;
    let unchangedCount = 0;

    for (let i = 0; i < maxLen; i++) {
      const left = i < a.length ? a[i] : null;
      const right = i < b.length ? b[i] : null;
      if (left === right && left !== null) {
        unchangedCount++;
        unified.push({ kind: 'same', oldLineNumber: i + 1, newLineNumber: i + 1, text: left });
        sideBySide.push({
          leftLineNumber: i + 1,
          leftText: left,
          leftKind: 'same',
          rightLineNumber: i + 1,
          rightText: left,
          rightKind: 'same',
        });
      } else {
        if (left !== null) {
          removedCount++;
          unified.push({ kind: 'remove', oldLineNumber: i + 1, newLineNumber: null, text: left });
        }
        if (right !== null) {
          addedCount++;
          unified.push({ kind: 'add', oldLineNumber: null, newLineNumber: i + 1, text: right });
        }
        sideBySide.push({
          leftLineNumber: left !== null ? i + 1 : null,
          leftText: left ?? '',
          leftKind: left !== null ? 'remove' : 'empty',
          rightLineNumber: right !== null ? i + 1 : null,
          rightText: right ?? '',
          rightKind: right !== null ? 'add' : 'empty',
        });
      }
    }

    return { unified, sideBySide, addedCount, removedCount, unchangedCount };
  }

  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const unified: UnifiedDiffLine[] = [];
  let i = 0;
  let j = 0;
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      unchangedCount++;
      unified.push({ kind: 'same', oldLineNumber: i + 1, newLineNumber: j + 1, text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      removedCount++;
      unified.push({ kind: 'remove', oldLineNumber: i + 1, newLineNumber: null, text: a[i] });
      i++;
    } else {
      addedCount++;
      unified.push({ kind: 'add', oldLineNumber: null, newLineNumber: j + 1, text: b[j] });
      j++;
    }
  }
  while (i < m) {
    removedCount++;
    unified.push({ kind: 'remove', oldLineNumber: i + 1, newLineNumber: null, text: a[i] });
    i++;
  }
  while (j < n) {
    addedCount++;
    unified.push({ kind: 'add', oldLineNumber: null, newLineNumber: j + 1, text: b[j] });
    j++;
  }

  // Pair adjacent remove/add blocks into clean side-by-side rows
  const sideBySide: SideBySideDiffRow[] = [];
  let idx = 0;
  while (idx < unified.length) {
    const item = unified[idx];
    if (item.kind === 'same') {
      sideBySide.push({
        leftLineNumber: item.oldLineNumber,
        leftText: item.text,
        leftKind: 'same',
        rightLineNumber: item.newLineNumber,
        rightText: item.text,
        rightKind: 'same',
      });
      idx++;
      continue;
    }

    const removes: UnifiedDiffLine[] = [];
    const adds: UnifiedDiffLine[] = [];
    while (idx < unified.length && unified[idx].kind === 'remove') {
      removes.push(unified[idx++]);
    }
    while (idx < unified.length && unified[idx].kind === 'add') {
      adds.push(unified[idx++]);
    }

    const pairLen = Math.max(removes.length, adds.length);
    for (let k = 0; k < pairLen; k++) {
      const rem = removes[k];
      const ad = adds[k];
      sideBySide.push({
        leftLineNumber: rem ? rem.oldLineNumber : null,
        leftText: rem ? rem.text : '',
        leftKind: rem ? 'remove' : 'empty',
        rightLineNumber: ad ? ad.newLineNumber : null,
        rightText: ad ? ad.text : '',
        rightKind: ad ? 'add' : 'empty',
      });
    }
  }

  return {
    unified,
    sideBySide,
    addedCount,
    removedCount,
    unchangedCount,
  };
}
