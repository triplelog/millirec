// 0.2.0's front door and shared surface, in headless Chrome against dist/:
//   createRecognizer() / chooseEngine() pick the engine (and import char-cnn only when it is picked) ·
//   0.1's `import { MillirecCharLite, loadSet } from 'millirec'` still works ·
//   char-lite gains recognize(…, { only }), teach() and forget(), as char-cnn has ·
//   the pad-less char-lite/core, and attachPad() driving any recognizer.
// Run after `npm run build`:  node test/front.mjs   (npm test runs it)
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { launch } from '../../../scripts/harness/cdp.mjs'

const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.bin': 'application/octet-stream', '.html': 'text/html' }
const PAGE = `<!doctype html><meta charset="utf-8"><body>
<script src="/dist/overlap/millirec-overlap.min.js"></script>
<script type="module">
import * as root from '/dist/index.js'
import { MillirecCharLiteCore, loadSet as coreLoadSet } from '/dist/char-lite/core.js'
import { MillirecCharCnnCore } from '/dist/char-cnn/core.js'
window.__mods = { root, MillirecCharLiteCore, coreLoadSet, MillirecCharCnnCore }
</script>`

const srv = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE) }
  const file = path.join(PKG, url)
  if (!file.startsWith(PKG) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found') }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
})
await new Promise((r) => srv.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${srv.address().port}`

let fails = 0
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!ok) fails++ }

const b = await launch()
try {
  const p = await b.page()
  await p.goto(BASE + '/')
  await p.waitFor('window.__mods && window.MillirecOverlap', 15000)
  const r = await p.eval(`(async () => {
    const { root, MillirecCharLiteCore, coreLoadSet, MillirecCharCnnCore } = window.__mods
    const out = {}
    const line = (x0, y0, x1, y1, n = 24) => Array.from({ length: n }, (_, i) => ({ x: x0 + (x1 - x0) * i / (n - 1), y: y0 + (y1 - y0) * i / (n - 1) }))
    const zigzag = (j = 0) => [[0, 0], [20, 80], [40, 5], [60, 80], [80, 0]].flatMap(([x, y], i, a) => i ? line(a[i - 1][0] + j, a[i - 1][1], x + j, y, 8).slice(1) : [{ x: x + j, y }])
    const circle = (j = 0) => Array.from({ length: 40 }, (_, i) => ({ x: 50 + j + 40 * Math.cos(i / 39 * 2 * Math.PI), y: 50 + 40 * Math.sin(i / 39 * 2 * Math.PI) }))
    const one = [line(50, 10, 52, 120)]
    const seven = [[...line(10, 10, 90, 10), ...line(90, 10, 40, 120).slice(1)]]
    const L = [line(20, 10, 20, 110), line(20, 110, 90, 110)]
    const cnnScripts = () => performance.getEntriesByType('resource').filter((e) => /\\/char-cnn\\/index\\.js/.test(e.name)).length
    const err = (f) => { try { f(); return null } catch (e) { return String(e.message) } }

    // ---- chooseEngine ----
    const c = root.chooseEngine
    out.choices = {
      digits: c('digits'), capsSmall: c({ alphabet: 'capitals', priority: 'small' }), lowerFast: c({ alphabet: 'lowercase', priority: 'fast' }),
      all: c('all'), punct: c('punctuation'), mine: c({ examples: { star: [[zigzag()]] } }), digitsMine: c({ alphabet: 'digits', examples: { star: [[zigzag()]] } }),
      cnnMine: c({ engine: 'cnn', examples: { star: [[zigzag()]] } }), liteDigits: c({ alphabet: 'digits', engine: 'lite' }),
    }
    out.errors = {
      none: err(() => c({})), badAlphabet: err(() => c('hiragana')), badPriority: err(() => c({ alphabet: 'digits', priority: 'tiny' })),
      cnnPunct: err(() => c({ alphabet: 'punctuation', engine: 'cnn' })), cnnAdd: err(() => c({ alphabet: 'digits', engine: 'cnn', examples: { s: [[zigzag()]] } })),
    }
    out.reexports = typeof root.MillirecCharLite === 'function' && typeof root.loadSet === 'function' && Array.isArray(root.SETS) && typeof root.attachPad === 'function'

    // ---- createRecognizer: char-lite first, so the CNN runtime must not have been fetched yet ----
    const punct = await root.createRecognizer('punctuation')
    out.punct = { engine: punct.engine, classes: punct.classes.join('') }
    const mine = await root.createRecognizer({ examples: { star: [[zigzag(0)], [zigzag(3)], [zigzag(-3)]], ring: [[circle(0)], [circle(3)], [circle(-3)]] } })
    out.mine = { engine: mine.engine, classes: mine.classes, star: await mine.recognize([zigzag(1)]), ring: await mine.recognize([circle(1)]) }
    out.cnnFetchedBeforeCnn = cnnScripts()
    const digits = await root.createRecognizer('digits')
    out.digits = { engine: digits.engine, top: (await digits.recognize(one))[0].char, classes: digits.classes.join('') }
    out.cnnFetchedAfter = cnnScripts()
    const relBase = await root.createRecognizer({ alphabet: 'capitals', priority: 'fast', assetBase: '/dist' })   // the README's "copied dist/ elsewhere" case
    out.relBase = (await relBase.recognize(L))[0].char
    const plus = await root.createRecognizer({ alphabet: 'digits', examples: { '★': [[zigzag(0)], [zigzag(3)], [zigzag(-3)]] } })
    out.plus = { engine: plus.engine, n: plus.classes.length, star: (await plus.recognize([zigzag(1)]))[0].char, seven: (await plus.recognize(seven))[0].char }
    for (const x of [punct, mine, digits, relBase, plus]) x.destroy()

    // ---- char-lite: only, teach, forget ----
    const lite = await MillirecCharLiteCore.create({ training: await coreLoadSet('digits') })
    out.coreHasNoPad = typeof lite.attach === 'undefined'
    // a few drawings of different digits: plain recognize() and only = every class must agree on the first answer
    const shapes = [seven, one, L, [circle(0)], [zigzag(0)], [[...line(10, 10, 90, 10), ...line(90, 10, 90, 60).slice(1), ...line(90, 60, 10, 60).slice(1), ...line(10, 60, 10, 110).slice(1), ...line(10, 110, 90, 110).slice(1)]], [line(10, 60, 90, 60), line(50, 10, 50, 110)]]
    out.onlyAll = []
    for (const sh of shapes) out.onlyAll.push({ plain: await lite.recognize(sh), all: await lite.recognize(sh, { only: '0123456789' }) })
    out.only17 = await lite.recognize(seven, { only: ['1', '7'] })
    out.onlyNo7 = await lite.recognize(seven, { only: '012345689' })
    out.onlyNone = await lite.recognize(seven, { only: 'xyz' })
    const taught = await lite.teach({ star: [[zigzag(0)], [zigzag(3)]], ring: [[circle(0)], [circle(3)]] })
    out.taught = taught
    out.afterTeach = await lite.recognize([circle(1)])
    out.classesAfterTeach = lite.classes.join('')
    await lite.teach({ bar: [one, [line(60, 10, 62, 120)]] }, { add: true })
    out.afterAdd = (await lite.recognize(one))[0].char
    out.afterAddRing = (await lite.recognize([circle(1)]))[0].char
    lite.forget()
    out.afterForget = (await lite.recognize(seven))[0].char
    out.teachNothing = await lite.teach({ nothing: [] })
    lite.destroy()
    out.afterDestroy = await lite.recognize(seven)

    // ---- attachPad drives a pad-less core ----
    const cnn = await MillirecCharCnnCore.create('small')
    const host = document.createElement('div'); document.body.appendChild(host)
    const pad = root.attachPad(host, cnn, { width: 200, height: 200, recognizeOptions: { only: 'LT' } })
    out.padMounted = !!pad.canvas && host.contains(pad.canvas)
    const got = new Promise((q) => host.addEventListener('millirec:result', (e) => q(e.detail.results), { once: true }))
    const rect = pad.canvas.getBoundingClientRect()
    const ev = (type, fx, fy) => pad.canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, buttons: type === 'pointerup' ? 0 : 1, clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy }))
    ev('pointerdown', .3, .1); for (let k = 1; k <= 10; k++) ev('pointermove', .3, .1 + k * .08); for (let k = 1; k <= 8; k++) ev('pointermove', .3 + k * .06, .9); ev('pointerup', .78, .9)
    out.padResult = await Promise.race([got, new Promise((q) => setTimeout(() => q('timeout'), 4000))])
    out.badPad = err(() => root.attachPad(host, {}))

    // ---- input quirks, on the library pad (widget/canvas.js) and on overlap ----
    // qev(el, type, id, kind, fx, fy): a synthetic pointer event at a fraction of el's box
    const qev = (el, type, id, kind, fx, fy) => { const b = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: kind, isPrimary: true, buttons: type === 'pointerup' || type === 'lostpointercapture' ? 0 : 1, clientX: b.left + b.width * fx, clientY: b.top + b.height * fy })) }
    const sleep = (ms) => new Promise((q) => setTimeout(q, ms))
    const vline = (el, id, kind, x, { up = true } = {}) => { qev(el, 'pointerdown', id, kind, x, .15); for (let k = 1; k <= 8; k++) qev(el, 'pointermove', id, kind, x, .15 + k * .08); if (up) qev(el, 'pointerup', id, kind, x, .79) }
    const quirks = {}
    const fresh = () => { const h = document.createElement('div'); document.body.appendChild(h); const pd = root.attachPad(h, cnn, { width: 200, height: 200, idleOverwrite: 0, scribbleClear: false }); return pd }
    let pd = fresh()
    vline(pd.canvas, 21, 'pen', .3); vline(pd.canvas, 22, 'pen', .6)                  // a second stroke begun the moment the first ends
    quirks.backToBack = pd.getStrokes().length
    pd = fresh()
    vline(pd.canvas, 1, 'mouse', .3, { up: false }); vline(pd.canvas, 1, 'mouse', .6)  // the same id comes down again: the first up never arrived
    quirks.sameIdNoUp = pd.getStrokes().length
    pd = fresh()
    vline(pd.canvas, 31, 'pen', .3, { up: false }); qev(pd.canvas, 'lostpointercapture', 31, 'pen', .3, .79)
    quirks.lostCapture = pd.getStrokes().length
    pd = fresh()
    qev(pd.canvas, 'pointerdown', 41, 'pen', .3, .15); qev(pd.canvas, 'pointermove', 41, 'pen', .3, .4)
    qev(pd.canvas, 'pointerdown', 42, 'touch', .8, .8); qev(pd.canvas, 'pointermove', 42, 'touch', .8, .9); qev(pd.canvas, 'pointerup', 42, 'touch', .8, .9)
    qev(pd.canvas, 'pointermove', 41, 'pen', .3, .7); qev(pd.canvas, 'pointerup', 41, 'pen', .3, .7)
    quirks.palm = pd.getStrokes().length
    pd = fresh()
    qev(pd.canvas, 'pointerdown', 51, 'touch', .5, .5); qev(pd.canvas, 'pointercancel', 51, 'touch', .5, .5)
    quirks.cancelledTap = pd.getStrokes().length
    qev(pd.canvas, 'pointerdown', 52, 'touch', .5, .5); qev(pd.canvas, 'pointerup', 52, 'touch', .5, .5)
    quirks.tap = pd.getStrokes().length
    const ts = new TouchEvent('touchstart', { bubbles: true, cancelable: true }); pd.canvas.dispatchEvent(ts)
    quirks.touchSwallowed = ts.defaultPrevented
    const up = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 53, pointerType: 'pen', isPrimary: true, buttons: 1, clientX: 5, clientY: 5 }); pd.canvas.dispatchEvent(up)
    quirks.downPrevented = up.defaultPrevented
    // overlap: the same quirks through its own box
    const oh = document.createElement('div'); document.body.appendChild(oh)
    let ostrokes = 0
    oh.addEventListener('millirec-overlap:stroke', () => ostrokes++)
    await MillirecOverlap.create(oh, { set: 'capitals', words: ['HI'], assetBase: '/dist/overlap/' })
    const box = oh.shadowRoot.querySelector('canvas.box')
    vline(box, 61, 'pen', .3); vline(box, 62, 'pen', .6); await sleep(80)
    quirks.overlapBackToBack = ostrokes
    vline(box, 1, 'mouse', .3, { up: false }); vline(box, 1, 'mouse', .6); await sleep(80)
    quirks.overlapSameIdNoUp = ostrokes - quirks.overlapBackToBack
    out.quirks = quirks

    // ---- a pad whose recognizer is slow, then fails; and taking a pad down ----
    const slow = { recognize: async (s) => { await sleep(60); if (slow.fail) throw new Error('boom'); return [{ char: String(s.length), prob: 1 }] } }
    const sh = document.createElement('div'); document.body.appendChild(sh)
    const sp = root.attachPad(sh, slow, { width: 200, height: 200, scribbleClear: false }), seen = []
    sh.addEventListener('millirec:result', (e) => seen.push(e.detail.results.map((x) => x.char).join('') || 'empty'))
    sh.addEventListener('millirec:error', (e) => { e.preventDefault(); seen.push('error ' + e.detail.error.message) })
    const pads = out.pads = {}
    vline(sp.canvas, 71, 'pen', .3); sp.clear(); await sleep(140); pads.cleared = seen.splice(0).join()
    vline(sp.canvas, 72, 'pen', .3); vline(sp.canvas, 73, 'pen', .6); await sleep(140); pads.drawnOn = seen.splice(0).join()
    pads.undo = sp.undoStroke(); await sleep(140); pads.undone = sp.getStrokes().length + ' ' + seen.splice(0).join()
    sp.setErasing(true); vline(sp.canvas, 74, 'pen', .3); await sleep(20); sp.setErasing(false); pads.erased = sp.getStrokes().length + ' ' + seen.splice(0).join()
    slow.fail = true; vline(sp.canvas, 75, 'pen', .3); await sleep(140); pads.failed = seen.splice(0).join()
    slow.fail = false; vline(sp.canvas, 76, 'pen', .6); sp.destroy(); await sleep(140); pads.destroyed = (sh.children.length === 0) + ' ' + seen.splice(0).join()

    // overlap: the select event spells the word as its box does, and the chips do not touch the buttons
    const low = document.createElement('div'); document.body.appendChild(low); const picked = []
    low.addEventListener('millirec-overlap:select', (e) => picked.push(e.detail.word))
    const lw = await MillirecOverlap.create(low, { set: 'lowercase', words: ['hello', 'world'], assetBase: '/dist/overlap/' })
    lw.selectWord('Hello'); lw.clear(); out.lowSelect = picked.join()
    const rectOf = (q) => low.shadowRoot.querySelector(q).getBoundingClientRect(); out.chipGap = rectOf('.bar').top - rectOf('.words').bottom

    // two teach({ add: true }) at once, on both engines
    out.teachBoth = {}
    for (const [name, r2] of [['char-lite', await root.createRecognizer({ alphabet: 'digits', engine: 'lite' })], ['char-cnn', await MillirecCharCnnCore.create('small')]]) {
      await Promise.all([r2.teach({ bar: [one, one] }, { add: true }), r2.teach({ ring: [[circle(0)], [circle(3)]] }, { add: true })])
      out.teachBoth[name] = (await r2.recognize([circle(1)]) || []).map((x) => x.char).sort().join(); r2.destroy()
    }
    // personalize(): one odd A (no crossbar) makes that shape an A and leaves the letters nobody sampled as they were
    {
      const r3 = await MillirecCharCnnCore.create('small'), shape = (...s) => s.map((st) => st.flatMap((q, i) => (i ? Array.from({ length: 10 }, (_, k) => ({ x: st[i - 1][0] + (q[0] - st[i - 1][0]) * (k + 1) / 10, y: st[i - 1][1] + (q[1] - st[i - 1][1]) * (k + 1) / 10 })) : [{ x: q[0], y: q[1] }])))
      const odd = (d) => shape([[20, 110], [60 + d, 10], [100, 110]]), rest = { L: shape([[20, 10], [20, 110], [90, 110]]), T: shape([[10, 10], [110, 10]], [[60, 10], [60, 110]]), Z: shape([[10, 10], [100, 10], [10, 110], [100, 110]]), H: shape([[20, 10], [20, 110]], [[100, 10], [100, 110]], [[20, 60], [100, 60]]) }
      const pA = async () => { const a = (await r3.recognize(odd(4), { only: 'AN' })).find((x) => x.char === 'A'); return a ? a.prob : 0 }
      const others = async () => { let s = ''; for (const d of Object.values(rest)) s += (await r3.recognize(d))[0].char; return s }
      const before = await pA(), plain = JSON.stringify(await r3.recognize(odd(4)))
      const info = await r3.personalize({ A: [odd(0)] })
      out.personal = { before, after: await pA(), top: (await r3.recognize(odd(4)))[0].char, others: await others(), n: info.n, classes: info.classes.join('') }
      // real handwriting: a few of some common letters and none of the others — those get no worse, the rest keep their readings
      const hand = (await (await fetch('/train/data/handwriting.json')).json()).classes, r4 = await MillirecCharCnnCore.create('lowercase'), common = { e: 4, t: 3, a: 3, o: 1, n: 2 }
      const ink = (d) => d.map((st) => st.map(([x, y]) => ({ x, y }))), mine = Object.fromEntries(Object.entries(common).map(([c, k]) => [c, hand[c].slice(0, k).map(ink)]))
      const score = async () => { const n = { sampled: 0, others: 0, total: 0 }; for (const c of 'abcdefghijklmnopqrstuvwxyz') for (const d of hand[c].slice(4, 10)) { n.total++; if ((await r4.recognize(ink(d)))[0].char === c) n[common[c] ? 'sampled' : 'others']++ } return n }
      out.partial = { before: await score() }; await r4.personalize(mine); out.partial.after = await score(); r4.destroy()
      r3.depersonalize(); out.personal.restored = JSON.stringify(await r3.recognize(odd(4))) === plain; r3.destroy()
    }
    cnn.destroy()
    return out
  })()`, 120000)

  const ch = r.choices
  check('chooseEngine: digits → the CNN, option digits', ch.digits.engine === 'char-cnn' && ch.digits.option === 'digits', JSON.stringify(ch.digits))
  check('chooseEngine: capitals + small → option small', ch.capsSmall.option === 'small', JSON.stringify(ch.capsSmall))
  check('chooseEngine: lowercase + fast → option lowercase-fast', ch.lowerFast.option === 'lowercase-fast', JSON.stringify(ch.lowerFast))
  check('chooseEngine: all → option all', ch.all.option === 'all', JSON.stringify(ch.all))
  check('chooseEngine: punctuation → char-lite', ch.punct.engine === 'char-lite' && ch.punct.set === 'punctuation', JSON.stringify(ch.punct))
  check('chooseEngine: examples alone → char-lite', ch.mine.engine === 'char-lite' && ch.mine.set === null && ch.mine.examples, JSON.stringify(ch.mine))
  check('chooseEngine: an alphabet plus examples → char-lite (the CNN cannot add classes)', ch.digitsMine.engine === 'char-lite' && ch.digitsMine.set === 'digits', JSON.stringify(ch.digitsMine))
  check("chooseEngine: engine 'cnn' with examples alone → teach on option accurate", ch.cnnMine.engine === 'char-cnn' && ch.cnnMine.teach && ch.cnnMine.option === 'accurate', JSON.stringify(ch.cnnMine))
  check("chooseEngine: engine 'lite' overrides auto", ch.liteDigits.engine === 'char-lite', JSON.stringify(ch.liteDigits))
  for (const [k, v] of Object.entries(r.errors)) check(`chooseEngine refuses: ${k}`, typeof v === 'string' && v.startsWith('millirec:'), v)
  check("'millirec' still exports MillirecCharLite, loadSet, SETS (and now attachPad)", r.reexports)
  check('createRecognizer(punctuation) is char-lite', r.punct.engine === 'char-lite' && r.punct.classes.includes(','), JSON.stringify(r.punct))
  check('createRecognizer({ examples }) reads the taught symbols', r.mine.engine === 'char-lite' && r.mine.star[0].char === 'star' && r.mine.ring[0].char === 'ring', JSON.stringify(r.mine))
  check('createRecognizer: a char-lite page has not fetched the CNN runtime', r.cnnFetchedBeforeCnn === 0 && r.cnnFetchedAfter === 1, `${r.cnnFetchedBeforeCnn} → ${r.cnnFetchedAfter}`)
  check('createRecognizer(digits) is the CNN and reads a 1', r.digits.engine === 'char-cnn' && r.digits.top === '1' && r.digits.classes === '0123456789', JSON.stringify(r.digits))
  check('createRecognizer: assetBase names the dist/ folder', r.relBase === 'L', r.relBase)
  check('createRecognizer: digits plus a symbol of your own reads both', r.plus.engine === 'char-lite' && r.plus.n === 11 && r.plus.star === '★' && r.plus.seven === '7', JSON.stringify(r.plus))
  check('char-lite/core has no pad', r.coreHasNoPad)
  // only the first reading is exact on both paths: plain recognize()'s scan abandons templates that cannot win,
  // so its runner-up (and with it the top probability) is approximate where only's is scored in full
  check('char-lite: only = every class reads the same first answer as plain recognize()', r.onlyAll.every((o) => o.plain[0].char === o.all[0].char), JSON.stringify(r.onlyAll.map((o) => [o.plain[0].char, o.all[0].char])))
  check('char-lite: only 1 and 7 → at most those two, a 7 first', r.only17.length === 2 && r.only17[0].char === '7' && r.only17.every((x) => '17'.includes(x.char)), JSON.stringify(r.only17))
  check('char-lite: only without 7 never answers 7', r.onlyNo7.length === 3 && r.onlyNo7.every((x) => x.char !== '7'), JSON.stringify(r.onlyNo7))
  check('char-lite: only with no known class → []', Array.isArray(r.onlyNone) && r.onlyNone.length === 0, JSON.stringify(r.onlyNone))
  check('char-lite: teach() returns the taught names', r.taught && r.taught.classes.join() === 'star,ring' && r.taught.n === 4, JSON.stringify(r.taught))
  check('char-lite: after teach() it answers among the taught names, each once', r.afterTeach[0].char === 'ring' && r.afterTeach.length === 2, JSON.stringify(r.afterTeach))
  check('char-lite: teach() leaves classes as the training set', r.classesAfterTeach === '0123456789', r.classesAfterTeach)
  check('char-lite: teach({ add: true }) keeps the earlier symbols', r.afterAdd === 'bar' && r.afterAddRing === 'ring', `${r.afterAdd} ${r.afterAddRing}`)
  check('char-lite: forget() reads digits again', r.afterForget === '7', r.afterForget)
  check('char-lite: teach() with nothing usable → null', r.teachNothing === null, JSON.stringify(r.teachNothing))
  check('char-lite: recognize() after destroy() → null', r.afterDestroy === null, JSON.stringify(r.afterDestroy))
  check('attachPad mounts a canvas for a pad-less core', r.padMounted)
  check('attachPad reads a drawn L through the core, with recognizeOptions', Array.isArray(r.padResult) && r.padResult[0].char === 'L' && r.padResult.every((x) => 'LT'.includes(x.char)), JSON.stringify(r.padResult))
  const q = r.quirks
  check('pad: a stroke begun the moment the last one ends is kept (2 strokes)', q.backToBack === 2, String(q.backToBack))
  check('pad: the same pointer id coming down again before its up commits the open stroke (2 strokes)', q.sameIdNoUp === 2, String(q.sameIdNoUp))
  check('pad: a lost pointer capture ends the stroke', q.lostCapture === 1, String(q.lostCapture))
  check('pad: a palm beside a drawing pen is ignored (1 stroke)', q.palm === 1, String(q.palm))
  check('pad: a cancelled tap is not a dot, a real tap is', q.cancelledTap === 0 && q.tap === 1, `${q.cancelledTap} ${q.tap}`)
  check('pad: touchstart and pointerdown are prevented (no iOS selection or scroll)', q.touchSwallowed && q.downPrevented, `${q.touchSwallowed} ${q.downPrevented}`)
  check('overlap: a stroke begun the moment the last one ends is kept', q.overlapBackToBack === 2, String(q.overlapBackToBack))
  check('overlap: the same pointer id coming down again before its up commits the open stroke', q.overlapSameIdNoUp === 2, String(q.overlapSameIdNoUp))
  const pd = r.pads
  check('pad: cleared while it was reading, the old reading is not reported', pd.cleared === 'empty', pd.cleared)
  check('pad: drawn on while it was reading, only the whole drawing is reported', pd.drawnOn === '2', pd.drawnOn)
  check('pad: undoStroke() takes back one stroke and reads the rest', pd.undo === true && pd.undone === '1 1', pd.undone)
  check('pad: setErasing(true) rubs a stroke out', pd.erased === '0 empty', pd.erased)
  check('pad: a recognizer that fails fires millirec:error', pd.failed === 'error boom', pd.failed)
  check('pad: destroy() takes the canvas away and nothing more is reported', pd.destroyed === 'true ', pd.destroyed)
  check('overlap: a lowercase box selects a lowercase word', r.lowSelect === 'hello', r.lowSelect)
  check('overlap: there is room between the suggestions and the buttons', r.chipGap >= 6, `${r.chipGap} px`)
  const pe = r.personal
  check('personalize: one sample of an odd A makes that shape likelier to be A', pe.after > pe.before && pe.top === 'A' && pe.n === 1 && pe.classes === 'A', `${pe.before.toFixed(3)} → ${pe.after.toFixed(3)}, reads ${pe.top}`)
  check('personalize: letters without a sample still read', pe.others === 'LTZH', pe.others)
  const pb = r.partial.before, pa = r.partial.after
  check('personalize: a few samples of five common letters help those and leave the other 21 as they were (within 2 drawings)', pa.sampled >= pb.sampled && pa.others >= pb.others - 2, `sampled ${pb.sampled} → ${pa.sampled}, others ${pb.others} → ${pa.others}, of ${pa.total}`)
  check('depersonalize() restores the shipped reading exactly', pe.restored)
  for (const [k, v] of Object.entries(r.teachBoth)) check(`${k}: two teach({ add: true }) at once both count`, v === 'bar,ring', v)
  check('attachPad refuses something that cannot recognize', typeof r.badPad === 'string' && /recognize/.test(r.badPad), r.badPad)
} finally {
  await b.close()
  srv.close()
}
if (fails) { console.log(`\n${fails} check(s) FAILED`); process.exit(1) }
console.log('\nall front-door checks passed')
// the server can be held open by a connection the browser left behind: do not wait for it
process.exit(0)
