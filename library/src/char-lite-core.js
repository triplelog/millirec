// MillirecCharLiteCore — the single-character recognizer for DRAWN input only, on
// the stripped matcher (scripts/build-wasm-lite.sh), without a drawing pad
// (library/src/char-lite.js adds attach()). Same training.js, same worker
// protocol, same scores as MillirecChar's stroke path; what is gone is
// everything a stroke-only library never calls — the photo pipeline, grids,
// scene splitting, geometry fusion — and the batch/cascade half of the wasm.
//
//   const rec = await MillirecCharLiteCore.create({ training })
//   await rec.recognize(strokes)                       // [{char, prob} x3]
//   await rec.recognize(strokes, { only: '0123' })     // among these classes only
//   await rec.teach({ star: [d1, d2, d3] })            // read your own symbols instead; forget() undoes it
//   rec.use({ rerank })                                // custom comparisons
//   await rec.rawScores(strokes)                       // {classes, costs}

import { POINTS_PER_SHAPE, SECOND_AVERAGE } from '../../core/pipeline/constants.js'
import { parseResult } from '../../core/pipeline/calibrate.js'
import { orientedPointsFromPolyline, resampleStrokes, polylineToSample } from '../../core/pipeline/stroke.js'
import { decodeSample } from '../../core/format/delta.js'
import { decode as decodeTraining, samplesMap } from '../../core/format/schema.js'
import { assetBaseOf, notServed } from './assetbase.js'

function scriptBase() {
  const src = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || ''
  return src ? src.slice(0, src.lastIndexOf('/') + 1) : ''
}
const ASSET_BASE = scriptBase()
const CACHE_MAX = 256   // readings kept per recognizer (least recently used goes first)

/** The worker client, stroke mode only (see core/recognizer.js for the full
 *  one — this keeps the protocol and drops the image arms). */
class StrokeWorker {
  constructor({ assetBase, workerName, training, params }) {
    assetBase = assetBaseOf(assetBase)
    const decoded = decodeTraining(training)
    this.trainPaths = samplesMap(decoded)
    this.charList = Object.keys(this.trainPaths)
    this.samplesPerChar = Math.max(1, ...this.charList.map((c) => this.trainPaths[c].length))
    this.pointsPerShape = decoded.pointsPerShape || POINTS_PER_SHAPE
    this.params = params || decoded.params || null
    this.plugins = []
    this.cache = new Map()
    this.inFlight = new Map()
    this.allWaiters = new Map()
    this.reqCounter = 0
    const boot = `self.__MILLIREC_ASSET_BASE=${JSON.stringify(assetBase)};importScripts(${JSON.stringify(assetBase + workerName)});`
    this.bootUrl = URL.createObjectURL(new Blob([boot], { type: 'text/javascript' }))
    this.worker = new Worker(this.bootUrl)
    this.readyPromise = new Promise((resolve, reject) => { this.readyResolve = resolve; this.readyReject = reject })
    this.worker.onmessage = (evt) => this.onMessage(evt)
    const workerUrl = assetBase + workerName
    this.worker.onerror = (evt) => {
      // Once it has booted, an error is the worker failing mid-work: nothing it was asked will be
      // answered, so everyone waiting gets null now rather than at their timeouts.
      if (this.booted) { this.flush(); return }
      const e = notServed(workerUrl, 'the char-lite worker', assetBase, 'char-lite')
      e.message += ` (${evt.message || 'script failed to load'})`
      this.failBoot(e)
    }
    this.assetBase = assetBase
  }

