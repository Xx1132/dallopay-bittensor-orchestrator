// Keccak-256 (Ethereum flavour, pre-NIST padding 0x01) in BigInt-free 32-bit lanes.
const RC = [
  [0x00000001, 0x00000000], [0x00008082, 0x00000000], [0x0000808a, 0x80000000], [0x80008000, 0x80000000],
  [0x0000808b, 0x00000000], [0x80000001, 0x00000000], [0x80008081, 0x80000000], [0x00008009, 0x80000000],
  [0x0000008a, 0x00000000], [0x00000088, 0x00000000], [0x80008009, 0x00000000], [0x8000000a, 0x00000000],
  [0x8000808b, 0x00000000], [0x0000008b, 0x80000000], [0x00008089, 0x80000000], [0x00008003, 0x80000000],
  [0x00008002, 0x80000000], [0x00000080, 0x80000000], [0x0000800a, 0x00000000], [0x8000000a, 0x80000000],
  [0x80008081, 0x80000000], [0x00008080, 0x80000000], [0x80000001, 0x00000000], [0x80008008, 0x80000000],
];
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];

function rotl64(lo, hi, n) {
  if (n === 0) return [lo, hi];
  if (n >= 32) { [lo, hi] = [hi, lo]; n -= 32; }
  if (n === 0) return [lo, hi];
  return [((lo << n) | (hi >>> (32 - n))) >>> 0, ((hi << n) | (lo >>> (32 - n))) >>> 0];
}

function keccakF(s) { // s: Uint32Array(50) lo/hi pairs
  const C = new Uint32Array(10), B = new Uint32Array(50);
  for (let r = 0; r < 24; r++) {
    for (let x = 0; x < 5; x++) {
      C[2 * x] = s[2 * x] ^ s[2 * x + 10] ^ s[2 * x + 20] ^ s[2 * x + 30] ^ s[2 * x + 40];
      C[2 * x + 1] = s[2 * x + 1] ^ s[2 * x + 11] ^ s[2 * x + 21] ^ s[2 * x + 31] ^ s[2 * x + 41];
    }
    for (let x = 0; x < 5; x++) {
      const [rl, rh] = rotl64(C[2 * ((x + 1) % 5)], C[2 * ((x + 1) % 5) + 1], 1);
      const dl = C[2 * ((x + 4) % 5)] ^ rl, dh = C[2 * ((x + 4) % 5) + 1] ^ rh;
      for (let y = 0; y < 5; y++) { s[2 * (x + 5 * y)] ^= dl; s[2 * (x + 5 * y) + 1] ^= dh; }
    }
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
      const i = x + 5 * y, j = y + 5 * ((2 * x + 3 * y) % 5);
      const [l, h] = rotl64(s[2 * i], s[2 * i + 1], ROT[i]);
      B[2 * j] = l; B[2 * j + 1] = h;
    }
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
      const i = x + 5 * y, a = (x + 1) % 5 + 5 * y, b = (x + 2) % 5 + 5 * y;
      s[2 * i] = B[2 * i] ^ (~B[2 * a] & B[2 * b]);
      s[2 * i + 1] = B[2 * i + 1] ^ (~B[2 * a + 1] & B[2 * b + 1]);
    }
    s[0] ^= RC[r][0]; s[1] ^= RC[r][1];
  }
}

function sponge256(input, pad) {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const rate = 136; const padLen = rate - (data.length % rate);
  const msg = new Uint8Array(data.length + padLen); msg.set(data);
  msg[data.length] |= pad; msg[msg.length - 1] |= 0x80;
  const s = new Uint32Array(50);
  for (let off = 0; off < msg.length; off += rate) {
    for (let i = 0; i < rate / 4; i++) {
      s[i] ^= (msg[off + 4 * i] | (msg[off + 4 * i + 1] << 8) | (msg[off + 4 * i + 2] << 16) | (msg[off + 4 * i + 3] << 24)) >>> 0;
    }
    keccakF(s);
  }
  let out = '';
  for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) out += ((s[i] >>> (8 * k)) & 0xff).toString(16).padStart(2, '0');
  return out;
}

/** Keccak-256 as Ethereum uses it (padding 0x01). */
export const keccak256 = (input) => sponge256(input, 0x01);
/** NIST SHA3-256 (padding 0x06): what a Bittensor synapse uses for computed_body_hash. */
export const sha3_256 = (input) => sponge256(input, 0x06);

/** EIP-55 mixed-case checksum. */
export function toChecksumAddress(addr) {
  const a = addr.toLowerCase().replace(/^0x/, '');
  const h = keccak256(a);
  return '0x' + [...a].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('');
}
export function checksumStatus(addr) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return 'invalid';
  const body = addr.slice(2);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return 'unchecksummed';
  return toChecksumAddress(addr) === addr ? 'valid' : 'bad_checksum';
}
