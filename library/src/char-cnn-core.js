// MillirecCharCnnCore — the runtime WITHOUT the drawing pad (callers pass
// strokes to recognize()): the smallest build. library/src/char-cnn.js adds
// attach() on top of it.
//
// MillirecCharCnn — drawn capital letters through a softmax CNN, optionally a
// two-stage cascade (a tiny model first; a larger one only when the tiny one's
// runner-up is close). No templates, no matcher: the bundle is this runtime,
// the model files, and optionally the wasm kernel (cnn-web.js + cnn-web.wasm)
// which serves the same models ~20x faster than the plain-JS forward.
//
//   const rec = await MillirecCharCnn.create({
//     classes: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
//     stages: [
//       { model: 'tiny.bin', head: 'tiny.head.bin', theta: 2.6 },   // exit when runner-up > theta nats behind
//       { model: 'base.bin', head: 'base.head.bin' },
//     ],
//     kernel: 'cnn-web.js',   // optional; omit for plain JS. n-bit .bin files are expanded to int8 for the kernel
//   })
//   rec.attach(document.querySelector('#pad'))
//   await rec.recognize(strokes)   // [{char, prob} x3] + .stage (which model decided)
//
// Heads are trained on relu(unit embedding) (cnnlab/caps.py --headNorm), which
// is what lets the kernel — it returns only the unit embedding — serve softmax.
// Rasterisation is done in software (cnnjs.strokePlane -> normalizePlane): no
// canvas, so it also runs in Node and in a worker. It is NOT the rasterisation
// the models were trained on: the project writer's training drawings went
// through the canvas (cnnjs.drawStrokes -> cnnprep.normalizeInk), and EMNIST
// images through normalizeInk alone. The two agree closely, not exactly —
// across the writer's 903 drawings the top reading is the same through both for
// tiny-d16 and base-qat4 (all 62 classes), while single pixels differ by up to
// 0.93 (Nov 21 2026). So the EMNIST figures (images, never strokes) are
// untouched, and figures measured from drawn strokes are this rasteriser's
// only when re-measured with it, as tuning/cnn-option-bench.mjs does.

import { parseModel, parseHead, embed, unit, logits, softmax, strokePlane, normalizePlane, expandToInt8 } from '../../server/public/wordgpu/cnnjs.mjs'
import { assetBaseOf, asStrokes, fetchAsset, notServed } from './assetbase.js'
const finitePoints = (strokes) => strokes.every((st) => Array.isArray(st) && st.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)))

function scriptBase() {
  const src = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || ''
  return src ? src.slice(0, src.lastIndexOf('/') + 1) : ''
}
const ASSET_BASE = scriptBase()
const fetchBuf = (url, base) => fetchAsset(url, { as: 'buf', what: 'a char-cnn model file', base, recognizer: 'char-cnn' })
const DESTROYED = 'millirec: recognizer destroyed'

// teach(): similarity → probability. Fitted on one writer's 68 characters, three examples each: at 18 the mean
// top probability (86%) matches how often the top answer is right (88%); log-loss is flat from 14 to 24.
const TEACH_SHARPNESS = 18

// personalize(): a class gains NEAR_GAIN logits per unit of similarity between the drawing and the player's closest
// sample of it, counted from NEAR_FLOOR up: below that a drawing does not look like the sample, and without the floor
// the few letters a player has saved would win over all those they have not (docs/pen-options.md).
const NEAR_GAIN = 8, NEAR_FLOOR = 0.6
const unitOf = (e) => { let n = 0; for (let i = 0; i < e.length; i++) n += e[i] * e[i]; n = Math.sqrt(n) || 1; const o = new Float32Array(e.length); for (let i = 0; i < e.length; i++) o[i] = e[i] / n; return o }

