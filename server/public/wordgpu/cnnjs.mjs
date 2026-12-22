// The int8 CNN (cnnlab/export.py's MRCNN1 file) run in plain JavaScript.
//
// cnnlab/cnn.cpp is the production kernel. This is the SAME model, the same
// arithmetic (3x3 same-padded conv + bias + ReLU, 2x2 max pool where the file
// says so, global average pool, one linear), in JS — so a page can score a
// character with no wasm at all, and so the softmax HEAD, which the kernel does
// not carry (it L2-normalises the embedding and returns it), can be applied to
// the un-normalised embedding it needs. tuning/caps-cnn.cjs gates the two
// against each other: cosine between this embedding and the kernel's must be
// ~1 on every cell before any number from either is reported.
//
// Weights are dequantised at parse time (int8 x per-output-channel scale ->
// f32), which is what the kernel does on load too.

// MRCNN1 = int8 weights (the kernel's format); MRCNN3/4/5/6 = the same layout
// with n-bit two's-complement weights packed LSB-first (export.py packbits);
// JS-only — the kernel reads MRCNN1
const BITS_OF = { MRCNN1: 8, MRCNN3: 3, MRCNN4: 4, MRCNN5: 5, MRCNN6: 6 }

function reader(buf) {
  const dv = new DataView(buf.buffer ? buf.buffer : buf, buf.byteOffset || 0, buf.byteLength)
  const u8 = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)
  let o = 0
  return {
    u32: () => { const v = dv.getUint32(o, true); o += 4; return v },
    f32s: (n) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) { a[i] = dv.getFloat32(o, true); o += 4 } return a },
    i8s: (n) => { const a = new Int8Array(n); for (let i = 0; i < n; i++) a[i] = (u8[o + i] << 24) >> 24; o += n; return a },
    // n-bit two's-complement fields packed LSB-first, padded to a whole byte
    ibits: (n, bits) => {
      if (bits === 8) { const a = new Int8Array(n); for (let i = 0; i < n; i++) a[i] = (u8[o + i] << 24) >> 24; o += n; return a }
      const a = new Int8Array(n), mask = (1 << bits) - 1, sign = 1 << (bits - 1)
      for (let i = 0; i < n; i++) {
        const bp = i * bits, byte = o + (bp >> 3), sh = bp & 7
        let v = (u8[byte] | (u8[byte + 1] << 8)) >> sh & mask
        a[i] = v & sign ? v - (1 << bits) : v
      }
      o += (n * bits + 7) >> 3
      return a
    },
    str: (n) => { const s = String.fromCharCode(...u8.subarray(o, o + n)); o += n; return s },
    done: () => o >= dv.byteLength,
  }
}

/** A linear block (u32 out,in; f32 scale[out], bias[out]; i8 w[out*in]) -> dequantised. */
function readLinear(r, bits = 8) {
  const out = r.u32(), inn = r.u32()
  const scale = r.f32s(out), bias = r.f32s(out), q = r.ibits(out * inn, bits)
  const w = new Float32Array(out * inn)
  for (let o = 0; o < out; o++) for (let i = 0; i < inn; i++) w[o * inn + i] = q[o * inn + i] * scale[o]
  return { out, in: inn, w, bias }
}

/** model.bin -> { size, dim, convs: [{cout, cin, k, pool, w, bias}], lin } */
export function parseModel(buf) {
  const r = reader(buf)
  const magic = r.str(6)
  const bits = BITS_OF[magic]
  if (!bits) throw new Error('not an MRCNN1/3/4/5/6 model')
  const version = r.u32()
  if (version !== 1) throw new Error('unknown model version ' + version)
  const size = r.u32(), dim = r.u32(), nConv = r.u32()
  const convs = []
  for (let L = 0; L < nConv; L++) {
    const cout = r.u32(), cin = r.u32(), k = r.u32(), pool = r.u32()
    const scale = r.f32s(cout), bias = r.f32s(cout), q = r.ibits(cout * cin * k * k, bits)
    const w = new Float32Array(q.length)
    const per = cin * k * k
    for (let o = 0; o < cout; o++) for (let i = 0; i < per; i++) w[o * per + i] = q[o * per + i] * scale[o]
    convs.push({ cout, cin, k, pool, w, bias })
  }
  const lin = readLinear(r, bits)
  return { size, dim, convs, lin, bits }
}

