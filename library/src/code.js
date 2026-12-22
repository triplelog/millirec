// The handwritten code box: a visitor writes a short code — one character at a
// time, each on top of the last, in one box (the overlap widget, limited to the
// code alphabet, reading free: no word list) — or types it, and is sent to the
// page that code leads to. No millirec server: your page says where codes go.
//
//   <div data-millirec-code data-url="https://example.com/c/{code}"></div>
//
// Attributes (or the same options to mount(el, opts)):
//   data-url="…{code}…"     where a code leads: {code} is replaced by it. Omit it to only get events.
//   data-check="…{code}…"   looked up first (GET); a 2xx answer means the code exists, anything else
//                           that it does not ("no such code" in the box, a millirec-code:missing event)
//   data-codes="/codes.json"  a fixed list, { "code": "url", … } — for a site with no backend (codes on a
//                           poster). A code in it goes to its own url; one not in it is missing, unless
//                           data-url says where every other code goes.
//   data-go="0"             stay on the page: fire the events only
//   data-size="200"         the box, CSS px · data-placeholder: the typed field's placeholder
// Events on the element: millirec-code:found { code, url } · millirec-code:missing { code }
//
// The overlap widget is loaded on first use from `assetBase` (the folder holding
// millirec-overlap.min.js and its wasm and templates); typing works without it.
import { CODE_ALPHABET, CODE_LENGTH, normalizeCode, isCode, generateCode, codeUrl } from './code-core.js'

export { CODE_ALPHABET, CODE_LENGTH, normalizeCode, isCode, generateCode, codeUrl }

const withSlash = (s) => (s && !s.endsWith('/') ? s + '/' : s || '')
const overlapLoads = new Map()   // assetBase → Promise<MillirecOverlap>
function loadOverlap(assetBase) {
  if (typeof window !== 'undefined' && window.MillirecOverlap) return Promise.resolve(window.MillirecOverlap)
  if (!overlapLoads.has(assetBase)) {
    overlapLoads.set(assetBase, new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = assetBase + 'millirec-overlap.min.js'; s.async = true
      s.onload = () => (window.MillirecOverlap ? resolve(window.MillirecOverlap) : reject(new Error('the handwriting box did not start')))
      s.onerror = () => { overlapLoads.delete(assetBase); reject(new Error(`could not load ${s.src}`)) }
      document.head.appendChild(s)
    }))
  }
  return overlapLoads.get(assetBase)
}

const listLoads = new Map()   // url → Promise<{ code: url }>
function loadList(src) {
  if (src && typeof src === 'object') return Promise.resolve(src)
  if (!listLoads.has(src)) listLoads.set(src, fetch(src).then((r) => { if (!r.ok) throw new Error(`${src}: ${r.status}`); return r.json() }).catch((e) => { listLoads.delete(src); throw e }))
  return listLoads.get(src)
}

/**
 * Where a complete code leads, by the page's rules: { url } (url null when there is no destination,
 * only the events), or null when the code does not exist. Rejects when a lookup could not be made.
 */
export async function resolveCode(code, { url, check, codes, base } = {}) {
  if (!isCode(code)) return null
  base = base || (typeof location !== 'undefined' ? location.href : undefined)
  if (codes) {
    const list = await loadList(typeof codes === 'string' ? new URL(codes, base).href : codes)
    const hit = Object.prototype.hasOwnProperty.call(list, code) ? list[code] : null
    if (hit != null) {
      let to = null
      try { const u = new URL(String(hit), base); if (u.protocol === 'https:' || u.protocol === 'http:') to = u.href } catch {}
      if (!to) return null   // a list entry that is not an http(s) address leads nowhere
      return { url: to }
    }
    if (!url) return null
  }
  if (check) {
    const at = codeUrl(check, code, base)
    if (!at) throw new Error('data-check is not an http(s) address with {code} in it')
    const r = await fetch(at, { headers: { Accept: 'application/json' } })
    if (!r.ok) return null
  }
  return { url: url ? codeUrl(url, code, base) : null }
}

