/**
 * DepthPng - synchronous PNG reader that keeps 16-bit precision, for depth maps. Pure; no DOM.
 * Registers `Vectura.DepthPng`.
 *
 *   DepthPng.decode(bytes | base64 | data URL) -> { width, height, bitDepth, data: Float32Array 0..1 (row-major) }
 *   DepthPng.sample(map, u, v)  -> bilinear 0..1 value at u, v in 0..1
 *   DepthPng.cached(source)     -> decode with a small cache (last 3 maps); returns null and sets .lastError on failure
 *
 * Supports non-interlaced greyscale, RGB, grey+alpha and RGBA at 8 or 16 bits (RGB becomes Rec.709 luma, alpha is ignored).
 * The browser canvas path squashes 16-bit PNGs to 8 bits, so this reader exists to keep the full 65536 steps.
 */
(function registerDepthPng(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});

  // ---- inflate (RFC 1951), sync ----
  const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const CLORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  const buildHuff = (lengths) => {
    const count = new Uint16Array(16); const offs = new Uint16Array(16);
    for (let i = 0; i < lengths.length; i++) count[lengths[i]]++;
    count[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
    const symbols = new Uint16Array(lengths.length);
    for (let i = 0; i < lengths.length; i++) if (lengths[i]) symbols[offs[lengths[i]]++] = i;
    return { count, symbols };
  };
  let FIXED = null;
  const fixedTables = () => {
    if (FIXED) return FIXED;
    const l = new Uint8Array(288);
    for (let i = 0; i < 144; i++) l[i] = 8;
    for (let i = 144; i < 256; i++) l[i] = 9;
    for (let i = 256; i < 280; i++) l[i] = 7;
    for (let i = 280; i < 288; i++) l[i] = 8;
    FIXED = { lit: buildHuff(l), dist: buildHuff(new Uint8Array(30).fill(5)) };
    return FIXED;
  };

  const inflate = (src, expected) => {
    let pos = 2; // skip zlib header
    let bitBuf = 0; let bitCnt = 0;
    let out = new Uint8Array(Math.max(1024, expected || src.length * 4)); let op = 0;
    const need = (n) => {
      if (op + n <= out.length) return;
      let cap = out.length * 2; while (cap < op + n) cap *= 2;
      const next = new Uint8Array(cap); next.set(out.subarray(0, op)); out = next;
    };
    const bits = (n) => {
      while (bitCnt < n) {
        if (pos >= src.length) throw new Error('PNG data ends early');
        bitBuf |= src[pos++] << bitCnt; bitCnt += 8;
      }
      const v = bitBuf & ((1 << n) - 1); bitBuf >>>= n; bitCnt -= n; return v;
    };
    const decodeSym = (h) => {
      let code = 0; let first = 0; let index = 0;
      for (let len = 1; len < 16; len++) {
        code |= bits(1);
        const c = h.count[len];
        if (code - c < first) return h.symbols[index + (code - first)];
        index += c; first += c; first <<= 1; code <<= 1;
      }
      throw new Error('PNG data is corrupt');
    };
    let last = 0;
    while (!last) {
      last = bits(1);
      const type = bits(2);
      if (type === 0) {
        bitBuf = 0; bitCnt = 0;
        const len = src[pos] | (src[pos + 1] << 8); pos += 4;
        need(len); out.set(src.subarray(pos, pos + len), op); op += len; pos += len;
      } else if (type === 1 || type === 2) {
        let lit; let dist;
        if (type === 1) { ({ lit, dist } = fixedTables()); } else {
          const nlen = bits(5) + 257; const ndist = bits(5) + 1; const ncode = bits(4) + 4;
          const cl = new Uint8Array(19);
          for (let i = 0; i < ncode; i++) cl[CLORDER[i]] = bits(3);
          const ch = buildHuff(cl);
          const lengths = new Uint8Array(nlen + ndist);
          let i = 0;
          while (i < nlen + ndist) {
            const sym = decodeSym(ch);
            if (sym < 16) { lengths[i++] = sym; } else {
              let rep; let val = 0;
              if (sym === 16) { val = lengths[i - 1]; rep = 3 + bits(2); } else if (sym === 17) rep = 3 + bits(3); else rep = 11 + bits(7);
              while (rep-- && i < nlen + ndist) lengths[i++] = val;
            }
          }
          lit = buildHuff(lengths.subarray(0, nlen)); dist = buildHuff(lengths.subarray(nlen));
        }
        for (;;) {
          const sym = decodeSym(lit);
          if (sym < 256) { need(1); out[op++] = sym; } else if (sym === 256) break; else {
            const s = sym - 257;
            const len = LBASE[s] + bits(LEXT[s]);
            const ds = decodeSym(dist);
            const d = DBASE[ds] + bits(DEXT[ds]);
            if (d > op) throw new Error('PNG data is corrupt');
            need(len);
            for (let k = 0; k < len; k++) { out[op] = out[op - d]; op++; }
          }
        }
      } else throw new Error('PNG data is corrupt');
    }
    return out.subarray(0, op);
  };

  const fromBase64 = (b64) => {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
    const bin = atob(b64); const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  const toBytes = (src) => {
    if (ArrayBuffer.isView(src)) return new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
    if (typeof src !== 'string') throw new Error('No PNG data');
    const m = /^data:[^,]*;base64,([\s\S]*)$/.exec(src);
    return fromBase64(m ? m[1] : src);
  };

  const decode = (source) => {
    const b = toBytes(source);
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    for (let i = 0; i < 8; i++) if (b[i] !== sig[i]) throw new Error('This is not a PNG file');
    let pos = 8; let ihdr = null; const idat = [];
    while (pos + 8 <= b.length) {
      const len = ((b[pos] << 24) | (b[pos + 1] << 16) | (b[pos + 2] << 8) | b[pos + 3]) >>> 0;
      const type = String.fromCharCode(b[pos + 4], b[pos + 5], b[pos + 6], b[pos + 7]);
      const body = b.subarray(pos + 8, pos + 8 + len);
      if (type === 'IHDR') {
        ihdr = {
          w: ((body[0] << 24) | (body[1] << 16) | (body[2] << 8) | body[3]) >>> 0,
          h: ((body[4] << 24) | (body[5] << 16) | (body[6] << 8) | body[7]) >>> 0,
          depth: body[8], color: body[9], interlace: body[12],
        };
      } else if (type === 'IDAT') idat.push(body); else if (type === 'IEND') break;
      pos += 12 + len;
    }
    if (!ihdr) throw new Error('The PNG header is missing');
    const { w, h, depth, color, interlace } = ihdr;
    if (interlace) throw new Error('Interlaced PNG is not supported: save the depth map without interlacing');
    if (depth !== 8 && depth !== 16) throw new Error('Depth map must be an 8-bit or 16-bit PNG');
    const chans = { 0: 1, 2: 3, 4: 2, 6: 4 }[color];
    if (!chans) throw new Error('Palette PNG is not supported: save the depth map as greyscale');
    if (w * h > 64e6) throw new Error('Depth map is larger than 64 megapixels');
    let total = 0; idat.forEach((c) => { total += c.length; });
    const comp = new Uint8Array(total); let o = 0; idat.forEach((c) => { comp.set(c, o); o += c.length; });
    const bpp = chans * (depth / 8); const stride = w * bpp;
    const raw = inflate(comp, (stride + 1) * h);
    if (raw.length < (stride + 1) * h) throw new Error('PNG data ends early');
    const px = new Uint8Array(stride * h);
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)]; const ri = y * (stride + 1) + 1; const wi = y * stride;
      for (let x = 0; x < stride; x++) {
        const a = x >= bpp ? px[wi + x - bpp] : 0;
        const up = y > 0 ? px[wi - stride + x] : 0;
        const c = x >= bpp && y > 0 ? px[wi - stride + x - bpp] : 0;
        let v = raw[ri + x];
        if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
        else if (f === 4) { const pp = a + up - c; const pa = Math.abs(pp - a); const pb = Math.abs(pp - up); const pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
        px[wi + x] = v & 255;
      }
    }
    const data = new Float32Array(w * h);
    const maxV = depth === 16 ? 65535 : 255;
    const val = (i) => (depth === 16 ? (px[i] << 8) | px[i + 1] : px[i]);
    const step = depth / 8;
    for (let i = 0; i < w * h; i++) {
      const base = i * bpp;
      if (color === 0 || color === 4) data[i] = val(base) / maxV;
      else data[i] = (0.2126 * val(base) + 0.7152 * val(base + step) + 0.0722 * val(base + 2 * step)) / maxV;
    }
    return { width: w, height: h, bitDepth: depth, data };
  };

  const sample = (map, u, v) => {
    if (map.width < 2 || map.height < 2) return map.data[0];
    const x = Math.min(map.width - 1, Math.max(0, u * (map.width - 1)));
    const y = Math.min(map.height - 1, Math.max(0, v * (map.height - 1)));
    const i = Math.min(map.width - 2, Math.floor(x)); const j = Math.min(map.height - 2, Math.floor(y));
    const fx = x - i; const fy = y - j; const W = map.width; const D = map.data;
    return (D[j * W + i] * (1 - fx) + D[j * W + i + 1] * fx) * (1 - fy) + (D[(j + 1) * W + i] * (1 - fx) + D[(j + 1) * W + i + 1] * fx) * fy;
  };

  const cache = [];
  const cached = (source) => {
    if (!source) return null;
    const key = typeof source === 'string' ? source : null;
    const hit = key && cache.find((c) => c.key === key);
    if (hit) { cached.lastError = ''; return hit.map; }
    try {
      const map = decode(source);
      if (key) { cache.push({ key, map }); if (cache.length > 3) cache.shift(); }
      cached.lastError = '';
      return map;
    } catch (err) { cached.lastError = err && err.message ? err.message : String(err); return null; }
  };
  cached.lastError = '';

  Vectura.DepthPng = { decode, sample, cached };
  if (typeof module !== 'undefined' && module.exports) module.exports = Vectura.DepthPng;
}(typeof window !== 'undefined' ? window : globalThis));
