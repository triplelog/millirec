// MillirecCharCnn — the core runtime (library/src/char-cnn-core.js) plus a
// drawing pad: attach(el) mounts a canvas and fires 'millirec:result' after
// each stroke. ~1.7 KB more than the core; use the core if you capture strokes.
import { MillirecCharCnnCore } from './char-cnn-core.js'
import { attachPad } from './pad.js'

export class MillirecCharCnn extends MillirecCharCnnCore {
  /** Mount a drawing pad in `el` (library/src/pad.js): 'millirec:result' after each stroke, 'millirec:clear' when it drops its ink. */
  attach(el, opts) { return attachPad(el, this, opts) }
}

if (typeof window !== 'undefined' && typeof __MILLIREC_ESM__ === 'undefined') window.MillirecCharCnn = MillirecCharCnn
