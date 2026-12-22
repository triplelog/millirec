// MillirecCharLite — the char-lite recognizer (library/src/char-lite-core.js)
// plus a drawing pad: attach(el) mounts a canvas and fires 'millirec:result'
// after each stroke. Assembled into library/templates/char-lite/ by
// scripts/build-lite.mjs.
//
//   const rec = await MillirecCharLite.create()        // uses training.js
//   rec.attach(document.querySelector('#pad'))         // draw UI + events
//   await rec.recognize(strokes)                       // [{char, prob} x3]
//   rec.use({ rerank })                                // custom comparisons
//   await rec.rawScores(strokes)                       // {classes, costs}

import { MillirecCharLiteCore } from './char-lite-core.js'
import { createDrawCanvas } from '../../widget/canvas.js'
import { attachPad } from './pad.js'

export class MillirecCharLite extends MillirecCharLiteCore {
  static createDrawCanvas(opts) { return createDrawCanvas(opts) }

  /** Mount a drawing pad in `el` (library/src/pad.js): 'millirec:result' after each stroke, 'millirec:clear' when it drops its ink. */
  attach(el, opts) { return attachPad(el, this, opts) }
}

// the script-tag build's globals; the ES-module builds define __MILLIREC_ESM__ and set none
if (typeof window !== 'undefined' && typeof __MILLIREC_ESM__ === 'undefined') {
  window.MillirecCharLite = MillirecCharLite
  if (!window.MillirecChar) window.MillirecChar = MillirecCharLite
}