/** An n-bit model file -> the same model as MRCNN1 bytes (int8 weights at the
 *  n-bit LEVELS, scale unchanged), so the wasm kernel can serve a 3/4/5/6-bit
 *  file: ship the small file, expand at load. An int8 file is returned as is. */
export function expandToInt8(buf) {
  const u8 = new Uint8Array(buf.buffer ? buf.buffer : buf, buf.byteOffset || 0, buf.byteLength)
  const magic = String.fromCharCode(...u8.subarray(0, 6))
  const bits = BITS_OF[magic]
  if (!bits) throw new Error('not an MRCNN model')
  if (bits === 8) return u8
  const r = reader(buf)
  r.str(6)
  const version = r.u32(), size = r.u32(), dim = r.u32(), nConv = r.u32()
  const parts = []
  const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); return b }
  const f32s = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
  parts.push(new TextEncoder().encode('MRCNN1'), u32(version), u32(size), u32(dim), u32(nConv))
  for (let L = 0; L < nConv; L++) {
    const cout = r.u32(), cin = r.u32(), k = r.u32(), pool = r.u32()
    const scale = r.f32s(cout), bias = r.f32s(cout), q = r.ibits(cout * cin * k * k, bits)
    parts.push(u32(cout), u32(cin), u32(k), u32(pool), f32s(scale), f32s(bias), new Uint8Array(q.buffer, q.byteOffset, q.length))
  }
  const out = r.u32(), inn = r.u32()
  const scale = r.f32s(out), bias = r.f32s(out), q = r.ibits(out * inn, bits)
  parts.push(u32(out), u32(inn), f32s(scale), f32s(bias), new Uint8Array(q.buffer, q.byteOffset, q.length))
  const total = parts.reduce((a, p) => a + p.length, 0)
  const res = new Uint8Array(total)
  let o = 0
  for (const p of parts) { res.set(p, o); o += p.length }
  return res
}

/** head.bin (one linear block) -> { out, in, w, bias } */
export function parseHead(buf) {
  return readLinear(reader(buf))
}

// 3x3 same-padded conv + bias + ReLU, unrolled for k == 3: a model with another kernel size is read by
// parseModel but computed WRONG here, silently (every exporter writes 3x3; this used to take any k)
function conv3(c, inp, res, out) {
  const { cout, cin, w, bias } = c
  const plane = res * res, rm1 = res - 1
  for (let co = 0; co < cout; co++) {
    const ob = co * plane, b = bias[co], wb = co * cin * 9
    out.fill(b, ob, ob + plane)
    for (let ci = 0; ci < cin; ci++) {
      const ib = ci * plane, wc = wb + ci * 9
      const w0 = w[wc], w1 = w[wc + 1], w2 = w[wc + 2]
      const w3 = w[wc + 3], w4 = w[wc + 4], w5 = w[wc + 5]
      const w6 = w[wc + 6], w7 = w[wc + 7], w8 = w[wc + 8]
      for (let y = 1; y < rm1; y++) {
        const r0 = ib + (y - 1) * res, r1 = ib + y * res, r2 = ib + (y + 1) * res, orow = ob + y * res
        out[orow] += w1 * inp[r0] + w2 * inp[r0 + 1] + w4 * inp[r1] + w5 * inp[r1 + 1] + w7 * inp[r2] + w8 * inp[r2 + 1]
        for (let x = 1; x < rm1; x++) {
          out[orow + x] +=
            w0 * inp[r0 + x - 1] + w1 * inp[r0 + x] + w2 * inp[r0 + x + 1] +
            w3 * inp[r1 + x - 1] + w4 * inp[r1 + x] + w5 * inp[r1 + x + 1] +
            w6 * inp[r2 + x - 1] + w7 * inp[r2 + x] + w8 * inp[r2 + x + 1]
        }
        out[orow + rm1] += w0 * inp[r0 + rm1 - 1] + w1 * inp[r0 + rm1] + w3 * inp[r1 + rm1 - 1] + w4 * inp[r1 + rm1] + w6 * inp[r2 + rm1 - 1] + w7 * inp[r2 + rm1]
      }
      {
        const r1 = ib, r2 = ib + res, orow = ob
        out[orow] += w4 * inp[r1] + w5 * inp[r1 + 1] + w7 * inp[r2] + w8 * inp[r2 + 1]
        for (let x = 1; x < rm1; x++) {
          out[orow + x] += w3 * inp[r1 + x - 1] + w4 * inp[r1 + x] + w5 * inp[r1 + x + 1] + w6 * inp[r2 + x - 1] + w7 * inp[r2 + x] + w8 * inp[r2 + x + 1]
        }
        out[orow + rm1] += w3 * inp[r1 + rm1 - 1] + w4 * inp[r1 + rm1] + w6 * inp[r2 + rm1 - 1] + w7 * inp[r2 + rm1]
      }
      {
        const r0 = ib + (rm1 - 1) * res, r1 = ib + rm1 * res, orow = ob + rm1 * res
        out[orow] += w1 * inp[r0] + w2 * inp[r0 + 1] + w4 * inp[r1] + w5 * inp[r1 + 1]
        for (let x = 1; x < rm1; x++) {
          out[orow + x] += w0 * inp[r0 + x - 1] + w1 * inp[r0 + x] + w2 * inp[r0 + x + 1] + w3 * inp[r1 + x - 1] + w4 * inp[r1 + x] + w5 * inp[r1 + x + 1]
        }
        out[orow + rm1] += w0 * inp[r0 + rm1 - 1] + w1 * inp[r0 + rm1] + w3 * inp[r1 + rm1 - 1] + w4 * inp[r1 + rm1]
      }
    }
    const end = ob + plane
    for (let i = ob; i < end; i++) if (out[i] < 0) out[i] = 0
  }
}

