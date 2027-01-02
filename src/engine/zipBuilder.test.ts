import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZipArchive, crc32 } from './zipBuilder';

test('crc32 matches standard IEEE 802.3 checksum for "123456789"', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(crc32(bytes), 0xcbf43926);
});

test('buildZipArchive produces valid PKZIP local header and EOCD signatures', () => {
  const zip = buildZipArchive({
    'blood.toml': '[workspace]\nname = "vein"\n',
    'packages/vein-core/src/ipc.blood': 'module vein.ipc\n',
  });
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

  // Starts with PK\x03\x04
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // Ends with EOCD signature PK\x05\x06 at zip.length - 22
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
  // Entry count == 2
  assert.equal(view.getUint16(zip.length - 12, true), 2);
});

test('readZipArchive round-trips Store (method=0) and Deflate (method=8) ZIP archives and strips shared root folder', async () => {
  const { readZipArchive } = await import('./zipReader');

  const input = {
    'my-tauri-repo/Cargo.toml': '[package]\nname = "demo"\n',
    'my-tauri-repo/src-tauri/src/lib.rs': '#[tauri::command]\npub fn ping() -> String { "pong".into() }\n',
  };
  const storeBytes = buildZipArchive(input);
  const extracted = await readZipArchive(storeBytes);
  assert.equal(Object.keys(extracted).length, 2);
  assert.equal(extracted['Cargo.toml'], input['my-tauri-repo/Cargo.toml']);
  assert.equal(extracted['src-tauri/src/lib.rs'], input['my-tauri-repo/src-tauri/src/lib.rs']);

  // Also test raw Deflate (compression method = 8)
  const rawPayload = new TextEncoder().encode('hello deflate tauri v2 migrator '.repeat(12));
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  await writer.write(rawPayload);
  await writer.close();
  const compressedBuf = new Uint8Array(await new Response(cs.readable).arrayBuffer());

  // Build minimal valid single-file Deflate ZIP
  const nameBytes = new TextEncoder().encode('repo/README.md');
  const localHeader = new Uint8Array(30 + nameBytes.length);
  const lv = new DataView(localHeader.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(4, 20, true);
  lv.setUint16(8, 8, true); // method 8 = deflate
  lv.setUint32(14, crc32(rawPayload), true);
  lv.setUint32(18, compressedBuf.length, true);
  lv.setUint32(22, rawPayload.length, true);
  lv.setUint16(26, nameBytes.length, true);
  localHeader.set(nameBytes, 30);

  const cdHeader = new Uint8Array(46 + nameBytes.length);
  const cv = new DataView(cdHeader.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(10, 8, true);
  cv.setUint32(16, crc32(rawPayload), true);
  cv.setUint32(20, compressedBuf.length, true);
  cv.setUint32(24, rawPayload.length, true);
  cv.setUint16(28, nameBytes.length, true);
  cv.setUint32(42, 0, true);
  cdHeader.set(nameBytes, 46);

  const cdOffset = localHeader.length + compressedBuf.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, cdHeader.length, true);
  ev.setUint32(16, cdOffset, true);

  const deflateZip = new Uint8Array(cdOffset + cdHeader.length + eocd.length);
  deflateZip.set(localHeader, 0);
  deflateZip.set(compressedBuf, localHeader.length);
  deflateZip.set(cdHeader, cdOffset);
  deflateZip.set(eocd, cdOffset + cdHeader.length);

  const deflateExtracted = await readZipArchive(deflateZip);
  assert.equal(deflateExtracted['README.md'], new TextDecoder().decode(rawPayload));
});

test('VEIN_FRAMEWORK_FILES includes .gitattributes with Blood LF and GitHub Linguist rules', async () => {
  const { VEIN_FRAMEWORK_FILES } = await import('../framework/veinFiles');
  const gitattributes = VEIN_FRAMEWORK_FILES.find((f) => f.path === '.gitattributes');
  assert.ok(gitattributes, '.gitattributes should exist in VEIN_FRAMEWORK_FILES');
  assert.ok(gitattributes.content.includes('*.blood text eol=lf'));
  assert.ok(gitattributes.content.includes('*.blood linguist-detectable=true linguist-language=Rust'));
  assert.ok(gitattributes.content.includes('*.gen.ts linguist-generated=true'));
});

