// Zero-dependency PKZIP reader supporting Store (method 0) and raw Deflate (method 8)
// using standard Web Streams DecompressionStream('deflate-raw') (available in modern browsers & Node 20+).

const TEXT_FILE_EXT_RE = /\.(json|toml|rs|blood|ts|tsx|js|jsx|mjs|cjs|vue|svelte|html|css|md|txt|yml|yaml|plist|h|c|cpp|m|swift|kt)$/i;
const IGNORED_PATH_RE = /(?:^|\/)(?:node_modules|target|dist|\.git|__MACOSX|\.DS_Store)(?:\/|$)/;

async function inflateRawDeflate(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('이 런타임에서 DecompressionStream(deflate-raw)을 사용할 수 없습니다.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  await writer.write(compressed as unknown as BufferSource);
  await writer.close();

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function normalizeUploadedRepoPaths(rawFiles: Record<string, string>): Record<string, string> {
  const entries = Object.entries(rawFiles)
    .map(([p, content]) => [p.replace(/\\/g, '/').replace(/^\/+/, ''), content] as const)
    .filter(([p]) => Boolean(p) && !IGNORED_PATH_RE.test(p));

  if (entries.length === 0) return {};

  // Strip a single shared top-level archive folder if all files share it (e.g. "my-tauri-app/src-tauri/...")
  const firstSegments = new Set(
    entries
      .map(([p]) => {
        const slashIdx = p.indexOf('/');
        return slashIdx > 0 ? p.slice(0, slashIdx) : '';
      }),
  );

  const sharedRoot =
    firstSegments.size === 1 &&
    !firstSegments.has('') &&
    !firstSegments.has('src-tauri') &&
    !firstSegments.has('src') &&
    !firstSegments.has('capabilities')
      ? Array.from(firstSegments)[0]
      : '';

  const normalized: Record<string, string> = {};
  for (const [p, content] of entries) {
    const cleanPath = sharedRoot && p.startsWith(`${sharedRoot}/`) ? p.slice(sharedRoot.length + 1) : p;
    if (cleanPath && !IGNORED_PATH_RE.test(cleanPath)) {
      normalized[cleanPath] = content;
    }
  }
  return normalized;
}

export async function readZipArchive(bytes: Uint8Array): Promise<Record<string, string>> {
  if (bytes.byteLength < 22) {
    throw new Error('유효한 ZIP 아카이브가 아닙니다 (파일 크기 부족).');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  // Locate End of Central Directory (EOCD) signature 0x06054b50 searching backwards
  let eocdOffset = -1;
  const minSearch = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= minSearch; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('ZIP End of Central Directory(PK\\x05\\x06) 헤더를 찾을 수 없습니다.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);
  const extracted: Record<string, string> = {};

  let cdCursor = centralDirOffset;
  for (let idx = 0; idx < totalEntries; idx++) {
    if (cdCursor + 46 > bytes.byteLength) break;
    const sig = view.getUint32(cdCursor, true);
    if (sig !== 0x02014b50) break;

    const method = view.getUint16(cdCursor + 10, true);
    const compressedSize = view.getUint32(cdCursor + 20, true);
    const fileNameLen = view.getUint16(cdCursor + 28, true);
    const extraLen = view.getUint16(cdCursor + 30, true);
    const commentLen = view.getUint16(cdCursor + 32, true);
    const localHeaderOffset = view.getUint32(cdCursor + 42, true);

    const rawName = decoder.decode(bytes.subarray(cdCursor + 46, cdCursor + 46 + fileNameLen));
    cdCursor += 46 + fileNameLen + extraLen + commentLen;

    if (!rawName || rawName.endsWith('/') || IGNORED_PATH_RE.test(rawName)) {
      continue;
    }
    if (!TEXT_FILE_EXT_RE.test(rawName) && !rawName.endsWith('Cargo.lock')) {
      continue;
    }
    if (localHeaderOffset + 30 > bytes.byteLength) continue;
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.byteLength) continue;

    const payload = bytes.subarray(dataStart, dataEnd);
    let rawBytes: Uint8Array;
    if (method === 0) {
      rawBytes = payload;
    } else if (method === 8) {
      rawBytes = await inflateRawDeflate(payload);
    } else {
      continue;
    }

    extracted[rawName] = decoder.decode(rawBytes);
  }

  return normalizeUploadedRepoPaths(extracted);
}
