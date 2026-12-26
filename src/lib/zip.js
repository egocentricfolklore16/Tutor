// A small ZIP writer (files are stored as they are, not compressed), so a download can hold more than one file.
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Writes numbers in the byte order that ZIP uses. Each field is [size in bytes, value].
function record(fields) {
  const bytes = new DataView(new ArrayBuffer(fields.reduce((total, [size]) => total + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 4) bytes.setUint32(at, value, true);
    else bytes.setUint16(at, value, true);
    at += size;
  }
  return new Uint8Array(bytes.buffer);
}

/** No absolute paths or "..", so unpacking can't write outside its folder, and no characters Windows refuses. */
const safeName = (name) =>
  // eslint-disable-next-line no-control-regex
  name.split("/").map((part) => part.replace(/[\u0000-\u001f<>:"\\|?*]/g, "_").replace(/^\.+$/, "_")).filter(Boolean).join("/");

/** @param files [{ name, content }], where content is text or bytes. */
export function makeZip(files, now = new Date()) {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const encoder = new TextEncoder();
  const parts = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;

  for (const { name, content } of files) {
    const path = encoder.encode(safeName(name));
    const bytes = typeof content === "string" ? encoder.encode(content) : content;
    // Version, "names are UTF-8", stored, time, date, checksum, size twice, name length, no extras.
    const shared = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, date], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, path.length], [2, 0]];
    const header = record([[4, 0x04034b50], ...shared]);
    const entry = record([[4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]);
    parts.push(header, path, bytes);
    directory.push(entry, path);
    offset += header.length + path.length + bytes.length;
    directorySize += entry.length + path.length;
  }

  const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, directorySize], [4, offset], [2, 0]]);
  return new Blob([...parts, ...directory, end], { type: "application/zip" });
}
