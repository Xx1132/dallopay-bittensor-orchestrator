// Minimal xxHash64 (BigInt) used to build Substrate storage keys (twox128 / twox64Concat).
const M = (1n << 64n) - 1n;
const P1 = 11400714785074694791n, P2 = 14029467366897019727n, P3 = 1609587929392839161n,
  P4 = 9650029242287828579n, P5 = 2870177450012600261n;
const rotl = (x, r) => ((x << BigInt(r)) | (x >> BigInt(64 - r))) & M;
const round = (acc, lane) => (rotl((acc + lane * P2) & M, 31) * P1) & M;
const merge = (acc, v) => ((((acc ^ round(0n, v)) * P1) & M) + P4) & M;
const u64 = (b, i) => { let v = 0n; for (let k = 7; k >= 0; k--) v = (v << 8n) | BigInt(b[i + k]); return v; };
const u32 = (b, i) => BigInt(b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + (BigInt(b[i + 3]) << 24n);

export function xxh64(input, seed = 0n) {
  const b = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const len = b.length; let i = 0; let h;
  if (len >= 32) {
    let v1 = (seed + P1 + P2) & M, v2 = (seed + P2) & M, v3 = seed, v4 = (seed - P1) & M;
    while (i <= len - 32) { v1 = round(v1, u64(b, i)); v2 = round(v2, u64(b, i + 8)); v3 = round(v3, u64(b, i + 16)); v4 = round(v4, u64(b, i + 24)); i += 32; }
    h = (rotl(v1, 1) + rotl(v2, 7) + rotl(v3, 12) + rotl(v4, 18)) & M;
    h = merge(h, v1); h = merge(h, v2); h = merge(h, v3); h = merge(h, v4);
  } else h = (seed + P5) & M;
  h = (h + BigInt(len)) & M;
  while (i <= len - 8) { h = (rotl(h ^ round(0n, u64(b, i)), 27) * P1 + P4) & M; i += 8; }
  if (i <= len - 4) { h = (rotl(h ^ ((u32(b, i) * P1) & M), 23) * P2 + P3) & M; i += 4; }
  while (i < len) { h = (rotl(h ^ ((BigInt(b[i]) * P5) & M), 11) * P1) & M; i++; }
  h ^= h >> 33n; h = (h * P2) & M; h ^= h >> 29n; h = (h * P3) & M; h ^= h >> 32n;
  return h;
}
const leHex = (v) => { let s = ''; for (let k = 0; k < 8; k++) { s += Number((v >> BigInt(8 * k)) & 0xffn).toString(16).padStart(2, '0'); } return s; };
/** Substrate twox128: two xxh64 rounds (seed 0, 1), little-endian concatenated. */
export const twox128 = (s) => leHex(xxh64(s, 0n)) + leHex(xxh64(s, 1n));
export const twox64 = (bytes) => leHex(xxh64(bytes, 0n));
