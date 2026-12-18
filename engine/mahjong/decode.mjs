// Reconstruct upstream-compatible Safetensors without quantized inference kernels.
const magic = [77, 73, 75, 73, 82, 81, 49, 0];
const floats = new Float32Array(1);
const words = new Uint32Array(floats.buffer);
const groupSize = 32;
const fail = (message) => {
  throw new Error("Mikiri Q: " + message);
};
function fp16(raw) {
  const e = (raw >>> 10) & 31,
    m = raw & 1023;
  if (raw >= 0x7c00 || raw === 0) fail("invalid scale");
  return e === 0 ? m * 2 ** -24 : (1024 + m) * 2 ** (e - 25);
}
export function decodeMikiriQuantized(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 16 || !magic.every((b, i) => b === bytes[i])) fail("invalid magic");
  const src = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bits = src.getUint32(8, true),
    size = src.getUint32(12, true);
  if (
    (bits !== 2 && bits !== 4 && bits !== 8) ||
    size < 16 ||
    size > 1_000_000 ||
    16 + size > bytes.length
  )
    fail("invalid header size or precision");
  const hdr = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(16, 16 + size)),
  );
  if (
    !hdr ||
    Array.isArray(hdr) ||
    typeof hdr.__metadata__?.mikiri !== "string" ||
    JSON.parse(hdr.__metadata__.mikiri)?.schema !== "mikiri_v1"
  )
    fail("not Mikiri v1");
  const rows = Object.entries(hdr).filter(([k]) => k !== "__metadata__");
  for (const [, t] of rows) {
    if (
      !t ||
      !["BF16", "F32"].includes(t.dtype) ||
      !Array.isArray(t.data_offsets) ||
      t.data_offsets.length !== 2 ||
      !t.data_offsets.every(Number.isSafeInteger) ||
      !Array.isArray(t.shape) ||
      t.shape.length > 8 ||
      !t.shape.every((d) => Number.isSafeInteger(d) && d > 0)
    )
      fail("invalid tensor");
  }
  rows.sort(([, a], [, b]) => a.data_offsets[0] - b.data_offsets[0]);
  let total = 0,
    packed = 16 + size;
  for (const [, t] of rows) {
    const [a, b] = t.data_offsets,
      n = t.shape.reduce((acc, d) => acc * d, 1);
    if (a !== total || b > 64 * 1024 * 1024 || b <= a || b - a !== n * (t.dtype === "BF16" ? 2 : 4))
      fail("invalid tensor extent");
    total = b;
    packed += t.shape.length < 2 ? b - a : Math.ceil(n / groupSize) * 2 + Math.ceil((n * bits) / 8);
  }
  if (total === 0 || packed !== bytes.length) fail("truncated or trailing data");
  const out = new Uint8Array(8 + size + total);
  const dst = new DataView(out.buffer);
  dst.setUint32(0, size, true);
  out.set(bytes.subarray(16, 16 + size), 8);
  let offset = 16 + size;
  for (const [, t] of rows) {
    const [a, b] = t.data_offsets,
      base = 8 + size + a;
    if (t.shape.length < 2) {
      out.set(bytes.subarray(offset, offset + b - a), base);
      offset += b - a;
      continue;
    }
    const isBF16 = t.dtype === "BF16",
      stride = isBF16 ? 2 : 4,
      n = (b - a) / stride;
    const qStart = offset + Math.ceil(n / groupSize) * 2;
    let scale = 1,
      zero = 1;
    for (let i = 0; i < n; i++) {
      if (i % groupSize === 0) {
        const rawScale = src.getUint16(offset + (i / groupSize) * 2, true);
        zero = rawScale & 0x8000 ? 2 : 1;
        scale = fp16(bits === 2 ? rawScale & 0x7fff : rawScale);
      }
      let q;
      if (bits === 2) {
        q = ((bytes[qStart + (i >>> 2)] >>> ((i & 3) * 2)) & 3) - zero;
      } else if (bits === 4) {
        const nibble = (bytes[qStart + (i >>> 1)] >>> ((i & 1) * 4)) & 15;
        if (nibble === 8) fail("reserved int4 value");
        q = nibble < 8 ? nibble : nibble - 16;
      } else {
        q = src.getInt8(qStart + i);
        if (q === -128) fail("reserved int8 value");
      }
      const pos = base + i * stride;
      if (isBF16) {
        floats[0] = q * scale;
        const u = words[0];
        dst.setUint16(pos, (u + 0x7fff + ((u >>> 16) & 1)) >>> 16, true);
      } else {
        dst.setFloat32(pos, q * scale, true);
      }
    }
    const used = (n * bits) % 8;
    if (used && bytes[qStart + Math.floor((n * bits) / 8)] >>> used)
      fail("invalid quantized padding");
    offset = qStart + Math.ceil((n * bits) / 8);
  }
  return out;
}
export function isMikiriQuantized(bytes) {
  return magic.every((b, i) => bytes[i] === b);
}