function pool2(inp, res, ch, out) {
  const r2 = res >> 1
  for (let c = 0; c < ch; c++) {
    const ib = c * res * res, ob = c * r2 * r2
    for (let y = 0; y < r2; y++) {
      const r0 = ib + (y << 1) * res, r1 = r0 + res, orow = ob + y * r2
      for (let x = 0; x < r2; x++) {
        const i0 = r0 + (x << 1), i1 = r1 + (x << 1)
        let m = inp[i0], b = inp[i0 + 1], d = inp[i1], e = inp[i1 + 1]
        if (b > m) m = b
        if (d > m) m = d
        if (e > m) m = e
        out[orow + x] = m
      }
    }
  }
}

/** size*size ink raster (0..1, the normalizeInk output) -> UN-normalised
 *  embedding (Float32Array dim). L2-normalise it for cosine kNN (`unit`), or
 *  hand it to `logits` for the softmax head. */
export function embed(model, img) {
  const S = model.size
  if (!model._bufA) {
    let maxLen = S * S, r = S
    for (const c of model.convs) { if (c.cout * r * r > maxLen) maxLen = c.cout * r * r; if (c.pool) r >>= 1 }
    model._bufA = new Float32Array(maxLen)
    model._bufB = new Float32Array(maxLen)
    model._gap = new Float32Array(model.lin.in)
  }
  let cur = model._bufA, nxt = model._bufB, res = S, ch = 1
  cur.set(img)
  for (const c of model.convs) {
    conv3(c, cur, res, nxt)
    let t = cur; cur = nxt; nxt = t; ch = c.cout
    if (c.pool) {
      pool2(cur, res, ch, nxt)
      t = cur; cur = nxt; nxt = t; res >>= 1
    }
  }
  const plane = res * res, invPlane = 1 / plane
  const gap = model._gap
  for (let c = 0; c < ch; c++) { let s = 0, off = c * plane; for (let j = 0; j < plane; j++) s += cur[off + j]; gap[c] = s * invPlane }
  const { lin } = model, lw = lin.w, lb = lin.bias, linIn = lin.in
  const e = new Float32Array(lin.out)
  for (let o = 0; o < lin.out; o++) { let s = lb[o], off = o * linIn; for (let j = 0; j < linIn; j++) s += lw[off + j] * gap[j]; e[o] = s }
  return e
}

/** The prefix of the network: run convs until `nPools` pools have happened
 *  and return the global average pool of that feature map — what an early-exit
 *  head (cnnlab/caps.py --auxAfter) reads. Returns { gap, layers } where
 *  `layers` is how many conv layers ran (for cost accounting). */
