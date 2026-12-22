// millirec/code, in headless Chrome against dist/: the handwritten code box sends a
// visitor to the page's own address for a code — no millirec server. Checked: the
// helpers in Node; data-url (and that only http(s) templates are taken), data-check
// (2xx = exists), data-codes (a fixed list, and a non-http entry leads nowhere),
// typing tidied onto the alphabet, going there by default, and the handwriting box
// (the overlap widget from ../overlap/, code alphabet, free mode) in the ESM and
// script-tag builds.
// Run after `npm run build`:  node test/code.mjs   (npm test runs it)
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { launch } from '../../../scripts/harness/cdp.mjs'

const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.html': 'text/html' }
let fails = 0
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!ok) fails++ }

// ---- Node: the helpers a server uses to hand codes out ----
const C = await import(path.join(PKG, 'dist/code/index.js'))
const made = Array.from({ length: 2000 }, () => C.generateCode())
check('generateCode makes valid codes', made.every(C.isCode), made.slice(0, 3).join(' '))
const seen = new Map(); for (const c of made) for (const ch of c) seen.set(ch, (seen.get(ch) || 0) + 1)
check('generateCode uses every character of the alphabet, roughly evenly', seen.size === 29 && Math.max(...seen.values()) < 3 * Math.min(...seen.values()), `${seen.size} characters`)
check('isCode refuses lookalikes, wrong lengths and non-strings', !C.isCode('ACDFH0') && !C.isCode('ACDFH') && !C.isCode('ACDFHJK') && !C.isCode(123456) && C.isCode('ACd2h9'))
check('normalizeCode drops spaces and anything off the alphabet', C.normalizeCode(' AC dF Hj 9 ') === 'ACdFH9')
check('codeUrl fills in the code and takes only http(s)', C.codeUrl('https://ex.com/c/{code}', 'ACDFHJ') === 'https://ex.com/c/ACDFHJ' && C.codeUrl('javascript:alert("{code}")', 'ACDFHJ') === null && C.codeUrl('/c/{code}', 'ACDFHJ', 'https://site.example/x') === 'https://site.example/c/ACDFHJ')

