// Archives locales sans dépendance. Écriture ZIP stockée, lecture stockée ou Deflate.
const table = Uint32Array.from({
  length: 256
}, (_, i) => {
  for (let n = 0; n < 8; n++) i = i & 1 ? 0xedb88320 ^ i >>> 1 : i >>> 1;
  return i;
});

function crc(bytes) {
  let x = -1;
  for (const b of bytes) x = table[(x ^ b) & 255] ^ x >>> 8;
  return ~x >>> 0;
}
const utf = new TextEncoder();
const decode = new TextDecoder();

function header(size, fields) {
  const buffer = new ArrayBuffer(size),
    view = new DataView(buffer);
  for (const [at, n, width = 2] of fields) view['setUint' + width * 8](at, n, true);
  return buffer;
}

export function archive(files, type = 'application/zip') {
  const local = [],
    central = [];
  let offset = 0,
    len = 0;
  for (const [path, data] of Object.entries(files)) {
    const name = utf.encode(path),
      bytes = typeof data === 'string' ? utf.encode(data) : data;
    const fields = [[4, 20], [6, 2048], [12, 33], [14, crc(bytes), 4], [18, bytes.length, 4], [22, bytes.length, 4], [26, name.length]];
    local.push(header(30, [[0, 0x04034b50, 4], ...fields]), name, bytes);
    central.push(header(46, [[0, 0x02014b50, 4], [4, 20], ...fields.map(([pos, ...rest]) => [pos + 2, ...rest]), [42, offset, 4]]), name);
    offset += 30 + name.length + bytes.length;
    len += 46 + name.length;
  }
  const count = central.length / 2;
  if (count >= 65535 || offset + len > 500e6) throw Error('Archive trop volumineuse');
  return new Blob([...local, ...central, header(22, [[0, 0x06054b50, 4], [8, count], [10, count], [12, len, 4], [16, offset, 4]])], {
    type
  });
}

export async function unpack(file) {
  const invalid = () => {
    throw Error('Archive endommagée, protégée ou trop volumineuse');
  };
  if (file.size > 501e6) invalid();
  const buf = await file.arrayBuffer(),
    v = new DataView(buf);
  const u = i => v.getUint16(i, true),
    d = i => v.getUint32(i, true);
  let end = buf.byteLength - 22;
  while (end >= 0 && d(end) !== 0x06054b50) end--;
  if (end < 0) invalid();
  const files = new Map();
  let at = d(end + 16),
    budget = 501e6;
  for (let i = 0; i < u(end + 10); i++) {
    if (d(at) !== 0x02014b50 || u(at + 8) & 1) invalid();
    const name = decode.decode(new Uint8Array(buf, at + 46, u(at + 28)));
    const method = u(at + 10),
      size = d(at + 24),
      start = d(at + 42);
    if (files.has(name) || ![0, 8].includes(method) || d(start) !== 0x04034b50 || (budget -= size) < 0) invalid();
    if (u(start + 8) !== method || decode.decode(new Uint8Array(buf, start + 30, u(start + 26))) !== name) invalid();
    const raw = new Uint8Array(buf, start + 30 + u(start + 26) + u(start + 28), d(at + 20));
    let bytes = raw;
    if (method === 8) {
      bytes = new Uint8Array(size);
      let pos = 0;
      const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      while (true) {
        const {
          done,
          value
        } = await reader.read();
        if (done) break;
        if (pos + value.length > size) {
          await reader.cancel();
          invalid();
        }
        bytes.set(value, pos);
        pos += value.length;
      }
      if (pos !== size) invalid();
    }
    if (bytes.length !== size || crc(bytes) !== d(at + 16)) invalid();
    files.set(name, bytes);
    at += 46 + u(at + 28) + u(at + 30) + u(at + 32);
  }
  return files;
}