  onMessage(evt) {
    const d = evt.data
    if (this.bootUrl) { URL.revokeObjectURL(this.bootUrl); this.bootUrl = null }   // the worker has booted from it
    if (d.type === 'getCharList') {
      if (this.params) this.worker.postMessage({ type: 'setParams', params: this.params })
      this.worker.postMessage({ type: 'charList', charList: this.charList, pointsPerShape: this.pointsPerShape, samplesPerChar: this.samplesPerChar })
    } else if (d.type === 'prepAll') {
      this.charList.forEach((c, idx) => {
        this.trainPaths[c].forEach((sample, i) => {
          const { points, scale } = orientedPointsFromPolyline(decodeSample(sample))
          this.worker.postMessage({ type: 'addPoints', points, m: idx * this.samplesPerChar + i, scale })
        })
      })
      this.booted = true
      this.readyResolve()
    } else if (d.type === 'addResult' && d.result) {
      this.cache.delete(d.path)
      this.cache.set(d.path, d.result)
      if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value)
      const waiters = this.inFlight.get(d.path) || []
      this.inFlight.delete(d.path)
      for (const resolve of waiters) resolve(this.applyPlugins(d.result, d.path))
    } else if (d.type === 'allResult') {
      const waiters = this.allWaiters.get(d.path) || []
      this.allWaiters.delete(d.path)
      for (const resolve of waiters) resolve(d.costs)
    } else if (d.type === 'bootError') {
      const e = notServed(this.assetBase + 'millirec.wasm', 'the char-lite matcher', this.assetBase, 'char-lite')
      e.message += ` (worker boot failed: ${d.message})`
      this.failBoot(e)
    }
  }

  /** Everyone waiting on the worker gets null, and nothing is left "in flight". */
  flush() {
    for (const map of [this.inFlight, this.allWaiters]) { const lists = [...map.values()]; map.clear(); for (const list of lists) for (const done of list) done(null) }
  }

  /** The worker never came up: create() rejects with `e`, and the worker and its boot URL are released. */
  failBoot(e) {
    this.readyReject(e)
    this.destroyed = true
    try { this.worker.terminate() } catch {}
    if (this.bootUrl) { URL.revokeObjectURL(this.bootUrl); this.bootUrl = null }
  }

  applyPlugins(raw, path) {
    let out = parseResult(raw, this.charList, 'stroke', SECOND_AVERAGE)
    for (const p of this.plugins) if (p.rerank) out = p.rerank(out, { raw, path, charList: this.charList, mode: 'stroke', recognizer: this }) || out
    return out
  }

  uploadTest(input) {
    const strokes = Array.isArray(input[0]) ? input : [input]
    const polyline = resampleStrokes(strokes, this.pointsPerShape)
    if (!polyline) return false
    const { points, scale } = orientedPointsFromPolyline(polyline)
    this.worker.postMessage({ type: 'addPoints', points, m: -1, scale })
    return true
  }

  // The cache key of a drawing. It holds the STROKE BOUNDARIES (the same points split into two
  // strokes resample differently — the pen-up jump is skipped) and hashes x and y separately at
  // 1/1000 of a unit, so 0–1 coordinates do not collapse (the old (x*7919+y)|0 truncated them).
  keyFor(input) {
    const strokes = Array.isArray(input[0]) ? input : [input]
    let h1 = 0x811c9dc5, h2 = 0x01000193, n = 0
    const mix = (v) => { h1 = Math.imul(h1 ^ v, 16777619); h2 = Math.imul(h2 ^ v, 2246822519) }
    for (const st of strokes) {
      mix(0x7fffffff ^ st.length)   // a stroke boundary
      for (const p of st) { mix(Math.round(p.x * 1000) | 0); mix(Math.round(p.y * 1000) | 0); n++ }
    }
    return 'strokes:' + strokes.length + ':' + n + ':' + (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)
  }

  async recognize(strokes) {
    if (this.destroyed || !strokes || !strokes.length) return null
    await this.readyPromise
    if (this.destroyed) return null
    const key = this.keyFor(strokes)
    if (this.cache.has(key)) {
      const hit = this.cache.get(key)
      this.cache.delete(key); this.cache.set(key, hit)   // most recently used last
      return this.applyPlugins(hit, key)
    }
    if (!this.uploadTest(strokes)) return null
    return new Promise((resolve) => {
      let timer
      const done = (v) => { clearTimeout(timer); resolve(v) }
      if (this.inFlight.has(key)) this.inFlight.get(key).push(done)
      else {
        this.inFlight.set(key, [done])
        this.worker.postMessage({ type: 'compare', path: key, elementID: 'req' + ++this.reqCounter })
      }
      // On a timeout this caller gives up — and the key must stop counting as in flight once nobody
      // is waiting on it. It used to stay: if the worker never answered, every later recognize() of
      // the same strokes joined a request that was never re-sent and came back null after 4 s, forever.
      timer = setTimeout(() => {
        const waiting = this.inFlight.get(key)
        if (waiting) {
          const i = waiting.indexOf(done)
          if (i >= 0) waiting.splice(i, 1)
          if (!waiting.length) this.inFlight.delete(key)
        }
        done(null)
      }, 4000)
    })
  }

  async rawScores(strokes) {
    if (this.destroyed || !strokes || !strokes.length) return null   // as recognize() does (it threw on undefined)
    await this.readyPromise
    if (this.destroyed) return null
    if (!this.uploadTest(strokes)) return null
    const key = 'all:' + ++this.reqCounter
    const costs = await new Promise((resolve) => {
      let timer
      const done = (v) => { clearTimeout(timer); resolve(v) }
      this.allWaiters.set(key, [done])
      this.worker.postMessage({ type: 'compareAll', path: key, counts: this.charList.map((c) => this.trainPaths[c].length) })
      timer = setTimeout(() => { this.allWaiters.delete(key); done(null) }, 8000)
    })
    return costs ? { classes: this.charList, costs } : null
  }

  /** Stop the worker; anything still waiting gets null, and so does every later call. */
  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.worker.terminate()
    if (this.bootUrl) { URL.revokeObjectURL(this.bootUrl); this.bootUrl = null }
    this.flush()
    this.cache.clear()
    this.readyResolve()   // a create() or call still waiting for the boot settles (and then sees destroyed)
  }
}