/** Mount the code box in `el`. opts: url, check, codes, go (default true), size, placeholder, assetBase. Returns { field, destroy }. */
export function mount(el, opts = {}) {
  if (el.__millirecCode) return el.__millirecCode
  const size = Number(opts.size) || 200
  const go = opts.go !== false
  const rules = { url: opts.url || '', check: opts.check || '', codes: opts.codes || '' }
  if (rules.url && !codeUrl(rules.url, 'AAAAAA', typeof location !== 'undefined' ? location.href : undefined)) throw new Error('millirec: data-url must be an http(s) address (absolute or relative to the page) with {code} in it')
  const wrap = document.createElement('div')
  wrap.style.cssText = 'display:inline-flex;flex-direction:column;gap:8px;align-items:flex-start;font:15px/1.4 system-ui,sans-serif'
  const box = document.createElement('div')
  const field = document.createElement('input')
  // no maxLength: the browser would cut a pasted "ACD - FHJ" to its first six characters before the spaces and
  // dashes are dropped. normalizeCode() keeps it to a code's length.
  field.type = 'text'; field.autocomplete = 'off'; field.spellcheck = false
  field.setAttribute('autocapitalize', 'off'); field.setAttribute('aria-label', 'code')
  field.placeholder = opts.placeholder || 'write or type the code'
  field.style.cssText = `font:600 20px/1.2 ui-monospace,monospace;letter-spacing:.18em;padding:6px 8px;width:${CODE_LENGTH * 1.25 + 1}em;border:1px solid #999;border-radius:3px`
  const status = document.createElement('div')
  status.setAttribute('role', 'status')
  status.style.cssText = 'font-size:13px;min-height:1.4em;color:#444'
  wrap.append(box, field, status)
  el.appendChild(wrap)
  let last = '', widget = null, destroyed = false
  const emit = (name, detail) => el.dispatchEvent(new CustomEvent('millirec-code:' + name, { bubbles: true, detail }))
  function check(text) {
    const code = normalizeCode(text)
    if (field.value !== code) field.value = code
    if (code.length < CODE_LENGTH) { status.textContent = code.length ? `${CODE_LENGTH - code.length} to go` : ''; last = ''; return }
    if (code === last) return
    last = code
    status.textContent = rules.check || rules.codes ? `looking up ${code}…` : ''
    resolveCode(code, rules).then((hit) => {
      if (destroyed || last !== code) return
      if (!hit) { status.textContent = `no code ${code} — check a character`; emit('missing', { code }); return }
      status.textContent = go && hit.url ? 'opening…' : ''
      emit('found', { code, url: hit.url })
      if (go && hit.url) location.assign(hit.url)
    }).catch(() => {
      if (destroyed || last !== code) return
      last = ''   // not an answer: the same code may be asked again
      status.textContent = `could not look up ${code} — press Enter to try again`
    })
  }
  field.addEventListener('input', () => check(field.value))
  field.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(field.value) })
  const assetBase = withSlash(opts.assetBase || '')
  loadOverlap(assetBase).then((MO) => (destroyed ? null : MO.create(box, {
    alphabet: CODE_ALPHABET, words: [], size, hide: 'words', idleFinish: 0, assetBase,
    onChange: (d) => check(String((d && (d.live != null ? d.live : d.text)) || '')),
  }))).then((w) => { widget = w }).catch((e) => { if (!destroyed) status.textContent = `${e.message} — type the code instead` })
  const api = {
    field,
    destroy() { destroyed = true; if (widget && widget.destroy) widget.destroy(); wrap.remove(); delete el.__millirecCode },
  }
  el.__millirecCode = api
  return api
}

/** Mount every [data-millirec-code] under `root` from its attributes. `defaults` fills what an element leaves out (assetBase). */
export function scan(root = document, defaults = {}) {
  const out = []
  for (const el of root.querySelectorAll('[data-millirec-code]')) {
    const a = (n) => el.getAttribute('data-' + n)
    try {
      out.push(mount(el, { ...defaults, url: a('url') || undefined, check: a('check') || undefined, codes: a('codes') || undefined,
        go: a('go') !== '0', size: a('size') || undefined, placeholder: a('placeholder') || undefined, ...(a('asset-base') ? { assetBase: a('asset-base') } : {}) }))
    } catch (e) { console.error(e) }
  }
  return out
}
