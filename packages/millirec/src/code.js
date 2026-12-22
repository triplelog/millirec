// millirec/code as an ES module: the handwritten code box, with the overlap
// widget found in ../overlap/ beside this module unless `assetBase` says
// otherwise, and the code helpers (no DOM: safe in Node for the server that
// hands codes out).
//
//   import { scan, generateCode, isCode } from 'millirec/code'
//   scan()                                    // every [data-millirec-code] on the page
//   const code = generateCode()               // on your server: random — check it is unused, retry on a clash
import * as code from '../../../library/src/code.js'
import { HERE } from './here.js'

export { CODE_ALPHABET, CODE_LENGTH, normalizeCode, isCode, generateCode, codeUrl, resolveCode } from '../../../library/src/code.js'

const OVERLAP = HERE ? new URL('../overlap/', HERE).href : ''

/** Mount the code box in `el` (see the README: url, check, codes, go, size, placeholder, assetBase). */
export const mount = (el, opts = {}) => code.mount(el, { assetBase: OVERLAP, ...opts })
/** Mount every [data-millirec-code] under `root` from its data- attributes. */
export const scan = (root = document, defaults = {}) => code.scan(root, { assetBase: OVERLAP, ...defaults })
