/**
 * Publishes the single-file build: DeckOfCreation.html in the project root and
 * an itch.io upload zip with that file as index.html.
 */
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';

const root = new URL('../', import.meta.url);
const built = new URL('dist/index.html', root);
const html = new URL('DeckOfCreation.html', root);
const zip = new URL('DeckOfCreation-itch.zip', root);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A minimal zip archive holding one deflated file. */
function zipSingle(name, data) {
  const file = Buffer.from(name, 'utf8');
  const packed = deflateRawSync(data, { level: 9 });
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(0x21, 12); // 1980-01-01, keeps builds reproducible
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(file.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  local.copy(central, 6, 4, 30);
  central.writeUInt32LE(0, 42);
  const offset = local.length + file.length + packed.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + file.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([local, file, packed, central, file, end]);
}

await copyFile(built, html);
const data = await readFile(html);
const archive = zipSingle('index.html', data);
await writeFile(zip, archive);
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
console.log(`DeckOfCreation.html ${mb(data.length)} · DeckOfCreation-itch.zip ${mb(archive.length)}`);
