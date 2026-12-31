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
