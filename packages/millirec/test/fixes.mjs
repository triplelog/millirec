// 0.1.3's fixes, each driven the way it was found (the 0.1.2 review), in headless Chrome against dist/:
//   overlap  a cancelled touch is not a stroke · a pointer whose up never came does not lock the box ·
//            assetBase without its slash · a missing wasm names the file · scan() leaves no unhandled rejection
//   char-lite  the cache key holds stroke boundaries and 0–1 coordinates · rawScores(undefined) is null
//   char-cnn   NaN points read as null · embedding([]) throws a TypeError
// Run after `npm run build`:  node test/fixes.mjs   (npm test runs it)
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
import { MillirecCharLite, loadSet } from '/dist/char-lite/index.js'
import { MillirecCharCnn } from '/dist/char-cnn/index.js'
window.__mods = { MillirecCharLite, loadSet, MillirecCharCnn }
</script>`

const srv = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE) }
  // /nowasm/ = the overlap folder without its wasm
  const file = url.startsWith('/nowasm/') ? (url.endsWith('.wasm') ? null : path.join(PKG, 'dist/overlap', url.slice(8))) : path.join(PKG, url)
  if (!file || !file.startsWith(PKG) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found') }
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
    const out = {}
    const rejections = []
    addEventListener('unhandledrejection', (e) => { rejections.push(String(e.reason && e.reason.message || e.reason)); e.preventDefault() })

    // ---- overlap ----
    const host = document.createElement('div'); document.body.appendChild(host)
    let strokes = 0
    host.addEventListener('millirec-overlap:stroke', () => strokes++)
    const w = await MillirecOverlap.create(host, { set: 'capitals', words: ['HI', 'A'], assetBase: '/dist/overlap' })   // no trailing slash
    out.noSlash = !!w
    const box = host.shadowRoot.querySelector('canvas.box'), rect = box.getBoundingClientRect()
    const ev = (type, id, kind, fx, fy) => box.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: kind, isPrimary: true, buttons: type === 'pointerup' ? 0 : 1, clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy }))
    const sleep = (ms) => new Promise((q) => setTimeout(q, ms))
    // a touch the OS takes back with no movement
    ev('pointerdown', 11, 'touch', .5, .5); ev('pointercancel', 11, 'touch', .5, .5); await sleep(50)
    out.cancelledTap = strokes
    // a touch whose up never arrives, then a mouse stroke and a touch stroke
    ev('pointerdown', 12, 'touch', .3, .2); for (let k = 1; k <= 8; k++) ev('pointermove', 12, 'touch', .3, .2 + k * .07)
    ev('pointerdown', 13, 'mouse', .7, .2); for (let k = 1; k <= 8; k++) ev('pointermove', 13, 'mouse', .7, .2 + k * .07); ev('pointerup', 13, 'mouse', .7, .76)
    ev('pointerdown', 14, 'touch', .3, .5); for (let k = 1; k <= 8; k++) ev('pointermove', 14, 'touch', .3 + k * .05, .5); ev('pointerup', 14, 'touch', .7, .5)
    await sleep(100)
    out.afterLostUp = strokes - out.cancelledTap
    // a palm beside a drawing pen is still ignored
    const before = strokes
    ev('pointerdown', 15, 'pen', .2, .2); ev('pointermove', 15, 'pen', .2, .4)
    ev('pointerdown', 16, 'touch', .8, .8); ev('pointermove', 16, 'touch', .8, .9); ev('pointerup', 16, 'touch', .8, .9)
    ev('pointermove', 15, 'pen', .2, .6); ev('pointerup', 15, 'pen', .2, .6)
    await sleep(100)
    out.palm = strokes - before
    // a missing wasm names the file
    const h2 = document.createElement('div'); document.body.appendChild(h2)
    try { await MillirecOverlap.create(h2, { set: 'capitals', words: ['A'], assetBase: '/nowasm/' }); out.noWasm = 'created?!' } catch (e) { out.noWasm = String(e.message || e) }
    // scan() of a widget that cannot boot: the error shows, no unhandled rejection
    const h3 = document.createElement('div'); h3.setAttribute('data-millirec-overlap', ''); h3.setAttribute('data-asset-base', '/nowhere/'); h3.setAttribute('data-set', 'capitals'); h3.setAttribute('data-words', 'A'); document.body.appendChild(h3)
    const made = MillirecOverlap.scan(document)
    await sleep(1500)
    out.scanMade = made.length
    out.scanError = (h3.shadowRoot ? h3.shadowRoot.textContent : h3.textContent).match(/MillirecOverlap:[^<>]{0,80}/)?.[0] || ''
    out.rejections = rejections.slice()

    // ---- char-lite ----
    const { MillirecCharLite, loadSet, MillirecCharCnn } = window.__mods
    const lite = await MillirecCharLite.create({ training: await loadSet('digits', { assetBase: '/dist/char-lite' }), assetBase: '/dist/char-lite' })
    const line = (x0, y0, x1, y1, n = 20) => Array.from({ length: n }, (_, i) => ({ x: x0 + (x1 - x0) * i / (n - 1), y: y0 + (y1 - y0) * i / (n - 1) }))
    const A = [...line(10, 10, 90, 10), ...line(90, 10, 40, 120)]
    const keyOf = (s) => (lite.stroke || lite).keyFor(s)
    out.keySplit = keyOf([A]) !== keyOf([A.slice(0, 10), A.slice(10)])
    const unit = A.map((q) => ({ x: q.x / 130, y: q.y / 130 })), squashed = unit.map((q) => ({ x: q.x, y: q.y * 0.9 }))
    out.keyUnit = keyOf([unit]) !== keyOf([squashed])
    out.keySame = keyOf([A]) === keyOf([A.map((q) => ({ ...q }))])
    out.rawUndefined = await lite.rawScores(undefined)
    out.liteNaN = await lite.recognize([[{ x: NaN, y: 1 }, { x: 2, y: 3 }]])
    lite.destroy()

    // ---- char-cnn ----
    const cnn = await MillirecCharCnn.create({ assetBase: '/dist/char-cnn', option: 'fast' })
    out.cnnNaN = await cnn.recognize([[{ x: NaN, y: 10 }, { x: 20, y: 30 }, { x: 40, y: 80 }]])
    out.cnnL = (await cnn.recognize([line(20, 10, 20, 110), line(20, 110, 90, 110)]) || [])[0]?.char
    try { await cnn.embedding([]); out.embedEmpty = 'returned' } catch (e) { out.embedEmpty = e.name + ': ' + e.message }
    cnn.destroy()

    // every shipped option, by name: loads from dist/ and reads a drawn character of its alphabet
    const { OPTIONS } = await import('/dist/char-cnn/index.js')
    out.options = {}
    const one = [line(50, 10, 52, 120)], ell = [line(20, 10, 20, 110), line(20, 110, 90, 110)]
    for (const name of OPTIONS) {
      try {
        const r = await MillirecCharCnn.create({ option: name, assetBase: '/dist/char-cnn' })
        const read = await r.recognize(name.startsWith('digits') ? one : ell)
        out.options[name] = { classes: [...r.classes || []].length, top: read && read[0] && read[0].char }
        r.destroy()
      } catch (e) { out.options[name] = { error: String(e.message || e) } }
    }
    return out
  })()`)

  check('overlap: an assetBase without its trailing slash boots', r.noSlash)
  check('overlap: a touch the OS cancels before it moves is not a stroke', r.cancelledTap === 0, `${r.cancelledTap} stroke(s)`)
  check('overlap: after a touch whose up never came, a mouse stroke and a touch stroke still draw', r.afterLostUp >= 2, `${r.afterLostUp} stroke(s)`)
  check('overlap: a palm beside a drawing pen is still ignored (one stroke, the pen\'s)', r.palm === 1, `${r.palm} stroke(s)`)
  check('overlap: a missing wasm names the file', /millirec\.wasm/.test(r.noWasm) && r.noWasm.includes('/nowasm/'), r.noWasm.slice(0, 160))
  check('overlap: scan() of a widget that cannot boot shows the error and leaves no unhandled rejection', r.scanMade >= 1 && /could not load/.test(r.scanError) && r.rejections.length === 0, `${r.scanError} | ${JSON.stringify(r.rejections)}`)
  check('char-lite: the cache key holds stroke boundaries', r.keySplit)
  check('char-lite: the cache key tells apart 0–1 drawings that differ by 10% in y', r.keyUnit)
  check('char-lite: the same drawing still has the same key', r.keySame)
  check('char-lite: rawScores(undefined) is null, as recognize(undefined) is', r.rawUndefined === null)
  check('char-lite: NaN points read as null', r.liteNaN === null, JSON.stringify(r.liteNaN))
  check('char-cnn: NaN points read as null (they used to read as a letter)', r.cnnNaN === null, JSON.stringify(r.cnnNaN))
  check('char-cnn: still reads an L', r.cnnL === 'L', r.cnnL)
  check('char-cnn: embedding([]) throws a TypeError', /^TypeError/.test(r.embedEmpty), r.embedEmpty)
  const want = (n) => (n.startsWith('digits') ? ['1'] : n.startsWith('lowercase') ? ['l'] : n.startsWith('all') ? ['L', 'l', '1', 'I'] : ['L'])
  for (const [name, o] of Object.entries(r.options)) check(`char-cnn option '${name}' loads and reads its alphabet`, !o.error && want(name).includes(o.top), JSON.stringify(o))
  check('char-cnn: twelve options ship', Object.keys(r.options).length === 12, Object.keys(r.options).join(' '))
} finally {
  await b.close()
  srv.close()
}
if (fails) { console.log(`\n${fails} check(s) FAILED`); process.exit(1) }
console.log('\nall fix checks passed')