export function embedPartial(model, img, nPools) {
  const S = model.size
  let cur = Float32Array.from(img), res = S, ch = 1, pools = 0, layers = 0
  for (const c of model.convs) {
    const out = new Float32Array(c.cout * res * res)
    conv3(c, cur, res, out)
    cur = out; ch = c.cout; layers++
    if (c.pool) {
      const p = new Float32Array(ch * (res >> 1) * (res >> 1))
      pool2(cur, res, ch, p)
      cur = p; res >>= 1; pools++
      if (pools === nPools) break
    }
  }
  const plane = res * res
  const gap = new Float32Array(ch)
  for (let c = 0; c < ch; c++) { let s = 0; for (let j = 0; j < plane; j++) s += cur[c * plane + j]; gap[c] = s / plane }
  return { gap, layers }
}

export function unit(e) {
  let n = 0
  for (let i = 0; i < e.length; i++) n += e[i] * e[i]
  n = 1 / (Math.sqrt(n) + 1e-9)
  const out = new Float32Array(e.length)
  for (let i = 0; i < e.length; i++) out[i] = e[i] * n
  return out
}

/** head applied to relu(embedding) -> logits */
export function logits(head, e) {
  const out = new Float32Array(head.out)
  for (let o = 0; o < head.out; o++) {
    let s = head.bias[o]
    for (let j = 0; j < head.in; j++) { const v = e[j]; if (v > 0) s += head.w[o * head.in + j] * v }
    out[o] = s
  }
  return out
}

export function softmax(z) {
  let m = -Infinity
  for (const v of z) if (v > m) m = v
  const out = new Float32Array(z.length)
  let s = 0
  for (let i = 0; i < z.length; i++) { out[i] = Math.exp(z[i] - m); s += out[i] }
  for (let i = 0; i < z.length; i++) out[i] /= s
  return out
}

/**
 * Cosine kNN class scores, the matcher's own combination: per class
 * best^2 x second (0.9 x best^3 with one template). `T` is nTemplates x dim
 * unit rows, `classOf[i]` the class index of row i. Returns Float64Array of
 * class scores (Infinity for a class with no template); lower is better.
 */
export function knnScores(q, T, classOf, nClasses, dim) {
  const best = new Float64Array(nClasses).fill(Infinity), second = new Float64Array(nClasses).fill(Infinity)
  const n = T.length / dim
  for (let s = 0; s < n; s++) {
    let dot = 0
    const to = s * dim
    for (let d = 0; d < dim; d++) dot += q[d] * T[to + d]
    const dist = 1 - dot, c = classOf[s]
    if (dist < best[c]) { second[c] = best[c]; best[c] = dist } else if (dist < second[c]) second[c] = dist
  }
  const out = new Float64Array(nClasses)
  for (let c = 0; c < nClasses; c++) {
    out[c] = !(best[c] < Infinity) ? Infinity : second[c] < Infinity ? best[c] * best[c] * second[c] : 0.9 * best[c] ** 3
  }
  return out
}

/** Draw strokes ([[{x,y}...],...]) onto a 2-D context as the CNN arms see ink:
 *  the glyph fit into a `box`-px square with a round-capped line `lw` wide.
 *  ONE rasteriser for node (tuning/caps-cnn.cjs) and the page. */
export function drawStrokes(ctx, strokes, box = 120, lw = 7, pad = 10) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const s of strokes) for (const p of s) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  const sc = box / Math.max(maxX - minX, maxY - minY, 1)
  const W = box + 2 * pad
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, W, W)
  ctx.strokeStyle = '#000'
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const s of strokes) {
    if (!s.length) continue
    ctx.beginPath()
    const x0 = (s[0].x - minX) * sc + pad, y0 = (s[0].y - minY) * sc + pad
    ctx.moveTo(x0, y0)
    if (s.length === 1) ctx.lineTo(x0 + 0.01, y0)
    else for (let i = 1; i < s.length; i++) ctx.lineTo((s[i].x - minX) * sc + pad, (s[i].y - minY) * sc + pad)
    ctx.stroke()
  }
  return W
}

/** RGBA canvas pixels -> ink plane (1 = ink) */
export function inkPlane(data, W, H) {
  const ink = new Float32Array(W * H)
  for (let i = 0, p = 0; i < ink.length; i++, p += 4) ink[i] = 1 - (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) / 255
  return ink
}