// a set with fewer than three classes pads the matcher's top three with repeats of the first: keep each once
const toPairs = (parsed) => {
  if (!parsed) return null
  const seen = new Set(), out = []
  parsed.chars.forEach((c, i) => { if (c !== undefined && !seen.has(c)) { seen.add(c); out.push({ char: c, prob: parsed.probs[i] }) } })
  return out
}
// a class's score from its templates' costs, as cpp/match.cpp identifyBatch combines them: best² · second
// (0.9 · best³ for a class with one template) — so recognize(…, { only }) ranks as recognize() does
const classScore = (costs) => {
  let b = Infinity, b2 = Infinity
  for (const c of costs || []) { if (c < b) { b2 = b; b = c } else if (c < b2) b2 = c }
  return b === Infinity ? Infinity : b2 === Infinity ? 0.9 * b * b * b : b * b * b2
}

/** MillirecCharLiteCore.withSamples: a copy of `training` with drawings added per class. */
function withSamplesOf(training, extra, { replace = false } = {}) {
  // an empty set (teach(), or createRecognizer({ examples })) is a start, not invalid training data
  const empty = training && training.classes && !Object.keys(training.classes).length
  const base = empty ? { version: 2, mode: 'stroke', ext: {}, ...training, pointsPerShape: training.pointsPerShape || POINTS_PER_SHAPE, classes: {} } : decodeTraining({ ...training })
  const n = base.pointsPerShape
  const toSample = (d) => {
    const strokes = Array.isArray(d) ? (Array.isArray(d[0]) ? d : [d]) : [decodeSample(d)]
    const polyline = resampleStrokes(strokes, n)
    return polyline ? polylineToSample(polyline) : null
  }
  const classes = { ...base.classes }
  for (const [cls, drawings] of Object.entries(extra || {})) {
    const own = (drawings || []).map(toSample).filter(Boolean)
    if (!own.length) continue
    const shipped = classes[cls]?.samples || []
    classes[cls] = { ...(classes[cls] || {}), samples: replace ? own : shipped.concat(own) }
  }
  return { ...base, classes }
}

export class MillirecCharLiteCore {
  /** Drawn strokes → one training sample (resampled points, delta-encoded).
   *  Pass the set's pointsPerShape to match it (the shipped sets are 25). */
  static strokesToSample(strokes, pointsPerShape = POINTS_PER_SHAPE) {
    const polyline = resampleStrokes(Array.isArray(strokes[0]) ? strokes : [strokes], pointsPerShape)
    return polyline ? polylineToSample(polyline) : null
  }

  /**
   * A copy of `training` with your own samples added — the way to make a
   * recognizer learn one person's hand. `extra` maps a class (any string: a
   * letter, a digit, an emoji) to drawings: strokes ([[{x,y},...], ...]) or
   * already-encoded samples ({x:[Δ...], y:[Δ...]}). Each is resampled to the
   * set's pointsPerShape. Classes not in `training` are added. `replace: true`
   * drops a class's shipped samples instead of appending to them. `training`
   * is not modified.
   */
  static withSamples(training, extra, opts) { return withSamplesOf(training, extra, opts) }