export class MillirecCharCnnCore {
  static async create(opts = {}) {
    const g = typeof window !== 'undefined' ? window : globalThis
    const config = { ...(g.MILLIREC_CNN || {}), ...opts }
    if (!config.stages || !config.stages.length) throw new Error('MillirecCharCnn: no stages configured')
    if (typeof fetch === 'undefined' || (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined')) {
      throw new Error('millirec: char-cnn needs a browser (fetch, and a canvas or OffscreenCanvas); importing is SSR-safe but call create() on the client')
    }
    const inst = new this(config)
    await inst.ready
    if (config.examples) await inst.teach(config.examples)   // create({ examples }) = create() then teach()
    return inst
  }

  constructor(config) {
    this.config = config
    this.base = assetBaseOf(config.assetBase || ASSET_BASE)
    this.classes = typeof config.classes === 'string' ? config.classes.split('') : config.classes
    this.stages = []
    this.ready = this.load()
  }

  async load() {
    const { base, config } = this
    const loadKernel = async () => {
      const url = base + config.kernel
      try { return (await import(/* @vite-ignore */ /* webpackIgnore: true */ url)).default } catch (e) { const err = notServed(url, 'the char-cnn kernel', base, 'char-cnn'); err.message += ` (${e && e.message})`; throw err }
    }
    // Everything at once: the kernel, its wasm (which the kernel would only ask for once it was running, and again for
    // each stage) and every stage's files. One after the other they cost a round trip each. A wasm that is not where
    // its name says is left for the kernel to find, or to report.
    const [factory, wasmBinary, ...files] = await Promise.all([
      config.kernel ? loadKernel() : null,
      config.kernel ? fetchBuf(base + config.kernel.replace(/\.m?js$/, '.wasm'), base).catch(() => null) : null,
      ...config.stages.map((st) => Promise.all([fetchBuf(base + st.model, base), fetchBuf(base + st.head, base)])),
    ])
    if (this.destroyed) return
    for (const [i, st] of config.stages.entries()) {
      const [modelBuf, headBuf] = files[i]
      const head = parseHead(headBuf)
      const stage = { theta: st.theta == null ? null : st.theta, head, headNorm: st.headNorm !== false, size: 0 }
      if (factory) {
        // one kernel instance per stage: cnnLoad holds one model. An n-bit file
        // is expanded to the kernel's int8 layout here (same levels, same logits)
        const M = await factory(wasmBinary ? { wasmBinary } : {})
        if (this.destroyed) return
        const bytes = expandToInt8(new Uint8Array(modelBuf))
        const ptr = M._malloc(bytes.byteLength); M.HEAPU8.set(bytes, ptr)
        const loaded = M._cnnLoad(ptr, bytes.byteLength)
        M._free(ptr)
        if (!loaded) throw new Error(`kernel rejected ${st.model} (channel widths must be multiples of four)`)
        const size = M._cnnSize(), dim = M._cnnDim()
        stage.size = size
        stage.embed = (img) => { const ip = M._cnnInputPtr(1) >> 2; M.HEAPF32.set(img, ip); M._cnnRun(1); const o = M._cnnEmbedPtr(1) >> 2; return M.HEAPF32.slice(o, o + dim) }   // the kernel returns the unit embedding; copied out of its memory
        stage.logits = (img) => logits(stage.head, stage.embed(img))
      } else {
        const model = parseModel(modelBuf)
        stage.size = model.size
        stage.embed = (img) => { const e = embed(model, img); return stage.headNorm ? unit(e) : e }
        stage.logits = (img) => logits(stage.head, stage.embed(img))
      }
      this.stages.push(stage)
    }
  }

  /** Which engine this is (createRecognizer() picks one). */
  get engine() { return 'char-cnn' }

  /** drawn strokes ([[{x,y},...],...]) -> the model input raster at `size`.
   *  The 140x140 stroke plane is computed once per recognize() call and shared
   *  by every stage; only the resample differs per size. */
  raster(strokes, size) {
    if (this._planeFor !== strokes) {
      this._plane = strokePlane(strokes)
      this._planeFor = strokes
    }
    return normalizePlane(this._plane, size, Math.round(size * 0.75))
  }

  /**
   * -> [{char, prob} x3] (best first) with `.stage` = index of the model that decided, or null.
   * `only` (an array or Set of characters) restricts the answer to those: the softmax is taken over them alone, so a box
   * that can hold one of two letters gets the likelier of the two however the rest of the alphabet scores — and the
   * cascade runs to its last stage, since an early exit is judged on the whole alphabet's margin.
   */
  async recognize(strokes, { only = null } = {}) {
    strokes = asStrokes(strokes)
    if (!strokes || !strokes.length || !finitePoints(strokes)) return null   // NaN/Infinity: no reading (as char-lite)
    await this.ready
    if (this.destroyed || !this.stages.length) return null
    this._planeFor = null   // one stroke plane per call, shared by the stages
    const keep = only ? new Set(only) : null
    if (this.taught) return this.nearest(strokes, keep)
    let z = null, used = 0
    for (let s = 0; s < this.stages.length; s++) {
      const st = this.stages[s]
      if ((this.personal || keep) && s < this.stages.length - 1) continue   // only the last stage's head is refit on the player's hand: no early exit
      if (st.near) {
        const e = st.embed(this.raster(strokes, st.size)), q = unitOf(e), best = new Float32Array(this.classes.length)
        for (const [c, x] of st.near) { let d = -NEAR_FLOOR; for (let i = 0; i < q.length; i++) d += q[i] * x[i]; if (d > best[c]) best[c] = d }
        z = logits(st.head, e).map((v, c) => v + NEAR_GAIN * best[c])
      } else z = st.logits(this.raster(strokes, st.size))
      used = s
      if (st.theta == null || s === this.stages.length - 1) break
      let b = -Infinity, b2 = -Infinity
      for (const v of z) { if (v > b) { b2 = b; b = v } else if (v > b2) b2 = v }
      if (b - b2 >= st.theta) break
    }
    let idx = [...z.keys()]
    if (keep) { idx = idx.filter((c) => keep.has(this.classes[c])); if (!idx.length) { const out = []; out.stage = used; return out } }
    const p = softmax(idx.map((c) => z[c]))
    const order = [...p.keys()].sort((a, b) => p[b] - p[a]).slice(0, 3)
    const out = order.map((i) => ({ char: this.classes[idx[i]], prob: p[i] }))
    out.stage = used
    return out
  }

  /** recognize() once teach() has run: the drawing against every taught example, in the last stage's feature space. */
  nearest(strokes, keep) {
    const last = this.stages.length - 1, st = this.stages[last]
    const q = unitOf(st.embed(this.raster(strokes, st.size)))
    const names = [...this.taught.keys()].filter((c) => !keep || keep.has(c))
    const out = []
    if (names.length) {
      // a class is as close as its closest example; similarities become probabilities at a sharpness
      // fitted so the stated probability matches how often the top answer is right (TEACH_SHARPNESS)
      const sim = names.map((c) => { let b = -2; for (const e of this.taught.get(c)) { let d = 0; for (let i = 0; i < q.length; i++) d += q[i] * e[i]; if (d > b) b = d } return b })
      const p = softmax(sim.map((v) => v * TEACH_SHARPNESS))
      for (const i of [...p.keys()].sort((a, b) => p[b] - p[a]).slice(0, 3)) out.push({ char: names[i], prob: p[i] })
    }
    out.stage = last
    return out
  }

  /**
   * TEACH: read symbols of your own from a few drawings of each, with no training. `examples` is
   * `{ name: [drawing, …] }` — names are any strings (a letter, 'star', an emoji), a drawing is strokes as for
   * recognize(). Each drawing is kept as what the last stage's network makes of it; from then on recognize() answers
   * AMONG THE TAUGHT NAMES ONLY, by the nearest example. Three drawings of each is a good start, five is better;
   * draw the variants people really use. `{ add: true }` keeps what was taught before (new drawings of a known name
   * are added to it). Returns { classes, n } or null (nothing usable). forget() goes back to the shipped classes.
   * Works best on an option whose last stage is the larger network (`accurate`, the default, or `fast`).
   */
  teach(examples, opts) {
    // one at a time: two teach({ add: true }) at once would each start from the same symbols, and the last would win
    const run = (this.teaching || Promise.resolve()).then(() => this.learn(examples, opts))
    this.teaching = run.catch(() => {})
    return run
  }
  async learn(examples, { add = false } = {}) {
    await this.ready
    if (this.destroyed || !this.stages.length) return null
    const taught = add && this.taught ? new Map([...this.taught].map(([c, list]) => [c, list.slice()])) : new Map()
    for (const [name, list] of Object.entries(examples || {})) {
      for (const drawing of list || []) {
        const strokes = asStrokes(drawing)
        if (!strokes || !strokes.length) continue
        const e = unitOf(await this.embedding(strokes))
        if (this.destroyed) return null
        if (!taught.has(name)) taught.set(name, [])
        taught.get(name).push(e)
      }
    }
    if (!taught.size) { if (!add) this.taught = null; return null }
    this.taught = taught
    return { classes: [...taught.keys()], n: [...taught.values()].reduce((a, l) => a + l.length, 0) }
  }
  /** Drop everything teach() learned: recognize() reads the shipped classes again. */
  forget() { this.taught = null }

  /** The last stage's (unit) embedding of drawn strokes — what the head reads. */
  async embedding(strokes) {
    strokes = asStrokes(strokes)
    if (!strokes || !strokes.length) throw new TypeError('MillirecCharCnn: embedding() needs at least one stroke')
    if (!finitePoints(strokes)) throw new TypeError('MillirecCharCnn: embedding() got a point that is not a finite number')
    await this.ready
    if (this.destroyed || !this.stages.length) throw new Error(DESTROYED)
    this._planeFor = null
    const st = this.stages[this.stages.length - 1]
    return st.embed(this.raster(strokes, st.size))
  }
  /**
   * PERSONALIZE: lean toward one player's hand from their own samples (`{ 'A': [strokes…], … }`); one of each already
   * helps. Two things, both in the last stage's feature space:
   *   - its head (a softmax over the frozen embedding) is refit on the samples, anchored to the shipped head with a pull
   *     of prior/n. The softmax is taken over the SAMPLED classes only, so they are told apart better without gaining on
   *     the letters the player has not saved;
   *   - from then on a class gains a bonus for looking like the player's closest sample of it (NEAR_GAIN).
   * Plain gradient descent on the mean cross-entropy: a few hundred steps over a few hundred samples is ~100 ms. While
   * a personal head is in place the cascade always runs to the last stage (the tiny head is the shipped one).
   * Returns { n, classes } or null (nothing usable). `depersonalize()` restores the shipped reading.
   */
  async personalize(samples, { steps = 250, lr = 0.5, prior = 0.1 } = {}) {
    await this.ready
    if (this.destroyed || !this.stages.length) return null
    const st = this.stages[this.stages.length - 1]
    const H0 = st.head0 || (st.head0 = st.head)
    const X = [], Y = []
    for (const [cls, list] of Object.entries(samples || {})) {
      const c = this.classes.indexOf(cls)
      if (c < 0) continue
      for (const drawing of list || []) { const strokes = asStrokes(drawing); if (!strokes || !strokes.length) continue; X.push(await this.embedding(strokes)); Y.push(c) }
    }
    if (this.destroyed) return null
    if (!X.length) { st.head = H0; st.near = null; this.personal = null; return null }
    const head = { in: H0.in, out: H0.out, w: Float32Array.from(H0.w), bias: Float32Array.from(H0.bias) }
    const own = [...new Set(Y)], n = X.length, gW = new Float32Array(head.w.length), gB = new Float32Array(head.out)
    for (let step = 0; step < steps; step++) {
      gW.fill(0); gB.fill(0)
      for (let i = 0; i < n; i++) {
        const x = X[i], z = logits(head, x), p = softmax(own.map((c) => z[c]))
        for (let k = 0; k < own.length; k++) {
          const o = own[k], g = (p[k] - (o === Y[i] ? 1 : 0)) / n
          if (!g) continue
          gB[o] += g
          const wb = o * head.in
          for (let j = 0; j < head.in; j++) { const v = x[j]; if (v > 0) gW[wb + j] += g * v }
        }
      }
      const a = prior / n
      for (let k = 0; k < head.w.length; k++) head.w[k] -= lr * (gW[k] + a * (head.w[k] - H0.w[k]))
      for (let o = 0; o < head.out; o++) head.bias[o] -= lr * (gB[o] + a * (head.bias[o] - H0.bias[o]))
    }
    st.head = head
    st.near = X.map((x, i) => [Y[i], unitOf(x)])
    this.personal = { n, classes: own.map((c) => this.classes[c]).sort() }
    return this.personal
  }
  /** Let go of the models and kernels; recognize() and personalize() return null afterwards, embedding() throws. */
  destroy() { this.destroyed = true; this.stages = []; this.personal = null; this.taught = null; this._plane = null; this._planeFor = null }
  depersonalize() { const st = this.stages[this.stages.length - 1]; if (st && st.head0) { st.head = st.head0; st.near = null } this.personal = null }
}

// the script-tag build's global; the ES-module builds define __MILLIREC_ESM__ and set none
if (typeof window !== 'undefined' && typeof __MILLIREC_ESM__ === 'undefined') window.MillirecCharCnn = MillirecCharCnnCore