let _planeBuf = null
/** Direct software capsule rasteriser: strokes -> 140x140 ink plane + tight active bounds, without a <canvas> or getImageData readback. */
export function strokePlane(strokes, box = 120, lw = 7, pad = 10) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const s of strokes) for (const p of s) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  const W = box + 2 * pad
  const ink = (_planeBuf && _planeBuf.length === W * W) ? _planeBuf : (_planeBuf = new Float32Array(W * W))
  ink.fill(0)
  if (!(minX <= maxX)) return { ink, W, iMinX: 0, iMaxX: -1, iMinY: 0, iMaxY: -1 }
  const sc = box / Math.max(maxX - minX, maxY - minY, 1)
  const r = lw * 0.5, rOut = r + 0.5, rIn = r - 0.5, rOut2 = rOut * rOut, rIn2 = rIn * rIn
  let iMinX = W, iMaxX = -1, iMinY = W, iMaxY = -1
  const drawSeg = (ax, ay, bx, by) => {
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - rOut)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + rOut))
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - rOut)), y1 = Math.min(W - 1, Math.ceil(Math.max(ay, by) + rOut))
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy, invL2 = l2 > 1e-6 ? 1 / l2 : 0
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5 - ay, row = y * W
      for (let x = x0; x <= x1; x++) {
        const cur = ink[row + x]
        if (cur >= 1) continue
        const px = x + 0.5 - ax
        let t = (px * vx + py * vy) * invL2
        if (t < 0) t = 0; else if (t > 1) t = 1
        const dx = px - t * vx, dy = py - t * vy, d2 = dx * dx + dy * dy
        if (d2 >= rOut2) continue
        const v = d2 <= rIn2 ? 1 : rOut - Math.sqrt(d2)
        if (v > cur) {
          ink[row + x] = v
          if (v > 0.15) {
            if (x < iMinX) iMinX = x
            if (x > iMaxX) iMaxX = x
            if (y < iMinY) iMinY = y
            if (y > iMaxY) iMaxY = y
          }
        }
      }
    }
  }
  for (const s of strokes) {
    if (!s.length) continue
    let ax = (s[0].x - minX) * sc + pad, ay = (s[0].y - minY) * sc + pad
    if (s.length === 1) { drawSeg(ax, ay, ax, ay); continue }
    for (let i = 1; i < s.length; i++) {
      const bx = (s[i].x - minX) * sc + pad, by = (s[i].y - minY) * sc + pad
      drawSeg(ax, ay, bx, by)
      ax = bx; ay = by
    }
  }
  return { ink, W, iMinX, iMaxX, iMinY, iMaxY }
}

/** Area-average resample of a strokePlane directly into the model's size x size input. */
export function normalizePlane({ ink, W, iMinX, iMaxX, iMinY, iMaxY }, size = 32, inkBox = Math.round(size * 0.75)) {
  const out = new Float32Array(size * size)
  if (iMaxX < 0) return out
  const cw = iMaxX - iMinX + 1, ch = iMaxY - iMinY + 1
  const s = inkBox / Math.max(ch, cw)
  const nh = Math.max(1, Math.round(ch * s)), nw = Math.max(1, Math.round(cw * s))
  const fx = cw / nw, fy = ch / nh
  const oy = (size - nh) >> 1, ox = (size - nw) >> 1
  for (let y = 0; y < nh; y++) {
    const y0 = y * fy, y1 = (y + 1) * fy, iy0 = Math.floor(y0), iy1 = Math.min(ch, Math.ceil(y1))
    const outRow = (y + oy) * size + ox
    for (let x = 0; x < nw; x++) {
      const x0 = x * fx, x1 = (x + 1) * fx, ix0 = Math.floor(x0), ix1 = Math.min(cw, Math.ceil(x1))
      let ss = 0, wsum = 0
      for (let yy = iy0; yy < iy1; yy++) {
        const wy = Math.min(y1, yy + 1) - Math.max(y0, yy)
        if (wy <= 0) continue
        const srcRow = (yy + iMinY) * W + iMinX
        for (let xx = ix0; xx < ix1; xx++) {
          const wx = Math.min(x1, xx + 1) - Math.max(x0, xx)
          if (wx <= 0) continue
          const wxy = wx * wy
          ss += ink[srcRow + xx] * wxy
          wsum += wxy
        }
      }
      out[outRow + x] = wsum > 0 ? ss / wsum : 0
    }
  }
  return out
}
