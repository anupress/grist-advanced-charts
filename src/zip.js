// A ZIP file with no compression, for downloading several pictures at once: a browser asks about, or
// blocks, a page that saves many files one after another. PNGs are already compressed, so storing
// them as they are loses nothing.
// ponytail: no ZIP64, so up to 65,535 files and 4 GB; a page of QR codes is a few MB.

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u16 = (...v) => v.flatMap((n) => [n & 255, (n >>> 8) & 255]);
const u32 = (...v) => v.flatMap((n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);

/** [{ name, bytes: Uint8Array }] as the parts of one .zip, ready for new Blob(). */
export function zipParts(files) {
  const parts = [], directory = [];
  let offset = 0, dirSize = 0;
  for (const { name, bytes } of files) {
    const n = new TextEncoder().encode(name);
    // version 2.0, UTF-8 names, stored, 1 January 1980 (the earliest date the format has)
    const common = [...u16(20, 0x0800, 0, 0, 33), ...u32(crc32(bytes), bytes.length, bytes.length), ...u16(n.length, 0)];
    const local = new Uint8Array([...u32(0x04034b50), ...common, ...n]);
    const entry = new Uint8Array([...u32(0x02014b50), ...u16(20), ...common, ...u16(0, 0, 0), ...u32(0, offset), ...n]);
    parts.push(local, bytes); directory.push(entry);
    offset += local.length + bytes.length; dirSize += entry.length;
  }
  return [...parts, ...directory, new Uint8Array([...u32(0x06054b50), ...u16(0, 0, files.length, files.length), ...u32(dirSize, offset), ...u16(0)])];
}