  /** opts: training (default window.MILLIREC_TRAINING), assetBase (default:
   *  alongside this script), params (matcher overrides), workerStroke. */
  static async create(opts = {}) {
    const g = typeof window !== 'undefined' ? window : globalThis
    const config = { ...(g.MILLIREC_CONFIG || {}), ...opts }
    const training = opts.training || g.MILLIREC_TRAINING
    if (!training) throw new Error('MillirecCharLite: no training data (training.js missing?)')
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined') {
      throw new Error('millirec: char-lite needs a browser (Worker, fetch, canvas); importing is SSR-safe but call create() on the client')
    }
    const inst = new this(config, training)
    await inst.ready
    return inst
  }

  constructor(config, training) {
    this.config = config
    this.plugins = []
    this.shipped = this.stroke = this.newWorker(training)
    this.ready = this.stroke.readyPromise
  }

  newWorker(training) {
    const w = new StrokeWorker({
      assetBase: this.config.assetBase || ASSET_BASE,
      workerName: this.config.workerStroke || 'worker-stroke.js',
      training,
      params: this.config.params?.stroke || this.config.params || null,
    })
    w.plugins = this.plugins   // use() applies to every worker this recognizer starts
    return w
  }

  /** Which engine this is (createRecognizer() picks one). */
  get engine() { return 'char-lite' }
  /** The training set's classes (as char-cnn's `classes`: teach() does not change them; it returns the taught names). */
  get classes() { return this.shipped.charList }
  get charList() { return this.shipped.charList }

  use(plugin) { this.plugins.push(plugin); return this }

  /**
   * Recognize drawn strokes ([[{x,y},...], ...] or one polyline) → [{char, prob} x3] | null.
   * `only` (a string, array or Set of classes) answers among those alone, the probabilities taken
   * over them — a box that can only hold a digit gets the likeliest digit. It scores every template
   * exactly (rawScores), so it is slower than a plain recognize(), whose scan gives up early on templates
   * that cannot win: the first answer is the same, the runner-ups and their probabilities can differ.
   * Plugins' rerank does not run on it.
   */
  async recognize(strokes, { only = null } = {}) {
    if (!only) return toPairs(await this.stroke.recognize(strokes))
    const keep = new Set(typeof only === 'string' ? [...only] : only)
    const raw = await this.stroke.rawScores(strokes)
    if (!raw) return null
    const ranked = raw.classes.map((c, i) => ({ i, c, v: classScore(raw.costs[i]) })).filter((x) => keep.has(x.c) && x.v < Infinity).sort((a, b) => a.v - b.v).slice(0, 3)
    if (!ranked.length) return []
    while (ranked.length < 3) ranked.push({ ...ranked[0], v: 1e30 })   // parseResult reads three; toPairs drops the repeats
    return toPairs(parseResult(ranked.flatMap((x) => [x.i, x.v]), raw.classes, 'stroke', SECOND_AVERAGE))
  }

  /**
   * TEACH: read symbols of your own from a few drawings of each. `examples` is `{ name: [drawing, …] }` — names are
   * any strings, a drawing is strokes as for recognize(). From then on recognize() answers AMONG THE TAUGHT NAMES
   * ONLY, matched against these drawings as templates; `{ add: true }` keeps what was taught before. The same call
   * as char-cnn's teach(). To ADD symbols to a shipped set instead, build the training with withSamples().
   * Starts a second worker for the taught set (the shipped one stays up, so forget() is instant). Resolves
   * { classes, n }, or null when no drawing was usable.
   */
  teach(examples, opts) {
    // one at a time: two teach({ add: true }) at once would each start from the same symbols, and the last would win
    const run = (this.teaching || Promise.resolve()).then(() => this.learn(examples, opts))
    this.teaching = run.catch(() => {})
    return run
  }
  async learn(examples, { add = false } = {}) {
    await this.ready
    if (this.destroyed) return null
    const base = add && this.taught ? this.taught : { version: 2, mode: 'stroke', pointsPerShape: this.shipped.pointsPerShape, classes: {} }
    const training = withSamplesOf(base, examples)
    const n = Object.values(training.classes).reduce((a, c) => a + c.samples.length, 0)
    if (!n) return null
    const w = this.newWorker(training)
    await w.readyPromise
    if (this.destroyed) { w.destroy(); return null }
    if (this.stroke !== this.shipped) this.stroke.destroy()
    this.stroke = w
    this.taught = training
    return { classes: w.charList, n }
  }

  /** Drop what teach() learned: recognize() reads the training set's classes again. */
  forget() {
    if (this.stroke !== this.shipped) this.stroke.destroy()
    this.stroke = this.shipped
    this.taught = null
  }

  /** Raw per-template costs → {classes, costs}. */
  rawScores(strokes) { return this.stroke.rawScores(strokes) }

  destroy() {
    this.destroyed = true
    if (this.stroke !== this.shipped) this.stroke.destroy()
    this.shipped.destroy()
  }
}
