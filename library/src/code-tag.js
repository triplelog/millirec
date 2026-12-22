// The code box as a script tag (dist/code/millirec-code.min.js): mounts every
// [data-millirec-code] on the page, and loads the overlap handwriting widget from
// ../overlap/ beside this script (the package's dist layout) unless an element
// says data-asset-base. window.MillirecCode is the module's API.
import * as code from './code.js'

function scriptDir() {
  const src = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || ''
  return src ? src.slice(0, src.lastIndexOf('/') + 1) : ''
}
const OVERLAP = scriptDir() ? new URL('../overlap/', scriptDir()).href : ''

if (typeof window !== 'undefined' && !window.MillirecCode) {
  const scan = (root = document, defaults = {}) => code.scan(root, { assetBase: OVERLAP, ...defaults })
  const mount = (el, opts = {}) => code.mount(el, { assetBase: OVERLAP, ...opts })
  window.MillirecCode = { ...code, scan, mount, alphabet: code.CODE_ALPHABET, length: code.CODE_LENGTH }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => scan())
  else scan()
}