// ---- the browser ----
const PAGE = `<!doctype html><meta charset="utf-8"><body>
<div id="byUrl" data-millirec-code data-url="/c/{code}" data-go="0"></div>
<div id="byCheck" data-millirec-code data-url="/c/{code}" data-check="/check/{code}" data-go="0"></div>
<div id="byList" data-millirec-code data-codes="/codes.json" data-go="0"></div>
<div id="eventsOnly" data-millirec-code data-go="0"></div>
<div id="bad" data-millirec-code data-url="javascript:alert('{code}')"></div>
<div id="going" data-millirec-code data-url="/c/{code}"></div>
<script type="module">
import { scan } from '/dist/code/index.js'
window.__boxes = scan()
window.__ready = true
</script>`
const TAG = `<!doctype html><meta charset="utf-8"><body>
<div id="tagBox" data-millirec-code data-url="/c/{code}" data-go="0"></div>
<script src="/dist/code/millirec-code.min.js"></script>`
const srv = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE) }
  if (url === '/tag.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(TAG) }
  if (url.startsWith('/c/')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><title>landed</title><p id="landed">' + url) }
  if (url.startsWith('/check/')) { const ok = url === '/check/ACDFHJ'; res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json' }); return res.end(ok ? '{"ok":true}' : '{}') }
  if (url === '/codes.json') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ACDFHJ: '/landing?from=list', Kd2345: 'javascript:alert(1)' })) }
  const file = path.join(PKG, url)
  if (!file.startsWith(PKG) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found') }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
})
await new Promise((r) => srv.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${srv.address().port}`

const b = await launch()
try {
  const p = await b.page()
  await p.goto(BASE + '/')
  await p.waitFor('window.__ready', 15000)
  // type into a box and collect what it says; resolves with the first event, or 'none' after a while
  const typeIn = (id, text) => p.eval(`(async () => {
    const el = document.getElementById('${id}'), field = el.querySelector('input')
    const got = new Promise((q) => { el.addEventListener('millirec-code:found', (e) => q({ found: e.detail }), { once: true }); el.addEventListener('millirec-code:missing', (e) => q({ missing: e.detail }), { once: true }); setTimeout(() => q('none'), 3000) })
    field.value = ${JSON.stringify(text)}; field.dispatchEvent(new Event('input'))
    const r = await got
    return { r, field: field.value, status: el.querySelector('[role=status]').textContent }
  })()`)
  const u1 = await typeIn('byUrl', 'AC DF HJ')
  check('data-url: a typed code (spaces tidied away) leads to the page\'s address for it', u1.field === 'ACDFHJ' && u1.r.found && u1.r.found.url === BASE + '/c/ACDFHJ', JSON.stringify(u1))
  const u2 = await typeIn('byUrl', 'ACD')
  check('fewer than six characters: nothing yet, a count of what is left', u2.r === 'none' && /3 to go/.test(u2.status), JSON.stringify(u2))
  const c1 = await typeIn('byCheck', 'ACDFHJ'), c2 = await typeIn('byCheck', 'ACDFHK')
  check('data-check: a code the site knows is found', c1.r.found && c1.r.found.url === BASE + '/c/ACDFHJ', JSON.stringify(c1))
  check('data-check: one it does not know is missing, and the box says so', c2.r.missing && c2.r.missing.code === 'ACDFHK' && /no code ACDFHK/.test(c2.status), JSON.stringify(c2))
  const l1 = await typeIn('byList', 'ACDFHJ'), l2 = await typeIn('byList', 'MMMMMM'), l3 = await typeIn('byList', 'Kd2345')
  check('data-codes: a listed code goes to its own address', l1.r.found && l1.r.found.url === BASE + '/landing?from=list', JSON.stringify(l1))
  check('data-codes: an unlisted code is missing', !!l2.r.missing, JSON.stringify(l2))
  check('data-codes: a listed entry that is not http(s) leads nowhere', !!l3.r.missing, JSON.stringify(l3))
  // pasted as people write codes down; the browser must not cut it short first
  const paste = await p.eval(`(() => { const f = document.querySelector('#eventsOnly input'); f.value = ''; f.focus(); document.execCommand('insertText', false, 'KLM - QRT'); return f.value })()`)
  check('a pasted code with spaces and a dash in it is read whole', paste === 'KLMQRT', paste)
  // a lookup that could not be made is not an answer: Enter asks again
  const again = await p.eval(`(async () => {
    const el = document.getElementById('byCheck'), f = el.querySelector('input'), st = el.querySelector('[role=status]'), real = window.fetch
    let calls = 0, found = 0; el.addEventListener('millirec-code:found', () => found++)
    window.fetch = (...a) => (calls++ ? real(...a) : Promise.reject(new TypeError('offline')))
    f.value = 'ACDFHJ'; f.dispatchEvent(new Event('input')); await new Promise((q) => setTimeout(q, 100)); const said = st.textContent
    f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); await new Promise((q) => setTimeout(q, 400)); window.fetch = real
    return { said, calls, found }
  })()`)
  check('a failed lookup says so, and Enter tries again', /Enter/.test(again.said) && again.calls === 2 && again.found === 1, JSON.stringify(again))
  const e1 = await typeIn('eventsOnly', 'ACDFHJ')
  check('no data-url: the event alone, with no address', e1.r.found && e1.r.found.url === null, JSON.stringify(e1))
  check('a javascript: data-url is refused: no box is mounted', await p.eval(`!document.getElementById('bad').querySelector('input')`))
  // the handwriting box: the overlap widget, from ../overlap/ beside the module, on the code alphabet with no word list
  const hw = await p.waitFor(`(() => { const h = document.querySelector('#byUrl [data-millirec-overlap], #byUrl div div'); const sr = document.querySelector('#byUrl div div') && document.querySelector('#byUrl div div').shadowRoot; return !!(sr && sr.querySelector('canvas.box')) })()`, 20000).then(() => true, () => false)
  check('the handwriting box mounts (the overlap widget, loaded from ../overlap/)', hw)
  const reqs = await p.eval(`performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /overlap/.test(n))`)
  check('it loads the overlap widget and the all-characters templates from dist/overlap/', reqs.some((n) => n.endsWith('/dist/overlap/millirec-overlap.min.js')) && reqs.some((n) => n.endsWith('/dist/overlap/training.all.json')), reqs.join(' '))
  // going there by default
  await p.eval(`(() => { const el = document.getElementById('going'), f = el.querySelector('input'); f.value = 'ACDFHJ'; f.dispatchEvent(new Event('input')) })()`)
  const went = await p.waitFor(`location.pathname === '/c/ACDFHJ' && !!document.getElementById('landed')`, 8000).then(() => true, () => false)
  check('by default the visitor is sent to the code\'s address', went)

  // the script tag: window.MillirecCode, boxes mounted on their own, the overlap widget found beside it
  const t = await b.page()
  await t.goto(BASE + '/tag.html')
  await t.waitFor('window.MillirecCode && document.querySelector("#tagBox input")', 15000)
  const tag = await t.eval(`(async () => {
    const el = document.getElementById('tagBox'), f = el.querySelector('input')
    const got = new Promise((q) => { el.addEventListener('millirec-code:found', (e) => q(e.detail), { once: true }); setTimeout(() => q(null), 3000) })
    f.value = 'ACDFHJ'; f.dispatchEvent(new Event('input'))
    return { api: Object.keys(window.MillirecCode).sort().join(','), found: await got }
  })()`)
  check('script tag: window.MillirecCode, and the box mounts by itself', /generateCode/.test(tag.api) && /scan/.test(tag.api) && tag.found && tag.found.url === BASE + '/c/ACDFHJ', JSON.stringify(tag))
  const tagHw = await t.waitFor(`(() => { const d = document.querySelector('#tagBox div div'); return !!(d && d.shadowRoot && d.shadowRoot.querySelector('canvas.box')) })()`, 20000).then(() => true, () => false)
  check('script tag: the handwriting box mounts too', tagHw)
} finally {
  await b.close()
  srv.close()
}
if (fails) { console.log(`\n${fails} check(s) FAILED`); process.exit(1) }
console.log('\nall code checks passed')
process.exit(0)
